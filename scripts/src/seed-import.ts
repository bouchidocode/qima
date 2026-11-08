import { createDb } from '@qima/db';
import { moroccoDate } from './dates';
import { ensureCoefficients, importCatalog, importReference } from './import';
import { loadSeedFiles } from './seed-files';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set (see .env.example).');
  process.exit(1);
}

const { seed, reference, errors } = loadSeedFiles();
if (errors.length > 0) {
  console.error('Seed or reference CSVs are invalid, run `pnpm seed:check`.');
  process.exit(1);
}

const { db, close } = createDb(url, { max: 1 });
try {
  const result = await db.transaction(async (tx) => ({
    // Reference first: the priced seed then wins on shared fields.
    reference: await importReference(
      tx,
      reference,
      seed.versions,
      Number(moroccoDate().slice(0, 4)),
    ),
    catalog: await importCatalog(tx, seed.versions, seed.prices),
    coefficients: await ensureCoefficients(tx),
  }));
  console.log(
    `Reference: ${result.reference.makes} makes, ${result.reference.models} models, ${result.reference.generations} new generations.`,
  );
  console.log(
    `Priced catalog: ${result.catalog.versions} versions and ${result.catalog.prices} new prices.`,
  );
  console.log(
    `Active coefficients: ${result.coefficients.version}` +
      (result.coefficients.upgradedFrom
        ? ` (upgraded from ${result.coefficients.upgradedFrom}; see the coefficients table note)`
        : result.coefficients.created
          ? ' (created from engine defaults)'
          : ''),
  );
} finally {
  await close();
}
