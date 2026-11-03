import { listMarketSamples } from '@qima/db';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launchReady, runBacktest } from './backtest-core';
import { loadActiveCoefficients, loadVehicles, openDb, pct } from './cli';
import { moroccoDate } from './dates';

// Usage: pnpm backtest   (leave-one-out on all normalized listings + reported transactions)
const { db, close } = openDb();
try {
  const c = await loadActiveCoefficients(db);
  const samples = await listMarketSamples(db);
  if (samples.length === 0) {
    console.log('No market data yet (listings or reported transactions): nothing to backtest.');
    process.exit(0);
  }
  const report = runBacktest(samples, await loadVehicles(db, samples), c);

  console.log(`Coefficients ${c.version} · ${report.valued}/${report.samples} samples valued`);
  if (Object.keys(report.skipped).length) console.log('Skipped:', report.skipped);
  console.log(
    `\nMAPE overall          rules ${pct(report.overall.rules)}   v2 ${pct(report.overall.v2)}`,
  );
  console.log(
    `MAPE transactions (${report.transactionsOnly.n}) rules ${pct(report.transactionsOnly.rules)}   v2 ${pct(report.transactionsOnly.v2)}`,
  );
  console.log('\nModel                      n    rules       v2');
  for (const g of report.byModel) {
    console.log(`${g.group.padEnd(24)} ${String(g.n).padStart(4)}  ${pct(g.rules)}  ${pct(g.v2)}`);
  }
  const ready = launchReady(report);
  console.log(
    ready.ready
      ? '\nLaunch bar met: top 30 models under 12 % MAPE.'
      : `\nLaunch bar NOT met (top 30 models < 12 % MAPE). Failing or missing: ${ready.failing.length ? ready.failing.join(', ') : 'fewer than 30 models with data'}`,
  );

  const dir = fileURLToPath(new URL('../../reports/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  const file = `${dir}backtest-${moroccoDate()}.json`;
  writeFileSync(file, JSON.stringify({ coefficients: c.version, ...report }, null, 2));
  console.log(`Report: ${file}`);
} finally {
  await close();
}
