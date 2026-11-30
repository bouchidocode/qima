import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkReference } from './reference';
import { checkSeed } from './seed';

const dataDir = fileURLToPath(new URL('../../data/', import.meta.url));
const read = (path: string) => readFileSync(dataDir + path, 'utf8');

/**
 * Priced catalog folder: `data/seed-local/` when it exists (your own, unpublished prices,
 * gitignored), otherwise the public sample in `data/seed/`.
 */
export const seedDir = existsSync(dataDir + 'seed-local/catalog_versions.csv') ? 'seed-local' : 'seed';

/** Reads and validates the priced catalog (see `seedDir`) and data/reference (all models). */
export function loadSeedFiles() {
  const seed = checkSeed(
    read(`${seedDir}/catalog_versions.csv`),
    read(`${seedDir}/new_prices.csv`),
  );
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
