import { loadSeedFiles } from './seed-files';
import { matchRate } from './version-key';

// Usage: pnpm version-key   (no database needed)
const { seed, reference } = loadSeedFiles();
const pct = (x: number) => `${(x * 100).toFixed(1)} %`;

console.log('Card key = make | model | energy | CV fiscaux | first-registration year');
console.log(
  `Catalog versions with a fiscal hp: ${seed.versions.filter((v) => v.cv_fiscaux !== undefined).length}/${seed.versions.length}`,
);
const verbose = process.argv.includes('--verbose');
for (const [label, withCv, withGearbox] of [
  ['card without CV', false, false],
  ['card with CV (catalog CV where known)', true, false],
  ['card with CV + gearbox from the form', true, true],
] as const) {
  const r = matchRate(seed.versions, seed.prices, withCv, withGearbox);
  console.log(
    `\n${label}: ${pct(r.matchRate)} of ${r.rows} (version, year) rows resolve to their own version alone`,
  );
  const families = new Set(r.ambiguous.map((a) => a.candidates.join(' | ')));
  console.log(
    `  ${r.ambiguous.length} ambiguous keys, ${families.size} distinct candidate sets${verbose ? ':' : ' (--verbose to list)'}`,
  );
  if (verbose) for (const f of families) console.log(`    ${f}`);
}
const withEnergy = reference.models.length;
console.log(
  `\nModel level: ${withEnergy}/${reference.models.length} reference models can be keyed by make|model|energy|year (no version, no price).`,
);
