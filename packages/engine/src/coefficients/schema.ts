import {
  ACCIDENT_HISTORY,
  BRAND_TIERS,
  COLOURS,
  CONDITION_LEVELS,
  FUELS,
  GEARBOXES,
  OPTIONS,
  ORIGINS,
  SEGMENTS,
  TYRE_STATES,
} from '@qima/shared';
import { z } from 'zod';

/** A z.object with one positive multiplier per enum value. */
function multipliers<const T extends readonly [string, ...string[]]>(keys: T) {
  return z.object(
    Object.fromEntries(keys.map((k) => [k, z.number().positive()])) as {
      [K in T[number]]: z.ZodNumber;
    },
  );
}

function perEnum<const T extends readonly [string, ...string[]], S extends z.ZodTypeAny>(
  keys: T,
  schema: S,
) {
  return z.object(Object.fromEntries(keys.map((k) => [k, schema])) as { [K in T[number]]: S });
}

const rate = z.number().min(0).max(1);

const depreciationParams = z.object({
  /** Share of value lost over the first year. */
  firstYearDrop: rate,
  /** Compound share of value lost each following year. */
  annualRate: rate,
  /** Residual value never goes below this share of the new price. */
  floor: rate,
});

/**
 * Every tunable number used by engine v1. These are starting assumptions (SPEC §5),
 * stored versioned in the `coefficients` table and calibrated in v2.
 */
export const coefficientSetSchema = z.object({
  version: z.string().min(1),
  depreciation: perEnum(SEGMENTS, depreciationParams),
  /** Multiplies `annualRate` by brand tier (Dacia holds value better in Morocco). */
  brandTierAnnualRateMultiplier: multipliers(BRAND_TIERS),
  expectedKmPerYear: multipliers(FUELS),
  mileage: z.object({
    /** Value lost per 10,000 km above the expected mileage. */
    penaltyPer10kAbove: rate,
    /** Value gained per 10,000 km below the expected mileage. */
    bonusPer10kBelow: rate,
    min: z.number().positive(),
    max: z.number().positive(),
  }),
  condition: z.object({
    body: multipliers(CONDITION_LEVELS),
    mechanical: multipliers(CONDITION_LEVELS),
    accident: multipliers(ACCIDENT_HISTORY),
    tyres: multipliers(TYRE_STATES),
  }),
  market: z.object({
    origin: multipliers(ORIGINS),
    owners: z.object({
      one: z.number().positive(),
      two: z.number().positive(),
      three: z.number().positive(),
      fourPlus: z.number().positive(),
    }),
    serviceBook: z.object({ yes: z.number().positive(), no: z.number().positive() }),
    /** City slug → multiplier. Cities not listed use `default`. */
    city: z.record(z.number().positive()).refine((c) => 'default' in c, 'city.default is required'),
    gearbox: multipliers(GEARBOXES),
    colour: multipliers(COLOURS),
    /** Additive bonus per option, capped by `optionsMaxBonus`. */
    options: perEnum(OPTIONS, rate),
    optionsMaxBonus: rate,
  }),
  confidence: z.object({
    base: rate,
    estimatedNewPricePenalty: rate,
    oldAgeYears: z.number().positive(),
    oldAgePenalty: rate,
    /** |km − expected| / expected above this ratio counts as unusual mileage. */
    unusualKmRatio: z.number().positive(),
    unusualKmPenalty: rate,
    majorAccidentPenalty: rate,
    min: rate,
    max: rate,
  }),
  /** Half-width of the range as a share of fair, interpolated linearly on confidence. */
  spread: z.object({ atZeroConfidence: rate, atFullConfidence: rate }),
  /** Trade-in = fair × (1 − dealerMargin[segment]). */
  dealerMargin: perEnum(SEGMENTS, rate),
  /** Dealer retail = fair × (1 + retailMargin). */
  retailMargin: rate,
  /** A used car's fair price never exceeds this share of its new price. */
  maxShareOfNewPrice: z.number().positive().max(1.5),
  /** Engine v2: market comparables (listings + user-reported transactions). */
  comps: z.object({
    /** Listing (asking) price × (1 − discount) ≈ transaction price. Not applied to transactions. */
    listingToTransactionDiscount: rate,
    /** Number of comps at which the comps estimate gets full weight (w = min(1, n / this)). */
    compsForFullWeight: z.number().int().positive(),
    /** Comps must be within ± this many registration years. */
    yearWindow: z.number().int().min(0),
    /** Comps must be within ± this share of the subject's mileage… */
    kmWindowPct: rate,
    /** …or within this many km, whichever is larger. */
    kmWindowMinKm: z.number().int().min(0),
    maxComps: z.number().int().positive(),
    /** Ignore listings/transactions observed longer ago than this. */
    maxObservationAgeDays: z.number().int().positive(),
    /** Ranking penalty for a comp of another version of the same generation (1 = one year apart). */
    differentVersionDistance: z.number().min(0),
    /** Confidence added at full comps weight. */
    confidenceBoost: rate,
    /** Relative IQR of normalized comp prices above which comps are considered noisy… */
    dispersionThreshold: z.number().positive(),
    /** …and confidence is reduced by this much. */
    dispersionPenalty: rate,
  }),
});

export type CoefficientSet = z.infer<typeof coefficientSetSchema>;
