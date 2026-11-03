// Data access used by the web API. Every function takes an Executor so it can run
// inside a transaction (tests roll back; admin saves are atomic).
import type { BrandTier, MaNew, MaStatus, Segment } from '@qima/shared';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Executor } from './client';
import {
  coefficients,
  generations,
  makes,
  models,
  newPrices,
  valuations,
  versions,
} from './schema';

// ── Catalog ──────────────────────────────────────────────────────────────

export interface CatalogVersion {
  id: string;
  name: string;
  generation: string;
  yearStart: number;
  yearEnd: number | null;
  engine: string;
  fuel: string;
  gearbox: string;
  body: string;
}
export interface CatalogModel {
  slug: string;
  name: string;
  /** Sold new in Morocco today (reference catalog); null if unknown. */
  maNew: MaNew | null;
  /** Global production years (reference catalog). */
  yearStart: number | null;
  yearEnd: number | null;
  /** Priced versions. Empty: the model is known but cannot be valued yet. */
  versions: CatalogVersion[];
}
export interface CatalogMake {
  slug: string;
  name: string;
  maStatus: MaStatus | null;
  models: CatalogModel[];
}

/**
 * Whole catalog as a make → model → version tree: every reference model (≈ 730), with
 * the priced versions of those that can be valued.
 */
export async function listCatalog(db: Executor): Promise<CatalogMake[]> {
  const rows = await db
    .select({
      makeSlug: makes.slug,
      makeName: makes.name,
      makeStatus: makes.maStatus,
      modelSlug: models.slug,
      modelName: models.name,
      modelMaNew: models.maNew,
      modelYearStart: models.yearStart,
      modelYearEnd: models.yearEnd,
      id: versions.id,
      name: versions.name,
      generation: generations.name,
      yearStart: generations.yearStart,
      yearEnd: generations.yearEnd,
      engine: versions.engine,
      fuel: versions.fuel,
      gearbox: versions.gearbox,
      body: versions.body,
    })
    .from(makes)
    .innerJoin(models, eq(models.makeId, makes.id))
    .leftJoin(generations, eq(generations.modelId, models.id))
    .leftJoin(versions, eq(versions.generationId, generations.id))
    .orderBy(asc(makes.name), asc(models.name), asc(generations.yearStart), asc(versions.name));

  const out: CatalogMake[] = [];
  for (const r of rows) {
    let make = out.at(-1)?.slug === r.makeSlug ? out.at(-1) : undefined;
    if (!make) {
      out.push((make = { slug: r.makeSlug, name: r.makeName, maStatus: r.makeStatus, models: [] }));
    }
    let model = make.models.at(-1)?.slug === r.modelSlug ? make.models.at(-1) : undefined;
    if (!model) {
      make.models.push(
        (model = {
          slug: r.modelSlug,
          name: r.modelName,
          maNew: r.modelMaNew,
          yearStart: r.modelYearStart,
          yearEnd: r.modelYearEnd,
          versions: [],
        }),
      );
    }
    if (r.id && r.name && r.generation && r.yearStart !== null) {
      model.versions.push({
        id: r.id,
        name: r.name,
        generation: r.generation,
        yearStart: r.yearStart,
        yearEnd: r.yearEnd,
        engine: r.engine!,
        fuel: r.fuel!,
        gearbox: r.gearbox!,
        body: r.body!,
      });
    }
  }
  return out;
}

export interface ResolvedVehicle {
  makeSlug: string;
  modelSlug: string;
  segment: Segment;
  brandTier: BrandTier;
  /** Null when no new price is known for this version at all. */
  newPriceMAD: number | null;
  /** True when the price comes from another model year than the one requested. */
  newPriceIsEstimated: boolean;
}

/**
 * Catalog facts for a version, with the new price for `year`. When that exact year
 * is missing, the nearest known year is used and flagged as estimated.
 * Returns null if the version does not exist.
 */
