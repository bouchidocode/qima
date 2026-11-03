// Market data: listings (asking prices) and user-reported transactions, used as comps
// by engine v2 and as ground truth by the backtest. No personal data is ever stored.
import type { Comp, Fuel, Gearbox, Origin, PriceType, TransactionType } from '@qima/shared';
import { and, between, eq, gte, isNotNull, sql } from 'drizzle-orm';
import type { Executor } from './client';
import { generations, listings, makes, models, transactions, valuations, versions } from './schema';

export interface NewListing {
  source: string;
  externalId: string;
  versionId: string | null;
  rawMake: string | null;
  rawModel: string | null;
  rawVersion: string | null;
  year: number;
  km: number | null;
  fuel: Fuel | null;
  gearbox: Gearbox | null;
  city: string | null;
  origin: Origin | null;
  priceMad: number;
  priceType: PriceType;
  /** When the listing was observed (import time or the source's own date). */
  seenAt: Date;
}

/**
 * Inserts or refreshes listings by (source, externalId). A re-seen listing keeps its
 * first_seen, gets the new price/km and a later last_seen.
 */
export async function upsertListings(db: Executor, rows: NewListing[]): Promise<number> {
  let count = 0;
  for (const r of rows) {
    const { seenAt, ...values } = r;
    await db
      .insert(listings)
      .values({ ...values, firstSeen: seenAt, lastSeen: seenAt })
      .onConflictDoUpdate({
        target: [listings.source, listings.externalId],
        set: {
          versionId: sql`excluded.version_id`,
          rawMake: sql`excluded.raw_make`,
          rawModel: sql`excluded.raw_model`,
          rawVersion: sql`excluded.raw_version`,
          year: sql`excluded.year`,
          km: sql`excluded.km`,
          fuel: sql`excluded.fuel`,
          gearbox: sql`excluded.gearbox`,
          city: sql`excluded.city`,
          origin: sql`excluded.origin`,
          priceMad: sql`excluded.price_mad`,
          priceType: sql`excluded.price_type`,
          lastSeen: sql`greatest(${listings.lastSeen}, excluded.last_seen)`,
        },
      });
    count++;
  }
  return count;
}

const isoDate = (d: Date | string) => (typeof d === 'string' ? d : d.toISOString().slice(0, 10));

/**
 * Comp candidates for a version: listings and transactions of the same generation, fuel
 * and gearbox, registered within ±yearWindow of `year`, observed since `sinceDate`.
 * Fine selection (km window, ranking) is done by the engine.
 */
export async function findCompCandidates(
  db: Executor,
  q: { versionId: string; year: number; yearWindow: number; sinceDate: string },
): Promise<Comp[]> {
  const [subject] = await db
    .select({
      generationId: versions.generationId,
      fuel: versions.fuel,
      gearbox: versions.gearbox,
    })
    .from(versions)
    .where(eq(versions.id, q.versionId))
    .limit(1);
  if (!subject) return [];
  const sameFamily = and(
    eq(versions.generationId, subject.generationId),
    eq(versions.fuel, subject.fuel),
    eq(versions.gearbox, subject.gearbox),
  );
  const listingRows = await db
    .select({
      versionId: listings.versionId,
      year: listings.year,
      km: listings.km,
      priceMad: listings.priceMad,
      priceType: listings.priceType,
      lastSeen: listings.lastSeen,
    })
    .from(listings)
    .innerJoin(versions, eq(listings.versionId, versions.id))
    .where(
      and(
        sameFamily,
        between(listings.year, q.year - q.yearWindow, q.year + q.yearWindow),
        isNotNull(listings.km),
        gte(listings.lastSeen, new Date(`${q.sinceDate}T00:00:00Z`)),
      ),
    );

  const txRows = await db
    .select({
      versionId: transactions.versionId,
      year: transactions.year,
      km: transactions.km,
      priceMad: transactions.priceMad,
      date: transactions.date,
    })
    .from(transactions)
    .innerJoin(versions, eq(transactions.versionId, versions.id))
    .where(
      and(
        sameFamily,
        between(transactions.year, q.year - q.yearWindow, q.year + q.yearWindow),
        gte(transactions.date, q.sinceDate),
      ),
    );

  return [
    ...listingRows.map((r): Comp => ({
      kind: 'listing',
      priceType: r.priceType,
      sameVersion: r.versionId === q.versionId,
      yearOfRegistration: r.year,
      mileageKm: r.km!,
      priceMAD: r.priceMad,
      observedOn: isoDate(r.lastSeen),
    })),
    ...txRows.map((r): Comp => ({
      kind: 'transaction',
      sameVersion: r.versionId === q.versionId,
      yearOfRegistration: r.year,
      mileageKm: r.km,
      priceMAD: r.priceMad,
      observedOn: r.date,
    })),
  ];
}

