import type { CoefficientValue, ResolvedVehicle } from '@qima/db';
import { fromCoefficientRows, valuate } from '@qima/engine';
import {
  feedbackRequestSchema,
  valuateRequestSchema,
  type ApiErrorCode,
  type Comp,
  type TransactionType,
  type ValuateRequest,
  type ValuationOutput,
  type VehicleContext,
} from '@qima/shared';

/** What POST /api/v1/valuate needs from the outside world (injected so it can be unit-tested). */
export interface ValuationDeps {
  resolveVehicle(versionId: string, year: number): Promise<ResolvedVehicle | null>;
  getActiveCoefficients(): Promise<{ version: string; rows: CoefficientValue[] } | null>;
  saveValuation(v: {
    input: unknown;
    output: ValuationOutput;
    engineVersion: string;
    coefficientsVersion: string;
  }): Promise<string>;
  /** v2: comp candidates of the same generation, fuel and gearbox (see findCompCandidates). */
  findCompCandidates(q: {
    versionId: string;
    year: number;
    yearWindow: number;
    sinceDate: string;
  }): Promise<Comp[]>;
  /** Today's date in Morocco, YYYY-MM-DD. */
  today(): string;
}

/** Shape of `valuations.input` as written by this service. */
export interface StoredValuationInput {
  request: ValuateRequest;
  vehicle: VehicleContext;
  valuationDate: string;
}

export interface ApiError {
  code: ApiErrorCode;
  message: string;
  issues?: { path: string; message: string }[];
}

export type ValuationResult =
  | { status: 200; body: { id: string; valuation: ValuationOutput; newPriceMAD: number } }
  | { status: 400 | 404 | 422 | 503; body: { error: ApiError } };

const fail = (
  status: 400 | 404 | 422 | 503,
  code: ApiErrorCode,
  message: string,
  issues?: ApiError['issues'],
): ValuationResult => ({ status, body: { error: { code, message, ...(issues && { issues }) } } });

export async function handleValuate(body: unknown, deps: ValuationDeps): Promise<ValuationResult> {
  const parsed = valuateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return fail(
      400,
      'VALIDATION_ERROR',
      'Invalid request body',
      parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  const input = parsed.data;

  const vehicle = await deps.resolveVehicle(input.versionId, input.yearOfRegistration);
  if (!vehicle || vehicle.makeSlug !== input.make || vehicle.modelSlug !== input.model) {
    return fail(404, 'UNKNOWN_VERSION', 'Unknown version for this make and model');
  }
  if (vehicle.newPriceMAD === null) {
    return fail(422, 'NO_NEW_PRICE', 'No new price is known for this version yet');
  }

  const active = await deps.getActiveCoefficients();
  if (!active) return fail(503, 'NO_COEFFICIENTS', 'No active coefficients version');
  const coefficients = fromCoefficientRows(active.version, active.rows);

  const today = deps.today();
  if (input.yearOfRegistration > Number(today.slice(0, 4))) {
    return fail(422, 'INVALID_YEAR', 'Year of registration is in the future');
  }

  const vehicleContext = {
    segment: vehicle.segment,
    brandTier: vehicle.brandTier,
    newPriceMAD: vehicle.newPriceMAD,
    newPriceIsEstimated: vehicle.newPriceIsEstimated,
  };
  const comps = await deps.findCompCandidates({
    versionId: input.versionId,
    year: input.yearOfRegistration,
    yearWindow: coefficients.comps.yearWindow,
    sinceDate: addDays(today, -coefficients.comps.maxObservationAgeDays),
  });
  const valuation = valuate(input, {
    vehicle: vehicleContext,
    coefficients,
    valuationDate: today,
    comps,
  });

  const id = await deps.saveValuation({
    // Keep the catalog facts used, so a stored valuation can be explained and replayed.
    input: {
      request: input,
      vehicle: vehicleContext,
      valuationDate: today,
    } satisfies StoredValuationInput,
    output: valuation,
    engineVersion: valuation.engineVersion,
    coefficientsVersion: valuation.coefficientsVersion,
  });
  return { status: 200, body: { id, valuation, newPriceMAD: vehicle.newPriceMAD } };
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// ── POST /api/v1/feedback ("I sold / bought it at X") ─────────────────────

export interface FeedbackDeps {
  /** Fair private-sale price of a stored valuation, or null if it does not exist. */
  getValuationFair(id: string): Promise<number | null>;
  /** Throws FeedbackError('ALREADY_REPORTED') on a second answer for the same valuation. */
  saveTransactionFeedback(f: {
    valuationId: string;
    type: TransactionType;
    priceMad: number;
    date: string;
  }): Promise<string>;
  today(): string;
}

export type FeedbackResult =
  | { status: 201; body: { ok: true } }
  | { status: 400 | 404 | 409 | 422; body: { error: ApiError } };

/** Reported prices outside [÷3, ×3] of our estimate are almost surely typos (or abuse). */
const PLAUSIBLE_RATIO = 3;
const MAX_FEEDBACK_AGE_DAYS = 730;

export async function handleFeedback(body: unknown, deps: FeedbackDeps): Promise<FeedbackResult> {
  const err = (status: 400 | 404 | 409 | 422, code: ApiErrorCode, message: string) =>
    ({ status, body: { error: { code, message } } }) as FeedbackResult;
  const parsed = feedbackRequestSchema.safeParse(body);
  if (!parsed.success) return err(400, 'VALIDATION_ERROR', 'Invalid request body');
  const f = parsed.data;

  const today = deps.today();
  const date = f.date ?? today;
  if (date > today || date < addDays(today, -MAX_FEEDBACK_AGE_DAYS)) {
    return err(422, 'VALIDATION_ERROR', 'Date must be within the last two years');
  }
  const fair = await deps.getValuationFair(f.valuationId);
  if (fair === null) return err(404, 'UNKNOWN_VALUATION', 'Unknown valuation');
  if (f.priceMAD > fair * PLAUSIBLE_RATIO || f.priceMAD < fair / PLAUSIBLE_RATIO) {
    return err(422, 'IMPLAUSIBLE_PRICE', 'Price is too far from the estimate');
  }
  try {
    await deps.saveTransactionFeedback({
      valuationId: f.valuationId,
      type: f.type,
      priceMad: f.priceMAD,
      date,
    });
  } catch (e) {
    if ((e as { code?: string }).code === 'ALREADY_REPORTED') {
      return err(409, 'ALREADY_REPORTED', 'Feedback already recorded for this valuation');
    }
    throw e;
  }
  return { status: 201, body: { ok: true } };
}

/** Current date in Morocco as YYYY-MM-DD. */
export function moroccoToday(now: Date = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'Africa/Casablanca' });
}