export async function resolveVehicle(
  db: Executor,
  versionId: string,
  year: number,
): Promise<ResolvedVehicle | null> {
  const [v] = await db
    .select({
      makeSlug: makes.slug,
      modelSlug: models.slug,
      segment: versions.segment,
      brandTier: makes.brandTier,
    })
    .from(versions)
    .innerJoin(generations, eq(versions.generationId, generations.id))
    .innerJoin(models, eq(generations.modelId, models.id))
    .innerJoin(makes, eq(models.makeId, makes.id))
    .where(eq(versions.id, versionId))
    .limit(1);
  if (!v) return null;

  const [price] = await db
    .select({ year: newPrices.year, priceMad: newPrices.priceMad })
    .from(newPrices)
    .where(eq(newPrices.versionId, versionId))
    // nearest year first; on a tie prefer the older year, then the most recently checked
    .orderBy(sql`abs(${newPrices.year} - ${year})`, asc(newPrices.year), desc(newPrices.checkedAt))
    .limit(1);

  return {
    ...v,
    newPriceMAD: price?.priceMad ?? null,
    newPriceIsEstimated: price ? price.year !== year : false,
  };
}

// ── Coefficients ─────────────────────────────────────────────────────────

export interface CoefficientValue {
  key: string;
  segment: Segment | null;
  value: number;
}

export async function getActiveCoefficients(
  db: Executor,
): Promise<{ version: string; rows: CoefficientValue[] } | null> {
  const rows = await db
    .select({
      key: coefficients.key,
      segment: coefficients.segment,
      value: coefficients.value,
      version: coefficients.version,
    })
    .from(coefficients)
    .where(eq(coefficients.active, true))
    .orderBy(asc(coefficients.key), asc(coefficients.segment));
  const version = rows[0]?.version;
  if (!version) return null;
  if (rows.some((r) => r.version !== version)) {
    throw new Error('More than one active coefficients version');
  }
  return { version, rows: rows.map(({ key, segment, value }) => ({ key, segment, value })) };
}

export async function listCoefficientVersions(
  db: Executor,
): Promise<{ version: string; active: boolean; createdAt: Date }[]> {
  return db
    .select({
      version: coefficients.version,
      active: sql<boolean>`bool_or(${coefficients.active})`,
      createdAt: sql<Date>`min(${coefficients.createdAt})`,
    })
    .from(coefficients)
    .groupBy(coefficients.version)
    .orderBy(desc(sql`min(${coefficients.createdAt})`));
}

/**
 * Stores a complete coefficient set as a new version and makes it the only active one,
 * atomically. Existing versions are never modified (history stays auditable).
 */
export async function publishCoefficientVersion(
  db: Executor,
  version: string,
  rows: CoefficientValue[],
  note?: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: coefficients.id })
      .from(coefficients)
      .where(eq(coefficients.version, version))
      .limit(1);
    if (existing) throw new Error(`Coefficients version "${version}" already exists`);
    await tx.update(coefficients).set({ active: false }).where(eq(coefficients.active, true));
    await tx
      .insert(coefficients)
      .values(rows.map((r) => ({ ...r, version, active: true, note: note ?? null })));
  });
}

/** Re-activates an existing version (rollback). */
export async function activateCoefficientVersion(db: Executor, version: string): Promise<void> {
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(coefficients)
      .set({ active: true })
      .where(eq(coefficients.version, version))
      .returning({ id: coefficients.id });
    if (updated.length === 0) throw new Error(`Unknown coefficients version "${version}"`);
    await tx
      .update(coefficients)
      .set({ active: false })
      .where(and(eq(coefficients.active, true), sql`${coefficients.version} <> ${version}`));
  });
}

// ── Valuations ───────────────────────────────────────────────────────────

export async function saveValuation(
  db: Executor,
  v: { input: unknown; output: unknown; engineVersion: string; coefficientsVersion: string },
): Promise<string> {
  const [row] = await db.insert(valuations).values(v).returning({ id: valuations.id });
  return row!.id;
}

export async function getValuation(db: Executor, id: string) {
  const [row] = await db.select().from(valuations).where(eq(valuations.id, id)).limit(1);
  return row ?? null;
}
