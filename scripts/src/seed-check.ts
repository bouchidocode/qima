import { loadSeedFiles, seedDir } from './seed-files';

const { seed, reference, errors } = loadSeedFiles();
const toVerify = seed.versions.filter((v) => v.status === 'to_verify').length;
const priced = new Set(seed.versions.map((v) => `${v.make_slug}/${v.model_slug}`));

console.log(
  `Priced catalog (data/${seedDir}): ${seed.versions.length} versions across ${priced.size} models (${toVerify} to verify)`,
);
console.log(`  ${seed.prices.length} price rows, ${seed.missingPrices} still empty`);
console.log(
  `Reference: ${reference.makes.length} makes, ${reference.models.length} models, ${reference.generations.length} generations`,
);
for (const w of reference.warnings) console.log(`  warning: ${w}`);

if (errors.length > 0) {
  console.error(`\n${errors.length} error(s):`);
  for (const e of errors) console.error(`  ${e}`);
  process.exit(1);
}
console.log('Seed and reference CSVs are valid.');
