import type { ValuationInput } from '@qima/shared';

/** A neutral reference input that tests patch. Not used by the engine itself. */
export const baseInput: ValuationInput = {
  make: 'dacia',
  model: 'logan',
  yearOfRegistration: 2020,
  fuel: 'diesel',
  gearbox: 'manual',
  mileageKm: 100_000,
  origin: 'maroc',
  numberOfOwners: 1,
  city: 'casablanca',
  serviceBook: true,
  bodyCondition: 'good',
  mechanicalCondition: 'good',
  accident: 'none',
  tyres: 'good',
  options: [],
  colour: 'white',
};
