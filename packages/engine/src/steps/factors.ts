import { messages, type Factor } from '@qima/shared';
import type { Adjustment } from './adjustments';

/**
 * Applies the adjustments in order to `base` and explains each step.
 * Each impactMAD is the difference between consecutive rounded prices, so the
 * impacts always sum exactly to `fair − base`. Steps that change nothing (0 % and 0 MAD) are omitted.
 */
export function applyAdjustments(
  base: number,
  adjustments: Adjustment[],
): { fair: number; factors: Factor[] } {
  let price = base;
  let rounded = Math.round(base);
  const factors: Factor[] = [];
  for (const { key, multiplier } of adjustments) {
    price *= multiplier;
    const next = Math.round(price);
    // `+ 0` normalizes -0; float noise (e.g. ×0.9999999) yields 0 % and 0 MAD and is skipped.
    const impactPct = Math.round((multiplier - 1) * 1000) / 10 + 0;
    const impactMAD = next - rounded;
    if (impactPct !== 0 || impactMAD !== 0) {
      factors.push({
        key,
        labelFr: messages.fr.factors[key],
        labelAr: messages.ar.factors[key],
        impactPct,
        impactMAD,
      });
    }
    rounded = next;
  }
  return { fair: rounded, factors };
}
