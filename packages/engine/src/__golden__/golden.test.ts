import { valuationInputSchema, vehicleContextSchema, type ValuationOutput } from '@qima/shared';
import { describe, expect, it } from 'vitest';
import { DEFAULT_COEFFICIENTS } from '../coefficients/defaults';
import { valuate } from '../valuate';
import golden from './cases.json';

/**
 * Golden cases: expected outputs come from an independent reference implementation
 * of SPEC §5 (not from this engine), then were reviewed by hand. If one fails after a
 * deliberate change to logic or coefficients, review the diff, then regenerate.
 */
const cases = golden.cases.map((c) => ({
  ...c,
  input: valuationInputSchema.parse(c.input),
  vehicle: vehicleContextSchema.parse(c.vehicle),
}));

const run = (c: (typeof cases)[number]): ValuationOutput =>
  valuate(c.input, {
    vehicle: c.vehicle,
    coefficients: DEFAULT_COEFFICIENTS,
    valuationDate: golden.valuationDate,
  });

describe('golden cases', () => {
  it('has 10 cases on the current coefficients version', () => {
    expect(cases).toHaveLength(10);
    expect(golden.coefficientsVersion).toBe(DEFAULT_COEFFICIENTS.version);
  });

  describe.each(cases)('$id', (c) => {
    const out = run(c);

    it('matches the expected prices and confidence exactly', () => {
      expect(out.privateSale).toEqual(c.expected.privateSale);
      expect(out.tradeIn).toEqual(c.expected.tradeIn);
      expect(out.dealerRetail).toEqual(c.expected.dealerRetail);
      expect(out.confidence).toBe(c.expected.confidence);
    });

    it('explains the price with the expected factors', () => {
      expect(
        out.factors.map(({ key, impactPct, impactMAD }) => ({ key, impactPct, impactMAD })),
      ).toEqual(c.expected.factors);
      const sum = out.factors.reduce((s, f) => s + f.impactMAD, 0);
      expect(sum).toBe(out.privateSale.fair - c.vehicle.newPriceMAD);
    });

    it('never values a used car above the capped new price', () => {
      expect(out.privateSale.fair).toBeLessThanOrEqual(
        Math.round(c.vehicle.newPriceMAD * DEFAULT_COEFFICIENTS.maxShareOfNewPrice),
      );
    });
  });

  it('08: the near-new Sandero is capped below its new price', () => {
    const out = run(cases.find((c) => c.id === '08-sandero-near-new')!);
    expect(out.factors.at(-1)?.key).toBe('newPriceCap');
  });

  it('09: the same Accent registered in Casablanca is worth exactly the Rabat premium less', () => {
    const rabat = cases.find((c) => c.id === '09-accent-rabat')!;
    const casa = valuate(
      { ...rabat.input, city: 'casablanca' },
      {
        vehicle: rabat.vehicle,
        coefficients: DEFAULT_COEFFICIENTS,
        valuationDate: golden.valuationDate,
      },
    );
    expect(run(rabat).privateSale.fair / casa.privateSale.fair).toBeCloseTo(
      DEFAULT_COEFFICIENTS.market.city.rabat!,
      4,
    );
  });

  it('10: the very old Golf keeps a quarter of its price, above the segment floor', () => {
    // v2.2 softened the curve: after 28 years a mainstream C car keeps ~25 %, not the floor.
    const c = cases.find((x) => x.id === '10-golf-very-old-floor')!;
    expect(c.debug.ageMultiplier).toBeGreaterThan(DEFAULT_COEFFICIENTS.depreciation.C.floor);
    expect(run(c).factors[0]).toMatchObject({ key: 'age', impactPct: -75 });
  });
});
