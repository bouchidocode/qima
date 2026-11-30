import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkSeed } from './seed';

const seedDir = fileURLToPath(new URL('../../data/seed/', import.meta.url));
const catalog = readFileSync(seedDir + 'catalog_versions.csv', 'utf8');
const prices = readFileSync(seedDir + 'new_prices.csv', 'utf8');

const HEADER =
  'version_key,make,make_slug,brand_tier,model,model_slug,generation,gen_year_start,gen_year_end,version,engine,fuel,gearbox,cv_fiscaux,body,segment,status';
const ROW =
  'k1,Dacia,dacia,budget,Logan,logan,Logan II,2012,2022,1.5 dCi,1.5 dCi,diesel,manual,,sedan,B,to_verify';
const PRICES_HEADER = 'version_key,year,price_mad,source,source_url,checked_at';

describe('seed CSVs in data/seed', () => {
  const report = checkSeed(catalog, prices);

  it('are valid', () => {
    expect(report.errors).toEqual([]);
  });

  it('cover the priced models', () => {
    const models = new Set(report.versions.map((v) => v.model_slug));
    // The public sample: 15 models (a local data/seed-local/ catalog is not tested here).
    expect(models.size).toBe(15);
    for (const m of ['logan', 'sandero', 'duster', 'clio', 'golf', 'seal-u'])
      expect(models).toContain(m);
  });
});

describe('checkSeed', () => {
  it('reports schema errors with file and line', () => {
    const bad = `${HEADER}\n${ROW.replace('diesel', 'gasoil')}`;
    expect(checkSeed(bad, PRICES_HEADER).errors).toEqual([
      expect.stringMatching(/^catalog_versions\.csv:2 fuel:/),
    ]);
  });

  it('rejects duplicate versions, unknown keys and unsourced prices', () => {
    const { errors } = checkSeed(
      `${HEADER}\n${ROW}\n${ROW}`,
      `${PRICES_HEADER}\nk1,2015,120000,,,\nnope,2015,,,,`,
    );
    expect(errors).toEqual([
      'catalog_versions.csv: duplicate k1',
      'new_prices.csv: k1 2015 has a price but no source',
      'new_prices.csv: unknown version_key nope',
    ]);
  });

  it('counts empty template price rows without flagging them', () => {
    const report = checkSeed(`${HEADER}\n${ROW}`, `${PRICES_HEADER}\nk1,2015,,,,\nk1,2016,,,,`);
    expect(report.errors).toEqual([]);
    expect(report.missingPrices).toBe(2);
  });
});
