// Domain enums shared by the engine, the DB schema and the forms.
// Values are stable storage keys: never rename one without a migration.

/** `phev` = plug-in hybrid (also used for range extenders). */
export const FUELS = ['petrol', 'diesel', 'hybrid', 'phev', 'electric'] as const;
export type Fuel = (typeof FUELS)[number];

export const GEARBOXES = ['manual', 'automatic'] as const;
export type Gearbox = (typeof GEARBOXES)[number];

export const BODIES = [
  'hatchback',
  'sedan',
  'suv',
  'estate',
  'mpv',
  'van',
  'pickup',
  'coupe',
  'cabrio',
] as const;
export type Body = (typeof BODIES)[number];

/** A = city car, B = small, C = compact, D = large, SUV, LCV = light commercial (Kangoo…). */
export const SEGMENTS = ['A', 'B', 'C', 'D', 'SUV', 'LCV'] as const;
export type Segment = (typeof SEGMENTS)[number];

export const BRAND_TIERS = ['budget', 'mainstream', 'premium'] as const;
export type BrandTier = (typeof BRAND_TIERS)[number];

/** SPEC §3: maroc = first registered in Morocco, dedouanee = customs-cleared import, ww_importee = import still on WW plates. */
export const ORIGINS = ['maroc', 'dedouanee', 'ww_importee'] as const;
export type Origin = (typeof ORIGINS)[number];

export const CONDITION_LEVELS = ['excellent', 'good', 'fair', 'poor'] as const;
export type ConditionLevel = (typeof CONDITION_LEVELS)[number];

export const ACCIDENT_HISTORY = ['none', 'minor', 'major'] as const;
export type AccidentHistory = (typeof ACCIDENT_HISTORY)[number];

export const TYRE_STATES = ['good', 'worn', 'replace'] as const;
export type TyreState = (typeof TYRE_STATES)[number];

export const OPTIONS = ['auto_ac', 'gps', 'leather', 'camera', 'sunroof'] as const;
export type CarOption = (typeof OPTIONS)[number];

export const COLOURS = [
  'white',
  'black',
  'grey',
  'silver',
  'blue',
  'red',
  'beige',
  'other',
] as const;
export type Colour = (typeof COLOURS)[number];

/** Cities offered in the form. `autre` (any other city) uses the default city coefficient. */
export const CITIES = [
  'casablanca',
  'rabat',
  'sale',
  'marrakech',
  'fes',
  'tanger',
  'agadir',
  'meknes',
  'oujda',
  'kenitra',
  'tetouan',
  'el-jadida',
  'beni-mellal',
  'nador',
  'autre',
] as const;
export type City = (typeof CITIES)[number];

/**
 * What a market price is. `asking`: a listing's asking price. `dealer_sale`: price a dealer
 * actually sold the car for (retail). `trade_in`: price a dealer paid for it (reprise).
 * The engine brings each one to private-sale transaction level with the coefficients.
 */
export const PRICE_TYPES = ['asking', 'dealer_sale', 'trade_in'] as const;
export type PriceType = (typeof PRICE_TYPES)[number];

export const TRANSACTION_TYPES = ['sale', 'purchase'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

/** Keys of the factors returned in a valuation, in the order the engine applies them. */
export const FACTOR_KEYS = [
  'age',
  'mileage',
  'body',
  'mechanical',
  'accident',
  'tyres',
  'origin',
  'owners',
  'serviceBook',
  'city',
  'gearbox',
  'colour',
  'options',
  'newPriceCap',
  'marketComps',
] as const;
export type FactorKey = (typeof FACTOR_KEYS)[number];

// ── Reference catalog (data/reference) ──

/** Whether a make is sold new in Morocco today. */
export const MA_STATUSES = ['current', 'left', 'not_official'] as const;
export type MaStatus = (typeof MA_STATUSES)[number];

/** Whether a model is sold new in Morocco today (`unverified` = probably, not checked). */
export const MA_NEW = ['yes', 'no', 'unverified'] as const;
export type MaNew = (typeof MA_NEW)[number];

/** Size class of a model (S = sports car). Distinct from the engine's pricing `Segment`. */
export const SIZE_CLASSES = ['A', 'B', 'C', 'D', 'E', 'F', 'S'] as const;
export type SizeClass = (typeof SIZE_CLASSES)[number];
