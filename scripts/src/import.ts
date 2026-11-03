import {
  generations,
  makes,
  models,
  newPrices,
  versions,
  getActiveCoefficients,
  publishCoefficientVersion,
  sql,
  type Executor,
} from '@qima/db';
import {
  DEFAULT_COEFFICIENTS,
  coefficientSetSchema,
  fromCoefficientRows,
  toCoefficientRows,
  type CoefficientRow,
} from '@qima/engine';
import type { CatalogVersionRow, NewPriceRow } from '@qima/shared';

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

/**
 * Makes sure a valid coefficient set is active:
 * - none active → publish the engine defaults;
 * - active but missing keys added by a newer engine (e.g. v2 `comps.*`) → publish a new
 *   version that keeps every active value and takes defaults only for the missing keys.
 */
export async function ensureCoefficients(
  db: Executor,
): Promise<{ version: string; created: boolean; upgradedFrom?: string }> {
  const active = await getActiveCoefficients(db);
  if (!active) {
    await publishCoefficientVersion(
      db,
      DEFAULT_COEFFICIENTS.version,
      toCoefficientRows(DEFAULT_COEFFICIENTS),
      'Engine default assumptions (packages/engine/src/coefficients/defaults.ts)',
    );
    return { version: DEFAULT_COEFFICIENTS.version, created: true };
  }
  if (coefficientSetSchema.safeParse(rowsToObject(active.version, active.rows)).success) {
    return { version: active.version, created: false };
  }

  const id = (r: CoefficientRow) => `${r.key}|${r.segment ?? ''}`;
  const current = new Map(active.rows.map((r) => [id(r), r.value]));
  const merged = toCoefficientRows(DEFAULT_COEFFICIENTS).map((r) => ({
    ...r,
    value: current.get(id(r)) ?? r.value,
  }));
  const version = `${active.version}+${DEFAULT_COEFFICIENTS.version}`;
  fromCoefficientRows(version, merged); // throws if still invalid
  const added = merged.filter((r) => !current.has(id(r))).map((r) => r.key);
  await publishCoefficientVersion(
    db,
    version,
    merged,
    `Upgrade of ${active.version}: kept all values, added defaults for ${added.join(', ')}`,
  );
  return { version, created: true, upgradedFrom: active.version };
}

/** Validates rows without throwing (fromCoefficientRows throws on invalid sets). */
function rowsToObject(version: string, rows: CoefficientRow[]): unknown {
  try {
    return fromCoefficientRows(version, rows);
  } catch {
    return null;
  }
}
