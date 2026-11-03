import { parse } from 'csv-parse/sync';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { moroccoDate } from './dates';
import { buildHedonicRows, sizeClassByModel } from './hedonic-data';
import { rankPriorities, type VolumeRow } from './priority';
import { loadSeedFiles } from './seed-files';

// Usage: pnpm priority   (no database needed)
const dataDir = fileURLToPath(new URL('../../data/', import.meta.url));
const volumeFile = 'market/registrations-2026-01-09.csv';
const volumes = (
  parse(readFileSync(dataDir + volumeFile, 'utf8'), { columns: true }) as Record<string, string>[]
).map((r): VolumeRow => ({
  make_slug: r.make_slug!,
  model_slug: r.model_slug!,
  units: Number(r.units),
}));

const { seed, reference } = loadSeedFiles();
const { rows: training } = buildHedonicRows(
  seed.versions,
  seed.prices,
  sizeClassByModel(reference.models),
);
const report = rankPriorities({
  volumes,
  pricedModels: new Set(seed.versions.map((v) => `${v.make_slug}/${v.model_slug}`)),
  makes: reference.makes,
  models: reference.models,
  training,
});

const pct = (x: number) => `${(x * 100).toFixed(1)} %`;
console.log(`Volume proxy: ${volumeFile} (${report.totalUnits} new registrations, top 50 models).`);
console.log('PROXY ONLY: new-car flow, not the registered parc; used-market activity weight = 1.');
console.log(`Covered now by priced models: ${pct(report.coveredNow)} of the proxy.\n`);
console.log(
  ' #  model                      units  cumul.   ask                               hedonic gaps',
);
for (const r of report.rows.slice(0, 20)) {
  console.log(
    `${String(r.rank).padStart(2)}  ${r.model.padEnd(26)} ${String(r.units).padStart(5)}  ${pct(r.cumulativeCoverage).padStart(7)}  ${r.askWho.padEnd(32)}  ${r.hedonicGaps.join(', ') || '—'}`,
  );
}

const dir = fileURLToPath(new URL('../../reports/', import.meta.url));
mkdirSync(dir, { recursive: true });
const file = `${dir}priority-${moroccoDate()}.csv`;
writeFileSync(
  file,
  [
    'rank,model,name,units,cumulative_coverage,ask,hedonic_gaps',
    ...report.rows.map((r) =>
      [
        r.rank,
        r.model,
        `"${r.name}"`,
        r.units,
        r.cumulativeCoverage.toFixed(4),
        `"${r.askWho}"`,
        `"${r.hedonicGaps.join('; ')}"`,
      ].join(','),
    ),
  ].join('\n') + '\n',
);
console.log(`\nFull list: ${file}`);
