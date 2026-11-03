import type { AccidentHistory } from '@qima/shared';
import type { CoefficientSet } from '../coefficients/schema';

export interface ConfidenceSignals {
  ageYears: number;
  /** actual km − expected km */
  kmDelta: number;
  /** Expected km for one year with this fuel (guards against tiny expectations on new cars). */
  expectedKm: number;
  expectedKmPerYear: number;
  newPriceIsEstimated: boolean;
  accident: AccidentHistory;
}

/** v1 confidence: rules only, no comps. Starts at `base` and drops for each risk signal. */
export function ruleConfidence(s: ConfidenceSignals, c: CoefficientSet): number {
  const k = c.confidence;
  let conf = k.base;
  if (s.newPriceIsEstimated) conf -= k.estimatedNewPricePenalty;
  if (s.ageYears > k.oldAgeYears) conf -= k.oldAgePenalty;
  const reference = Math.max(s.expectedKm, s.expectedKmPerYear);
  if (Math.abs(s.kmDelta) / reference > k.unusualKmRatio) conf -= k.unusualKmPenalty;
  if (s.accident === 'major') conf -= k.majorAccidentPenalty;
  return Math.round(Math.min(k.max, Math.max(k.min, conf)) * 100) / 100;
}

/** Half-width of the price range as a share of fair: wide when unsure, narrow when sure. */
export function spread(confidence: number, c: CoefficientSet): number {
  const { atZeroConfidence, atFullConfidence } = c.spread;
  return atZeroConfidence + (atFullConfidence - atZeroConfidence) * confidence;
}
