import type { FactorKey, ValuationInput } from '@qima/shared';
import type { CoefficientSet } from '../coefficients/schema';

export interface Adjustment {
  key: FactorKey;
  multiplier: number;
}

/** bodyAdj × mechAdj × accidentAdj × tyresAdj (SPEC §5), one entry per factor. */
export function conditionAdjustments(input: ValuationInput, c: CoefficientSet): Adjustment[] {
  return [
    { key: 'body', multiplier: c.condition.body[input.bodyCondition] },
    { key: 'mechanical', multiplier: c.condition.mechanical[input.mechanicalCondition] },
    { key: 'accident', multiplier: c.condition.accident[input.accident] },
    { key: 'tyres', multiplier: c.condition.tyres[input.tyres] },
  ];
}

export function ownersAdj(numberOfOwners: number, c: CoefficientSet): number {
  const o = c.market.owners;
  if (numberOfOwners <= 1) return o.one;
  if (numberOfOwners === 2) return o.two;
  if (numberOfOwners === 3) return o.three;
  return o.fourPlus;
}

export function cityAdj(city: string, c: CoefficientSet): number {
  return c.market.city[city] ?? c.market.city.default!;
}

export function optionsAdj(options: ValuationInput['options'], c: CoefficientSet): number {
  const bonus = [...new Set(options)].reduce((sum, o) => sum + c.market.options[o], 0);
  return 1 + Math.min(bonus, c.market.optionsMaxBonus);
}

/** Multiplier that brings `price` down to at most `maxShareOfNewPrice × newPrice` (1 if already below). */
export function newPriceCapAdj(price: number, newPriceMAD: number, c: CoefficientSet): number {
  return Math.min(1, (c.maxShareOfNewPrice * newPriceMAD) / price);
}

/** originAdj × ownersAdj × serviceBookAdj × cityAdj × gearboxAdj × colourAdj × optionsAdj. */
export function marketAdjustments(input: ValuationInput, c: CoefficientSet): Adjustment[] {
  return [
    { key: 'origin', multiplier: c.market.origin[input.origin] },
    { key: 'owners', multiplier: ownersAdj(input.numberOfOwners, c) },
    { key: 'serviceBook', multiplier: c.market.serviceBook[input.serviceBook ? 'yes' : 'no'] },
    { key: 'city', multiplier: cityAdj(input.city, c) },
    { key: 'gearbox', multiplier: c.market.gearbox[input.gearbox] },
    { key: 'colour', multiplier: c.market.colour[input.colour] },
    { key: 'options', multiplier: optionsAdj(input.options, c) },
  ];
}
