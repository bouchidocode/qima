import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { moroccoDate } from './dates';
import { crossValidate, fitHedonic } from './hedonic';
import { buildHedonicRows, sizeClassByModel } from './hedonic-data';
import { loadSeedFiles } from './seed-files';

// Usage: pnpm hedonic   (no database needed: reads data/seed and data/reference)
const LAMBDAS = [0.1, 0.3, 1, 3, 10, 30];

const { seed, reference, errors } = loadSeedFiles();
if (errors.length) {
  console.error('Seed/reference CSVs are invalid, run `pnpm seed:check`.');
  process.exit(1);
}
const { rows, skipped } = buildHedonicRows(
  seed.versions,
  seed.prices,
  sizeClassByModel(reference.models),
);
const groups = new Set(rows.map((r) => r.group));
console.log(
  `${rows.length} prices · ${new Set(rows.map((r) => r.versionKey)).size} versions · ${groups.size} models`,
);
for (const s of skipped) console.log(`  skipped ${s}`);

console.log('\nLeave-one-model-out CV (each model predicted without any of its own prices):');
console.log('  lambda   MAPE   median APE');
const results = LAMBDAS.map((l) => crossValidate(rows, l));
for (const r of results) {
  console.log(
    `  ${String(r.lambda).padStart(6)}  ${r.mape.toFixed(1).padStart(5)} %  ${r.medianApe.toFixed(1).padStart(5)} %`,
  );
}
const best = results.reduce((a, b) => (b.mape < a.mape ? b : a));
console.log(
  `\nBest lambda ${best.lambda} (chosen on the same CV: the error is slightly optimistic).`,
);
console.log('Per model (worst first):');
for (const g of best.perGroup)
  console.log(
    `  ${g.group.padEnd(26)} n=${String(g.n).padStart(3)}  ${g.mape.toFixed(1).padStart(5)} %`,
  );

const model = fitHedonic(rows, best.lambda);
console.log('\nCoefficients on log price (≈ % effect = exp(β) − 1):');
for (const c of model.coefficients) {
  console.log(
    `  ${c.name.padEnd(24)} ${c.beta >= 0 ? '+' : ''}${c.beta.toFixed(3)}  (${((Math.exp(c.beta) - 1) * 100).toFixed(0)} %)`,
  );
}

const dir = fileURLToPath(new URL('../../reports/', import.meta.url));
mkdirSync(dir, { recursive: true });
const file = `${dir}hedonic-${moroccoDate()}.json`;
writeFileSync(
  file,
  JSON.stringify(
    {
      rows: rows.length,
      models: groups.size,
      cv: results.map(({ predictions: _p, ...r }) => r),
      best,
      coefficients: model.coefficients,
    },
    null,
    2,
  ),
);
console.log(`\nReport: ${file}`);
