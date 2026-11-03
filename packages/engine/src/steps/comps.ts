import type { BrandTier, Comp, Fuel, Segment } from '@qima/shared';
import type { CoefficientSet } from '../coefficients/schema';
import { ageInYears, depreciationCurve } from './age';
import { expectedKm, mileageAdj } from './mileage';

export interface Subject {
  yearOfRegistration: number;
  mileageKm: number;
  fuel: Fuel;
  segment: Segment;
  brandTier: BrandTier;
}

const DAY_MS = 86_400_000;
const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / DAY_MS;

function kmWindow(mileageKm: number, c: CoefficientSet): number {
  return Math.max(mileageKm * c.comps.kmWindowPct, c.comps.kmWindowMinKm);
}

/**
 * Keeps comps of a similar year and mileage, observed recently enough, and returns the
 * `maxComps` nearest ones (distance: years apart + km gap in windows + version penalty).
 * Candidates are expected to already share the subject's generation, fuel and gearbox.
 */
export function selectComps(
  subject: Subject,
  candidates: Comp[],
  valuationDate: string,
  c: CoefficientSet,
): Comp[] {
  const window = kmWindow(subject.mileageKm, c);
  const distance = (comp: Comp) =>
    Math.abs(comp.yearOfRegistration - subject.yearOfRegistration) +
    Math.abs(comp.mileageKm - subject.mileageKm) / window +
    (comp.sameVersion ? 0 : c.comps.differentVersionDistance);

  return candidates
    .filter(
      (comp) =>
        Math.abs(comp.yearOfRegistration - subject.yearOfRegistration) <= c.comps.yearWindow &&
        Math.abs(comp.mileageKm - subject.mileageKm) <= window &&
        daysBetween(comp.observedOn, valuationDate) <= c.comps.maxObservationAgeDays &&
        daysBetween(comp.observedOn, valuationDate) >= 0 &&
        comp.priceMAD > 0,
    )
    .sort((a, b) => distance(a) - distance(b))
    .slice(0, c.comps.maxComps);
}

/** Age × mileage multiplier from the rules, used to move a comp to the subject's age and km. */
function ageKmMultiplier(
  year: number,
  km: number,
  s: Subject,
  valuationDate: string,
  c: CoefficientSet,
): number {
  const age = ageInYears(Math.min(year, Number(valuationDate.slice(0, 4))), valuationDate);
  return (
    depreciationCurve(s.segment, s.brandTier, age, c) *
    mileageAdj(km - expectedKm(age, s.fuel, c), c)
  );
}

/**
 * Brings a market price to private-sale transaction level:
 * asking × (1 − listing discount); dealer sale ÷ (1 + retail margin);
 * trade-in ÷ (1 − dealer margin of the segment); private transactions as is.
 */
export function toTransactionLevel(
  comp: Pick<Comp, 'kind' | 'priceType' | 'priceMAD'>,
  segment: Segment,
  c: CoefficientSet,
): number {
  if (comp.kind === 'transaction') return comp.priceMAD;
  switch (comp.priceType ?? 'asking') {
    case 'asking':
      return comp.priceMAD * (1 - c.comps.listingToTransactionDiscount);
    case 'dealer_sale':
      return comp.priceMAD / (1 + c.retailMargin);
    case 'trade_in':
      return comp.priceMAD / (1 - c.dealerMargin[segment]);
  }
}

/**
 * A comp's price as if it were a transaction for a car of the subject's year and mileage:
 * prices are brought to transaction level (toTransactionLevel), then scaled by the rules' age/km curve.
 */
export function normalizeComp(
  comp: Comp,
  subject: Subject,
  valuationDate: string,
  c: CoefficientSet,
): number {
  const transactionPrice = toTransactionLevel(comp, subject.segment, c);
  const toSubject =
    ageKmMultiplier(subject.yearOfRegistration, subject.mileageKm, subject, valuationDate, c) /
    ageKmMultiplier(comp.yearOfRegistration, comp.mileageKm, subject, valuationDate, c);
  return transactionPrice * toSubject;
}

export function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) throw new RangeError('quantile of an empty list');
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

export interface CompsEstimate {
  /** Median normalized price for a neutral-condition car like the subject. */
  medianMAD: number;
  /** (P75 − P25) / median of the normalized prices. */
  relativeIqr: number;
  count: number;
  /** Blend weight given to comps: min(1, count / compsForFullWeight). */
  weight: number;
}

export function compsEstimate(
  comps: Comp[],
  subject: Subject,
  valuationDate: string,
  c: CoefficientSet,
): CompsEstimate | null {
  if (comps.length === 0) return null;
  const prices = comps
    .map((comp) => normalizeComp(comp, subject, valuationDate, c))
    .sort((a, b) => a - b);
  const median = quantile(prices, 0.5);
  return {
    medianMAD: median,
    relativeIqr: (quantile(prices, 0.75) - quantile(prices, 0.25)) / median,
    count: comps.length,
    weight: Math.min(1, comps.length / c.comps.compsForFullWeight),
  };
}

/** Confidence change from comps: up to +confidenceBoost at full weight, minus a penalty if noisy. */
export function compsConfidenceDelta(est: CompsEstimate | null, c: CoefficientSet): number {
  if (!est) return 0;
  const noisy = est.relativeIqr > c.comps.dispersionThreshold ? c.comps.dispersionPenalty : 0;
  return c.comps.confidenceBoost * est.weight - noisy * est.weight;
}
