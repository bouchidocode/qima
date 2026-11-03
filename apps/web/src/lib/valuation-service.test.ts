import type { ResolvedVehicle } from '@qima/db';
import { DEFAULT_COEFFICIENTS, toCoefficientRows } from '@qima/engine';
import { describe, expect, it, vi } from 'vitest';
import { isAdminPath, isAuthorizedAdmin } from './admin-auth';
import {
  addDays,
  handleFeedback,
  handleValuate,
  moroccoToday,
  type FeedbackDeps,
  type ValuationDeps,
} from './valuation-service';

const VERSION_ID = '11111111-1111-4111-8111-111111111111';

const body = {
  make: 'dacia',
  model: 'logan',
  versionId: VERSION_ID,
  yearOfRegistration: 2019,
  fuel: 'diesel',
  gearbox: 'manual',
  mileageKm: 150_000,
  origin: 'maroc',
  numberOfOwners: 2,
  city: 'casablanca',
  serviceBook: false,
  bodyCondition: 'good',
  mechanicalCondition: 'good',
  accident: 'none',
  tyres: 'good',
  options: [],
  colour: 'white',
};

const vehicle: ResolvedVehicle = {
  makeSlug: 'dacia',
  modelSlug: 'logan',
  segment: 'B',
  brandTier: 'budget',
  newPriceMAD: 135_000, // synthetic test value
  newPriceIsEstimated: false,
};

function deps(overrides: Partial<ValuationDeps> = {}): ValuationDeps {
  return {
    resolveVehicle: vi.fn(async () => vehicle),
    getActiveCoefficients: vi.fn(async () => ({
      version: DEFAULT_COEFFICIENTS.version,
      rows: toCoefficientRows(DEFAULT_COEFFICIENTS),
    })),
    saveValuation: vi.fn(async () => 'valuation-id'),
    findCompCandidates: vi.fn(async () => []),
    today: () => '2026-11-01',
    ...overrides,
  };
}

describe('handleValuate', () => {
  it('values, stores and returns the result (matches golden case 01)', async () => {
    const d = deps();
    const res = await handleValuate(body, d);
    expect(res.status).toBe(200);
    if (res.status !== 200) return;
    expect(res.body.id).toBe('valuation-id');
    expect(res.body.valuation.privateSale.fair).toBe(81_374);
    expect(res.body.valuation.coefficientsVersion).toBe(DEFAULT_COEFFICIENTS.version);
    expect(d.resolveVehicle).toHaveBeenCalledWith(VERSION_ID, 2019);
    expect(d.saveValuation).toHaveBeenCalledWith(
      expect.objectContaining({ engineVersion: res.body.valuation.engineVersion }),
    );
  });

  it('rejects an invalid body with field-level issues', async () => {
    const res = await handleValuate({ ...body, mileageKm: -5, versionId: 'nope' }, deps());
    expect(res.status).toBe(400);
    if (res.status === 200) return;
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.issues?.map((i) => i.path).sort()).toEqual(['mileageKm', 'versionId']);
  });

  it('404s on an unknown version or a make/model mismatch', async () => {
    expect((await handleValuate(body, deps({ resolveVehicle: async () => null }))).status).toBe(
      404,
    );
    expect((await handleValuate({ ...body, model: 'sandero' }, deps())).status).toBe(404);
  });

  it('422s when no new price is known, without saving', async () => {
    const d = deps({ resolveVehicle: async () => ({ ...vehicle, newPriceMAD: null }) });
    const res = await handleValuate(body, d);
    expect(res.status).toBe(422);
    expect(res.status !== 200 && res.body.error.code).toBe('NO_NEW_PRICE');
    expect(d.saveValuation).not.toHaveBeenCalled();
  });

  it('422s on a registration year in the future', async () => {
    const res = await handleValuate({ ...body, yearOfRegistration: 2027 }, deps());
    expect(res.status !== 200 && res.body.error.code).toBe('INVALID_YEAR');
  });

  it('503s when no coefficients are active', async () => {
    const res = await handleValuate(body, deps({ getActiveCoefficients: async () => null }));
    expect(res.status).toBe(503);
  });
});

