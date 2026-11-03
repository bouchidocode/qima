import { SEGMENTS, type BrandTier, type Fuel, type Segment } from '@qima/shared';
import type { CoefficientSet } from './coefficients/schema';
import { depreciationCurve } from './steps/age';
import { expectedKm, mileageAdj } from './steps/mileage';
import { mape } from './metrics';

/** One observed market price (already at transaction level) for a car of known age and km. */
export interface CalibrationSample {
  segment: Segment;
  brandTier: BrandTier;
  fuel: Fuel;
  ageYears: number;
  mileageKm: number;
  newPriceMAD: number;
  observedMAD: number;
}

export interface SegmentCalibration {
  segment: Segment;
  n: number;
  mapeBefore: number;
  mapeAfter: number;
  firstYearDrop: number;
  annualRate: number;
  /** False when there were fewer than `minSamples` samples: the segment keeps its values. */
  applied: boolean;
}

const range = (from: number, to: number, step: number) => {
  const out: number[] = [];
  for (let v = from; v <= to + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
};

function predict(s: CalibrationSample, c: CoefficientSet): number {
  return (
    s.newPriceMAD *
    depreciationCurve(s.segment, s.brandTier, s.ageYears, c) *
    mileageAdj(s.mileageKm - expectedKm(s.ageYears, s.fuel, c), c)
  );
}

/**
 * Fits firstYearDrop and annualRate per segment by grid search (SPEC §5 v2: "fitted
 * depreciation curve per segment"), minimizing MAPE of the age × mileage rules against
 * observed prices. Samples should be neutral-condition cars (listings, transactions).
 * Returns a proposed coefficient set (new `version`) and a per-segment report.
 */
export function calibrateDepreciation(
  samples: CalibrationSample[],
  c: CoefficientSet,
  options: { minSamples: number; version: string },
): { coefficients: CoefficientSet; report: SegmentCalibration[] } {
  const next: CoefficientSet = structuredClone(c);
  next.version = options.version;
  const report: SegmentCalibration[] = [];

  for (const segment of SEGMENTS) {
    const seg = samples.filter((s) => s.segment === segment && s.observedMAD > 0);
    if (seg.length === 0) continue;
    const errorWith = (cs: CoefficientSet) =>
      mape(seg.map((s) => ({ actual: s.observedMAD, predicted: predict(s, cs) })));
    const mapeBefore = errorWith(c);

    let best = { ...c.depreciation[segment], mape: mapeBefore };
    const trial: CoefficientSet = structuredClone(c);
    for (const firstYearDrop of range(0.02, 0.3, 0.01)) {
      for (const annualRate of range(0.02, 0.15, 0.005)) {
        trial.depreciation[segment] = { ...c.depreciation[segment], firstYearDrop, annualRate };
        const m = errorWith(trial);
        if (m < best.mape - 1e-9) best = { ...trial.depreciation[segment], mape: m };
      }
    }

    const applied = seg.length >= options.minSamples;
    if (applied) {
      next.depreciation[segment] = {
        ...c.depreciation[segment],
        firstYearDrop: best.firstYearDrop,
        annualRate: best.annualRate,
      };
    }
    report.push({
      segment,
      n: seg.length,
      mapeBefore,
      mapeAfter: best.mape,
      firstYearDrop: best.firstYearDrop,
      annualRate: best.annualRate,
      applied,
    });
  }
  return { coefficients: next, report };
}
