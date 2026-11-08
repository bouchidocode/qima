import type { MarketSample } from '@qima/db';
import { DEFAULT_COEFFICIENTS as C } from '@qima/engine';
import type { VehicleContext } from '@qima/shared';
import { describe, expect, it } from 'vitest';
import { remarkAutoValue } from './baselines';
import {
  actualPrice,
  launchReady,
  neutralInput,
  runBacktest,
  toCalibrationSamples,
  vehicleKey,
} from './backtest-core';

const vehicle: VehicleContext = {
  segment: 'B',
  brandTier: 'budget',
  newPriceMAD: 120_000, // synthetic
  newPriceIsEstimated: false,
};

let n = 0;
const sample = (patch: Partial<MarketSample> = {}): MarketSample => ({
  kind: 'listing',
  id: `s${n++}`,
  versionId: 'v1',
  generationId: 'g1',
  makeSlug: 'dacia',
  modelSlug: 'logan',
  fuel: 'diesel',
  gearbox: 'manual',
  year: 2019,
  km: 120_000,
  priceMad: 80_000,
  priceType: 'asking',
  city: null,
  origin: null,
  observedOn: '2026-10-01',
  ...patch,
});

describe('backtest core', () => {
  it('values listings as neutral cars and discounts asking prices', () => {
    const s = sample();
    expect(neutralInput(s)).toMatchObject({
      make: 'dacia',
      model: 'logan',
      mileageKm: 120_000,
      city: 'autre',
    });
    expect(actualPrice(s, 'B', C)).toBeCloseTo(80_000 * 0.92, 6);
    expect(actualPrice(sample({ priceType: 'trade_in' }), 'B', C)).toBeCloseTo(80_000 / 0.86, 6);
    expect(actualPrice(sample({ kind: 'transaction', priceType: null }), 'B', C)).toBe(80_000);
  });

  it('runs leave-one-out: v2 converges on a consistent market, rules do not', () => {
    // 21 identical listings: each one's comps are the 20 others → v2 hits the price exactly.
    const samples = Array.from({ length: 21 }, () => sample());
    const vehicles = new Map([[vehicleKey('v1', 2019), vehicle]]);
    const report = runBacktest(samples, vehicles, C);
    expect(report.valued).toBe(21);
    expect(report.points.every((p) => p.compsUsed === 20)).toBe(true);
    expect(report.overall.v2).toBeLessThan(0.01);
    expect(report.overall.rules).toBeGreaterThan(report.overall.v2);
    // The Remark Auto baseline is scored on the same points, from the same new price.
    expect(report.points[0]!.baseline).toBe(
      remarkAutoValue(vehicle.newPriceMAD, 2019, report.points[0]!.observedOn, 120_000),
    );
    expect(report.overall.baseline).toBeGreaterThan(report.overall.v2);
    expect(report.byModel).toEqual([
      { group: 'dacia/logan', n: 21, rules: report.overall.rules, v2: report.overall.v2 },
    ]);
  });

  it('never uses comps observed after the sample, nor other families', () => {
    const samples = [
      sample({ observedOn: '2026-01-01' }),
      sample({ observedOn: '2026-06-01' }), // later than the first
      sample({ generationId: 'other' }), // other generation
    ];
    const vehicles = new Map([[vehicleKey('v1', 2019), vehicle]]);
    const first = runBacktest(samples, vehicles, C).points[0]!;
    expect(first.compsUsed).toBe(0);
  });

  it('skips samples without a new price and reports why', () => {
    const report = runBacktest([sample({ versionId: 'unknown' })], new Map(), C);
    expect(report).toMatchObject({ valued: 0, skipped: { 'no-new-price': 1 } });
    expect(Number.isNaN(report.overall.rules)).toBe(true);
  });

  it('builds calibration samples with age at observation', () => {
    const vehicles = new Map([[vehicleKey('v1', 2019), vehicle]]);
    const [c] = toCalibrationSamples([sample({ observedOn: '2026-07-01' })], vehicles, C);
    expect(c).toMatchObject({ segment: 'B', newPriceMAD: 120_000, mileageKm: 120_000 });
    expect(c!.ageYears).toBeCloseTo(2026 + 6 / 12 - 2019.5, 9);
  });

  it('only declares launch-ready with 30 models under 12 %', () => {
    const report = runBacktest([], new Map(), C);
    expect(launchReady(report)).toEqual({ ready: false, failing: [] });
  });
});
