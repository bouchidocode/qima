import { generations, listMarketSamples, makes, models, sql, versions } from '@qima/db';
import { parse } from 'csv-parse/sync';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  ACCEPTANCE,
  compareBenchmark,
  coverageWithinTolerance,
  evaluateAcceptance,
  type BenchmarkRow,
  type RegistryRow,
} from './acceptance';
import { launchReady, runBacktest } from './backtest-core';
import { arg, loadActiveCoefficients, loadVehicles, openDb, pct } from './cli';
import { moroccoDate } from './dates';
import { loadSeedFiles } from './seed-files';

// Usage: pnpm backtest [--cutoff YYYY-MM-DD]
//   Leave-one-out on normalized listings + reported transactions (comps observed before
//   each sample). With --cutoff: strictly out-of-time (comps before, tests on/after).
//   Then the acceptance test (docs/research/coverage-findings.md §5).
const dataDir = fileURLToPath(new URL('../../data/', import.meta.url));
const csv = (path: string) =>
  parse(readFileSync(path, 'utf8'), {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  }) as Record<string, string>[];
const cutoff = arg('cutoff');

const { db, close } = openDb();
try {
  const c = await loadActiveCoefficients(db);
  const samples = await listMarketSamples(db);
  const vehicles = await loadVehicles(db, samples);
  const report = runBacktest(samples, vehicles, c, { cutoff });

  console.log(
    `Coefficients ${c.version} · ${report.valued}/${report.samples} samples valued${cutoff ? ` · out-of-time from ${cutoff}` : ''}`,
  );
  if (Object.keys(report.skipped).length) console.log('Skipped:', report.skipped);
  const tx = report.transactionsOnly;
  console.log(
    `MAPE all samples      rules ${pct(report.overall.rules)}   v2 ${pct(report.overall.v2)}   Remark Auto baseline ${pct(report.overall.baseline)}`,
  );
  console.log(
    `MAPE transactions (${tx.n})  rules ${pct(tx.rules)}   v2 ${pct(tx.v2)}   Remark Auto baseline ${pct(tx.baseline)}   in range ${Number.isNaN(tx.inRange) ? '—' : `${(tx.inRange * 100).toFixed(1)} %`}`,
  );
  if (tx.n > 0) {
    console.log(
      tx.v2 < tx.baseline
        ? `  Qima beats the Remark Auto rule of thumb by ${(tx.baseline - tx.v2).toFixed(1)} points.`
        : `  ⚠ Qima does NOT beat the Remark Auto rule of thumb (${pct(tx.v2)} vs ${pct(tx.baseline)}).`,
    );
  }
  if (report.byModel.length) {
    console.log('\nModel                      n    rules       v2');
    for (const g of report.byModel) {
      console.log(
        `${g.group.padEnd(24)} ${String(g.n).padStart(4)}  ${pct(g.rules)}  ${pct(g.v2)}`,
      );
    }
  }

  // ── Acceptance test ──
  const acceptance = evaluateAcceptance(report);
  console.log(`\nAcceptance test: ${acceptance.verdict}`);
  for (const ch of acceptance.checks) console.log(`  [${ch.verdict}] ${ch.name}: ${ch.detail}`);
  const ready = launchReady(report);
  console.log(`  SPEC launch bar (top 30 models < 12 % MAPE): ${ready.ready ? 'met' : 'not met'}`);

  // ── Coverage: % of registered cars valuable within ±12 % ──
  const { seed } = loadSeedFiles();
  const pricedSegments = new Map<string, string[]>();
  for (const v of seed.versions) {
    const key = `${v.make_slug}/${v.model_slug}`;
    pricedSegments.set(key, [...new Set([...(pricedSegments.get(key) ?? []), v.segment])]);
  }
  const registryFile = `${dataDir}market/registry.csv`;
  let coverage: ReturnType<typeof coverageWithinTolerance> | null = null;
  if (existsSync(registryFile)) {
    const registry = csv(registryFile).map((r): RegistryRow => ({
      make_slug: r.make_slug!,
      model_slug: r.model_slug!,
      count: Number(r.count),
    }));
    coverage = coverageWithinTolerance(registry, pricedSegments, report);
    console.log(
      `\nCoverage: ${(coverage.share * 100).toFixed(1)} % of registered cars valuable within ±${ACCEPTANCE.tolerancePct} % (${coverage.covered}/${coverage.total}, data/market/registry.csv)`,
    );
  } else {
    console.log(
      `\nCoverage: unavailable — no data/market/registry.csv (registered cars by make/model; see docs/research/coverage-findings.md).`,
    );
  }

  // ── Independent benchmarks ──
  const benchDir = `${dataDir}benchmarks/`;
  const benchFiles = existsSync(benchDir)
    ? readdirSync(benchDir).filter((f) => f.endsWith('.csv'))
    : [];
  const benchmarks: ReturnType<typeof compareBenchmark> = [];
  if (benchFiles.length) {
    const raw = benchFiles.flatMap((f) => csv(benchDir + f));
    const keys = [...new Set(raw.map((r) => r.version_key!))];
    const vrows = keys.length
      ? await db
          .select({
            key: versions.key,
            versionId: versions.id,
            generationId: versions.generationId,
            fuel: versions.fuel,
            gearbox: versions.gearbox,
            modelSlug: models.slug,
            makeSlug: makes.slug,
          })
          .from(versions)
          .innerJoin(generations, sql`${versions.generationId} = ${generations.id}`)
          .innerJoin(models, sql`${generations.modelId} = ${models.id}`)
          .innerJoin(makes, sql`${models.makeId} = ${makes.id}`)
          .where(sql`${versions.key} in ${keys}`)
      : [];
    const byKey = new Map(vrows.map((v) => [v.key, v]));
    const rows: BenchmarkRow[] = raw.flatMap((r) => {
      const v = byKey.get(r.version_key!);
      return v
        ? [
            {
              ...v,
              source: r.source!,
              kind: r.kind!,
              year: Number(r.year),
              km: Number(r.mileage_km),
              priceMad: Number(r.price_mad),
              observedOn: r.observed_on!,
            },
          ]
        : [];
    });
    for (const [k, v] of await loadVehicles(
      db,
      rows.map((r) => ({
        ...r,
        id: '',
        kind: 'transaction',
        priceType: null,
        city: null,
        origin: null,
      })),
    )) {
      vehicles.set(k, v);
    }
    benchmarks.push(...compareBenchmark(rows, samples, vehicles, c));
    console.log('\nIndependent benchmarks (Qima v2 vs benchmark value):');
    for (const b of benchmarks) {
      console.log(
        `  ${b.source.padEnd(20)} n=${b.n}  MAPE ${pct(b.mape)}  bias ${b.biasPct >= 0 ? '+' : ''}${Number.isNaN(b.biasPct) ? '—' : b.biasPct.toFixed(1)} %  skipped ${b.skipped}`,
      );
    }
  } else {
    console.log(
      '\nIndependent benchmarks: none — add data/benchmarks/*.csv (insurer total-loss values, auction results, Argus Maroc).',
    );
  }

  const dir = fileURLToPath(new URL('../../reports/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  const file = `${dir}backtest-${moroccoDate()}.json`;
  writeFileSync(
    file,
    JSON.stringify(
      {
        coefficients: c.version,
        acceptance,
        coverage,
        benchmarks,
        criteria: ACCEPTANCE,
        ...report,
      },
      null,
      2,
    ),
  );
  console.log(`\nReport: ${file}`);
} finally {
  await close();
}
