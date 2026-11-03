import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkSeed } from './seed';

const seedDir = fileURLToPath(new URL('../../data/seed/', import.meta.url));
const read = (name: string) => readFileSync(seedDir + name, 'utf8');

const report = checkSeed(read('catalog_versions.csv'), read('new_prices.csv'));
const toVerify = report.versions.filter((v) => v.status === 'to_verify').length;
const models = new Set(report.versions.map((v) => `${v.make_slug}/${v.model_slug}`));

console.log(
  `${report.versions.length} versions across ${models.size} models (${toVerify} to verify)`,
);
console.log(`${report.prices.length} price rows, ${report.missingPrices} still empty`);

if (report.errors.length > 0) {
  console.error(`\n${report.errors.length} error(s):`);
  for (const e of report.errors) console.error(`  ${e}`);
  process.exit(1);
}
console.log('Seed CSVs are valid.');
