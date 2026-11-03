import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkReference } from './reference';
import { checkSeed } from './seed';

const dataDir = fileURLToPath(new URL('../../data/', import.meta.url));
const read = (path: string) => readFileSync(dataDir + path, 'utf8');

/** Reads and validates data/seed (priced catalog) and data/reference (all models). */
export function loadSeedFiles() {
  const seed = checkSeed(read('seed/catalog_versions.csv'), read('seed/new_prices.csv'));
  const reference = checkReference(
    {
      makes: read('reference/makes.csv'),
      models: read('reference/models.csv'),
      generations: read('reference/generations.csv'),
    },
    seed.versions,
  );
  return { seed, reference, errors: [...seed.errors, ...reference.errors] };
}
