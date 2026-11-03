import { messages, type Factor } from '@qima/shared';
import type { Adjustment } from './adjustments';

/**
 * Applies the adjustments in order to `base` and explains each step.
 * Each impactMAD is the difference between consecutive rounded prices, so the
 * impacts always sum exactly to `fair − base`. Neutral steps (×1) are omitted.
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
    if (multiplier !== 1) {
      factors.push({
        key,
        labelFr: messages.fr.factors[key],
        labelAr: messages.ar.factors[key],
        impactPct: Math.round((multiplier - 1) * 1000) / 10,
        impactMAD: next - rounded,
      });
    }
    rounded = next;
  }
  return { fair: rounded, factors };
}
