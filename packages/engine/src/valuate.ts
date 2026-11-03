import type { Comp, Factor, ValuationInput, ValuationOutput, VehicleContext } from '@qima/shared';
import { messages } from '@qima/shared';
import type { CoefficientSet } from './coefficients/schema';
import {
  conditionAdjustments,
  marketAdjustments,
  newPriceCapAdj,
  type Adjustment,
} from './steps/adjustments';
import { ageInYears, depreciationCurve } from './steps/age';
import { compsConfidenceDelta, compsEstimate, selectComps } from './steps/comps';
import { ruleConfidence, spread } from './steps/confidence';
import { applyAdjustments } from './steps/factors';
import { expectedKm, mileageAdj } from './steps/mileage';
import { ENGINE_VERSION } from './version';

export interface ValuateContext {
  /** Catalog facts for the version, resolved by the caller. */
  vehicle: VehicleContext;
  /** Active coefficient set (from the `coefficients` table, or DEFAULT_COEFFICIENTS). */
  coefficients: CoefficientSet;
  /** Date of the valuation, YYYY-MM-DD. Passed in so the engine stays pure. */
  valuationDate: string;
  /**
   * v2: candidate comparables of the same generation, fuel and gearbox (listings and
   * user-reported transactions). The engine selects and weighs them. Omit for rules only.
   */
  comps?: Comp[];
}

const range = (fair: number, s: number) => ({
  low: Math.round(fair * (1 - s)),
  fair,
  high: Math.round(fair * (1 + s)),
});

/**
 * Engine v1 rules (SPEC §5):
 *   rules = min(base × age × km × condition × market, cap × base)
 * Engine v2 comps, when comparables exist:
 *   comps = median(comp normalized to subject's age/km, listings discounted) × condition × market
 *   fair  = min(w·comps + (1 − w)·rules, cap × base), w = min(1, n / compsForFullWeight)
 * range = fair × (1 ± spread(confidence)); confidence rises with comps, drops when they disagree.
 */
export function valuate(input: ValuationInput, ctx: ValuateContext): ValuationOutput {
  const { vehicle, coefficients: c } = ctx;

  const age = ageInYears(input.yearOfRegistration, ctx.valuationDate);
  const expected = expectedKm(age, input.fuel, c);
  const kmDelta = input.mileageKm - expected;

  const conditionAndMarket = [...conditionAdjustments(input, c), ...marketAdjustments(input, c)];
  const adjustments: Adjustment[] = [
    { key: 'age', multiplier: depreciationCurve(vehicle.segment, vehicle.brandTier, age, c) },
    { key: 'mileage', multiplier: mileageAdj(kmDelta, c) },
    ...conditionAndMarket,
  ];
  const uncapped = adjustments.reduce((p, a) => p * a.multiplier, vehicle.newPriceMAD);
  adjustments.push({
    key: 'newPriceCap',
    multiplier: newPriceCapAdj(uncapped, vehicle.newPriceMAD, c),
  });
  const rules = applyAdjustments(vehicle.newPriceMAD, adjustments);

  // ── v2: market comparables ──
  const subject = {
    yearOfRegistration: input.yearOfRegistration,
    mileageKm: input.mileageKm,
    fuel: input.fuel,
    segment: vehicle.segment,
    brandTier: vehicle.brandTier,
  };
  const selected = selectComps(subject, ctx.comps ?? [], ctx.valuationDate, c);
  const est = compsEstimate(selected, subject, ctx.valuationDate, c);
  let fair = rules.fair;
  const factors: Factor[] = [...rules.factors];
  if (est) {
    const compsFair = conditionAndMarket.reduce((p, a) => p * a.multiplier, est.medianMAD);
    const blended = est.weight * compsFair + (1 - est.weight) * rules.fair;
    fair = Math.round(Math.min(blended, c.maxShareOfNewPrice * vehicle.newPriceMAD));
    if (fair !== rules.fair) {
      factors.push({
        key: 'marketComps',
        labelFr: messages.fr.factors.marketComps,
        labelAr: messages.ar.factors.marketComps,
        impactPct: Math.round((fair / rules.fair - 1) * 1000) / 10 + 0,
        impactMAD: fair - rules.fair,
      });
    }
  }

  const ruleConf = ruleConfidence(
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
  const confidence =
    Math.round(
      Math.min(
        c.confidence.max,
        Math.max(c.confidence.min, ruleConf + compsConfidenceDelta(est, c)),
      ) * 100,
    ) / 100;
  const s = spread(confidence, c);
  const tradeInFair = Math.round(fair * (1 - c.dealerMargin[vehicle.segment]));

  return {
    privateSale: range(fair, s),
    tradeIn: range(tradeInFair, s),
    dealerRetail: { fair: Math.round(fair * (1 + c.retailMargin)) },
    confidence,
    factors,
    compsUsed: est?.count ?? 0,
    engineVersion: ENGINE_VERSION,
    coefficientsVersion: c.version,
  };
}
