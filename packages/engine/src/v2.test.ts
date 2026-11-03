import type { Comp, VehicleContext } from '@qima/shared';
import { describe, expect, it } from 'vitest';
import { calibrateDepreciation, type CalibrationSample } from './calibrate';
import { DEFAULT_COEFFICIENTS as C } from './coefficients/defaults';
import { mape, mapeBy } from './metrics';
import {
  compsEstimate,
  normalizeComp,
  quantile,
  selectComps,
  toTransactionLevel,
  type Subject,
} from './steps/comps';
import { depreciationCurve } from './steps/age';
import { expectedKm, mileageAdj } from './steps/mileage';
import { baseInput } from './test-fixtures';
import { valuate, type ValuateContext } from './valuate';

const DATE = '2026-11-01';
// baseInput: Logan diesel 2020, 100 000 km, neutral except first owner + service book
const neutral = { ...baseInput, numberOfOwners: 2, serviceBook: false };
const vehicle: VehicleContext = {
  segment: 'B',
  brandTier: 'budget',
  newPriceMAD: 150_000, // synthetic
  newPriceIsEstimated: false,
};
const subject: Subject = {
  yearOfRegistration: 2020,
  mileageKm: 100_000,
  fuel: 'diesel',
  segment: 'B',
  brandTier: 'budget',
};
const comp = (patch: Partial<Comp> = {}): Comp => ({
  kind: 'transaction',
  sameVersion: true,
  yearOfRegistration: 2020,
  mileageKm: 100_000,
  priceMAD: 90_000,
  observedOn: '2026-10-01',
  ...patch,
});
const ctx = (comps: Comp[]): ValuateContext => ({
  vehicle,
  coefficients: C,
  valuationDate: DATE,
  comps,
});

describe('selectComps', () => {
  it('keeps comps within the year and km windows, observed in the last year', () => {
    const kept = selectComps(
      subject,
      [
        comp(),
        comp({ yearOfRegistration: 2021 }),
        comp({ yearOfRegistration: 2018 }), // 2 years apart
        comp({ mileageKm: 129_000 }), // within ±30 %
        comp({ mileageKm: 140_000 }), // outside
        comp({ observedOn: '2025-10-01' }), // > 365 days old
        comp({ observedOn: '2026-12-01' }), // in the future
      ],
      DATE,
      C,
    );
    expect(kept.map((k) => [k.yearOfRegistration, k.mileageKm, k.observedOn])).toEqual([
      [2020, 100_000, '2026-10-01'],
      [2020, 129_000, '2026-10-01'],
      [2021, 100_000, '2026-10-01'],
    ]);
  });

  it('uses a minimum km window for low-mileage cars', () => {
    const low = { ...subject, mileageKm: 10_000 };
    expect(selectComps(low, [comp({ mileageKm: 24_000 })], DATE, C)).toHaveLength(1);
  });

  it('ranks the same version first and caps the count', () => {
    const many = Array.from({ length: 40 }, (_, i) => comp({ sameVersion: i % 2 === 0 }));
    const kept = selectComps(subject, many, DATE, C);
    expect(kept).toHaveLength(C.comps.maxComps);
    expect(kept.slice(0, 20).every((k) => k.sameVersion)).toBe(true);
  });
});

describe('normalizeComp', () => {
  it('keeps a transaction of the same year and km as is', () => {
    expect(normalizeComp(comp(), subject, DATE, C)).toBeCloseTo(90_000, 6);
  });

  it('discounts listings to transaction level', () => {
    expect(normalizeComp(comp({ kind: 'listing' }), subject, DATE, C)).toBeCloseTo(
      90_000 * 0.92,
      6,
    );
  });

  it('moves an older comp up to the subject age with the rules curve', () => {
    const older = comp({ yearOfRegistration: 2019 });
    const age = (y: number) => 2026 + 10 / 12 - (y + 0.5);
    const mult = (y: number) =>
      depreciationCurve('B', 'budget', age(y), C) *
      mileageAdj(100_000 - expectedKm(age(y), 'diesel', C), C);
    expect(normalizeComp(older, subject, DATE, C)).toBeCloseTo(
      90_000 * (mult(2020) / mult(2019)),
      6,
    );
    expect(normalizeComp(older, subject, DATE, C)).toBeGreaterThan(90_000);
  });
});

describe('compsEstimate', () => {
  it('returns the median, the relative IQR and the blend weight', () => {
    const est = compsEstimate(
      [80_000, 90_000, 100_000, 110_000].map((priceMAD) => comp({ priceMAD })),
      subject,
      DATE,
      C,
    )!;
    expect(est.medianMAD).toBeCloseTo(95_000, 6);
    expect(est.relativeIqr).toBeCloseTo((102_500 - 87_500) / 95_000, 6);
    expect(est.weight).toBe(4 / 20);
  });

  it('is null without comps', () => {
    expect(compsEstimate([], subject, DATE, C)).toBeNull();
  });

  it('quantile interpolates', () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(() => quantile([], 0.5)).toThrow(RangeError);
  });
});

