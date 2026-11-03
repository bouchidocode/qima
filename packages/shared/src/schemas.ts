import { z } from 'zod';
import {
  ACCIDENT_HISTORY,
  BODIES,
  BRAND_TIERS,
  COLOURS,
  CONDITION_LEVELS,
  FACTOR_KEYS,
  FUELS,
  GEARBOXES,
  OPTIONS,
  ORIGINS,
  SEGMENTS,
  TYRE_STATES,
} from './enums';

/** Money is always an integer number of MAD. */
export const madSchema = z.number().int().nonnegative();

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'expected a lowercase slug');

/** What the user enters in the 3-step form (SPEC §3). */
export const valuationInputSchema = z.object({
  // Step 1 – identification
  make: slug,
  model: slug,
  versionId: z.string().uuid().optional(),
  yearOfRegistration: z.number().int().min(1980).max(2100),
  fuel: z.enum(FUELS),
  gearbox: z.enum(GEARBOXES),
  fiscalHp: z.number().int().min(1).max(60).optional(),
  body: z.enum(BODIES).optional(),
  // Step 2 – history
  mileageKm: z.number().int().min(0).max(1_500_000),
  origin: z.enum(ORIGINS),
  /** 1 = première main. */
  numberOfOwners: z.number().int().min(1).max(20),
  city: slug,
  serviceBook: z.boolean(),
  // Step 3 – condition
  bodyCondition: z.enum(CONDITION_LEVELS),
  mechanicalCondition: z.enum(CONDITION_LEVELS),
  accident: z.enum(ACCIDENT_HISTORY),
  tyres: z.enum(TYRE_STATES),
  options: z.array(z.enum(OPTIONS)).default([]),
  colour: z.enum(COLOURS),
});
export type ValuationInput = z.infer<typeof valuationInputSchema>;

/** Body of POST /api/v1/valuate: the API needs the catalog version to find the new price. */
export const valuateRequestSchema = valuationInputSchema.extend({ versionId: z.string().uuid() });
export type ValuateRequest = z.infer<typeof valuateRequestSchema>;

export const API_ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNKNOWN_VERSION',
  'NO_NEW_PRICE',
  'INVALID_YEAR',
  'NO_COEFFICIENTS',
  'UNKNOWN_VALUATION',
  'ALREADY_REPORTED',
  'IMPLAUSIBLE_PRICE',
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

/** Catalog facts about the vehicle, resolved by the caller (API) from the DB before calling the engine. */
export const vehicleContextSchema = z.object({
  segment: z.enum(SEGMENTS),
  brandTier: z.enum(BRAND_TIERS),
  /** Moroccan public new price for this version at the year of first registration. */
  newPriceMAD: madSchema.positive(),
  /** True when the new price was interpolated/guessed rather than taken from a price list. */
  newPriceIsEstimated: z.boolean().default(false),
});
export type VehicleContext = z.infer<typeof vehicleContextSchema>;

const rangeSchema = z.object({ low: madSchema, fair: madSchema, high: madSchema });

export const factorSchema = z.object({
  key: z.enum(FACTOR_KEYS),
  labelFr: z.string(),
  labelAr: z.string(),
  /** Multiplier applied at this step, minus 1, in percent (e.g. -12.5). */
  impactPct: z.number(),
  /** Change in MAD caused by this step (signed integer). */
  impactMAD: z.number().int(),
});
export type Factor = z.infer<typeof factorSchema>;

/** SPEC §4. */
export const valuationOutputSchema = z.object({
  privateSale: rangeSchema,
  tradeIn: rangeSchema,
  dealerRetail: z.object({ fair: madSchema }),
  confidence: z.number().min(0).max(1),
  factors: z.array(factorSchema),
  compsUsed: z.number().int().nonnegative(),
  engineVersion: z.string(),
  coefficientsVersion: z.string(),
});
export type ValuationOutput = z.infer<typeof valuationOutputSchema>;
