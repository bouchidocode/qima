import { describe, expect, it } from 'vitest';
import {
  API_ERROR_CODES,
  CITIES,
  FACTOR_KEYS,
  format,
  catalogVersionRowSchema,
  localeDirection,
  messages,
  newPriceRowSchema,
  roundForDisplay,
  valuationInputSchema,
} from './index';

const validInput = {
  make: 'dacia',
  model: 'logan',
  yearOfRegistration: 2019,
  fuel: 'diesel',
  gearbox: 'manual',
  mileageKm: 120_000,
  origin: 'maroc',
  numberOfOwners: 1,
  city: 'casablanca',
  serviceBook: true,
  bodyCondition: 'good',
  mechanicalCondition: 'good',
  accident: 'none',
  tyres: 'good',
  colour: 'white',
};

describe('valuationInputSchema', () => {
  it('accepts a valid input and defaults options to []', () => {
    const parsed = valuationInputSchema.parse(validInput);
    expect(parsed.options).toEqual([]);
  });

  it.each([
    ['negative mileage', { mileageKm: -1 }],
    ['float mileage', { mileageKm: 1000.5 }],
    ['unknown origin', { origin: 'europe' }],
    ['zero owners', { numberOfOwners: 0 }],
    ['non-slug city', { city: 'Casa Blanca' }],
    ['unknown option', { options: ['jacuzzi'] }],
  ])('rejects %s', (_label, patch) => {
    expect(valuationInputSchema.safeParse({ ...validInput, ...patch }).success).toBe(false);
  });
});

describe('i18n', () => {
  it('has a label for every factor in both locales', () => {
    for (const key of FACTOR_KEYS) {
      expect(messages.fr.factors[key]).toBeTruthy();
      expect(messages.ar.factors[key]).toBeTruthy();
    }
  });

  it('has the same keys in fr and ar', () => {
    expect(Object.keys(messages.ar.factors).sort()).toEqual(
      Object.keys(messages.fr.factors).sort(),
    );
  });

  it('marks Arabic as RTL', () => {
    expect(localeDirection.ar).toBe('rtl');
    expect(localeDirection.fr).toBe('ltr');
  });
});

describe('roundForDisplay', () => {
  it.each([
    [87_249, 87_000],
    [87_250, 87_500],
    [87_749, 87_500],
    [0, 0],
  ])('%i → %i', (input, expected) => {
    expect(roundForDisplay(input)).toBe(expected);
  });
});

describe('seed row schemas', () => {
  it('parses a catalog row with blank optional columns', () => {
    const row = catalogVersionRowSchema.parse({
      version_key: 'dacia-logan-2-1-5-dci-90',
      make: 'Dacia',
      make_slug: 'dacia',
      brand_tier: 'budget',
      model: 'Logan',
      model_slug: 'logan',
      generation: 'Logan II',
      gen_year_start: '2012',
      gen_year_end: '',
      version: '1.5 dCi 90',
      engine: '1.5 dCi',
      fuel: 'diesel',
      gearbox: 'manual',
      cv_fiscaux: '',
      body: 'sedan',
      segment: 'B',
      status: 'to_verify',
    });
    expect(row.gen_year_end).toBeUndefined();
    expect(row.gen_year_start).toBe(2012);
  });

  it('allows an empty price (template row) but rejects a non-numeric one', () => {
    const base = { version_key: 'x', year: '2020', source: '', source_url: '', checked_at: '' };
    expect(newPriceRowSchema.parse({ ...base, price_mad: '' }).price_mad).toBeUndefined();
    expect(newPriceRowSchema.parse({ ...base, price_mad: '150000' }).price_mad).toBe(150_000);
    expect(newPriceRowSchema.safeParse({ ...base, price_mad: '150k' }).success).toBe(false);
  });
});

describe('i18n completeness', () => {
  /** Lists every leaf path of a nested messages object. */
  const leaves = (o: object, prefix = ''): string[] =>
    Object.entries(o).flatMap(([k, v]) =>
      typeof v === 'object' && v !== null ? leaves(v, `${prefix}${k}.`) : [`${prefix}${k}`],
    );

  it('has exactly the same message keys in fr and ar', () => {
    expect(leaves(messages.ar).sort()).toEqual(leaves(messages.fr).sort());
  });

  it('labels every enum value and API error code', () => {
    const t = messages.fr;
    for (const c of CITIES) expect(t.enums.city[c]).toBeTruthy();
    for (const c of API_ERROR_CODES) expect(t.errors[c]).toBeTruthy();
  });

  it('formats placeholders', () => {
    expect(format('Étape {current} sur {total}', { current: 1, total: 3 })).toBe('Étape 1 sur 3');
    expect(format('{missing}', {})).toBe('{missing}');
  });
});
