import type { ListingRecord } from '@qima/shared';
import { describe, expect, it } from 'vitest';
import { csvSource } from './adapters/csv';
import { normalizeListing } from './normalize';
import { parseCity, parseGearbox, parseInteger, slugify, tokens } from './text';
import { isRejected, type CatalogMakeLike, type SourceAdapter } from './types';

async function collect(adapter: SourceAdapter) {
  const out = [];
  for await (const r of adapter.read()) out.push(r);
  return out;
}

const HEADER = 'external_id,make,model,version,year,mileage_km,fuel,gearbox,city,origin,price_mad';

describe('text helpers', () => {
  it('slugifies and tokenizes French text', () => {
    expect(slugify('Béni Mellal')).toBe('beni-mellal');
    expect(tokens('1,5 dCi 85 Lauréate')).toEqual(['1.5', 'dci', '85', 'laureate']);
  });

  it('parses prices, gearboxes and cities', () => {
    expect(parseInteger('85 000 DH')).toBe(85_000);
    expect(parseInteger('85.000')).toBe(85_000);
    expect(parseInteger('85k')).toBeUndefined();
    expect(parseGearbox('Automatique')).toBe('automatic');
    expect(parseGearbox('BVA')).toBe('automatic');
    expect(parseGearbox('Manuelle')).toBe('manual');
    expect(parseCity('Fès')).toBe('fes');
    expect(parseCity('Casa')).toBe('casablanca');
    expect(parseCity('Khouribga')).toBe('autre');
  });
});

describe('csvSource', () => {
  it('maps rows to ListingRecords and rejects bad rows with a reason', async () => {
    const csv = [
      HEADER,
      'a1,Dacia,Logan,1.5 dCi 85 Ambiance,2019,"120 000",Diesel,Manuelle,Fès,Dédouanée,"85 000"',
      'a2,Dacia,Logan,,2019,,,,,,85k',
    ].join('\n');
    const out = await collect(
      csvSource({ name: 'csv-manual', text: csv, defaultSeenOn: '2026-11-01' }),
    );
    expect(out[0]).toEqual({
      source: 'csv-manual',
      externalId: 'a1',
      make: 'Dacia',
      model: 'Logan',
      version: '1.5 dCi 85 Ambiance',
      year: 2019,
      mileageKm: 120_000,
      fuel: 'diesel',
      gearbox: 'manual',
      city: 'fes',
      origin: 'dedouanee',
      priceMAD: 85_000,
      seenOn: '2026-11-01',
    });
    expect(isRejected(out[1]!)).toBe(true);
    expect(out[1]).toMatchObject({ ref: 'line 3', reason: expect.stringMatching(/priceMAD/) });
  });

  it('refuses files with personal-data columns', async () => {
    const csv = `${HEADER},telephone\na1,Dacia,Logan,,2019,1,diesel,manual,rabat,maroc,1,0600000000`;
    await expect(
      collect(csvSource({ name: 'csv-manual', text: csv, defaultSeenOn: '2026-11-01' })),
    ).rejects.toThrow(/personal-data/);
  });

  it('refuses unknown columns', async () => {
    const csv = `${HEADER},colour\na1,Dacia,Logan,,2019,1,diesel,manual,rabat,maroc,1,white`;
    await expect(
      collect(csvSource({ name: 'csv-manual', text: csv, defaultSeenOn: '2026-11-01' })),
    ).rejects.toThrow(/Unknown CSV columns: colour/);
  });
});

