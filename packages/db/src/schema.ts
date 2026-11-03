// Postgres schema (SPEC §8). Money columns are integer MAD.
// `listings` deliberately has no columns for seller names, phones or free-text descriptions:
// never store personal data from listings (CLAUDE.md, Law 09-08).
import {
  ACCIDENT_HISTORY,
  BODIES,
  BRAND_TIERS,
  FUELS,
  GEARBOXES,
  MA_NEW,
  MA_STATUSES,
  ORIGINS,
  PRICE_TYPES,
  SEGMENTS,
  SIZE_CLASSES,
  TRANSACTION_TYPES,
} from '@qima/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const fuelEnum = pgEnum('fuel', FUELS);
export const gearboxEnum = pgEnum('gearbox', GEARBOXES);
export const bodyEnum = pgEnum('body', BODIES);
export const segmentEnum = pgEnum('segment', SEGMENTS);
export const brandTierEnum = pgEnum('brand_tier', BRAND_TIERS);
export const originEnum = pgEnum('origin', ORIGINS);
export const priceTypeEnum = pgEnum('price_type', PRICE_TYPES);
export const maStatusEnum = pgEnum('ma_status', MA_STATUSES);
export const maNewEnum = pgEnum('ma_new', MA_NEW);
export const sizeClassEnum = pgEnum('size_class', SIZE_CLASSES);
export const accidentEnum = pgEnum('accident_history', ACCIDENT_HISTORY);
export const transactionTypeEnum = pgEnum('transaction_type', TRANSACTION_TYPES);

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

// ── Catalog ──────────────────────────────────────────────────────────────

export const makes = pgTable('makes', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  brandTier: brandTierEnum('brand_tier').notNull(),
  // Reference catalog (data/reference): null for makes only known from priced seeds.
  country: text('country'),
  /** Tier as written in the reference (includes `luxury`); `brand_tier` is the engine's. */
  referenceTier: text('reference_tier'),
  maStatus: maStatusEnum('ma_status'),
});

export const models = pgTable(
  'models',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    makeId: uuid('make_id')
      .notNull()
      .references(() => makes.id),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    // Reference catalog (data/reference). Years are global production years.
    body: bodyEnum('body'),
    sizeClass: sizeClassEnum('size_class'),
    yearStart: integer('year_start'),
    yearEnd: integer('year_end'),
    fuels: fuelEnum('fuels').array(),
    /** Sold new in Morocco today. */
    maNew: maNewEnum('ma_new'),
  },
  (t) => [uniqueIndex('models_make_slug_uq').on(t.makeId, t.slug)],
);

export const generations = pgTable(
  'generations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    modelId: uuid('model_id')
      .notNull()
      .references(() => models.id),
    name: text('name').notNull(),
    yearStart: integer('year_start').notNull(),
    /** Null while the generation is still sold new. */
    yearEnd: integer('year_end'),
    /** Chassis code (e.g. L52, Mk7), from the reference catalog. */
    code: text('code'),
  },
  (t) => [uniqueIndex('generations_model_name_uq').on(t.modelId, t.name)],
);

export const versions = pgTable(
  'versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    generationId: uuid('generation_id')
      .notNull()
      .references(() => generations.id),
    /** Stable key shared with data/seed CSVs, e.g. `dacia-logan-2-1-5-dci-90`. */
    key: text('key').notNull().unique(),
    name: text('name').notNull(),
    engine: text('engine').notNull(),
    fuel: fuelEnum('fuel').notNull(),
    gearbox: gearboxEnum('gearbox').notNull(),
    cvFiscaux: integer('cv_fiscaux'),
    body: bodyEnum('body').notNull(),
    segment: segmentEnum('segment').notNull(),
  },
  (t) => [index('versions_generation_idx').on(t.generationId)],
);

export const newPrices = pgTable(
  'new_prices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    versionId: uuid('version_id')
      .notNull()
      .references(() => versions.id),
    year: integer('year').notNull(),
    priceMad: integer('price_mad').notNull(),
    source: text('source').notNull(),
    sourceUrl: text('source_url'),
    checkedAt: date('checked_at'),
  },
  (t) => [
    uniqueIndex('new_prices_version_year_source_uq').on(t.versionId, t.year, t.source),
    check('new_prices_price_positive', sql`${t.priceMad} > 0`),
  ],
);

// ── Market data ──────────────────────────────────────────────────────────

export const listings = pgTable(
  'listings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    source: text('source').notNull(),
    externalId: text('external_id').notNull(),
    /** Null until the listing is normalized to a catalog version. */
    versionId: uuid('version_id').references(() => versions.id),
    rawMake: text('raw_make'),
    rawModel: text('raw_model'),
    /** Version/trim text as published (e.g. "1.5 dCi 90 Laureate"), kept to re-run normalization. */
    rawVersion: text('raw_version'),
    year: integer('year').notNull(),
    km: integer('km'),
    fuel: fuelEnum('fuel'),
    gearbox: gearboxEnum('gearbox'),
    city: text('city'),
    origin: originEnum('origin'),
    priceMad: integer('price_mad').notNull(),
    /** asking (listing), dealer_sale or trade_in (partner dealers' real prices). */
    priceType: priceTypeEnum('price_type').notNull().default('asking'),
    firstSeen: timestamp('first_seen', { withTimezone: true }).notNull(),
    lastSeen: timestamp('last_seen', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('listings_source_external_uq').on(t.source, t.externalId),
    index('listings_version_year_idx').on(t.versionId, t.year),
    index('listings_last_seen_idx').on(t.lastSeen),
    check('listings_price_positive', sql`${t.priceMad} > 0`),
  ],
);

/** User-reported real transaction prices ("I sold it at X"). */
export const transactions = pgTable(
  'transactions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    versionId: uuid('version_id').references(() => versions.id),
    valuationId: uuid('valuation_id').references(() => valuations.id),
    year: integer('year').notNull(),
    km: integer('km').notNull(),
    origin: originEnum('origin'),
    accident: accidentEnum('accident'),
    priceMad: integer('price_mad').notNull(),
    date: date('date').notNull(),
    type: transactionTypeEnum('type').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check('transactions_price_positive', sql`${t.priceMad} > 0`),
    // One "I sold / bought it at X" answer per valuation.
    uniqueIndex('transactions_valuation_uq').on(t.valuationId),
    index('transactions_version_year_idx').on(t.versionId, t.year),
  ],
);

// ── Valuations & engine config ───────────────────────────────────────────

export const valuations = pgTable(
  'valuations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    input: jsonb('input').notNull(),
    output: jsonb('output').notNull(),
    engineVersion: text('engine_version').notNull(),
    coefficientsVersion: text('coefficients_version').notNull(),
    /** Supabase auth.users id; null for anonymous valuations. */
    userId: uuid('user_id'),
    createdAt: createdAt(),
  },
  (t) => [index('valuations_user_idx').on(t.userId)],
);

/**
 * Engine coefficients, one row per scalar. `key` is a dotted path into the engine's
 * CoefficientSet (e.g. `condition.body.poor`); segment-specific values carry `segment`.
 * Only one `version` should have `active = true` at a time.
 */
export const coefficients = pgTable(
  'coefficients',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: text('key').notNull(),
    segment: segmentEnum('segment'),
    value: doublePrecision('value').notNull(),
    version: text('version').notNull(),
    active: boolean('active').notNull().default(false),
    note: text('note'),
    createdAt: createdAt(),
  },
  (t) => [
    unique('coefficients_key_segment_version_uq')
      .on(t.key, t.segment, t.version)
      .nullsNotDistinct(),
    index('coefficients_active_idx').on(t.active),
  ],
);
