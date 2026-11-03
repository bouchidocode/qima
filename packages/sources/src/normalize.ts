import type { ListingRecord } from '@qima/shared';
import { slugify, tokens } from './text';
import type { CatalogMakeLike } from './types';

export type NormalizeResult =
  | { versionId: string; matchedBy: 'only-candidate' | 'version-text' }
  | {
      versionId: null;
      /** `not-priced`: the model is in the reference catalog but has no priced version yet. */
      reason: 'unknown-make' | 'unknown-model' | 'not-priced' | 'no-version' | 'ambiguous';
    };

/** Words that distinguish variants within a model: present on one side only → mismatch. */
const VARIANT_WORDS = ['stepway'];

/**
 * Maps a listing to a catalog version: make → model (by slug/name) → versions whose
 * generation covers the year and whose fuel/gearbox match, then by engine/version text.
 * Returns null rather than guessing when several versions remain equally likely.
 */
export function normalizeListing(
  record: ListingRecord,
  catalog: CatalogMakeLike[],
): NormalizeResult {
  const makeSlug = slugify(record.make);
  const make = catalog.find((m) => m.slug === makeSlug || slugify(m.name) === makeSlug);
  if (!make) return { versionId: null, reason: 'unknown-make' };

  // "Sandero Stepway" → model sandero; "Golf 7" → golf.
  const modelText = slugify(record.model);
  const model =
    make.models.find((m) => m.slug === modelText || slugify(m.name) === modelText) ??
    make.models.find((m) => modelText.split('-').includes(m.slug));
  if (!model) return { versionId: null, reason: 'unknown-model' };
  if (model.versions.length === 0) return { versionId: null, reason: 'not-priced' };

  const text = `${record.model} ${record.version ?? ''}`;
  const words = new Set(tokens(text));
  let candidates = model.versions.filter(
    (v) =>
      record.year >= v.yearStart &&
      record.year <= (v.yearEnd ?? Number.POSITIVE_INFINITY) &&
      (!record.fuel || v.fuel === record.fuel) &&
      (!record.gearbox || v.gearbox === record.gearbox),
  );
  // Variant words (Stepway…) must agree on both sides.
  candidates = candidates.filter((v) =>
    VARIANT_WORDS.every((w) => tokens(v.name).includes(w) === words.has(w)),
  );
  if (candidates.length === 0) return { versionId: null, reason: 'no-version' };
  if (candidates.length === 1) return { versionId: candidates[0]!.id, matchedBy: 'only-candidate' };

  // Score by shared engine/version tokens ("1.5", "dci", "85", "dsg"…).
  const scored = candidates
    .map((v) => ({
      v,
      score: tokens(`${v.engine} ${v.name}`).filter((t) => words.has(t)).length,
    }))
    .sort((a, b) => b.score - a.score);
  const [best, second] = scored;
  if (best!.score > 0 && best!.score > (second?.score ?? -1)) {
    return { versionId: best!.v.id, matchedBy: 'version-text' };
  }
  return { versionId: null, reason: 'ambiguous' };
}
