import {
  catalogVersionRowSchema,
  newPriceRowSchema,
  type CatalogVersionRow,
  type NewPriceRow,
} from '@qima/shared';
import { parse } from 'csv-parse/sync';
import type { z } from 'zod';

export interface SeedReport {
  versions: CatalogVersionRow[];
  prices: NewPriceRow[];
  errors: string[];
  /** Price rows with an empty price_mad (template rows still to fill). */
  missingPrices: number;
}

function parseRows<S extends z.ZodTypeAny>(
  file: string,
  csv: string,
  schema: S,
  errors: string[],
): z.infer<S>[] {
  const records = parse(csv, { columns: true, skip_empty_lines: true, trim: true }) as unknown[];
  const rows: z.infer<S>[] = [];
  records.forEach((record, i) => {
    const result = schema.safeParse(record);
    if (result.success) {
      rows.push(result.data);
      return;
    }
    // +2: header line + 1-based line numbers
    for (const issue of result.error.issues) {
      errors.push(`${file}:${i + 2} ${issue.path.join('.')}: ${issue.message}`);
    }
  });
  return rows;
}

/** Validates the seed CSVs (contents passed in, no I/O) and cross-checks their keys. */
export function checkSeed(catalogCsv: string, pricesCsv: string): SeedReport {
  const errors: string[] = [];
  const versions = parseRows('catalog_versions.csv', catalogCsv, catalogVersionRowSchema, errors);
  const prices = parseRows('new_prices.csv', pricesCsv, newPriceRowSchema, errors);

  const keys = new Set<string>();
  for (const v of versions) {
    if (keys.has(v.version_key)) errors.push(`catalog_versions.csv: duplicate ${v.version_key}`);
    keys.add(v.version_key);
    if (v.gen_year_end !== undefined && v.gen_year_end < v.gen_year_start) {
      errors.push(`catalog_versions.csv: ${v.version_key} ends before it starts`);
    }
  }

  const seen = new Set<string>();
  for (const p of prices) {
    if (!keys.has(p.version_key)) {
      errors.push(`new_prices.csv: unknown version_key ${p.version_key}`);
    }
    const id = `${p.version_key}|${p.year}|${p.source}`;
    if (seen.has(id)) errors.push(`new_prices.csv: duplicate ${id}`);
    seen.add(id);
    if (p.price_mad !== undefined && !p.source) {
      errors.push(`new_prices.csv: ${p.version_key} ${p.year} has a price but no source`);
    }
  }

  return {
    versions,
    prices,
    errors,
    missingPrices: prices.filter((p) => p.price_mad === undefined).length,
  };
}
