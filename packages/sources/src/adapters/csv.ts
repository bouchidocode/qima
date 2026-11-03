import { parse } from 'csv-parse/sync';
import { listingRecordSchema, PRICE_TYPES, type ListingRecord, type PriceType } from '@qima/shared';
import {
  parseCity,
  parseDate,
  parseFuel,
  parseGearbox,
  parseInteger,
  parseOrigin,
  parsePriceType,
  slugify,
} from '../text';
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
  'price_type',
  'seen_on',
] as const;
type CsvColumn = (typeof CSV_COLUMNS)[number];

/** Headers partners commonly use (French exports), after slugify with `_`. */
const COLUMN_ALIASES: Record<string, CsvColumn> = {
  id: 'external_id',
  ref: 'external_id',
  reference: 'external_id',
  marque: 'make',
  modele: 'model',
  finition: 'version',
  motorisation: 'version',
  annee: 'year',
  annee_modele: 'year',
  mise_en_circulation: 'year',
  annee_mise_en_circulation: 'year',
  kilometrage: 'mileage_km',
  km: 'mileage_km',
  carburant: 'fuel',
  energie: 'fuel',
  boite: 'gearbox',
  boite_de_vitesses: 'gearbox',
  transmission: 'gearbox',
  ville: 'city',
  origine: 'origin',
  prix: 'price_mad',
  prix_dh: 'price_mad',
  prix_mad: 'price_mad',
  type_prix: 'price_type',
  type_de_prix: 'price_type',
  date: 'seen_on',
  date_vente: 'seen_on',
  date_annonce: 'seen_on',
};

/** "Prix (DH)" → "prix_dh", "Année" → "annee", then alias → canonical column. */
export function canonicalColumn(header: string): string {
  const key = slugify(header).replace(/-/g, '_');
  return COLUMN_ALIASES[key] ?? key;
}

/**
 * Words that mark a column as personal data or as an identifier that leads back to an
 * owner (plate, VIN). If any word of a column name is one of these, the whole file is
 * refused: "N° de châssis", "Tel. client", "Nom vendeur"…
 */
const PERSONAL_DATA_WORDS = new Set([
  'name',
  'nom',
  'prenom',
  'seller',
  'vendeur',
  'owner',
  'proprietaire',
  'client',
  'acheteur',
  'phone',
  'tel',
  'telephone',
  'mobile',
  'gsm',
  'whatsapp',
  'email',
  'mail',
  'contact',
  'address',
  'adresse',
  'cin',
  'cni',
  'description',
  'commentaire',
  'url',
  'link',
  'lien',
  'immatriculation',
  'matricule',
  'plaque',
  'vin',
  'chassis',
]);

export function isPersonalDataColumn(canonical: string): boolean {
  return canonical.split('_').some((w) => PERSONAL_DATA_WORDS.has(w));
}

/**
 * Manual CSV import (SPEC §6 "manual CSV import"): partner exports, hand-collected data.
 * Accepts `,` or `;` separators and common French headers. `defaultSeenOn` /
 * `defaultPriceType` apply to rows without a `seen_on` / `price_type` value.
 */
export function csvSource(options: {
  name: string;
  text: string;
  defaultSeenOn: string;
  defaultPriceType?: PriceType;
}): SourceAdapter {
  return {
    name: options.name,
    async *read() {
      const firstLine = options.text.split(/\r?\n/, 1)[0] ?? '';
      const delimiter =
        (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
      const rows = parse(options.text, {
        delimiter,
        columns: (header: string[]) => header.map(canonicalColumn),
        skip_empty_lines: true,
        trim: true,
        bom: true,
      }) as Record<string, string>[];

      const header = Object.keys(rows[0] ?? {});
      const personal = header.filter(isPersonalDataColumn);
      if (personal.length > 0) {
        throw new Error(
          `Refusing CSV with personal-data columns (${personal.join(', ')}). Remove them first.`,
        );
      }
      const unknown = header.filter((h) => !(CSV_COLUMNS as readonly string[]).includes(h));
      if (unknown.length > 0) throw new Error(`Unknown CSV columns: ${unknown.join(', ')}`);

      for (const [i, row] of rows.entries()) {
        yield toRecord(options.name, row, options, `line ${i + 2}`);
      }
    },
  };
}

function toRecord(
  source: string,
  row: Record<string, string>,
  defaults: { defaultSeenOn: string; defaultPriceType?: PriceType },
  ref: string,
): ListingRecord | Rejected {
  const optional = (s: string | undefined) => (s ? s : undefined);
  const priceType = row.price_type
    ? parsePriceType(row.price_type)
    : (defaults.defaultPriceType ?? 'asking');
  if (!priceType) {
    return {
      ref,
      reason: `priceType: "${row.price_type}" is not one of ${PRICE_TYPES.join(', ')}`,
    };
  }
  const seenOn = row.seen_on ? parseDate(row.seen_on) : defaults.defaultSeenOn;
  if (!seenOn) return { ref, reason: `seenOn: "${row.seen_on}" is not a date` };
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
    priceType,
    seenOn,
  };
  const parsed = listingRecordSchema.safeParse(
    Object.fromEntries(Object.entries(candidate).filter(([, v]) => v !== undefined)),
  );
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0]!;
  return { ref, reason: `${issue.path.join('.') || 'row'}: ${issue.message}` };
}
