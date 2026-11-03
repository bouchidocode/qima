import { createDb } from '@qima/db';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ensureCoefficients, importCatalog } from './import';
import { checkSeed } from './seed';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set (see .env.example).');
  process.exit(1);
}

const seedDir = fileURLToPath(new URL('../../data/seed/', import.meta.url));
const read = (name: string) => readFileSync(seedDir + name, 'utf8');
const report = checkSeed(read('catalog_versions.csv'), read('new_prices.csv'));
if (report.errors.length > 0) {
  console.error('Seed CSVs are invalid, run `pnpm seed:check`.');
  process.exit(1);
}

const { db, close } = createDb(url, { max: 1 });
try {
  const result = await db.transaction(async (tx) => ({
    catalog: await importCatalog(tx, report.versions, report.prices),
    coefficients: await ensureCoefficients(tx),
  }));
  console.log(
    `Imported ${result.catalog.versions} versions and ${result.catalog.prices} new prices.`,
  );
  console.log(
    `Active coefficients: ${result.coefficients.version}` +
      (result.coefficients.upgradedFrom
        ? ` (upgraded from ${result.coefficients.upgradedFrom}, values kept)`
        : result.coefficients.created
          ? ' (created from engine defaults)'
          : ''),
  );
} finally {
  await close();
}
