import { listCatalog, listings, sql } from '@qima/db';
import { openDb } from './cli';

// Usage: pnpm catalog:coverage
// Which models can be valued, and which ones to price next.
const { db, close } = openDb();
try {
  const catalog = await listCatalog(db);
  const models = catalog.flatMap((mk) => mk.models.map((m) => ({ make: mk.name, ...m })));
  const priced = models.filter((m) => m.versions.length > 0);
  const soldNew = models.filter((m) => m.maNew === 'yes');
  const soldNewUnpriced = soldNew.filter((m) => m.versions.length === 0);

  console.log(`${catalog.length} makes · ${models.length} models`);
  console.log(
    `  can be valued: ${priced.length} models (${priced.reduce((n, m) => n + m.versions.length, 0)} versions)`,
  );
  console.log(
    `  sold new in Morocco (ma_new = yes): ${soldNew.length}, of which ${soldNewUnpriced.length} without a price`,
  );

  // Partner/listing demand for models we cannot value yet (raw make + model as received).
  const demand = await db
    .select({
      make: listings.rawMake,
      model: listings.rawModel,
      n: sql<number>`count(*)::int`,
    })
    .from(listings)
    .where(sql`${listings.versionId} is null`)
    .groupBy(listings.rawMake, listings.rawModel)
    .orderBy(sql`count(*) desc`)
    .limit(20);
  if (demand.length > 0) {
    console.log('\nMost frequent unmatched models in imported listings (price these next):');
    for (const d of demand) console.log(`  ${String(d.n).padStart(5)}  ${d.make} ${d.model}`);
  } else {
    console.log(
      '\nNo unmatched listings yet: import partner files to see which models to price next.',
    );
  }
} finally {
  await close();
}
