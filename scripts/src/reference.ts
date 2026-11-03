import {
  REFERENCE_MODEL_ALIASES,
  referenceGenerationRowSchema,
  referenceMakeRowSchema,
  referenceModelRowSchema,
  type CatalogVersionRow,
  type ReferenceGenerationRow,
  type ReferenceMakeRow,
  type ReferenceModelRow,
} from '@qima/shared';
import { parse } from 'csv-parse/sync';
import type { z } from 'zod';

export interface ReferenceData {
  makes: ReferenceMakeRow[];
  models: ReferenceModelRow[];
  generations: ReferenceGenerationRow[];
}

export interface ReferenceReport extends ReferenceData {
  errors: string[];
  /** Priced catalog models (data/seed) missing from the reference: they still import fine. */
  warnings: string[];
}

function rows<S extends z.ZodTypeAny>(file: string, csv: string, schema: S, errors: string[]) {
  const out: z.infer<S>[] = [];
  (parse(csv, { columns: true, skip_empty_lines: true, trim: true }) as unknown[]).forEach(
    (record, i) => {
      const r = schema.safeParse(record);
      if (r.success) out.push(r.data);
      else
        errors.push(
          `${file}:${i + 2} ${r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`,
        );
    },
  );
  return out;
}

/** Model key after aliases (e.g. `dacia/sandero-stepway` → `dacia/sandero`). */
export function referenceModelKey(makeSlug: string, modelSlug: string): string {
  return `${makeSlug}/${REFERENCE_MODEL_ALIASES[`${makeSlug}/${modelSlug}`] ?? modelSlug}`;
}

/** Validates data/reference/*.csv (contents passed in) and checks that keys line up. */
export function checkReference(
  csv: { makes: string; models: string; generations: string },
  priced: CatalogVersionRow[] = [],
): ReferenceReport {
  const errors: string[] = [];
  const makes = rows('makes.csv', csv.makes, referenceMakeRowSchema, errors);
  const models = rows('models.csv', csv.models, referenceModelRowSchema, errors);
  const generations = rows(
    'generations.csv',
    csv.generations,
    referenceGenerationRowSchema,
    errors,
  );

  const makeSlugs = new Set<string>();
  for (const m of makes) {
    if (makeSlugs.has(m.slug)) errors.push(`makes.csv: duplicate ${m.slug}`);
    makeSlugs.add(m.slug);
  }
  const modelKeys = new Set<string>();
  for (const m of models) {
    const key = `${m.make_slug}/${m.slug}`;
    if (!makeSlugs.has(m.make_slug)) errors.push(`models.csv: ${key} has an unknown make`);
    if (modelKeys.has(key)) errors.push(`models.csv: duplicate ${key}`);
    if (m.year_end !== undefined && m.year_end < m.year_start) {
      errors.push(`models.csv: ${key} ends before it starts`);
    }
    modelKeys.add(key);
  }
  const genKeys = new Set<string>();
  for (const g of generations) {
    const key = `${g.make_slug}/${g.model_slug}/${g.slug}`;
    if (!modelKeys.has(`${g.make_slug}/${g.model_slug}`)) {
      errors.push(`generations.csv: ${key} has an unknown model`);
    }
    if (genKeys.has(key)) errors.push(`generations.csv: duplicate ${key}`);
    genKeys.add(key);
  }

  const aliased = new Set(models.map((m) => referenceModelKey(m.make_slug, m.slug)));
  const warnings = [...new Set(priced.map((v) => `${v.make_slug}/${v.model_slug}`))]
    .filter((k) => !aliased.has(k))
    .map((k) => `priced model ${k} is not in the reference catalog`);
  return { makes, models, generations, errors, warnings };
}

/** Years shared by two ranges (open end = still running); ≥ 1 means they overlap. */
export function overlapYears(
  a: { start: number; end: number | null },
  b: { start: number; end: number | null },
  thisYear: number,
): number {
  return Math.min(a.end ?? thisYear, b.end ?? thisYear) - Math.max(a.start, b.start);
}
