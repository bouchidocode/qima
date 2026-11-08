import type { MarketSample } from '@qima/db';
import { DEFAULT_COEFFICIENTS as C } from '@qima/engine';
import type { VehicleContext } from '@qima/shared';
import { describe, expect, it } from 'vitest';
import {
  ACCEPTANCE,
  compareBenchmark,
  coverageWithinTolerance,
  evaluateAcceptance,
  type BenchmarkRow,
} from './acceptance';
import {
  runBacktest,
  vehicleKey,
  type BacktestPointV2,
  type BacktestReport,
} from './backtest-core';

const vehicle: VehicleContext = {
  segment: 'B',
  brandTier: 'budget',
  newPriceMAD: 120_000,
  newPriceIsEstimated: false,
};
const vehicles = new Map([[vehicleKey('v1', 2019), vehicle]]);

let n = 0;
const sample = (p: Partial<MarketSample> = {}): MarketSample => ({
  kind: 'transaction',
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
  priceType: null,
  city: null,
  origin: null,
  observedOn: '2026-10-01',
  ...p,
});

/** A report whose transactions all have the given error and range hit rate. */
function reportWith(
  count: number,
  ape: number,
  inRangeShare: number,
  segment = 'B',
): BacktestReport {
  const points: BacktestPointV2[] = Array.from({ length: count }, (_, i) => {
    const inRange = i < Math.round(count * inRangeShare);
    return {
      group: 'dacia/logan',
      segment,
      kind: 'transaction',
      observedOn: '2026-10-01',
      actual: 100,
      rules: 100 * (1 + ape / 100),
      v2: 100 * (1 + ape / 100),
      baseline: 100 * (1 + ape / 100),
      low: inRange ? 90 : 101,
      high: inRange ? 110 : 120,
      compsUsed: 0,
    };
  });
  return {
    samples: count,
    valued: count,
    skipped: {},
    overall: { rules: ape, v2: ape, baseline: ape },
    transactionsOnly: { n: count, rules: ape, v2: ape, baseline: ape, inRange: inRangeShare },
    bySegment: [{ segment, n: count, rules: ape, v2: ape, baseline: ape, inRange: inRangeShare }],
    byModel: [],
    cutoff: null,
    points,
  };
}

describe('evaluateAcceptance', () => {
  it('gives no verdict below the minimum number of real transactions', () => {
    expect(evaluateAcceptance(reportWith(50, 5, 0.8)).verdict).toBe('INSUFFICIENT_DATA');
  });

  it('passes an accurate, calibrated engine and fails an overconfident one', () => {
    expect(evaluateAcceptance(reportWith(300, 8, 0.8)).verdict).toBe('PASS');
    const narrow = evaluateAcceptance(reportWith(300, 8, 0.6));
    expect(narrow.verdict).toBe('FAIL');
    expect(narrow.checks.find((c) => c.name.startsWith('range'))?.detail).toMatch(/too narrow/);
    expect(evaluateAcceptance(reportWith(300, 15, 0.8)).verdict).toBe('FAIL');
  });
});

describe('runBacktest out-of-time', () => {
  it('tests only samples on/after the cutoff, with comps strictly before it', () => {
    const train = Array.from({ length: 20 }, () => sample({ observedOn: '2026-05-01' }));
    const test = [sample({ observedOn: '2026-09-01' }), sample({ observedOn: '2026-09-02' })];
    const r = runBacktest([...train, ...test], vehicles, C, { cutoff: '2026-08-01' });
    expect(r.valued).toBe(2);
    expect(r.points.every((p) => p.compsUsed === 20)).toBe(true); // the other test sample is excluded
    expect(r.cutoff).toBe('2026-08-01');
    expect(r.bySegment.map((s) => s.segment)).toEqual(['B']);
    expect(r.transactionsOnly.inRange).toBe(1);
  });
});

describe('coverageWithinTolerance', () => {
  it('counts only registered cars of priced models whose segment passed', () => {
    const registry = [
      { make_slug: 'dacia', model_slug: 'logan', count: 600 },
      { make_slug: 'renault', model_slug: 'kardian', count: 400 },
    ];
    const priced = new Map([['dacia/logan', ['B']]]);
    expect(coverageWithinTolerance(registry, priced, reportWith(300, 8, 0.8))).toEqual({
      covered: 600,
      total: 1000,
      share: 0.6,
    });
    // Without enough measured transactions, nothing is "within tolerance".
    expect(coverageWithinTolerance(registry, priced, reportWith(10, 8, 0.8)).share).toBe(0);
    expect(ACCEPTANCE.tolerancePct).toBe(12);
  });
});

describe('compareBenchmark', () => {
  it('reports MAPE and signed bias against an independent value', () => {
    const comps = Array.from({ length: 20 }, () =>
      sample({ priceMad: 90_000, observedOn: '2026-06-01' }),
    );
    const bench: BenchmarkRow = {
      source: 'insurer-x',
      kind: 'insurer_total_loss',
      versionId: 'v1',
      generationId: 'g1',
      makeSlug: 'dacia',
      modelSlug: 'logan',
      fuel: 'diesel',
      gearbox: 'manual',
      year: 2019,
      km: 120_000,
      priceMad: 100_000,
      observedOn: '2026-07-01',
    };
    const [r] = compareBenchmark([bench], comps, vehicles, C);
    expect(r).toMatchObject({ source: 'insurer-x', n: 1, skipped: 0 });
    expect(r!.biasPct).toBeCloseTo(-10, 0); // Qima ≈ 90 000 vs benchmark 100 000
    expect(r!.mape).toBeCloseTo(10, 0);
  });
});
