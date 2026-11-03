import type { PriceType } from './enums';

/**
 * A market observation used as a comparable (engine v2): a normalized listing
 * (asking price) or a user-reported transaction (real price). No personal data.
 */
export interface Comp {
  kind: 'listing' | 'transaction';
  /** For listings: what the price is (default `asking`). Transactions are private sales. */
  priceType?: PriceType;
  /** True when the comp is the exact same catalog version as the subject. */
  sameVersion: boolean;
  yearOfRegistration: number;
  mileageKm: number;
  priceMAD: number;
  /** Listing last seen / transaction date, YYYY-MM-DD. */
  observedOn: string;
}
