/**
 * Simple public rules of thumb that Qima must beat on real transactions. They are benchmarks
 * for the backtest only, never used to value a car.
 */

/**
 * "Remark Auto" formula (TikTok @remark.auto, video 7592326281467809040, watched 2026-11-08):
 * value = new price − age loss − km loss, with
 *   age loss = firstYearPct of the new price + perYearPct for every further model year,
 *   km loss  = perKmMAD × km (flat, whatever the car).
 * Example from the video: Seat Leon 2015, 270 000 MAD new, 139 000 km, in 2026 →
 * 270 000 − 81 000 − 27 800 = 161 200 MAD. The km figure was reconstructed from noisy
 * auto-subtitles (the video's arithmetic implies 139 000 km).
 */
export const REMARK_AUTO = { firstYearPct: 5, perYearPct: 2.5, perKmMAD: 0.2 } as const;

export function remarkAutoValue(
  newPriceMAD: number,
  yearOfRegistration: number,
  observedOn: string,
  km: number,
  p: { firstYearPct: number; perYearPct: number; perKmMAD: number } = REMARK_AUTO,
): number {
  const years = Math.max(0, Number(observedOn.slice(0, 4)) - yearOfRegistration);
  const agePct = years === 0 ? 0 : p.firstYearPct + (years - 1) * p.perYearPct;
  const value = newPriceMAD * (1 - agePct / 100) - p.perKmMAD * km;
  // The formula has no floor; a value ≤ 0 is still reported (as 1 MAD) so its error counts.
  return Math.max(1, Math.round(value));
}
