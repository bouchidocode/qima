import { describe, expect, it } from 'vitest';
import {
  crossValidate,
  fitHedonic,
  parseDisplacement,
  parsePowerHp,
  type HedonicRow,
} from './hedonic';
import { buildHedonicRows, sizeClassByModel } from './hedonic-data';
import { loadSeedFiles } from './seed-files';

describe('feature parsing', () => {
  it('reads power and displacement from version and engine names', () => {
    expect(parsePowerHp('1.5 dCi 85')).toBe(85);
    expect(parsePowerHp('Stepway 1.5 dCi 102')).toBe(102);
    expect(parsePowerHp('2.0 TDI 143/150 DSG')).toBe(143);
    expect(parsePowerHp('1.6 TDI')).toBeNull();
    expect(parsePowerHp('DM-i (entrée de gamme)')).toBeNull();
    expect(parseDisplacement('1.7/1.6 CRDi')).toBe(1.7);
    expect(parseDisplacement('1,5 dCi')).toBe(1.5);
    expect(parseDisplacement('PHEV')).toBeNull();
  });
});

// Synthetic market where log(price) is exactly linear in the features.
function synthetic(): HedonicRow[] {
  const rows: HedonicRow[] = [];
  const tiers = { budget: 0, mainstream: 0.25, premium: 0.7 } as const;
  const sizes = { A: -0.3, B: 0, C: 0.3 } as const;
  let i = 0;
  for (const [tier, t] of Object.entries(tiers)) {
    for (const [size, s] of Object.entries(sizes)) {
      for (const power of [80, 110, 150]) {
        for (const year of [2020, 2023, 2026]) {
          const logPrice = 11.5 + t + s + 0.6 * Math.log(power / 100) + 0.03 * (year - 2023);
          rows.push({
            group: `m${i++ % 9}`,
            versionKey: `v${i}`,
            brandTier: tier,
            sizeClass: size,
            body: 'hatchback',
            fuel: 'petrol',
            gearbox: 'manual',
            powerHp: power,
            displacementL: 1.5,
            year,
            priceMAD: Math.exp(logPrice),
          });
        }
      }
    }
  }
  return rows;
}

describe('fitHedonic', () => {
  it('recovers a log-linear market almost exactly', () => {
    const rows = synthetic();
    const model = fitHedonic(rows, 1e-6);
    const r = rows[10]!;
    expect(model.predict(r) / r.priceMAD).toBeCloseTo(1, 4);
    const premium = model.coefficients.find((c) => c.name === 'brandTier=premium')!;
    expect(premium.beta).toBeCloseTo(0.7, 3);
  });

  it('cross-validates by group, never training on the held-out model', () => {
    const cv = crossValidate(synthetic(), 1e-6);
    expect(cv.mape).toBeLessThan(0.1);
    expect(new Set(cv.predictions.map((p) => p.group)).size).toBe(9);
  });
});

describe('real seed data', () => {
  it('builds one row per price with a size class for every priced model', () => {
    const { seed, reference } = loadSeedFiles();
    const { rows, skipped } = buildHedonicRows(
      seed.versions,
      seed.prices,
      sizeClassByModel(reference.models),
    );
    expect(skipped).toEqual([]);
    expect(rows).toHaveLength(seed.prices.filter((p) => p.price_mad !== undefined).length);
    expect(rows.find((r) => r.group === 'byd/seal-u')?.sizeClass).toBe('C');
  });
});
