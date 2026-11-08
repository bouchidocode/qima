import type { MarketSample } from '@qima/db';
import {
  ageInYears,
  mape,
  mapeBy,
  toTransactionLevel,
  valuate,
  type CalibrationSample,
  type CoefficientSet,
} from '@qima/engine';
import type { Comp, Segment, ValuationInput, VehicleContext } from '@qima/shared';
import { remarkAutoValue } from './baselines';

export const vehicleKey = (versionId: string, year: number) => `${versionId}|${year}`;

/**
 * Listings and transactions carry no condition data: value them as a neutral car
 * (every condition/market multiplier = 1) so the backtest measures age, km and comps.
 */
export function neutralInput(s: MarketSample): ValuationInput {
  return {
    make: s.makeSlug,
    model: s.modelSlug,
    versionId: s.versionId,
    yearOfRegistration: s.year,
    fuel: s.fuel,
    gearbox: s.gearbox,
    mileageKm: s.km,
    origin: 'maroc',
    numberOfOwners: 2,
    city: 'autre',
    serviceBook: false,
    bodyCondition: 'good',
    mechanicalCondition: 'good',
    accident: 'none',
    tyres: 'good',
    options: [],
    colour: 'white',
  };
}

/** Observed price at private-sale transaction level (same conversion as comps). */
export function actualPrice(s: MarketSample, segment: Segment, c: CoefficientSet): number {
  return toTransactionLevel(
    { kind: s.kind, priceType: s.priceType ?? undefined, priceMAD: s.priceMad },
    segment,
    c,
  );
}

export interface BacktestPointV2 {
  group: string;
  segment: string;
  kind: MarketSample['kind'];
  observedOn: string;
  actual: number;
  rules: number;
  v2: number;
  /** "Remark Auto" rule of thumb (baselines.ts): the bar Qima must beat. */
  baseline: number;
  /** v2 private-sale range: the band whose calibration the acceptance test checks. */
  low: number;
  high: number;
  compsUsed: number;
}

export interface SliceStats {
  n: number;
  rules: number;
  v2: number;
  baseline: number;
  /** Share of actual prices inside [low, high] of the v2 range. */
  inRange: number;
}

export interface BacktestReport {
  samples: number;
  valued: number;
  skipped: Record<string, number>;
  overall: { rules: number; v2: number; baseline: number };
  /** Same, transactions only (real prices): the number that matters most. */
  transactionsOnly: SliceStats;
  /** Transactions only, per pricing segment (A, B, C, D, SUV, LCV). */
  bySegment: ({ segment: string } & SliceStats)[];
  byModel: { group: string; n: number; rules: number; v2: number }[];
  /** Out-of-time cutoff used (comps before it, test samples on/after it), if any. */
  cutoff: string | null;
  points: BacktestPointV2[];
}

function stats(points: BacktestPointV2[]): SliceStats {
  return {
    n: points.length,
    rules: mape(points.map((p) => ({ actual: p.actual, predicted: p.rules }))),
    v2: mape(points.map((p) => ({ actual: p.actual, predicted: p.v2 }))),
    baseline: mape(points.map((p) => ({ actual: p.actual, predicted: p.baseline }))),
    inRange: points.length
      ? points.filter((p) => p.actual >= p.low && p.actual <= p.high).length / points.length
      : NaN,
  };
}

/**
 * Leave-one-out backtest: each sample is valued with rules only and with v2 comps built
 * from all *other* samples observed before it (the engine drops future comps).
 * With `cutoff` (YYYY-MM-DD) it is strictly out-of-time: only samples observed on or after
 * the cutoff are tested, and only samples observed before it may serve as comps.
 */
