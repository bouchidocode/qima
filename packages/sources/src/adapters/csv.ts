import { listingRecordSchema, type ListingRecord } from '@qima/shared';
import { parse } from 'csv-parse/sync';
import { parseCity, parseFuel, parseGearbox, parseInteger, parseOrigin } from '../text';
import type { Rejected, SourceAdapter } from '../types';

/** Columns a manual CSV may contain. Anything else is refused (see PERSONAL_DATA_COLUMNS). */
export const CSV_COLUMNS = [
  'external_id',
  'make',
  'model',
  'version',
  'year',
  'mileage_km',
  'fuel',
  'gearbox',
  'city',
  'origin',
  'price_mad',
  'seen_on',
] as const;

/** Column names that suggest personal data: the whole file is refused if one is present. */
const PERSONAL_DATA_COLUMNS =
  /^(name|nom|prenom|seller|vendeur|owner|proprietaire|phone|tel|telephone|mobile|gsm|whatsapp|email|e-mail|mail|contact|address|adresse|description|url|link|lien)$/i;

/**
 * Manual CSV import (SPEC §6 "manual CSV import"): partner exports, hand-collected data.
 * `text` is the file content; `defaultSeenOn` is used when a row has no `seen_on`.
 */
export function csvSource(options: {
  name: string;
  text: string;
  defaultSeenOn: string;
}): SourceAdapter {
  return {
    name: options.name,
    async *read() {
      const rows = parse(options.text, {
        columns: (header: string[]) => header.map((h) => h.trim().toLowerCase()),
        skip_empty_lines: true,
        trim: true,
        bom: true,
      }) as Record<string, string>[];

      const header = Object.keys(rows[0] ?? {});
      const personal = header.filter((h) => PERSONAL_DATA_COLUMNS.test(h));
      if (personal.length > 0) {
        throw new Error(
          `Refusing CSV with personal-data columns (${personal.join(', ')}). Remove them first.`,
        );
      }
      const unknown = header.filter((h) => !(CSV_COLUMNS as readonly string[]).includes(h));
      if (unknown.length > 0) throw new Error(`Unknown CSV columns: ${unknown.join(', ')}`);

      for (const [i, row] of rows.entries()) {
        yield toRecord(options.name, row, options.defaultSeenOn, `line ${i + 2}`);
      }
    },
  };
}

function toRecord(
  source: string,
  row: Record<string, string>,
  defaultSeenOn: string,
  ref: string,
): ListingRecord | Rejected {
  const optional = (s: string | undefined) => (s ? s : undefined);
  const candidate = {
    source,
    externalId: row.external_id,
    make: row.make,
    model: row.model,
    version: optional(row.version),
    year: parseInteger(row.year),
    mileageKm: parseInteger(row.mileage_km),
    fuel: parseFuel(row.fuel),
    gearbox: parseGearbox(row.gearbox),
    city: parseCity(row.city),
    origin: parseOrigin(row.origin),
    priceMAD: parseInteger(row.price_mad),
    seenOn: optional(row.seen_on) ?? defaultSeenOn,
  };
  const parsed = listingRecordSchema.safeParse(
    Object.fromEntries(Object.entries(candidate).filter(([, v]) => v !== undefined)),
  );
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0]!;
  return { ref, reason: `${issue.path.join('.') || 'row'}: ${issue.message}` };
}
