import { CITIES, type Fuel, type Gearbox, type Origin, type PriceType } from '@qima/shared';

/** Lowercase ASCII slug: "Fès" → "fes", "Béni Mellal" → "beni-mellal". */
export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Lowercase word/number tokens; keeps engine sizes like "1.5" together. */
export function tokens(text: string): string[] {
  return (
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .match(/\d+[.,]\d+|[a-z]+|\d+/g) ?? []
  ).map((t) => t.replace(',', '.'));
}

const FUEL_WORDS: Record<string, Fuel> = {
  diesel: 'diesel',
  gasoil: 'diesel',
  essence: 'petrol',
  petrol: 'petrol',
  hybride: 'hybrid',
  hybrid: 'hybrid',
  electrique: 'electric',
  electric: 'electric',
};
export const parseFuel = (s: string | undefined): Fuel | undefined =>
  s ? FUEL_WORDS[slugify(s).split('-')[0] ?? ''] : undefined;

export function parseGearbox(s: string | undefined): Gearbox | undefined {
  const v = s ? slugify(s) : '';
  if (/^(manuel|manual|bvm|mecanique)/.test(v)) return 'manual';
  if (/^(auto|bva|edc|dsg|dct|eat|cvt|at$)/.test(v)) return 'automatic';
  return undefined;
}

export function parseOrigin(s: string | undefined): Origin | undefined {
  const v = s ? slugify(s) : '';
  if (!v) return undefined;
  if (v.startsWith('ww')) return 'ww_importee';
  if (v.startsWith('dedouan') || v.startsWith('importe')) return 'dedouanee';
  if (v.startsWith('maroc') || v.startsWith('neuf-au-maroc') || v === 'ma') return 'maroc';
  return undefined;
}

export function parseCity(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const v = slugify(s);
  const aliases: Record<string, string> = { casa: 'casablanca', tangier: 'tanger', fez: 'fes' };
  const city = aliases[v] ?? v;
  return (CITIES as readonly string[]).includes(city) ? city : 'autre';
}

/** "85 000", "85.000 DH", "85000" → 85000. Undefined when not a positive integer. */
export function parseInteger(s: string | undefined): number | undefined {
  if (s === undefined) return undefined;
  const digits = s.replace(/(dh|mad|km|\s|\.|,|\u00a0|\u202f)/gi, '');
  if (!/^\d+$/.test(digits)) return undefined;
  return Number(digits);
}

/** Partner vocabulary for what a price is. */
export function parsePriceType(s: string): PriceType | undefined {
  const v = slugify(s).replace(/-/g, '_');
  if (/^(asking|annonce|affiche|prix_affiche|prix_annonce)$/.test(v)) return 'asking';
  if (/^(dealer_sale|vente|vente_pro|vendu|prix_vente|vente_client)$/.test(v)) return 'dealer_sale';
  if (/^(trade_in|reprise|prix_reprise|achat|rachat)$/.test(v)) return 'trade_in';
  return undefined;
}

/** "2026-10-15", "15/10/2026" or "15-10-2026" → "2026-10-15". Undefined if invalid. */
export function parseDate(s: string): string | undefined {
  const t = s.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  const fr = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  const [y, m, d] = iso
    ? [iso[1], iso[2], iso[3]]
    : fr
      ? [fr[3], fr[2]!.padStart(2, '0'), fr[1]!.padStart(2, '0')]
      : [];
  if (!y || !m || !d) return undefined;
  const date = new Date(`${y}-${m}-${d}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(`${y}-${m}-${d}`)
    ? `${y}-${m}-${d}`
    : undefined;
}
