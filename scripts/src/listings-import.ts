import { listCatalog, upsertListings, type NewListing } from '@qima/db';
import { PRICE_TYPES, type PriceType } from '@qima/shared';
import { csvSource, isRejected, normalizeListing, type Rejected } from '@qima/sources';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { arg, flag, openDb } from './cli';
import { moroccoDate } from './dates';

const USAGE = `Usage: pnpm listings:import <file.csv> --source <slug>
       [--price-type asking|dealer_sale|trade_in]   default for rows without a price type
       [--seen-on YYYY-MM-DD]                       default for rows without a date
       [--dry-run]                                  check the file, store nothing`;

const file = process.argv[2];
const source = arg('source');
const priceTypeArg = arg('price-type');
if (!file || file.startsWith('--') || !source || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(source)) {
  console.error(USAGE);
  process.exit(1);
}
if (priceTypeArg && !(PRICE_TYPES as readonly string[]).includes(priceTypeArg)) {
  console.error(`--price-type must be one of ${PRICE_TYPES.join(', ')}`);
  process.exit(1);
}
const dryRun = flag('dry-run');

/** One CSV line for the partner report (no personal data: the input file has none). */
const csvLine = (cells: (string | number)[]) =>
  cells
    .map((c) => (/[",;\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c))
    .join(',');

const { db, close } = openDb();
try {
  const catalog = await listCatalog(db);
  const adapter = csvSource({
    name: source,
    // pnpm runs scripts from this package: resolve the path from where the user ran it.
    text: readFileSync(resolve(process.env.INIT_CWD ?? process.cwd(), file), 'utf8'),
    defaultSeenOn: arg('seen-on') ?? moroccoDate(),
    defaultPriceType: priceTypeArg as PriceType | undefined,
  });

  const records = [];
  try {
    for await (const r of adapter.read()) records.push(r);
  } catch (e) {
    // File-level refusal (personal-data or unknown columns): nothing is stored.
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  }

  const rows: NewListing[] = [];
  const rejected: Rejected[] = [];
  const unmatched: { ref: string; reason: string }[] = [];
  for (const r of records) {
    if (isRejected(r)) {
      rejected.push(r);
      continue;
    }
    const match = normalizeListing(r, catalog);
    if (match.versionId === null) {
      unmatched.push({
        ref: r.externalId,
        reason: `${match.reason}: ${[r.make, r.model, r.version, r.year].filter(Boolean).join(' ')}`,
      });
    }
    rows.push({
      source: r.source,
      externalId: r.externalId,
      versionId: match.versionId,
      rawMake: r.make,
      rawModel: r.model,
      rawVersion: r.version ?? null,
      year: r.year,
      km: r.mileageKm ?? null,
      fuel: r.fuel ?? null,
      gearbox: r.gearbox ?? null,
      city: r.city ?? null,
      origin: r.origin ?? null,
      priceMad: r.priceMAD,
      priceType: r.priceType,
      seenAt: new Date(`${r.seenOn}T12:00:00Z`),
    });
  }

  const matched = rows.length - unmatched.length;
  const byType = PRICE_TYPES.map((t) => `${t} ${rows.filter((r) => r.priceType === t).length}`);
  console.log(`${records.length} rows read from "${source}"`);
  console.log(`  valid:     ${rows.length} (${byType.join(', ')})`);
  console.log(`  matched:   ${matched} to a catalog version (usable as comps)`);
  console.log(`  unmatched: ${unmatched.length} (stored, not used as comps)`);
  console.log(`  rejected:  ${rejected.length} (not stored)`);

  if (rejected.length || unmatched.length) {
    const dir = fileURLToPath(new URL('../../reports/', import.meta.url));
    mkdirSync(dir, { recursive: true });
    const report = `${dir}import-${source}-${moroccoDate()}.csv`;
    writeFileSync(
      report,
      [
        csvLine(['row', 'status', 'reason']),
        ...rejected.map((r) => csvLine([r.ref, 'rejected', r.reason])),
        ...unmatched.map((u) => csvLine([u.ref, 'unmatched', u.reason])),
      ].join('\n') + '\n',
    );
    console.log(`Details for the partner: ${report}`);
  }

  if (dryRun) {
    console.log('\nDry run: nothing stored.');
  } else {
    await db.transaction((tx) => upsertListings(tx, rows));
    console.log(`\nStored ${rows.length} listings.`);
  }
} finally {
  await close();
}
