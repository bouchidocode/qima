import type { CatalogVersionRow, NewPriceRow, ReferenceModelRow } from '@qima/shared';
import { parseDisplacement, parsePowerHp, type HedonicRow } from './hedonic';
import { referenceModelKey } from './reference';

/** Size class (A–F, S) per priced model key (make/model), from the reference catalog. */
export function sizeClassByModel(models: ReferenceModelRow[]): Map<string, string> {
  const out = new Map<string, string>();
  // Direct rows first, so an alias never overrides a model's own row.
  const sorted = [...models].sort(
    (a, b) =>
      Number(referenceModelKey(a.make_slug, a.slug) !== `${a.make_slug}/${a.slug}`) -
      Number(referenceModelKey(b.make_slug, b.slug) !== `${b.make_slug}/${b.slug}`),
  );
  for (const m of sorted) {
    const key = referenceModelKey(m.make_slug, m.slug);
    if (!out.has(key)) out.set(key, m.segment);
  }
  return out;
}

/** One row per known new price, with the version's features. */
export function buildHedonicRows(
  versions: CatalogVersionRow[],
  prices: NewPriceRow[],
  sizeClasses: Map<string, string>,
): { rows: HedonicRow[]; skipped: string[] } {
  const byKey = new Map(versions.map((v) => [v.version_key, v]));
  const rows: HedonicRow[] = [];
  const skipped: string[] = [];
  for (const p of prices) {
    const v = byKey.get(p.version_key);
    if (!v || p.price_mad === undefined) continue;
    const group = `${v.make_slug}/${v.model_slug}`;
    const sizeClass = sizeClasses.get(group);
    if (!sizeClass) {
      skipped.push(`${p.version_key}: no size class for ${group}`);
      continue;
    }
    rows.push({
      group,
      versionKey: v.version_key,
      brandTier: v.brand_tier,
      sizeClass,
      body: v.body,
      fuel: v.fuel,
      gearbox: v.gearbox,
      powerHp: parsePowerHp(v.version),
      displacementL: parseDisplacement(v.engine),
      year: p.year,
      priceMAD: p.price_mad,
    });
  }
  return { rows, skipped };
}
