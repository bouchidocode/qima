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
import {
  mapReferenceBody,
  mapReferenceFuels,
  mapReferenceTier,
  type CatalogVersionRow,
  type NewPriceRow,
} from '@qima/shared';
import { overlapYears, referenceModelKey, type ReferenceData } from './reference';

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
/**
 * Keys whose default was changed on purpose in a defaults version. An active set published
 * before that version (its name does not mention it) gets the new default for these keys;
 * every other value, including admin edits, is kept.
 */
export const DEFAULT_REVISIONS: Record<string, string[]> = {
  // Softer Morocco age curve (see packages/engine/src/coefficients/defaults.ts).
  'v2.2-assumptions': ['depreciation.annualRate'],
};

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
  const revised = new Set(
    Object.entries(DEFAULT_REVISIONS)
      .filter(([version]) => !active.version.includes(version))
      .flatMap(([, keys]) => keys),
  );
  const valid = coefficientSetSchema.safeParse(rowsToObject(active.version, active.rows)).success;
  if (valid && revised.size === 0) {
    return { version: active.version, created: false };
  }

  const id = (r: CoefficientRow) => `${r.key}|${r.segment ?? ''}`;
  const current = new Map(active.rows.map((r) => [id(r), r.value]));
  const merged = toCoefficientRows(DEFAULT_COEFFICIENTS).map((r) => ({
    ...r,
    value: revised.has(r.key) ? r.value : (current.get(id(r)) ?? r.value),
  }));
  const version = `${active.version}+${DEFAULT_COEFFICIENTS.version}`;
  fromCoefficientRows(version, merged); // throws if still invalid
  const added = merged.filter((r) => !current.has(id(r))).map((r) => r.key);
  const notes = [
    revised.size ? `reset ${[...revised].join(', ')} to the new defaults` : '',
    added.length ? `added defaults for ${[...new Set(added)].join(', ')}` : '',
  ].filter(Boolean);
  await publishCoefficientVersion(
    db,
    version,
    merged,
    `Upgrade of ${active.version}: kept all other values; ${notes.join('; ')}`,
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

/**
 * Upserts the reference catalog (data/reference): every make and model, priced or not.
 * Must run before importCatalog so the priced seed wins on shared fields (brand tier,
 * model name). For priced models, a reference generation is only added when it does
 * not overlap the priced generations, whose years are Moroccan (e.g. adds Logan I).
 */
export async function importReference(
  db: Executor,
  ref: ReferenceData,
  priced: CatalogVersionRow[],
  thisYear: number,
): Promise<{ makes: number; models: number; generations: number }> {
  const makeIds = new Map<string, string>();
  for (const m of ref.makes) {
    const values = {
      name: m.name,
      slug: m.slug,
      brandTier: mapReferenceTier(m.tier),
      country: m.country,
      referenceTier: m.tier,
      maStatus: m.ma_status,
    };
    const [row] = await db
      .insert(makes)
      .values(values)
      .onConflictDoUpdate({
        target: makes.slug,
        set: {
          country: values.country,
          referenceTier: values.referenceTier,
          maStatus: values.maStatus,
        },
      })
      .returning({ id: makes.id });
    makeIds.set(m.slug, row!.id);
  }

  // Aliased rows whose target is also a reference row are dropped (e.g. Sandero Stepway).
  const direct = new Set(ref.models.map((m) => `${m.make_slug}/${m.slug}`));
  const modelIds = new Map<string, string>();
  for (const m of ref.models) {
    const key = referenceModelKey(m.make_slug, m.slug);
    if (key !== `${m.make_slug}/${m.slug}` && direct.has(key)) continue;
    const slug = key.split('/')[1]!;
    const values = {
      body: mapReferenceBody(m.body),
      sizeClass: m.segment,
      yearStart: m.year_start,
      yearEnd: m.year_end ?? null,
      fuels: mapReferenceFuels(m.fuels),
      maNew: m.ma_new,
    };
    const [row] = await db
      .insert(models)
      .values({ makeId: makeIds.get(m.make_slug)!, name: m.name, slug, ...values })
      .onConflictDoUpdate({ target: [models.makeId, models.slug], set: values })
      .returning({ id: models.id });
    modelIds.set(key, row!.id);
  }

  const pricedGens = new Map<string, { start: number; end: number | null }[]>();
  for (const v of priced) {
    const key = `${v.make_slug}/${v.model_slug}`;
    pricedGens.set(key, [
      ...(pricedGens.get(key) ?? []),
      { start: v.gen_year_start, end: v.gen_year_end ?? null },
    ]);
  }
  let generationCount = 0;
  for (const g of ref.generations) {
    const key = referenceModelKey(g.make_slug, g.model_slug);
    const range = { start: g.year_start, end: g.year_end ?? null };
    if ((pricedGens.get(key) ?? []).some((p) => overlapYears(range, p, thisYear) >= 1)) continue;
    const inserted = await db
      .insert(generations)
      .values({
        modelId: modelIds.get(key)!,
        name: g.name,
        yearStart: g.year_start,
        yearEnd: g.year_end ?? null,
        code: g.code || null,
      })
      .onConflictDoNothing({ target: [generations.modelId, generations.name] })
      .returning({ id: generations.id });
    generationCount += inserted.length;
  }
  return { makes: makeIds.size, models: modelIds.size, generations: generationCount };
}
