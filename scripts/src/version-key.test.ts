import type { CatalogVersionRow } from '@qima/shared';
import { describe, expect, it } from 'vitest';
import { matchRate, resolveCardKey } from './version-key';

const v = (version_key: string, p: Partial<CatalogVersionRow>): CatalogVersionRow =>
  ({
    version_key,
    make_slug: 'volkswagen',
    model_slug: 'golf',
    gen_year_start: 2014,
    gen_year_end: 2020,
    fuel: 'diesel',
    gearbox: 'manual',
    cv_fiscaux: undefined,
    ...p,
  }) as CatalogVersionRow;

const catalog = [
  v('golf7-tdi', {}),
  v('golf7-tdi-dsg', { gearbox: 'automatic' }),
  v('golf8-tdi-dsg', {
    gen_year_start: 2021,
    gen_year_end: undefined,
    gearbox: 'automatic',
    cv_fiscaux: 8,
  }),
];
const key = { make: 'volkswagen', model: 'golf', energy: 'diesel', cvFiscaux: null };

describe('resolveCardKey', () => {
  it('cannot tell gearboxes apart: the carte grise does not carry them', () => {
    expect(resolveCardKey({ ...key, firstRegistrationYear: 2018 }, catalog)).toEqual({
      status: 'ambiguous',
      candidates: ['golf7-tdi', 'golf7-tdi-dsg'],
    });
  });

  it('resolves by generation years, and fiscal hp must agree when both sides know it', () => {
    expect(resolveCardKey({ ...key, firstRegistrationYear: 2023 }, catalog)).toEqual({
      status: 'unique',
      versionKey: 'golf8-tdi-dsg',
    });
    expect(resolveCardKey({ ...key, cvFiscaux: 9, firstRegistrationYear: 2023 }, catalog)).toEqual({
      status: 'none',
    });
  });

  it('measures the self-match rate on price rows', () => {
    const prices = [
      { version_key: 'golf7-tdi', year: 2018 },
      { version_key: 'golf7-tdi-dsg', year: 2018 },
      { version_key: 'golf8-tdi-dsg', year: 2023 },
    ] as never;
    const r = matchRate(catalog, prices, true);
    expect(r.matchRate).toBeCloseTo(1 / 3, 9);
    expect(r.ambiguous).toEqual([
      { key: 'volkswagen|golf|diesel|?|2018', candidates: ['golf7-tdi', 'golf7-tdi-dsg'], rows: 2 },
    ]);
    expect(r).toMatchObject({ versionsWithCv: 1, versions: 3 });
  });
});