const v = (
  id: string,
  name: string,
  engine: string,
  generation: string,
  yearStart: number,
  yearEnd: number | null,
  gearbox = 'manual',
  fuel = 'diesel',
) => ({
  id,
  name,
  engine,
  generation,
  yearStart,
  yearEnd,
  fuel,
  gearbox,
});
const catalog: CatalogMakeLike[] = [
  {
    slug: 'dacia',
    name: 'Dacia',
    models: [
      {
        slug: 'logan',
        name: 'Logan',
        versions: [
          v('l2', '1.5 dCi 85', '1.5 dCi', 'Logan II', 2013, 2022),
          v('l3', '1.5 dCi 95', '1.5 dCi', 'Logan III', 2021, null),
        ],
      },
      {
        slug: 'sandero',
        name: 'Sandero',
        versions: [
          v('s2', '1.5 dCi 70/85', '1.5 dCi', 'Sandero II', 2013, 2022),
          v('s2s', 'Stepway 1.5 dCi 70/85', '1.5 dCi', 'Sandero II', 2013, 2022),
          v('s3s', 'Stepway 1.5 dCi 102', '1.5 dCi', 'Sandero III', 2021, null),
        ],
      },
    ],
  },
  {
    slug: 'volkswagen',
    name: 'Volkswagen',
    models: [
      {
        slug: 'golf',
        name: 'Golf',
        versions: [
          v('g7m', '2.0 TDI', '2.0 TDI', 'Golf VII', 2014, 2020),
          v('g7a', '2.0 TDI DSG', '2.0 TDI', 'Golf VII', 2014, 2020, 'automatic'),
          v('g7s', '1.6 TDI', '1.6 TDI', 'Golf VII', 2014, 2020),
        ],
      },
    ],
  },
];
const rec = (patch: Partial<ListingRecord>): ListingRecord => ({
  source: 'csv-manual',
  externalId: 'x',
  make: 'Dacia',
  model: 'Logan',
  year: 2019,
  priceMAD: 1,
  seenOn: '2026-11-01',
  ...patch,
});

describe('normalizeListing', () => {
  it('uses the generation years when only one version fits', () => {
    expect(normalizeListing(rec({ year: 2019 }), catalog)).toMatchObject({ versionId: 'l2' });
    expect(normalizeListing(rec({ year: 2024 }), catalog)).toMatchObject({ versionId: 'l3' });
  });

  it('refuses to guess between overlapping generations', () => {
    expect(normalizeListing(rec({ year: 2021 }), catalog)).toEqual({
      versionId: null,
      reason: 'ambiguous',
    });
    expect(
      normalizeListing(rec({ year: 2021, version: '1.5 dCi 95 Essentiel' }), catalog),
    ).toMatchObject({ versionId: 'l3', matchedBy: 'version-text' });
  });

  it('separates Stepway from the regular model', () => {
    expect(normalizeListing(rec({ model: 'Sandero Stepway', year: 2018 }), catalog)).toMatchObject({
      versionId: 's2s',
    });
    expect(normalizeListing(rec({ model: 'Sandero', year: 2018 }), catalog)).toMatchObject({
      versionId: 's2',
    });
    expect(normalizeListing(rec({ model: 'Sandero', year: 2023 }), catalog)).toEqual({
      versionId: null,
      reason: 'no-version',
    });
  });

  it('uses gearbox and engine text', () => {
    const golf = { make: 'Volkswagen', model: 'Golf 7', year: 2018 };
    expect(normalizeListing(rec({ ...golf, gearbox: 'automatic' }), catalog)).toMatchObject({
      versionId: 'g7a',
    });
    expect(
      normalizeListing(rec({ ...golf, gearbox: 'manual', version: '1.6 TDI Trendline' }), catalog),
    ).toMatchObject({ versionId: 'g7s' });
    expect(normalizeListing(rec({ ...golf, gearbox: 'manual' }), catalog)).toEqual({
      versionId: null,
      reason: 'ambiguous',
    });
  });

  it('reports unknown makes and models', () => {
    expect(normalizeListing(rec({ make: 'Tesla' }), catalog)).toEqual({
      versionId: null,
      reason: 'unknown-make',
    });
    expect(normalizeListing(rec({ model: 'Spring' }), catalog)).toEqual({
      versionId: null,
      reason: 'unknown-model',
    });
  });
});
