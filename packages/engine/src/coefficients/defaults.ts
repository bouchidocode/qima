import { coefficientSetSchema, type CoefficientSet } from './schema';

/**
 * Default coefficients for the engine (v1 rules + v2 comps).
 *
 * ⚠️ ASSUMPTIONS, NOT FACTS. Every value below is a hand-picked starting point
 * (SPEC §5) to be calibrated against comps and user-reported transactions in v2.
 * The runtime source of truth is the `coefficients` table; this object seeds it
 * and is used by tests.
 */
export const DEFAULT_COEFFICIENTS: CoefficientSet = coefficientSetSchema.parse({
  version: 'v2.2-assumptions',
  // Morocco-tuned: much lower than EU curves (high demand, tight supply of imports).
  // v2.2: annual rates roughly halved. With v2.1 a C car kept ~40 % of its new price after
  // 11 years, while the market (a Seat Leon 2015 listed at 150–185k vs 270k new) and the
  // "Remark Auto" rule of thumb point to ~55–60 %. Still an assumption: recalibrate with
  // `pnpm calibrate` once real transactions exist (the backtest compares against Remark Auto).
  depreciation: {
    A: { firstYearDrop: 0.12, annualRate: 0.045, floor: 0.15 },
    B: { firstYearDrop: 0.1, annualRate: 0.04, floor: 0.18 },
    C: { firstYearDrop: 0.12, annualRate: 0.045, floor: 0.15 },
    D: { firstYearDrop: 0.15, annualRate: 0.055, floor: 0.12 },
    SUV: { firstYearDrop: 0.1, annualRate: 0.04, floor: 0.18 },
    LCV: { firstYearDrop: 0.08, annualRate: 0.035, floor: 0.2 },
  },
  brandTierAnnualRateMultiplier: { budget: 0.9, mainstream: 1, premium: 1.2 },
  expectedKmPerYear: {
    petrol: 15_000,
    diesel: 22_000,
    hybrid: 15_000,
    phev: 15_000,
    electric: 12_000,
  },
  mileage: { penaltyPer10kAbove: 0.015, bonusPer10kBelow: 0.01, min: 0.7, max: 1.1 },
  condition: {
    body: { excellent: 1.03, good: 1, fair: 0.94, poor: 0.85 },
    mechanical: { excellent: 1.02, good: 1, fair: 0.9, poor: 0.75 },
    accident: { none: 1, minor: 0.95, major: 0.8 },
    tyres: { good: 1, worn: 0.99, replace: 0.97 },
  },
  market: {
    // Customs-cleared imports hold value better (FNH); WW-plated imports carry paperwork risk.
    origin: { maroc: 1, dedouanee: 1.04, ww_importee: 0.95 },
    owners: { one: 1.03, two: 1, three: 0.97, fourPlus: 0.94 },
    serviceBook: { yes: 1.02, no: 1 },
    // Rabat-registered cars sell more easily (La Vie Éco).
    city: { default: 1, rabat: 1.03 },
    gearbox: { manual: 1, automatic: 1.03 },
    colour: {
      white: 1,
      black: 1,
      grey: 1,
      silver: 1,
      blue: 0.99,
      red: 0.98,
      beige: 0.98,
      other: 0.97,
    },
    options: { auto_ac: 0.005, gps: 0.005, leather: 0.01, camera: 0.005, sunroof: 0.01 },
    optionsMaxBonus: 0.03,
  },
  confidence: {
    // No comps in v1, so confidence starts in the middle and only goes down.
    base: 0.55,
    estimatedNewPricePenalty: 0.1,
    oldAgeYears: 15,
    oldAgePenalty: 0.1,
    unusualKmRatio: 0.5,
    unusualKmPenalty: 0.05,
    majorAccidentPenalty: 0.05,
    min: 0.2,
    max: 0.9,
  },
  spread: { atZeroConfidence: 0.25, atFullConfidence: 0.05 },
  dealerMargin: { A: 0.15, B: 0.14, C: 0.15, D: 0.18, SUV: 0.15, LCV: 0.13 },
  retailMargin: 0.08,
  // Guardrail: stacked bonuses must not value a near-new used car above new.
  maxShareOfNewPrice: 0.95,
  comps: {
    // Asking prices run ~5-15% above transaction prices in Morocco (SPEC §2).
    listingToTransactionDiscount: 0.08,
    compsForFullWeight: 20,
    yearWindow: 1,
    kmWindowPct: 0.3,
    kmWindowMinKm: 15_000,
    maxComps: 30,
    maxObservationAgeDays: 365,
    differentVersionDistance: 0.5,
    confidenceBoost: 0.3,
    dispersionThreshold: 0.25,
    dispersionPenalty: 0.1,
  },
});
