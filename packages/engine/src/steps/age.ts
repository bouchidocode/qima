import type { BrandTier, Segment } from '@qima/shared';
import type { CoefficientSet } from '../coefficients/schema';

/**
 * Age in years at `valuationDate` (YYYY-MM-DD), assuming registration mid-year
 * since only the year of first registration is known. Never negative.
 */
export function ageInYears(yearOfRegistration: number, valuationDate: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valuationDate);
  if (!match) throw new RangeError(`valuationDate must be YYYY-MM-DD, got "${valuationDate}"`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (yearOfRegistration > year) {
    throw new RangeError(`yearOfRegistration ${yearOfRegistration} is after ${valuationDate}`);
  }
  const now = year + (month - 1) / 12;
  return Math.max(0, now - (yearOfRegistration + 0.5));
}

/**
 * Share of the new price retained after `ageYears`: linear drop over year 1,
 * then compound annual depreciation, never below the segment floor.
 */
export function depreciationCurve(
  segment: Segment,
  brandTier: BrandTier,
  ageYears: number,
  c: CoefficientSet,
): number {
  const { firstYearDrop, annualRate, floor } = c.depreciation[segment];
  const rate = annualRate * c.brandTierAnnualRateMultiplier[brandTier];
  const retained =
    ageYears <= 1
      ? 1 - firstYearDrop * ageYears
      : (1 - firstYearDrop) * Math.pow(1 - rate, ageYears - 1);
  return Math.max(floor, retained);
}
