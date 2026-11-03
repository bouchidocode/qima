import { z } from 'zod';
import { FUELS, GEARBOXES, ORIGINS, PRICE_TYPES, TRANSACTION_TYPES } from './enums';

/**
 * Common shape every `sources/*` adapter produces (SPEC §6). `.strict()` rejects any
 * extra field, so seller names, phone numbers or free-text descriptions can never pass
 * through to storage (CLAUDE.md, Law 09-08).
 */
export const listingRecordSchema = z
  .object({
    source: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    externalId: z.string().trim().min(1).max(200),
    make: z.string().trim().min(1).max(60),
    model: z.string().trim().min(1).max(60),
    /** Version / trim text as published, e.g. "1.5 dCi 85 Ambiance". */
    version: z.string().trim().max(120).optional(),
    year: z.number().int().min(1980).max(2100),
    mileageKm: z.number().int().min(0).max(1_500_000).optional(),
    fuel: z.enum(FUELS).optional(),
    gearbox: z.enum(GEARBOXES).optional(),
    /** City as a slug (see CITIES); unknown cities become `autre`. */
    city: z.string().optional(),
    origin: z.enum(ORIGINS).optional(),
    /** Price, integer MAD; `priceType` says which kind (asking by default). */
    priceMAD: z.number().int().positive().max(20_000_000),
    priceType: z.enum(PRICE_TYPES).default('asking'),
    /** When the listing was observed, YYYY-MM-DD. */
    seenOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .strict();
export type ListingRecord = z.infer<typeof listingRecordSchema>;

/** Body of POST /api/v1/feedback ("I sold / bought it at X"). */
export const feedbackRequestSchema = z.object({
  valuationId: z.string().uuid(),
  type: z.enum(TRANSACTION_TYPES),
  priceMAD: z.number().int().positive().max(20_000_000),
  /** Defaults to today. */
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});
export type FeedbackRequest = z.infer<typeof feedbackRequestSchema>;
