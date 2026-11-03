import type { ListingRecord } from '@qima/shared';

/** A record the adapter could not turn into a ListingRecord, with the reason. */
export interface Rejected {
  ref: string;
  reason: string;
}

/**
 * A listing source (SPEC §6). Each adapter reads its own raw format and maps it to the
 * common ListingRecord; the importer validates, normalizes and stores the result, so a
 * source can be added or replaced without touching the engine.
 *
 * ⚠️ Website adapters require a terms-of-use / robots.txt check and explicit approval
 * before they are written (CLAUDE.md). Prefer partner feeds and data licences.
 */
export interface SourceAdapter {
  /** Stable slug stored in `listings.source`, e.g. `csv-manual`, `partner-x`. */
  readonly name: string;
  read(): AsyncIterable<ListingRecord | Rejected>;
}

export const isRejected = (r: ListingRecord | Rejected): r is Rejected => 'reason' in r;

/** Catalog shape the normalizer needs (structurally compatible with @qima/db listCatalog). */
export interface CatalogMakeLike {
  slug: string;
  name: string;
  models: {
    slug: string;
    name: string;
    versions: {
      id: string;
      name: string;
      engine: string;
      generation: string;
      yearStart: number;
      yearEnd: number | null;
      fuel: string;
      gearbox: string;
    }[];
  }[];
}
