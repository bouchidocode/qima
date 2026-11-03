import { TransactionRollbackError } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database, type Executor } from './client';
import {
  FeedbackError,
  findCompCandidates,
  listMarketSamples,
  saveTransactionFeedback,
  upsertListings,
  type NewListing,
} from './market';
import { saveValuation } from './repo';
import { generations, listings, makes, models, transactions, versions } from './schema';

// Integration tests: need Postgres (docker compose up). Skipped when TEST_DATABASE_URL is unset.
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('market data (integration)', () => {
  let conn: ReturnType<typeof createDb>;
  let db: Database;

  beforeAll(async () => {
    conn = createDb(url!, { max: 1 });
    db = conn.db;
  });
  afterAll(() => conn?.close());

  async function rollback(fn: (tx: Executor) => Promise<void>) {
    try {
      await db.transaction(async (tx) => {
        await fn(tx);
        tx.rollback();
      });
    } catch (e) {
      if (!(e instanceof TransactionRollbackError)) throw e;
    }
  }

  /** Logan II with two diesel manual versions and one automatic, plus Logan III. */
  async function seed(tx: Executor) {
    const [make] = await tx
      .insert(makes)
      .values({ name: 'Dacia', slug: 'dacia', brandTier: 'budget' })
      .returning();
    const [model] = await tx
      .insert(models)
      .values({ makeId: make!.id, name: 'Logan', slug: 'logan' })
      .returning();
    const [gen2, gen3] = await tx
      .insert(generations)
      .values([
        { modelId: model!.id, name: 'Logan II', yearStart: 2013, yearEnd: 2022 },
        { modelId: model!.id, name: 'Logan III', yearStart: 2021 },
      ])
      .returning();
    const v = (key: string, generationId: string, gearbox: 'manual' | 'automatic' = 'manual') => ({
      generationId,
      key,
      name: key,
      engine: '1.5 dCi',
      fuel: 'diesel' as const,
      gearbox,
      body: 'sedan' as const,
      segment: 'B' as const,
    });
    const rows = await tx
      .insert(versions)
      .values([
        v('l2-85', gen2!.id),
        v('l2-90', gen2!.id),
        v('l2-auto', gen2!.id, 'automatic'),
        v('l3-95', gen3!.id),
      ])
      .returning();
    const id = (key: string) => rows.find((r) => r.key === key)!.id;
    return { l2_85: id('l2-85'), l2_90: id('l2-90'), l2_auto: id('l2-auto'), l3: id('l3-95') };
  }

  const listing = (patch: Partial<NewListing>): NewListing => ({
    source: 'csv-test',
    externalId: 'x',
    versionId: null,
    rawMake: 'Dacia',
    rawModel: 'Logan',
    rawVersion: '1.5 dCi 85',
    year: 2019,
    km: 120_000,
    fuel: 'diesel',
    gearbox: 'manual',
    city: 'casablanca',
    origin: 'maroc',
    priceMad: 85_000,
    priceType: 'asking',
    seenAt: new Date('2026-10-01T10:00:00Z'),
    ...patch,
  });

  it('upserts listings by source + external id, keeping first_seen', () =>
    rollback(async (tx) => {
      const ids = await seed(tx);
      await upsertListings(tx, [listing({ externalId: 'a', versionId: ids.l2_85 })]);
      await upsertListings(tx, [
        listing({
          externalId: 'a',
          versionId: ids.l2_85,
          priceMad: 82_000,
          seenAt: new Date('2026-10-20T10:00:00Z'),
        }),
      ]);
      const rows = await tx.select().from(listings);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ priceMad: 82_000 });
      expect(rows[0]!.firstSeen.toISOString()).toBe('2026-10-01T10:00:00.000Z');
      expect(rows[0]!.lastSeen.toISOString()).toBe('2026-10-20T10:00:00.000Z');
    }));

  it('finds comps of the same generation, fuel and gearbox, in the year window, recent', () =>
    rollback(async (tx) => {
      const ids = await seed(tx);
      await upsertListings(tx, [
        listing({ externalId: '1', versionId: ids.l2_85, priceType: 'trade_in' }), // same version
        listing({ externalId: '2', versionId: ids.l2_90, year: 2020 }), // same generation
        listing({ externalId: '3', versionId: ids.l2_auto }), // other gearbox
        listing({ externalId: '4', versionId: ids.l3, year: 2021 }), // other generation
        listing({ externalId: '5', versionId: ids.l2_85, year: 2016 }), // out of year window
        listing({ externalId: '6', versionId: ids.l2_85, seenAt: new Date('2025-01-01') }), // stale
        listing({ externalId: '7', versionId: ids.l2_85, km: null }), // no km
        listing({ externalId: '8', versionId: null }), // not normalized
      ]);
      const comps = await findCompCandidates(tx, {
        versionId: ids.l2_85,
        year: 2019,
        yearWindow: 1,
        sinceDate: '2025-11-01',
      });
      expect(comps.map((c) => [c.kind, c.sameVersion, c.yearOfRegistration]).sort()).toEqual([
        ['listing', false, 2020],
        ['listing', true, 2019],
      ]);
      expect(comps.find((c) => c.sameVersion)).toMatchObject({
        priceType: 'trade_in',
        mileageKm: 120_000,
        priceMAD: 85_000,
        observedOn: '2026-10-01',
      });
    }));

  it('records sold-at feedback once per valuation and uses it as a transaction comp', () =>
    rollback(async (tx) => {
      const ids = await seed(tx);
      const valuationId = await saveValuation(tx, {
        input: {
          request: {
            versionId: ids.l2_85,
            yearOfRegistration: 2019,
            mileageKm: 110_000,
            origin: 'maroc',
            accident: 'none',
          },
        },
        output: {},
        engineVersion: 'e',
        coefficientsVersion: 'c',
      });
      await saveTransactionFeedback(tx, {
        valuationId,
        type: 'sale',
        priceMad: 80_000,
        date: '2026-10-15',
      });
      await expect(
        saveTransactionFeedback(tx, { valuationId, type: 'sale', priceMad: 1, date: '2026-10-15' }),
      ).rejects.toBeInstanceOf(FeedbackError);
      await expect(
        saveTransactionFeedback(tx, {
          valuationId: '00000000-0000-0000-0000-000000000000',
          type: 'sale',
          priceMad: 1,
          date: '2026-10-15',
        }),
      ).rejects.toMatchObject({ code: 'UNKNOWN_VALUATION' });

      const [t] = await tx.select().from(transactions);
      expect(t).toMatchObject({ versionId: ids.l2_85, year: 2019, km: 110_000, priceMad: 80_000 });

      const comps = await findCompCandidates(tx, {
        versionId: ids.l2_90,
        year: 2019,
        yearWindow: 1,
        sinceDate: '2025-11-01',
      });
      expect(comps).toEqual([
        {
          kind: 'transaction',
          sameVersion: false,
          yearOfRegistration: 2019,
          mileageKm: 110_000,
          priceMAD: 80_000,
          observedOn: '2026-10-15',
        },
      ]);
    }));

  it('lists normalized listings and transactions as backtest samples', () =>
    rollback(async (tx) => {
      const ids = await seed(tx);
      await upsertListings(tx, [
        listing({ externalId: '1', versionId: ids.l2_85 }),
        listing({ externalId: '2', versionId: null }),
      ]);
      const samples = await listMarketSamples(tx);
      expect(samples).toHaveLength(1);
      expect(samples[0]).toMatchObject({
        kind: 'listing',
        makeSlug: 'dacia',
        modelSlug: 'logan',
        fuel: 'diesel',
        gearbox: 'manual',
        year: 2019,
        km: 120_000,
        observedOn: '2026-10-01',
      });
    }));
});
