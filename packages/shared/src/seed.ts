import { z } from 'zod';
import { BODIES, BRAND_TIERS, FUELS, GEARBOXES, SEGMENTS } from './enums';

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'expected a lowercase slug');
const optionalInt = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.coerce.number().int().min(min).max(max).optional(),
  );

/** One row of data/seed/catalog_versions.csv. */
export const catalogVersionRowSchema = z.object({
  version_key: slug,
  make: z.string().min(1),
  make_slug: slug,
  brand_tier: z.enum(BRAND_TIERS),
  model: z.string().min(1),
  model_slug: slug,
  generation: z.string().min(1),
  gen_year_start: z.coerce.number().int().min(1980).max(2100),
  gen_year_end: optionalInt(1980, 2100),
  version: z.string().min(1),
  engine: z.string().min(1),
  fuel: z.enum(FUELS),
  gearbox: z.enum(GEARBOXES),
  cv_fiscaux: optionalInt(1, 60),
  body: z.enum(BODIES),
  segment: z.enum(SEGMENTS),
  status: z.enum(['to_verify', 'verified']),
});
export type CatalogVersionRow = z.infer<typeof catalogVersionRowSchema>;

/** One row of data/seed/new_prices.csv. An empty price_mad means "still to fill in". */
export const newPriceRowSchema = z.object({
  version_key: slug,
  year: z.coerce.number().int().min(1980).max(2100),
  price_mad: optionalInt(1, 100_000_000),
  source: z.string(),
  source_url: z.union([z.literal(''), z.string().url()]),
  checked_at: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]),
});
export type NewPriceRow = z.infer<typeof newPriceRowSchema>;
