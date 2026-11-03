export interface BacktestPoint {
  /** Group key, e.g. `dacia/logan`. */
  group: string;
  actual: number;
  predicted: number;
}

/** Mean absolute percentage error, in percent (12 = 12 %). NaN for an empty list. */
export function mape(points: Pick<BacktestPoint, 'actual' | 'predicted'>[]): number {
  const valid = points.filter((p) => p.actual > 0);
  if (valid.length === 0) return NaN;
  const sum = valid.reduce((s, p) => s + Math.abs(p.predicted - p.actual) / p.actual, 0);
  return (sum / valid.length) * 100;
}

/** MAPE per group, sorted by sample count (largest first). */
export function mapeBy(points: BacktestPoint[]): { group: string; n: number; mape: number }[] {
  const groups = new Map<string, BacktestPoint[]>();
  for (const p of points) groups.set(p.group, [...(groups.get(p.group) ?? []), p]);
  return [...groups.entries()]
    .map(([group, pts]) => ({ group, n: pts.length, mape: mape(pts) }))
    .sort((a, b) => b.n - a.n || a.group.localeCompare(b.group));
}
