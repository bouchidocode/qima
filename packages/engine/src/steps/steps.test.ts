import { describe, expect, it } from 'vitest';
import { DEFAULT_COEFFICIENTS as C } from '../coefficients/defaults';
import {
  cityAdj,
  conditionAdjustments,
  marketAdjustments,
  optionsAdj,
  ownersAdj,
} from './adjustments';
import { ageInYears, depreciationCurve } from './age';
import { ruleConfidence, spread } from './confidence';
import { applyAdjustments } from './factors';
import { expectedKm, mileageAdj } from './mileage';
import { baseInput } from '../test-fixtures';

describe('ageInYears', () => {
  it('assumes mid-year registration and uses the valuation month', () => {
    expect(ageInYears(2019, '2026-11-01')).toBeCloseTo(7 + 10 / 12 - 0.5, 10);
    expect(ageInYears(2026, '2026-07-15')).toBe(0);
  });

  it('never goes negative early in the registration year', () => {
    expect(ageInYears(2026, '2026-01-10')).toBe(0);
  });

  it('rejects a registration year after the valuation date and bad dates', () => {
    expect(() => ageInYears(2027, '2026-11-01')).toThrow(RangeError);
    expect(() => ageInYears(2020, '01/11/2026')).toThrow(RangeError);
  });
});

describe('depreciationCurve', () => {
  it('is 1 at age 0 and drops linearly over the first year', () => {
    expect(depreciationCurve('B', 'mainstream', 0, C)).toBe(1);
    expect(depreciationCurve('B', 'mainstream', 0.5, C)).toBeCloseTo(0.95, 10);
    expect(depreciationCurve('B', 'mainstream', 1, C)).toBeCloseTo(0.9, 10);
  });

  it('compounds the annual rate after year 1', () => {
    expect(depreciationCurve('B', 'mainstream', 3, C)).toBeCloseTo(0.9 * 0.96 ** 2, 10);
  });

  it('never goes below the segment floor', () => {
    expect(depreciationCurve('C', 'premium', 60, C)).toBe(C.depreciation.C.floor);
  });

  it('is monotonically decreasing', () => {
    let prev = 1;
    for (let age = 0; age <= 30; age += 0.25) {
      const v = depreciationCurve('C', 'mainstream', age, C);
      expect(v).toBeLessThanOrEqual(prev);
      prev = v;
    }
  });

  it('never goes below the segment floor', () => {
    expect(depreciationCurve('B', 'mainstream', 60, C)).toBe(C.depreciation.B.floor);
  });

  it('makes budget brands depreciate slower than premium', () => {
    const budget = depreciationCurve('B', 'budget', 6, C);
    const premium = depreciationCurve('B', 'premium', 6, C);
    expect(budget).toBeGreaterThan(depreciationCurve('B', 'mainstream', 6, C));
    expect(premium).toBeLessThan(depreciationCurve('B', 'mainstream', 6, C));
  });
});

describe('mileage', () => {
  it('expects more km per year for diesel than petrol', () => {
    expect(expectedKm(2, 'diesel', C)).toBe(44_000);
    expect(expectedKm(2, 'petrol', C)).toBe(30_000);
  });

  it('is neutral at the expected mileage', () => {
    expect(mileageAdj(0, C)).toBe(1);
  });

  it('applies the penalty above and the bonus below expected', () => {
    expect(mileageAdj(20_000, C)).toBeCloseTo(1 - 2 * 0.015, 10);
    expect(mileageAdj(-20_000, C)).toBeCloseTo(1 + 2 * 0.01, 10);
  });

  it('clamps extreme values', () => {
    expect(mileageAdj(10_000_000, C)).toBe(C.mileage.min);
    expect(mileageAdj(-10_000_000, C)).toBe(C.mileage.max);
  });
});

describe('condition and market adjustments', () => {
  it('are all neutral for a reference car', () => {
    const neutral = {
      ...baseInput,
      numberOfOwners: 2,
      serviceBook: false,
      city: 'casablanca',
      options: [],
    };
    for (const a of [...conditionAdjustments(neutral, C), ...marketAdjustments(neutral, C)]) {
      expect(a.multiplier, a.key).toBe(1);
    }
  });

  it('maps owners to buckets', () => {
    expect([1, 2, 3, 4, 9].map((n) => ownersAdj(n, C))).toEqual([1.03, 1, 0.97, 0.94, 0.94]);
  });

  it('falls back to the default city multiplier', () => {
    expect(cityAdj('rabat', C)).toBe(1.03);
    expect(cityAdj('tiznit', C)).toBe(C.market.city.default);
  });

  it('sums option bonuses, ignores duplicates, and caps the total', () => {
    expect(optionsAdj(['gps', 'gps'], C)).toBeCloseTo(1.005, 10);
    expect(optionsAdj(['auto_ac', 'gps', 'leather', 'camera', 'sunroof'], C)).toBeCloseTo(1.03, 10);
  });
});

describe('ruleConfidence', () => {
  const signals = {
    ageYears: 5,
    kmDelta: 0,
    expectedKm: 110_000,
    expectedKmPerYear: 22_000,
    newPriceIsEstimated: false,
    accident: 'none' as const,
  };

  it('returns the base when no risk signal is present', () => {
    expect(ruleConfidence(signals, C)).toBe(C.confidence.base);
  });

  it('subtracts each penalty and clamps at min', () => {
    expect(ruleConfidence({ ...signals, newPriceIsEstimated: true }, C)).toBe(0.45);
    expect(ruleConfidence({ ...signals, kmDelta: 60_000 }, C)).toBe(0.5);
    const allBad = {
      ...signals,
      ageYears: 20,
      kmDelta: 200_000,
      newPriceIsEstimated: true,
      accident: 'major' as const,
    };
    expect(ruleConfidence(allBad, C)).toBe(0.25);
    expect(ruleConfidence(allBad, { ...C, confidence: { ...C.confidence, base: 0.3 } })).toBe(
      C.confidence.min,
    );
  });

  it('does not flag unusual km on a near-new car with a tiny expectation', () => {
    expect(ruleConfidence({ ...signals, expectedKm: 1_000, kmDelta: 4_000 }, C)).toBe(0.55);
  });
});

describe('spread', () => {
  it('interpolates between the configured extremes', () => {
    expect(spread(0, C)).toBe(0.25);
    expect(spread(1, C)).toBeCloseTo(0.05, 10);
    expect(spread(0.5, C)).toBeCloseTo(0.15, 10);
  });
});

describe('applyAdjustments', () => {
  it('omits neutral steps and sums impacts exactly to fair − base', () => {
    const { fair, factors } = applyAdjustments(100_001, [
      { key: 'age', multiplier: 0.6123 },
      { key: 'mileage', multiplier: 1 },
      { key: 'body', multiplier: 0.94 },
      { key: 'origin', multiplier: 1.04 },
    ]);
    expect(factors.map((f) => f.key)).toEqual(['age', 'body', 'origin']);
    expect(factors.reduce((s, f) => s + f.impactMAD, 0)).toBe(fair - 100_001);
    expect(factors[1]).toMatchObject({ impactPct: -6, labelFr: 'État de la carrosserie' });
    expect(factors[2]?.labelAr).toBe('المصدر');
  });
});
