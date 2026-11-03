import {
  createDb,
  getActiveCoefficients,
  publishCoefficientVersion,
  TransactionRollbackError,
  type Database,
  type Executor,
} from '@qima/db';
import { DEFAULT_COEFFICIENTS, fromCoefficientRows, toCoefficientRows } from '@qima/engine';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ensureCoefficients } from './import';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('ensureCoefficients (integration)', () => {
  let conn: ReturnType<typeof createDb>;
  let db: Database;
  beforeAll(() => {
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

  it('publishes the defaults when nothing is active', () =>
    rollback(async (tx) => {
      expect(await ensureCoefficients(tx)).toEqual({
        version: DEFAULT_COEFFICIENTS.version,
        created: true,
      });
      expect(await ensureCoefficients(tx)).toMatchObject({ created: false });
    }));

  it('upgrades an older active set, keeping its edited values', () =>
    rollback(async (tx) => {
      // An admin-edited v1 set: no comps.* keys, dealer margin B changed.
      const v1 = toCoefficientRows(DEFAULT_COEFFICIENTS)
        .filter((r) => !r.key.startsWith('comps.'))
        .map((r) => (r.key === 'dealerMargin' && r.segment === 'B' ? { ...r, value: 0.2 } : r));
      await publishCoefficientVersion(tx, 'v1-edited', v1);

      const res = await ensureCoefficients(tx);
      expect(res).toEqual({
        version: `v1-edited+${DEFAULT_COEFFICIENTS.version}`,
        created: true,
        upgradedFrom: 'v1-edited',
      });
      const active = await getActiveCoefficients(tx);
      const set = fromCoefficientRows(active!.version, active!.rows);
      expect(set.dealerMargin.B).toBe(0.2);
      expect(set.comps).toEqual(DEFAULT_COEFFICIENTS.comps);
    }));
});