export class FeedbackError extends Error {
  constructor(
    public readonly code: 'UNKNOWN_VALUATION' | 'ALREADY_REPORTED',
    message: string,
  ) {
    super(message);
  }
}

/**
 * Records "I sold / bought it at X" for a valuation. Vehicle facts are copied from the
 * stored valuation input; nothing about the person is stored.
 */
export async function saveTransactionFeedback(
  db: Executor,
  f: { valuationId: string; type: TransactionType; priceMad: number; date: string },
): Promise<string> {
  const [v] = await db
    .select({ input: valuations.input })
    .from(valuations)
    .where(eq(valuations.id, f.valuationId))
    .limit(1);
  if (!v) throw new FeedbackError('UNKNOWN_VALUATION', 'Unknown valuation');
  const req = (v.input as { request?: Record<string, unknown> }).request ?? {};
  const [row] = await db
    .insert(transactions)
    .values({
      valuationId: f.valuationId,
      versionId: (req.versionId as string | undefined) ?? null,
      year: req.yearOfRegistration as number,
      km: req.mileageKm as number,
      origin: (req.origin as Origin | undefined) ?? null,
      accident: (req.accident as 'none' | 'minor' | 'major' | undefined) ?? null,
      priceMad: f.priceMad,
      date: f.date,
      type: f.type,
    })
    .onConflictDoNothing({ target: transactions.valuationId })
    .returning({ id: transactions.id });
  if (!row) throw new FeedbackError('ALREADY_REPORTED', 'Feedback already recorded');
  return row.id;
}

/** A market observation with everything the backtest needs to value it. */
export interface MarketSample {
  kind: 'listing' | 'transaction';
  id: string;
  versionId: string;
  generationId: string;
  makeSlug: string;
  modelSlug: string;
  fuel: Fuel;
  gearbox: Gearbox;
  year: number;
  km: number;
  priceMad: number;
  /** Listings only; null for private transactions. */
  priceType: PriceType | null;
  city: string | null;
  origin: Origin | null;
  observedOn: string;
}

/** All normalized listings (with km) and transactions, for the backtest and calibration. */
export async function listMarketSamples(db: Executor): Promise<MarketSample[]> {
  const base = {
    versionId: versions.id,
    generationId: versions.generationId,
    makeSlug: makes.slug,
    modelSlug: models.slug,
    fuel: versions.fuel,
    gearbox: versions.gearbox,
  };
  const listingRows = await db
    .select({
      ...base,
      id: listings.id,
      year: listings.year,
      km: listings.km,
      priceMad: listings.priceMad,
      priceType: listings.priceType,
      city: listings.city,
      origin: listings.origin,
      lastSeen: listings.lastSeen,
    })
    .from(listings)
    .innerJoin(versions, eq(listings.versionId, versions.id))
    .innerJoin(generations, eq(versions.generationId, generations.id))
    .innerJoin(models, eq(generations.modelId, models.id))
    .innerJoin(makes, eq(models.makeId, makes.id))
    .where(isNotNull(listings.km));
  const txRows = await db
    .select({
      ...base,
      id: transactions.id,
      year: transactions.year,
      km: transactions.km,
      priceMad: transactions.priceMad,
      origin: transactions.origin,
      date: transactions.date,
    })
    .from(transactions)
    .innerJoin(versions, eq(transactions.versionId, versions.id))
    .innerJoin(generations, eq(versions.generationId, generations.id))
    .innerJoin(models, eq(generations.modelId, models.id))
    .innerJoin(makes, eq(models.makeId, makes.id));
  return [
    ...listingRows.map(({ lastSeen, km, ...r }) => ({
      ...r,
      km: km!,
      kind: 'listing' as const,
      observedOn: isoDate(lastSeen),
    })),
    ...txRows.map(({ date, ...r }) => ({
      ...r,
      priceType: null,
      city: null,
      kind: 'transaction' as const,
      observedOn: date,
    })),
  ];
}
