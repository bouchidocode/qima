import { z } from 'zod';
import { MA_NEW, MA_STATUSES, SIZE_CLASSES, type BrandTier, type Body, type Fuel } from './enums';

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'expected a lowercase slug');
const optionalYear = z.preprocess(
  (v) => (v === '' ? undefined : v),
  z.coerce.number().int().min(1945).max(2100).optional(),
);

// Raw vocabulary of data/reference/*.csv, mapped to Qima's on import.
const REFERENCE_BODIES = [
  'city',
  'hatch',
  'sedan',
  'wagon',
  'suv',
  'mpv',
  'pickup',
  'van',
  'coupe',
  'cabrio',
] as const;
const REFERENCE_FUELS = ['essence', 'diesel', 'hybride', 'phev', 'electrique', 'erev'] as const;
const REFERENCE_TIERS = ['budget', 'mainstream', 'premium', 'luxury'] as const;

export const referenceMakeRowSchema = z.object({
  slug,
  name: z.string().min(1),
  country: z.string().regex(/^[A-Z]{2}$/),
  tier: z.enum(REFERENCE_TIERS),
  ma_status: z.enum(MA_STATUSES),
});
export type ReferenceMakeRow = z.infer<typeof referenceMakeRowSchema>;

export const referenceModelRowSchema = z.object({
  make_slug: slug,
  slug,
  name: z.string().min(1),
  body: z.enum(REFERENCE_BODIES),
  segment: z.enum(SIZE_CLASSES),
  year_start: z.coerce.number().int().min(1945).max(2100),
  year_end: optionalYear,
  fuels: z
    .string()
    .transform((s) => s.split(';'))
    .pipe(z.array(z.enum(REFERENCE_FUELS)).min(1)),
  ma_new: z.enum(MA_NEW),
});
export type ReferenceModelRow = z.infer<typeof referenceModelRowSchema>;

export const referenceGenerationRowSchema = z.object({
  make_slug: slug,
  model_slug: slug,
  slug,
  name: z.string().min(1),
  code: z.string(),
  year_start: z.coerce.number().int().min(1945).max(2100),
  year_end: optionalYear,
});
export type ReferenceGenerationRow = z.infer<typeof referenceGenerationRowSchema>;

const BODY_MAP: Record<(typeof REFERENCE_BODIES)[number], Body> = {
  city: 'hatchback',
  hatch: 'hatchback',
  sedan: 'sedan',
  wagon: 'estate',
  suv: 'suv',
  mpv: 'mpv',
  pickup: 'pickup',
  van: 'van',
  coupe: 'coupe',
  cabrio: 'cabrio',
};
const FUEL_MAP: Record<(typeof REFERENCE_FUELS)[number], Fuel> = {
  essence: 'petrol',
  diesel: 'diesel',
  hybride: 'hybrid',
  phev: 'phev',
  electrique: 'electric',
  erev: 'phev',
};

export const mapReferenceBody = (b: ReferenceModelRow['body']): Body => BODY_MAP[b];
export const mapReferenceFuels = (fuels: ReferenceModelRow['fuels']): Fuel[] => [
  ...new Set(fuels.map((f) => FUEL_MAP[f])),
];
/** The engine has three brand tiers; `luxury` depreciates like `premium` until calibrated. */
export const mapReferenceTier = (t: ReferenceMakeRow['tier']): BrandTier =>
  t === 'luxury' ? 'premium' : t;

/** Reference models folded into a priced catalog model (`make/slug` → `slug`). */
export const REFERENCE_MODEL_ALIASES: Record<string, string> = {
  'dacia/sandero-stepway': 'sandero',
  'byd/seal-u-dm-i-sealion-6': 'seal-u',
};
