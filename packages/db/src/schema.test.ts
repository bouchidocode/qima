import { getTableColumns, getTableName } from 'drizzle-orm';
import { PgInteger, getTableConfig } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import * as schema from './schema';

const tables = [
  schema.makes,
  schema.models,
  schema.generations,
  schema.versions,
  schema.newPrices,
  schema.listings,
  schema.transactions,
  schema.valuations,
  schema.coefficients,
];

describe('db schema', () => {
  it('defines every SPEC §8 table', () => {
    expect(tables.map(getTableName).sort()).toEqual(
      [
        'coefficients',
        'generations',
        'listings',
        'makes',
        'models',
        'new_prices',
        'transactions',
        'valuations',
        'versions',
      ].sort(),
    );
  });

  it('stores every money column as an integer', () => {
    for (const table of tables) {
      for (const col of Object.values(getTableColumns(table))) {
        if (col.name.endsWith('_mad'))
          expect(col, `${getTableName(table)}.${col.name}`).toBeInstanceOf(PgInteger);
      }
    }
  });

  it('has no personal-data columns on listings', () => {
    const cols = Object.values(getTableColumns(schema.listings)).map((c) => c.name);
    for (const banned of ['name', 'seller', 'phone', 'email', 'description', 'url']) {
      expect(
        cols.some((c) => c.includes(banned)),
        banned,
      ).toBe(false);
    }
  });

  it('keeps coefficients versioned and unique per key/segment/version', () => {
    const cfg = getTableConfig(schema.coefficients);
    const uq = cfg.uniqueConstraints.find((u) => u.name === 'coefficients_key_segment_version_uq');
    expect(uq?.columns.map((c) => c.name)).toEqual(['key', 'segment', 'version']);
    expect(uq?.nullsNotDistinct).toBe(true);
  });
});
