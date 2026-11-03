import { mapReferenceBody, mapReferenceFuels, mapReferenceTier } from '@qima/shared';
import { describe, expect, it } from 'vitest';
import { checkReference, overlapYears, referenceModelKey } from './reference';
import { loadSeedFiles } from './seed-files';

const MAKES = 'slug,name,country,tier,ma_status\ndacia,Dacia,RO,budget,current';
const MODELS =
  'make_slug,slug,name,body,segment,year_start,year_end,fuels,ma_new\ndacia,logan,Logan,sedan,B,2004,,essence;diesel,yes';
const GENS =
  'make_slug,model_slug,slug,name,code,year_start,year_end\ndacia,logan,logan-i,Logan I,L90,2004,2012';

describe('reference catalog files', () => {
  it('are valid and contain every priced model', () => {
    const { reference, errors } = loadSeedFiles();
    expect(errors).toEqual([]);
    expect(reference.warnings).toEqual([]);
    expect(reference.models.length).toBeGreaterThan(700);
  });
});

describe('checkReference', () => {
  it('accepts consistent files', () => {
    expect(checkReference({ makes: MAKES, models: MODELS, generations: GENS }).errors).toEqual([]);
  });

  it('reports unknown keys, duplicates and bad vocabulary', () => {
    const r = checkReference({
      makes: MAKES,
      models: `${MODELS}\ndacia,logan,Logan,sedan,B,2004,,essence,yes\nfoo,bar,Bar,limo,B,2004,,gasoil,yes`,
      generations: `${GENS}\ndacia,duster,duster-i,Duster I,,2010,2017`,
    });
    expect(r.errors).toEqual([
      expect.stringMatching(/^models\.csv:4 body: .*; fuels\.0: /),
      'models.csv: duplicate dacia/logan',
      'generations.csv: dacia/duster/duster-i has an unknown model',
    ]);
  });

  it('warns when a priced model is missing from the reference', () => {
    const r = checkReference({ makes: MAKES, models: MODELS, generations: GENS }, [
      { make_slug: 'dacia', model_slug: 'jogger' } as never,
    ]);
    expect(r.warnings).toEqual(['priced model dacia/jogger is not in the reference catalog']);
  });
});

describe('reference vocabulary and merge rules', () => {
  it('maps bodies, fuels and tiers to Qima values', () => {
    expect(mapReferenceBody('city')).toBe('hatchback');
    expect(mapReferenceBody('wagon')).toBe('estate');
    expect(mapReferenceFuels(['essence', 'phev', 'erev'])).toEqual(['petrol', 'phev']);
    expect(mapReferenceTier('luxury')).toBe('premium');
  });

  it('folds aliased models into the priced ones', () => {
    expect(referenceModelKey('dacia', 'sandero-stepway')).toBe('dacia/sandero');
    expect(referenceModelKey('byd', 'seal-u-dm-i-sealion-6')).toBe('byd/seal-u');
    expect(referenceModelKey('dacia', 'logan')).toBe('dacia/logan');
  });

  it('measures generation overlap in years', () => {
    // Logan II reference (2012–2020) vs Moroccan Logan II (2013–2022): overlaps → skipped
    expect(overlapYears({ start: 2012, end: 2020 }, { start: 2013, end: 2022 }, 2026)).toBe(7);
    // Logan I (2004–2012) vs Logan II (2013–2022): no overlap → added
    expect(overlapYears({ start: 2004, end: 2012 }, { start: 2013, end: 2022 }, 2026)).toBeLessThan(
      1,
    );
    expect(overlapYears({ start: 2021, end: null }, { start: 2021, end: null }, 2026)).toBe(5);
  });
});
