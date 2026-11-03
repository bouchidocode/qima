import {
  generations,
  makes,
  models,
  newPrices,
  versions,
  getActiveCoefficients,
  publishCoefficientVersion,
  type Executor,
} from '@qima/db';
import { DEFAULT_COEFFICIENTS, toCoefficientRows } from '@qima/engine';
import type { CatalogVersionRow, NewPriceRow } from '@qima/shared';
import { sql } from 'drizzle-orm';

/** Upserts the seed catalog and the filled-in new prices. Idempotent; never deletes. */
export async function importCatalog(
  db: Executor,
  rows: CatalogVersionRow[],
  prices: NewPriceRow[],
): Promise<{ versions: number; prices: number }> {
  const versionIds = new Map<string, string>();
  for (const r of rows) {
    const [make] = await db
      .insert(makes)
      .values({ name: r.make, slug: r.make_slug, brandTier: r.brand_tier })
      .onConflictDoUpdate({
        target: makes.slug,
        set: { name: r.make, brandTier: r.brand_tier },
      })
      .returning({ id: makes.id });
    const [model] = await db
      .insert(models)
      .values({ makeId: make!.id, name: r.model, slug: r.model_slug })
      .onConflictDoUpdate({ target: [models.makeId, models.slug], set: { name: r.model } })
      .returning({ id: models.id });
    const [gen] = await db
      .insert(generations)
      .values({
        modelId: model!.id,
        name: r.generation,
        yearStart: r.gen_year_start,
        yearEnd: r.gen_year_end ?? null,
      })
      .onConflictDoUpdate({
        target: [generations.modelId, generations.name],
        set: { yearStart: r.gen_year_start, yearEnd: r.gen_year_end ?? null },
      })
      .returning({ id: generations.id });
    const values = {
      generationId: gen!.id,
      key: r.version_key,
      name: r.version,
      engine: r.engine,
      fuel: r.fuel,
      gearbox: r.gearbox,
      cvFiscaux: r.cv_fiscaux ?? null,
      body: r.body,
      segment: r.segment,
    };
    const [version] = await db
      .insert(versions)
      .values(values)
      .onConflictDoUpdate({ target: versions.key, set: values })
      .returning({ id: versions.id });
    versionIds.set(r.version_key, version!.id);
  }

  let priceCount = 0;
  for (const p of prices) {
    if (p.price_mad === undefined) continue;
    const versionId = versionIds.get(p.version_key);
    if (!versionId) throw new Error(`Unknown version_key ${p.version_key}`);
    await db
      .insert(newPrices)
      .values({
        versionId,
        year: p.year,
        priceMad: p.price_mad,
        source: p.source,
        sourceUrl: p.source_url || null,
        checkedAt: p.checked_at || null,
      })
      .onConflictDoUpdate({
        target: [newPrices.versionId, newPrices.year, newPrices.source],
        set: {
          priceMad: sql`excluded.price_mad`,
          sourceUrl: sql`excluded.source_url`,
          checkedAt: sql`excluded.checked_at`,
        },
      });
    priceCount++;
  }
  return { versions: versionIds.size, prices: priceCount };
}

/** Publishes the default v1 coefficients if no version is active yet. Returns the active version. */
export async function ensureCoefficients(
  db: Executor,
): Promise<{ version: string; created: boolean }> {
  const active = await getActiveCoefficients(db);
  if (active) return { version: active.version, created: false };
  await publishCoefficientVersion(
    db,
    DEFAULT_COEFFICIENTS.version,
    toCoefficientRows(DEFAULT_COEFFICIENTS),
    'Default v1 assumptions (packages/engine/src/coefficients/v1.ts)',
  );
  return { version: DEFAULT_COEFFICIENTS.version, created: true };
}
