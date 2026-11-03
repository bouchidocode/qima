import type { MarketSample } from '@qima/db';
import { valuate, type CoefficientSet } from '@qima/engine';
import type { Comp, VehicleContext } from '@qima/shared';
import { neutralInput, vehicleKey, type BacktestReport } from './backtest-core';

/**
 * Acceptance criteria, fixed BEFORE any real transaction data exists (SPEC §5 quality bar
 * + calibrated ranges). Changing them later must be a deliberate, reviewed decision.
 */
export const ACCEPTANCE = {
  /** Real (transaction-level) prices needed before any verdict. */
  minTransactions: 200,
  /** A segment is judged only with at least this many transactions. */
  minPerSegment: 30,
  /** SPEC §5: MAPE < 12 % (v2, transactions only, overall and per judged segment). */
  maxMape: 12,
  /** The private-sale range must contain ≈ 80 % of real sales (P10–P90 band). */
  rangeCoverage: { target: 0.8, min: 0.75, max: 0.85 },
  /** Coverage metric: a model counts as "valuable" when its segment passes the MAPE bar. */
  tolerancePct: 12,
} as const;

export type Verdict = 'PASS' | 'FAIL' | 'INSUFFICIENT_DATA';

export interface AcceptanceResult {
  verdict: Verdict;
  checks: { name: string; verdict: Verdict; detail: string }[];
}

const fmt = (x: number) => (Number.isNaN(x) ? '—' : `${x.toFixed(1)} %`);

export function evaluateAcceptance(report: BacktestReport): AcceptanceResult {
  const a = ACCEPTANCE;
  const tx = report.transactionsOnly;
  const checks: AcceptanceResult['checks'] = [];

  const enough = tx.n >= a.minTransactions;
  checks.push({
    name: 'real transactions',
    verdict: enough ? 'PASS' : 'INSUFFICIENT_DATA',
    detail: `${tx.n} / ${a.minTransactions} needed`,
  });
  checks.push({
    name: `MAPE (v2, transactions) < ${a.maxMape} %`,
    verdict: !enough ? 'INSUFFICIENT_DATA' : tx.v2 < a.maxMape ? 'PASS' : 'FAIL',
    detail: `${fmt(tx.v2)} (rules only ${fmt(tx.rules)})`,
  });
  const cov = tx.inRange;
  checks.push({
    name: `range contains ≈ ${a.rangeCoverage.target * 100} % of real sales`,
    verdict: !enough
      ? 'INSUFFICIENT_DATA'
      : cov >= a.rangeCoverage.min && cov <= a.rangeCoverage.max
        ? 'PASS'
        : 'FAIL',
    detail: Number.isNaN(cov)
      ? '—'
      : `${(cov * 100).toFixed(1)} % (${cov < a.rangeCoverage.min ? 'too narrow' : cov > a.rangeCoverage.max ? 'too wide' : 'calibrated'})`,
  });
  for (const s of report.bySegment) {
    const judged = s.n >= a.minPerSegment;
    checks.push({
      name: `segment ${s.segment}`,
      verdict: !judged ? 'INSUFFICIENT_DATA' : s.v2 < a.maxMape ? 'PASS' : 'FAIL',
      detail: `n=${s.n}, MAPE ${fmt(s.v2)}, in range ${Number.isNaN(s.inRange) ? '—' : `${(s.inRange * 100).toFixed(0)} %`}`,
    });
  }

  const verdict: Verdict = checks.some((c) => c.verdict === 'FAIL')
    ? 'FAIL'
    : checks.some((c) => c.verdict === 'INSUFFICIENT_DATA')
      ? 'INSUFFICIENT_DATA'
      : 'PASS';
  return { verdict, checks };
}

// ── Coverage: "% of registered cars valuable within ±12 %" ─────────────────

export interface RegistryRow {
  make_slug: string;
  model_slug: string;
  count: number;
}

/**
 * Share of registered cars whose model has priced versions AND whose segment passes the
 * MAPE bar on enough real transactions. Without measured error, nothing counts.
 */
export function coverageWithinTolerance(
  registry: RegistryRow[],
  pricedModelSegments: Map<string, string[]>,
  report: BacktestReport,
): { covered: number; total: number; share: number } {
  const passing = new Set(
    report.bySegment
      .filter((s) => s.n >= ACCEPTANCE.minPerSegment && s.v2 < ACCEPTANCE.tolerancePct)
      .map((s) => s.segment),
  );
  let covered = 0;
  let total = 0;
  for (const r of registry) {
    total += r.count;
    const segments = pricedModelSegments.get(`${r.make_slug}/${r.model_slug}`) ?? [];
    if (segments.length > 0 && segments.every((s) => passing.has(s))) covered += r.count;
  }
  return { covered, total, share: total ? covered / total : 0 };
}

// ── Independent benchmark (insurer total-loss values, auction results, Argus Maroc…) ──

export interface BenchmarkRow {
  source: string;
  kind: string;
  versionId: string;
  generationId: string;
  makeSlug: string;
  modelSlug: string;
  fuel: MarketSample['fuel'];
  gearbox: MarketSample['gearbox'];
  year: number;
  km: number;
  priceMad: number;
  observedOn: string;
}

/**
 * Values each benchmark car with Qima v2 (comps observed before the benchmark date) and
 * reports MAPE and signed bias (+ = Qima above the benchmark), per benchmark source.
 */
export function compareBenchmark(
  rows: BenchmarkRow[],
  samples: MarketSample[],
  vehicles: Map<string, VehicleContext | null>,
  c: CoefficientSet,
): { source: string; n: number; mape: number; biasPct: number; skipped: number }[] {
  const bySource = new Map<string, { ape: number[]; signed: number[]; skipped: number }>();
  for (const b of rows) {
    const acc = bySource.get(b.source) ?? { ape: [], signed: [], skipped: 0 };
    bySource.set(b.source, acc);
    const vehicle = vehicles.get(vehicleKey(b.versionId, b.year));
    if (!vehicle) {
      acc.skipped++;
      continue;
    }
    const comps: Comp[] = samples
      .filter(
        (o) => o.generationId === b.generationId && o.fuel === b.fuel && o.gearbox === b.gearbox,
      )
      .map((o) => ({
        kind: o.kind,
        priceType: o.priceType ?? undefined,
        sameVersion: o.versionId === b.versionId,
        yearOfRegistration: o.year,
        mileageKm: o.km,
        priceMAD: o.priceMad,
        observedOn: o.observedOn,
      }));
    const fair = valuate(
      neutralInput({
        ...b,
        id: '',
        kind: 'transaction',
        priceType: null,
        city: null,
        origin: null,
      }),
      { vehicle, coefficients: c, valuationDate: b.observedOn, comps },
    ).privateSale.fair;
    acc.ape.push((Math.abs(fair - b.priceMad) / b.priceMad) * 100);
    acc.signed.push(((fair - b.priceMad) / b.priceMad) * 100);
  }
  const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);
  return [...bySource].map(([source, a]) => ({
    source,
    n: a.ape.length,
    mape: mean(a.ape),
    biasPct: mean(a.signed),
    skipped: a.skipped,
  }));
}
