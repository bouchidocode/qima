import { SEGMENTS, type Segment } from '@qima/shared';
import { coefficientSetSchema, type CoefficientSet } from './schema';

/** Shape of one row of the `coefficients` table (without id/active/timestamps). */
export interface CoefficientRow {
  key: string;
  segment: Segment | null;
  value: number;
}

/** Top-level groups whose first sub-key is a segment, stored in the `segment` column. */
const SEGMENT_GROUPS = new Set(['depreciation', 'dealerMargin']);
const isSegment = (s: string): s is Segment => (SEGMENTS as readonly string[]).includes(s);

/** Flattens a CoefficientSet into DB rows, e.g. `depreciation.floor` + segment `B`. */
export function toCoefficientRows(set: CoefficientSet): CoefficientRow[] {
  const rows: CoefficientRow[] = [];
  const walk = (node: unknown, path: string[]): void => {
    if (typeof node === 'number') {
      const [group, maybeSegment, ...rest] = path;
      if (group && maybeSegment && SEGMENT_GROUPS.has(group) && isSegment(maybeSegment)) {
        rows.push({ key: [group, ...rest].join('.'), segment: maybeSegment, value: node });
      } else {
        rows.push({ key: path.join('.'), segment: null, value: node });
      }
      return;
    }
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) walk(v, [...path, k]);
  };
  const { version: _version, ...values } = set;
  walk(values, []);
  return rows;
}

/** Rebuilds and validates a CoefficientSet from DB rows. Throws if anything is missing. */
export function fromCoefficientRows(version: string, rows: CoefficientRow[]): CoefficientSet {
  const root: Record<string, unknown> = {};
  for (const row of rows) {
    const [group, ...rest] = row.key.split('.');
    if (!group) throw new Error(`Invalid coefficient key "${row.key}"`);
    const path = row.segment ? [group, row.segment, ...rest] : [group, ...rest];
    let node = root;
    path.slice(0, -1).forEach((part) => {
      node[part] ??= {};
      node = node[part] as Record<string, unknown>;
    });
    node[path[path.length - 1]!] = row.value;
  }
  return coefficientSetSchema.parse({ ...root, version });
}
