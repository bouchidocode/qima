import type { ReferenceMakeRow, ReferenceModelRow } from '@qima/shared';
import { mapReferenceBody, mapReferenceFuels, mapReferenceTier } from '@qima/shared';
import type { HedonicRow } from './hedonic';
import { referenceModelKey } from './reference';

export interface VolumeRow {
  make_slug: string;
  model_slug: string;
  units: number;
}

/** Who to ask for a licence on a make's new prices (docs/partners/demandes-licence.md). */
export const IMPORTERS: Record<string, string> = {
  dacia: 'Renault Maroc',
  renault: 'Renault Maroc',
  volkswagen: 'CAC',
  audi: 'CAC',
  skoda: 'CAC',
  seat: 'CAC',
  cupra: 'CAC',
  porsche: 'CAC',
  hyundai: 'Global Engines (Hyundai Maroc)',
  kia: 'Bamotors (Kia Maroc)',
  toyota: 'Toyota du Maroc',
  lexus: 'Toyota du Maroc',
  opel: 'SMAA (Auto Hall)',
  mg: 'Jameel Motors (MG)',
  peugeot: 'SOPRIAM (official site usable)',
  citroen: 'SOPRIAM (official site usable)',
  nissan: 'Nissan (official site usable)',
  byd: 'Auto Nejma (official site usable)',
};

export interface PriorityRow {
  rank: number;
  model: string;
  name: string;
  units: number;
  /** Share of the volume proxy covered once this and every model above it are priced. */
  cumulativeCoverage: number;
  askWho: string;
  /** Features the hedonic model has never seen: a real price here also improves it. */
  hedonicGaps: string[];
}

export interface PriorityReport {
  totalUnits: number;
  /** Share of the volume proxy already covered by priced models. */
  coveredNow: number;
  rows: PriorityRow[];
}

/**
 * Ranks unpriced models by volume × used-market activity (activity defaults to 1 until
 * real used-market data exists) and shows the coverage each one adds.
 */
export function rankPriorities(input: {
  volumes: VolumeRow[];
  activity?: Map<string, number>;
  pricedModels: Set<string>;
  makes: ReferenceMakeRow[];
  models: ReferenceModelRow[];
  training: HedonicRow[];
}): PriorityReport {
  const units = new Map<string, number>();
  for (const v of input.volumes) {
    const key = referenceModelKey(v.make_slug, v.model_slug);
    units.set(key, (units.get(key) ?? 0) + v.units * (input.activity?.get(key) ?? 1));
  }
  const totalUnits = [...units.values()].reduce((s, u) => s + u, 0);
  const covered = [...units]
    .filter(([k]) => input.pricedModels.has(k))
    .reduce((s, [, u]) => s + u, 0);

  const seen = {
    tier: new Set(input.training.map((r) => r.brandTier)),
    size: new Set(input.training.map((r) => r.sizeClass)),
    body: new Set(input.training.map((r) => r.body)),
    fuel: new Set(input.training.map((r) => r.fuel)),
  };
  const ref = new Map(input.models.map((m) => [referenceModelKey(m.make_slug, m.slug), m]));
  const tierOf = new Map(input.makes.map((m) => [m.slug, mapReferenceTier(m.tier)]));

  let cumulative = covered;
  const rows = [...units]
    .filter(([k]) => !input.pricedModels.has(k))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([model, u], i): PriorityRow => {
      cumulative += u;
      const m = ref.get(model);
      const make = model.split('/')[0]!;
      const gaps: string[] = [];
      const tier = tierOf.get(make);
      if (tier && !seen.tier.has(tier)) gaps.push(`tier ${tier}`);
      if (m && !seen.size.has(m.segment)) gaps.push(`size ${m.segment}`);
      if (m && !seen.body.has(mapReferenceBody(m.body)))
        gaps.push(`body ${mapReferenceBody(m.body)}`);
      for (const f of m ? mapReferenceFuels(m.fuels) : []) {
        if (!seen.fuel.has(f)) gaps.push(`fuel ${f}`);
      }
      return {
        rank: i + 1,
        model,
        name: m?.name ?? '(not in reference)',
        units: u,
        cumulativeCoverage: totalUnits ? cumulative / totalUnits : 0,
        askWho: IMPORTERS[make] ?? 'unknown importer',
        hedonicGaps: gaps,
      };
    });
  return { totalUnits, coveredNow: totalUnits ? covered / totalUnits : 0, rows };
}
