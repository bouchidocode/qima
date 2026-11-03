import type { ValuationInput, ValuationOutput, VehicleContext } from '@qima/shared';
import type { CoefficientSet } from './coefficients/schema';
import {
  conditionAdjustments,
  marketAdjustments,
  newPriceCapAdj,
  type Adjustment,
} from './steps/adjustments';
import { ageInYears, depreciationCurve } from './steps/age';
import { ruleConfidence, spread } from './steps/confidence';
import { applyAdjustments } from './steps/factors';
import { expectedKm, mileageAdj } from './steps/mileage';
import { ENGINE_VERSION } from './version';

export interface ValuateContext {
  /** Catalog facts for the version, resolved by the caller. */
  vehicle: VehicleContext;
  /** Active coefficient set (from the `coefficients` table, or COEFFICIENTS_V1). */
  coefficients: CoefficientSet;
  /** Date of the valuation, YYYY-MM-DD. Passed in so the engine stays pure. */
  valuationDate: string;
}

const range = (fair: number, s: number) => ({
  low: Math.round(fair * (1 - s)),
  fair,
  high: Math.round(fair * (1 + s)),
});

/**
 * Engine v1 (rule-based, SPEC §5):
 * fair = min(base × age × km × condition × market, cap × base); range = fair × (1 ± spread(confidence)).
 */
export function valuate(input: ValuationInput, ctx: ValuateContext): ValuationOutput {
  const { vehicle, coefficients: c } = ctx;

  const age = ageInYears(input.yearOfRegistration, ctx.valuationDate);
  const expected = expectedKm(age, input.fuel, c);
  const kmDelta = input.mileageKm - expected;

  const adjustments: Adjustment[] = [
    { key: 'age', multiplier: depreciationCurve(vehicle.segment, vehicle.brandTier, age, c) },
    { key: 'mileage', multiplier: mileageAdj(kmDelta, c) },
    ...conditionAdjustments(input, c),
    ...marketAdjustments(input, c),
  ];
  const uncapped = adjustments.reduce((p, a) => p * a.multiplier, vehicle.newPriceMAD);
  adjustments.push({
    key: 'newPriceCap',
    multiplier: newPriceCapAdj(uncapped, vehicle.newPriceMAD, c),
  });
  const { fair, factors } = applyAdjustments(vehicle.newPriceMAD, adjustments);

  const confidence = ruleConfidence(
    {
      ageYears: age,
      kmDelta,
      expectedKm: expected,
      expectedKmPerYear: c.expectedKmPerYear[input.fuel],
      newPriceIsEstimated: vehicle.newPriceIsEstimated,
      accident: input.accident,
    },
    c,
  );
  const s = spread(confidence, c);
  const tradeInFair = Math.round(fair * (1 - c.dealerMargin[vehicle.segment]));

  return {
    privateSale: range(fair, s),
    tradeIn: range(tradeInFair, s),
    dealerRetail: { fair: Math.round(fair * (1 + c.retailMargin)) },
    confidence,
    factors,
    compsUsed: 0,
    engineVersion: ENGINE_VERSION,
    coefficientsVersion: c.version,
  };
}
