import type { CatalogVersionRow, NewPriceRow } from '@qima/shared';

/**
 * Identity of a car as printed on a Moroccan carte grise: make, model ("type" / commercial
 * name), energy, fiscal horsepower and year of first registration. The gearbox, the trim
 * and the power in hp are NOT on the card, so they cannot be part of the key.
 */
export interface CardKey {
  make: string;
  model: string;
  energy: string;
  /** Null when unknown (e.g. a listing that does not state it). */
  cvFiscaux: number | null;
  firstRegistrationYear: number;
}

export const formatCardKey = (k: CardKey) =>
  `${k.make}|${k.model}|${k.energy}|${k.cvFiscaux ?? '?'}|${k.firstRegistrationYear}`;

export type Resolution =
  | { status: 'unique'; versionKey: string }
  | { status: 'ambiguous'; candidates: string[] }
  | { status: 'none' };

/**
 * Catalog versions a card key can be: same make/model, a generation that covers the year,
 * same energy, and the same fiscal hp when both sides know it.
 */
export function resolveCardKey(
  k: CardKey,
  catalog: CatalogVersionRow[],
  /** Asked in the form (not on the card): narrows manual vs automatic versions. */
  gearbox?: string,
): Resolution {
  const candidates = catalog.filter(
    (v) =>
      v.make_slug === k.make &&
      v.model_slug === k.model &&
      v.fuel === k.energy &&
      k.firstRegistrationYear >= v.gen_year_start &&
      k.firstRegistrationYear <= (v.gen_year_end ?? Number.POSITIVE_INFINITY) &&
      (k.cvFiscaux === null || v.cv_fiscaux === undefined || v.cv_fiscaux === k.cvFiscaux) &&
      (gearbox === undefined || v.gearbox === gearbox),
  );
  if (candidates.length === 0) return { status: 'none' };
  if (candidates.length === 1) return { status: 'unique', versionKey: candidates[0]!.version_key };
  return { status: 'ambiguous', candidates: candidates.map((c) => c.version_key).sort() };
}

export interface MatchReport {
  rows: number;
  /** Share of rows whose card key resolves to exactly their own version. */
  matchRate: number;
  ambiguous: { key: string; candidates: string[]; rows: number }[];
  /** Catalog versions with a fiscal hp, i.e. that a full card key can confirm. */
  versionsWithCv: number;
  versions: number;
}

/**
 * Self-test on our data: for every known (version, year) price row, build the card key
 * that car would have and check that it resolves back to that version alone.
 * `withCv` simulates cards carrying the fiscal hp when the catalog knows it.
 */
export function matchRate(
  catalog: CatalogVersionRow[],
  prices: NewPriceRow[],
  withCv: boolean,
  withGearbox = false,
): MatchReport {
  const byKey = new Map(catalog.map((v) => [v.version_key, v]));
  const ambiguous = new Map<string, { candidates: string[]; rows: number }>();
  let ok = 0;
  let total = 0;
  for (const p of prices) {
    const v = byKey.get(p.version_key);
    if (!v) continue;
    total++;
    const key: CardKey = {
      make: v.make_slug,
      model: v.model_slug,
      energy: v.fuel,
      cvFiscaux: withCv ? (v.cv_fiscaux ?? null) : null,
      firstRegistrationYear: p.year,
    };
    const r = resolveCardKey(key, catalog, withGearbox ? v.gearbox : undefined);
    if (r.status === 'unique' && r.versionKey === v.version_key) ok++;
    else if (r.status === 'ambiguous') {
      const id = formatCardKey(key);
      const prev = ambiguous.get(id);
      ambiguous.set(id, { candidates: r.candidates, rows: (prev?.rows ?? 0) + 1 });
    }
  }
  return {
    rows: total,
    matchRate: total ? ok / total : 0,
    ambiguous: [...ambiguous]
      .map(([key, a]) => ({ key, ...a }))
      .sort((a, b) => a.key.localeCompare(b.key)),
    versionsWithCv: catalog.filter((v) => v.cv_fiscaux !== undefined).length,
    versions: catalog.length,
  };
}
