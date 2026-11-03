import type { CoefficientValue, ResolvedVehicle } from '@qima/db';
import { fromCoefficientRows, valuate } from '@qima/engine';
import {
  valuateRequestSchema,
  type ApiErrorCode,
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
  const valuation = valuate(input, { vehicle: vehicleContext, coefficients, valuationDate: today });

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

/** Current date in Morocco as YYYY-MM-DD. */
export function moroccoToday(now: Date = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'Africa/Casablanca' });
}
