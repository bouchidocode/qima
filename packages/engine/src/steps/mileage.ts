import type { Fuel } from '@qima/shared';
import type { CoefficientSet } from '../coefficients/schema';

export function expectedKm(ageYears: number, fuel: Fuel, c: CoefficientSet): number {
  return ageYears * c.expectedKmPerYear[fuel];
}

/** Multiplier for the gap between actual and expected mileage, clamped to [min, max]. */
export function mileageAdj(kmDelta: number, c: CoefficientSet): number {
  const { penaltyPer10kAbove, bonusPer10kBelow, min, max } = c.mileage;
  const per10k = kmDelta / 10_000;
  const raw = kmDelta > 0 ? 1 - penaltyPer10kAbove * per10k : 1 - bonusPer10kBelow * per10k;
  return Math.min(max, Math.max(min, raw));
}
