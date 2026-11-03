import { listCatalog, upsertListings, type NewListing } from '@qima/db';
import { csvSource, isRejected, normalizeListing } from '@qima/sources';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { arg, openDb } from './cli';
import { moroccoDate } from './dates';

// Usage: pnpm listings:import <file.csv> --source <slug> [--seen-on YYYY-MM-DD]
const file = process.argv[2];
const source = arg('source');
if (!file || file.startsWith('--') || !source) {
  console.error('Usage: pnpm listings:import <file.csv> --source <slug> [--seen-on YYYY-MM-DD]');
  process.exit(1);
}

const { db, close } = openDb();
try {
  const catalog = await listCatalog(db);
  const adapter = csvSource({
    name: source,
    // pnpm runs scripts from this package: resolve the path from where the user ran it.
    text: readFileSync(resolve(process.env.INIT_CWD ?? process.cwd(), file), 'utf8'),
    defaultSeenOn: arg('seen-on') ?? moroccoDate(),
  });

  const rows: NewListing[] = [];
  const rejected: string[] = [];
  const unmatched: Record<string, number> = {};
  const records = [];
  try {
    for await (const r of adapter.read()) records.push(r);
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  }
  for (const r of records) {
    if (isRejected(r)) {
      rejected.push(`${r.ref}: ${r.reason}`);
      continue;
    }
    const match = normalizeListing(r, catalog);
    if (match.versionId === null) unmatched[match.reason] = (unmatched[match.reason] ?? 0) + 1;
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
      seenAt: new Date(`${r.seenOn}T12:00:00Z`),
    });
  }

  if (process.exitCode) throw new Error('Import aborted, nothing stored.');
  const stored = await db.transaction((tx) => upsertListings(tx, rows));
  const normalized = rows.filter((r) => r.versionId).length;
  console.log(
    `Stored ${stored} listings from "${source}" (${normalized} matched to a catalog version).`,
  );
  if (Object.keys(unmatched).length) console.log('Not matched (kept, unused as comps):', unmatched);
  if (rejected.length) {
    console.log(`Rejected ${rejected.length} rows:`);
    for (const r of rejected.slice(0, 20)) console.log(`  ${r}`);
  }
} finally {
  await close();
}
