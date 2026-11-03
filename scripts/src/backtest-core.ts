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
  kind: MarketSample['kind'];
  actual: number;
  rules: number;
  v2: number;
  compsUsed: number;
}

export interface BacktestReport {
  samples: number;
  valued: number;
  skipped: Record<string, number>;
  overall: { rules: number; v2: number };
  /** Same, transactions only (real prices): the number that matters most. */
  transactionsOnly: { n: number; rules: number; v2: number };
  byModel: { group: string; n: number; rules: number; v2: number }[];
  points: BacktestPointV2[];
}

/**
 * Leave-one-out backtest: each sample is valued with rules only and with v2 comps built
 * from all *other* samples observed before it (the engine drops future comps).
 */
export function runBacktest(
  samples: MarketSample[],
  vehicles: Map<string, VehicleContext | null>,
  c: CoefficientSet,
): BacktestReport {
  const family = (s: MarketSample) => `${s.generationId}|${s.fuel}|${s.gearbox}`;
  const byFamily = new Map<string, MarketSample[]>();
  for (const s of samples) byFamily.set(family(s), [...(byFamily.get(family(s)) ?? []), s]);

  const skipped: Record<string, number> = {};
  const skip = (reason: string) => (skipped[reason] = (skipped[reason] ?? 0) + 1);
  const points: BacktestPointV2[] = [];

  for (const s of samples) {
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
      .filter((o) => o.id !== s.id)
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
      kind: s.kind,
      actual: actualPrice(s, vehicle.segment, c),
      rules: valuate(input, ctx).privateSale.fair,
      v2: v2.privateSale.fair,
      compsUsed: v2.compsUsed,
    });
  }

  const as = (key: 'rules' | 'v2') =>
    points.map((p) => ({ group: p.group, actual: p.actual, predicted: p[key] }));
  const rulesBy = mapeBy(as('rules'));
  const v2By = new Map(mapeBy(as('v2')).map((g) => [g.group, g.mape]));
  const tx = points.filter((p) => p.kind === 'transaction');

  return {
    samples: samples.length,
    valued: points.length,
    skipped,
    overall: { rules: mape(as('rules')), v2: mape(as('v2')) },
    transactionsOnly: {
      n: tx.length,
      rules: mape(tx.map((p) => ({ actual: p.actual, predicted: p.rules }))),
      v2: mape(tx.map((p) => ({ actual: p.actual, predicted: p.v2 }))),
    },
    byModel: rulesBy.map((g) => ({
      group: g.group,
      n: g.n,
      rules: g.mape,
      v2: v2By.get(g.group)!,
    })),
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
