import { valuationOutputSchema, type VehicleContext } from '@qima/shared';
import { describe, expect, it } from 'vitest';
import { coefficientSetSchema } from './coefficients/schema';
import { fromCoefficientRows, toCoefficientRows } from './coefficients/rows';
import { DEFAULT_COEFFICIENTS } from './coefficients/defaults';
import { baseInput } from './test-fixtures';
import { valuate, type ValuateContext } from './valuate';
import { ENGINE_VERSION } from './version';

const vehicle: VehicleContext = {
  segment: 'B',
  brandTier: 'budget',
  newPriceMAD: 150_000,
  newPriceIsEstimated: false,
};
const ctx: ValuateContext = {
  vehicle,
  coefficients: DEFAULT_COEFFICIENTS,
  valuationDate: '2026-11-01',
};

describe('valuate', () => {
  it('returns an output matching the SPEC §4 schema', () => {
    const out = valuate(baseInput, ctx);
    expect(valuationOutputSchema.parse(out)).toEqual(out);
    expect(out.engineVersion).toBe(ENGINE_VERSION);
    expect(out.coefficientsVersion).toBe(DEFAULT_COEFFICIENTS.version);
    expect(out.compsUsed).toBe(0);
  });

  it('orders prices: tradeIn < privateSale < dealerRetail, low < fair < high', () => {
    const out = valuate(baseInput, ctx);
    expect(out.tradeIn.fair).toBeLessThan(out.privateSale.fair);
    expect(out.privateSale.fair).toBeLessThan(out.dealerRetail.fair);
    for (const r of [out.privateSale, out.tradeIn]) {
      expect(r.low).toBeLessThan(r.fair);
      expect(r.fair).toBeLessThan(r.high);
    }
  });

  it('returns integer MAD everywhere', () => {
    const out = valuate(baseInput, ctx);
    const money = [
      ...Object.values(out.privateSale),
      ...Object.values(out.tradeIn),
      out.dealerRetail.fair,
      ...out.factors.map((f) => f.impactMAD),
    ];
    for (const m of money) expect(Number.isInteger(m)).toBe(true);
  });

  it('explains the full gap between new price and fair price', () => {
    const out = valuate({ ...baseInput, bodyCondition: 'poor', origin: 'dedouanee' }, ctx);
    const sum = out.factors.reduce((s, f) => s + f.impactMAD, 0);
    expect(sum).toBe(out.privateSale.fair - vehicle.newPriceMAD);
  });

  it('is pure: same input, same output', () => {
    expect(valuate(baseInput, ctx)).toEqual(valuate(baseInput, ctx));
  });

  it('values worse condition lower and better history higher', () => {
    const ref = valuate(baseInput, ctx).privateSale.fair;
    expect(
      valuate({ ...baseInput, mechanicalCondition: 'poor' }, ctx).privateSale.fair,
    ).toBeLessThan(ref);
    expect(valuate({ ...baseInput, accident: 'major' }, ctx).privateSale.fair).toBeLessThan(ref);
    expect(valuate({ ...baseInput, mileageKm: 250_000 }, ctx).privateSale.fair).toBeLessThan(ref);
    expect(valuate({ ...baseInput, origin: 'dedouanee' }, ctx).privateSale.fair).toBeGreaterThan(
      ref,
    );
    expect(valuate({ ...baseInput, city: 'rabat' }, ctx).privateSale.fair).toBeGreaterThan(ref);
  });

  it('widens the range when the new price is estimated', () => {
    const sure = valuate(baseInput, ctx);
    const unsure = valuate(baseInput, {
      ...ctx,
      vehicle: { ...vehicle, newPriceIsEstimated: true },
    });
    expect(unsure.confidence).toBeLessThan(sure.confidence);
    const width = (o: typeof sure) => o.privateSale.high - o.privateSale.low;
    expect(width(unsure)).toBeGreaterThan(width(sure));
  });

  it('uses whatever coefficients it is given (none are hard-coded)', () => {
    const c = structuredClone(DEFAULT_COEFFICIENTS);
    c.dealerMargin.B = 0.5;
    const out = valuate(baseInput, { ...ctx, coefficients: c });
    expect(out.tradeIn.fair).toBe(Math.round(out.privateSale.fair * 0.5));
  });

  it('throws on a registration year after the valuation date', () => {
    expect(() => valuate({ ...baseInput, yearOfRegistration: 2027 }, ctx)).toThrow(RangeError);
  });
});

describe('coefficient rows', () => {
  it('round-trips through DB rows', () => {
    const rows = toCoefficientRows(DEFAULT_COEFFICIENTS);
    expect(fromCoefficientRows(DEFAULT_COEFFICIENTS.version, rows)).toEqual(DEFAULT_COEFFICIENTS);
  });

  it('puts segment-specific values in the segment column', () => {
    const rows = toCoefficientRows(DEFAULT_COEFFICIENTS);
    expect(rows).toContainEqual({ key: 'depreciation.floor', segment: 'LCV', value: 0.2 });
    expect(rows).toContainEqual({ key: 'dealerMargin', segment: 'D', value: 0.18 });
    expect(rows).toContainEqual({ key: 'market.city.rabat', segment: null, value: 1.03 });
  });

  it('refuses an incomplete set', () => {
    const rows = toCoefficientRows(DEFAULT_COEFFICIENTS).filter((r) => r.key !== 'retailMargin');
    expect(() => fromCoefficientRows('broken', rows)).toThrow();
  });

  it('validates the default set', () => {
    expect(coefficientSetSchema.safeParse(DEFAULT_COEFFICIENTS).success).toBe(true);
  });
});