describe('handleValuate with comps', () => {
  it('asks for recent comps in the coefficient window and uses them', async () => {
    const comps = Array.from({ length: 20 }, () => ({
      kind: 'transaction' as const,
      sameVersion: true,
      yearOfRegistration: 2019,
      mileageKm: 150_000,
      priceMAD: 90_000,
      observedOn: '2026-10-01',
    }));
    const d = deps({ findCompCandidates: vi.fn(async () => comps) });
    const res = await handleValuate(body, d);
    expect(d.findCompCandidates).toHaveBeenCalledWith({
      versionId: VERSION_ID,
      year: 2019,
      yearWindow: 1,
      sinceDate: '2025-11-01',
    });
    expect(res.status === 200 && res.body.valuation).toMatchObject({
      compsUsed: 20,
      privateSale: { fair: 90_000 },
    });
  });
});

describe('handleFeedback', () => {
  const VALUATION_ID = '22222222-2222-4222-8222-222222222222';
  const fdeps = (o: Partial<FeedbackDeps> = {}): FeedbackDeps => ({
    getValuationFair: vi.fn(async () => 80_000),
    saveTransactionFeedback: vi.fn(async () => 'tx-id'),
    today: () => '2026-11-01',
    ...o,
  });
  const fb = { valuationId: VALUATION_ID, type: 'sale', priceMAD: 76_000 };

  it('stores a plausible price, dated today by default', async () => {
    const d = fdeps();
    expect(await handleFeedback(fb, d)).toEqual({ status: 201, body: { ok: true } });
    expect(d.saveTransactionFeedback).toHaveBeenCalledWith({
      valuationId: VALUATION_ID,
      type: 'sale',
      priceMad: 76_000,
      date: '2026-11-01',
    });
  });

  it('rejects implausible prices, bad dates and unknown valuations', async () => {
    const code = async (b: unknown, d = fdeps()) => {
      const r = await handleFeedback(b, d);
      return r.status === 201 ? null : r.body.error.code;
    };
    expect(await code({ ...fb, priceMAD: 300_000 })).toBe('IMPLAUSIBLE_PRICE');
    expect(await code({ ...fb, priceMAD: 20_000 })).toBe('IMPLAUSIBLE_PRICE');
    expect(await code({ ...fb, date: '2026-12-01' })).toBe('VALIDATION_ERROR');
    expect(await code({ ...fb, date: '2023-01-01' })).toBe('VALIDATION_ERROR');
    expect(await code({ ...fb, priceMAD: 7.5 })).toBe('VALIDATION_ERROR');
    expect(await code(fb, fdeps({ getValuationFair: async () => null }))).toBe('UNKNOWN_VALUATION');
  });

  it('answers 409 to a second report for the same valuation', async () => {
    const d = fdeps({
      saveTransactionFeedback: async () => {
        throw Object.assign(new Error('dup'), { code: 'ALREADY_REPORTED' });
      },
    });
    expect((await handleFeedback(fb, d)).status).toBe(409);
  });

  it('adds days across months', () => {
    expect(addDays('2026-11-01', -365)).toBe('2025-11-01');
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
  });
});

describe('moroccoToday', () => {
  it('uses the Casablanca time zone', () => {
    expect(moroccoToday(new Date('2026-12-31T23:30:00Z'))).toMatch(/^2027-01-01$|^2026-12-31$/);
    expect(moroccoToday(new Date('2026-06-15T12:00:00Z'))).toBe('2026-06-15');
  });
});

describe('admin auth', () => {
  const header = (user: string, pass: string) => `Basic ${btoa(`${user}:${pass}`)}`;

  it('guards admin pages and admin API only', () => {
    expect(isAdminPath('/fr/admin/coefficients')).toBe(true);
    expect(isAdminPath('/ar/admin')).toBe(true);
    expect(isAdminPath('/api/v1/admin/coefficients')).toBe(true);
    expect(isAdminPath('/fr/administration-guide')).toBe(false);
    expect(isAdminPath('/api/v1/valuate')).toBe(false);
  });

  it('accepts only the right user and password', () => {
    expect(isAuthorizedAdmin(header('admin', 's3cret'), 's3cret')).toBe(true);
    expect(isAuthorizedAdmin(header('admin', 'wrong'), 's3cret')).toBe(false);
    expect(isAuthorizedAdmin(header('root', 's3cret'), 's3cret')).toBe(false);
    expect(isAuthorizedAdmin('Basic !!!', 's3cret')).toBe(false);
    expect(isAuthorizedAdmin(null, 's3cret')).toBe(false);
  });

  it('refuses everything when no password is configured', () => {
    expect(isAuthorizedAdmin(header('admin', ''), undefined)).toBe(false);
    expect(isAuthorizedAdmin(header('admin', ''), '')).toBe(false);
  });
});