export function runBacktest(
  samples: MarketSample[],
  vehicles: Map<string, VehicleContext | null>,
  c: CoefficientSet,
  options: { cutoff?: string } = {},
): BacktestReport {
  const cutoff = options.cutoff ?? null;
  const family = (s: MarketSample) => `${s.generationId}|${s.fuel}|${s.gearbox}`;
  const byFamily = new Map<string, MarketSample[]>();
  for (const s of samples) byFamily.set(family(s), [...(byFamily.get(family(s)) ?? []), s]);

  const skipped: Record<string, number> = {};
  const skip = (reason: string) => (skipped[reason] = (skipped[reason] ?? 0) + 1);
  const points: BacktestPointV2[] = [];

  for (const s of samples) {
    if (cutoff && s.observedOn < cutoff) continue; // training period: comps only
    const vehicle = vehicles.get(vehicleKey(s.versionId, s.year));
    if (!vehicle) {
      skip('no-new-price');
      continue;
    }
    if (s.year > Number(s.observedOn.slice(0, 4))) {
      skip('registered-after-observation');
      continue;
    }
    const comps: Comp[] = (byFamily.get(family(s)) ?? [])
      .filter((o) => o.id !== s.id && (!cutoff || o.observedOn < cutoff))
      .map((o) => ({
        kind: o.kind,
        priceType: o.priceType ?? undefined,
        sameVersion: o.versionId === s.versionId,
        yearOfRegistration: o.year,
        mileageKm: o.km,
        priceMAD: o.priceMad,
        observedOn: o.observedOn,
      }));
    const input = neutralInput(s);
    const ctx = { vehicle, coefficients: c, valuationDate: s.observedOn };
    const v2 = valuate(input, { ...ctx, comps });
    points.push({
      group: `${s.makeSlug}/${s.modelSlug}`,
      segment: vehicle.segment,
      kind: s.kind,
      observedOn: s.observedOn,
      actual: actualPrice(s, vehicle.segment, c),
      rules: valuate(input, ctx).privateSale.fair,
      v2: v2.privateSale.fair,
      baseline: remarkAutoValue(vehicle.newPriceMAD, s.year, s.observedOn, s.km),
      low: v2.privateSale.low,
      high: v2.privateSale.high,
      compsUsed: v2.compsUsed,
    });
  }

  const as = (key: 'rules' | 'v2' | 'baseline') =>
    points.map((p) => ({ group: p.group, actual: p.actual, predicted: p[key] }));
  const rulesBy = mapeBy(as('rules'));
  const v2By = new Map(mapeBy(as('v2')).map((g) => [g.group, g.mape]));
  const tx = points.filter((p) => p.kind === 'transaction');

  return {
    samples: samples.length,
    valued: points.length,
    skipped,
    overall: { rules: mape(as('rules')), v2: mape(as('v2')), baseline: mape(as('baseline')) },
    transactionsOnly: stats(tx),
    bySegment: [...new Set(tx.map((p) => p.segment))]
      .sort()
      .map((segment) => ({ segment, ...stats(tx.filter((p) => p.segment === segment)) })),
    byModel: rulesBy.map((g) => ({
      group: g.group,
      n: g.n,
      rules: g.mape,
      v2: v2By.get(g.group)!,
    })),
    cutoff,
    points,
  };
}

/** Market samples as calibration input (transaction-level prices, neutral condition). */
export function toCalibrationSamples(
  samples: MarketSample[],
  vehicles: Map<string, VehicleContext | null>,
  c: CoefficientSet,
): CalibrationSample[] {
  const out: CalibrationSample[] = [];
  for (const s of samples) {
    const vehicle = vehicles.get(vehicleKey(s.versionId, s.year));
    if (!vehicle || s.year > Number(s.observedOn.slice(0, 4))) continue;
    out.push({
      segment: vehicle.segment,
      brandTier: vehicle.brandTier,
      fuel: s.fuel,
      ageYears: ageInYears(s.year, s.observedOn),
      mileageKm: s.km,
      newPriceMAD: vehicle.newPriceMAD,
      observedMAD: actualPrice(s, vehicle.segment, c),
    });
  }
  return out;
}

/** "Launch-ready" bar from SPEC §5: the top 30 models (by samples) all under 12 % MAPE. */
export function launchReady(report: BacktestReport): { ready: boolean; failing: string[] } {
  const top = [...report.byModel].sort((a, b) => b.n - a.n).slice(0, 30);
  const failing = top.filter((g) => !(g.v2 < 12)).map((g) => g.group);
  return { ready: top.length >= 30 && failing.length === 0, failing };
}
