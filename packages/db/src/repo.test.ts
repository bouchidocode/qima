import { TransactionRollbackError } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database, type Executor } from './client';
import {
  activateCoefficientVersion,
  getActiveCoefficients,
  getValuation,
  listCatalog,
  listCoefficientVersions,
  publishCoefficientVersion,
  resolveVehicle,
  saveValuation,
} from './repo';
import { generations, makes, models, newPrices, versions } from './schema';

// Integration tests: need a real Postgres (docker compose up). Skipped when TEST_DATABASE_URL is unset.
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('repo (integration)', () => {
  let conn: ReturnType<typeof createDb>;
  let db: Database;

  beforeAll(async () => {
    conn = createDb(url!, { max: 1 });
    db = conn.db;
  });
  afterAll(() => conn?.close());

  /** Runs `fn` in a transaction that is always rolled back. */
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

  async function seedLogan(tx: Executor) {
    const [make] = await tx
      .insert(makes)
      .values({ name: 'Dacia', slug: 'dacia', brandTier: 'budget' })
      .returning();
    const [model] = await tx
      .insert(models)
      .values({ makeId: make!.id, name: 'Logan', slug: 'logan' })
      .returning();
    const [gen] = await tx
      .insert(generations)
      .values({ modelId: model!.id, name: 'Logan II', yearStart: 2012, yearEnd: 2022 })
      .returning();
    const [version] = await tx
      .insert(versions)
      .values({
        generationId: gen!.id,
        key: 'dacia-logan-2-1-5-dci-90',
        name: '1.5 dCi 90',
        engine: '1.5 dCi',
        fuel: 'diesel',
        gearbox: 'manual',
        body: 'sedan',
        segment: 'B',
      })
      .returning();
    return version!.id;
  }

  it('lists the catalog as a make → model → version tree', () =>
    rollback(async (tx) => {
      await seedLogan(tx);
      const catalog = await listCatalog(tx);
      expect(catalog).toHaveLength(1);
      expect(catalog[0]).toMatchObject({ slug: 'dacia', models: [{ slug: 'logan' }] });
      expect(catalog[0]!.models[0]!.versions[0]).toMatchObject({
        name: '1.5 dCi 90',
        generation: 'Logan II',
        yearStart: 2012,
        yearEnd: 2022,
      });
    }));

  it('lists reference models without prices, with an empty version list', () =>
    rollback(async (tx) => {
      await seedLogan(tx);
      const [dacia] = await tx.select().from(makes);
      await tx.insert(models).values({
        makeId: dacia!.id,
        name: 'Jogger',
        slug: 'jogger',
        maNew: 'yes',
        yearStart: 2021,
      });
      const [make] = await listCatalog(tx);
      expect(make!.models.map((m) => [m.slug, m.versions.length])).toEqual([
        ['jogger', 0],
        ['logan', 1],
      ]);
      expect(make!.models[0]).toMatchObject({ maNew: 'yes', yearStart: 2021, yearEnd: null });
    }));

  it('resolves the exact-year new price, or the nearest year flagged as estimated', () =>
    rollback(async (tx) => {
      const versionId = await seedLogan(tx);
      expect(await resolveVehicle(tx, versionId, 2019)).toMatchObject({
        newPriceMAD: null,
        segment: 'B',
        brandTier: 'budget',
      });
      await tx.insert(newPrices).values([
        { versionId, year: 2017, priceMad: 120_000, source: 'synthetic-test' },
        { versionId, year: 2021, priceMad: 140_000, source: 'synthetic-test' },
      ]);
      expect(await resolveVehicle(tx, versionId, 2021)).toMatchObject({
        newPriceMAD: 140_000,
        newPriceIsEstimated: false,
      });
      // 2019 is equally far from 2017 and 2021 → older year wins
      expect(await resolveVehicle(tx, versionId, 2019)).toMatchObject({
        newPriceMAD: 120_000,
        newPriceIsEstimated: true,
      });
      expect(await resolveVehicle(tx, versionId, 2020)).toMatchObject({ newPriceMAD: 140_000 });
    }));

  it('returns null for an unknown version', () =>
    rollback(async (tx) => {
      expect(await resolveVehicle(tx, '00000000-0000-0000-0000-000000000000', 2019)).toBeNull();
    }));

  it('publishes a coefficient version as the only active one, and can roll back', () =>
    rollback(async (tx) => {
      expect(await getActiveCoefficients(tx)).toBeNull();
      await publishCoefficientVersion(tx, 'v-a', [
        { key: 'retailMargin', segment: null, value: 0.08 },
      ]);
      await publishCoefficientVersion(tx, 'v-b', [
        { key: 'retailMargin', segment: null, value: 0.1 },
        { key: 'dealerMargin', segment: 'B', value: 0.14 },
      ]);
      expect(await getActiveCoefficients(tx)).toEqual({
        version: 'v-b',
        rows: [
          { key: 'dealerMargin', segment: 'B', value: 0.14 },
          { key: 'retailMargin', segment: null, value: 0.1 },
        ],
      });
      await activateCoefficientVersion(tx, 'v-a');
      expect((await getActiveCoefficients(tx))?.version).toBe('v-a');
      const versionsList = await listCoefficientVersions(tx);
      expect(versionsList.map((v) => [v.version, v.active]).sort()).toEqual([
        ['v-a', true],
        ['v-b', false],
      ]);
    }));

  it('refuses to overwrite an existing version', () =>
    rollback(async (tx) => {
      await publishCoefficientVersion(tx, 'v-a', [
        { key: 'retailMargin', segment: null, value: 0.08 },
      ]);
      await expect(
        publishCoefficientVersion(tx, 'v-a', [{ key: 'retailMargin', segment: null, value: 0.2 }]),
      ).rejects.toThrow(/already exists/);
    }));

  it('saves and reads back a valuation', () =>
    rollback(async (tx) => {
      const id = await saveValuation(tx, {
        input: { a: 1 },
        output: { b: 2 },
        engineVersion: 'e',
        coefficientsVersion: 'c',
      });
      expect(await getValuation(tx, id)).toMatchObject({ input: { a: 1 }, output: { b: 2 } });
    }));
});