describe('valuate with comps (v2)', () => {
  const rulesOnly = valuate(neutral, ctx([]));

  it('is identical to v1 without comps', () => {
    expect(rulesOnly.compsUsed).toBe(0);
    expect(rulesOnly.factors.some((f) => f.key === 'marketComps')).toBe(false);
  });

  it('follows the comps fully at 20 comps and explains the gap as a market factor', () => {
    const out = valuate(neutral, ctx(Array.from({ length: 20 }, () => comp())));
    expect(out.compsUsed).toBe(20);
    expect(out.privateSale.fair).toBe(90_000);
    const market = out.factors.at(-1)!;
    expect(market).toMatchObject({
      key: 'marketComps',
      impactMAD: 90_000 - rulesOnly.privateSale.fair,
    });
    expect(out.factors.reduce((s, f) => s + f.impactMAD, 0)).toBe(90_000 - vehicle.newPriceMAD);
    expect(out.confidence).toBe(0.85); // 0.55 + 0.3 boost, no dispersion
  });

  it('blends half-half at 10 comps', () => {
    const out = valuate(neutral, ctx(Array.from({ length: 10 }, () => comp())));
    expect(out.privateSale.fair).toBe(Math.round(0.5 * 90_000 + 0.5 * rulesOnly.privateSale.fair));
    expect(out.confidence).toBe(0.7);
  });

  it('applies the subject condition on top of the comps', () => {
    const comps = Array.from({ length: 20 }, () => comp());
    const out = valuate({ ...neutral, bodyCondition: 'poor' }, ctx(comps));
    expect(out.privateSale.fair).toBe(Math.round(90_000 * C.condition.body.poor));
  });

  it('gains less confidence from noisy comps', () => {
    const noisy = [60, 70, 80, 90, 100, 110, 120, 130, 60, 130].map((k) =>
      comp({ priceMAD: k * 1000 }),
    );
    const clean = Array.from({ length: 10 }, () => comp());
    expect(valuate(neutral, ctx(noisy)).confidence).toBeLessThan(
      valuate(neutral, ctx(clean)).confidence,
    );
  });

  it('ignores stale comps and still caps at the share of the new price', () => {
    expect(valuate(neutral, ctx([comp({ observedOn: '2024-01-01' })])).privateSale.fair).toBe(
      rulesOnly.privateSale.fair,
    );
    const pricey = Array.from({ length: 20 }, () => comp({ priceMAD: 400_000 }));
    expect(valuate(neutral, ctx(pricey)).privateSale.fair).toBe(150_000 * C.maxShareOfNewPrice);
  });
});

describe('metrics', () => {
  it('computes MAPE overall and per group', () => {
    const pts = [
      { group: 'a', actual: 100, predicted: 110 },
      { group: 'a', actual: 100, predicted: 90 },
      { group: 'b', actual: 200, predicted: 260 },
    ];
    expect(mape(pts)).toBeCloseTo((10 + 10 + 30) / 3, 9);
    expect(mapeBy(pts)).toEqual([
      { group: 'a', n: 2, mape: 10 },
      { group: 'b', n: 1, mape: 30 },
    ]);
    expect(mape([])).toBeNaN();
  });
});

describe('calibrateDepreciation', () => {
  it('recovers the curve that generated the data and leaves thin segments alone', () => {
    const truth = structuredClone(C);
    truth.depreciation.B = { ...C.depreciation.B, firstYearDrop: 0.06, annualRate: 0.05 };
    const samples: CalibrationSample[] = [];
    for (let age = 1; age <= 12; age += 0.5) {
      for (const km of [40_000, 120_000, 200_000]) {
        const s = {
          segment: 'B',
          brandTier: 'mainstream',
          fuel: 'diesel',
          ageYears: age,
          mileageKm: km,
          newPriceMAD: 150_000,
        } as const;
        const observed =
          150_000 *
          depreciationCurve('B', 'mainstream', age, truth) *
          mileageAdj(km - expectedKm(age, 'diesel', truth), truth);
        samples.push({ ...s, observedMAD: observed });
      }
    }
    samples.push({
      segment: 'SUV',
      brandTier: 'budget',
      fuel: 'diesel',
      ageYears: 3,
      mileageKm: 60_000,
      newPriceMAD: 200_000,
      observedMAD: 150_000,
    });

    const { coefficients, report } = calibrateDepreciation(samples, C, {
      minSamples: 30,
      version: 'cal-test',
    });
    const b = report.find((r) => r.segment === 'B')!;
    expect(b).toMatchObject({ applied: true, firstYearDrop: 0.06, annualRate: 0.05 });
    expect(b.mapeAfter).toBeLessThan(0.01);
    expect(b.mapeBefore).toBeGreaterThan(b.mapeAfter);
    expect(coefficients.depreciation.B.annualRate).toBe(0.05);
    expect(report.find((r) => r.segment === 'SUV')?.applied).toBe(false);
    expect(coefficients.depreciation.SUV).toEqual(C.depreciation.SUV);
    expect(coefficients.version).toBe('cal-test');
  });
});

describe('toTransactionLevel', () => {
  it('brings each price type to private-sale level with the coefficients', () => {
    const p = (o: Partial<Comp>) =>
      toTransactionLevel({ kind: 'listing', priceMAD: 100_000, ...o }, 'B', C);
    expect(p({})).toBeCloseTo(92_000, 6); // asking − 8 %
    expect(p({ priceType: 'dealer_sale' })).toBeCloseTo(100_000 / 1.08, 6); // − retail margin
    expect(p({ priceType: 'trade_in' })).toBeCloseTo(100_000 / (1 - 0.14), 6); // + dealer margin B
    expect(p({ kind: 'transaction', priceType: 'trade_in' })).toBe(100_000);
  });

  it('values a car from dealer trade-ins the same as from equivalent private sales', () => {
    const tradeIns = Array.from({ length: 20 }, () =>
      comp({ kind: 'listing', priceType: 'trade_in', priceMAD: Math.round(90_000 * 0.86) }),
    );
    expect(valuate(neutral, ctx(tradeIns)).privateSale.fair).toBe(90_000);
  });
});
