export { valuate, type ValuateContext } from './valuate';
export { ENGINE_VERSION } from './version';
export { coefficientSetSchema, type CoefficientSet } from './coefficients/schema';
export { COEFFICIENTS_V1 } from './coefficients/v1';
export { fromCoefficientRows, toCoefficientRows, type CoefficientRow } from './coefficients/rows';
export { ageInYears, depreciationCurve } from './steps/age';
export { expectedKm, mileageAdj } from './steps/mileage';
export {
  cityAdj,
  conditionAdjustments,
  marketAdjustments,
  newPriceCapAdj,
  optionsAdj,
  ownersAdj,
  type Adjustment,
} from './steps/adjustments';
export { ruleConfidence, spread } from './steps/confidence';
export { applyAdjustments } from './steps/factors';
