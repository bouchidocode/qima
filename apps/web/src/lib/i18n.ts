import {
  format,
  isLocale,
  localeDirection,
  messages,
  roundForDisplay,
  type Locale,
  type Messages,
} from '@qima/shared';
import { notFound } from 'next/navigation';

/** Resolves the `[locale]` route param, or 404s on anything else. */
export function getLocale(param: string): { locale: Locale; t: Messages; dir: 'ltr' | 'rtl' } {
  if (!isLocale(param)) notFound();
  return { locale: param, t: messages[param], dir: localeDirection[param] };
}

/**
 * Number formatting for both locales: Latin digits, space as thousands separator
 * (e.g. 81 500), as Moroccan price lists write them. `fr-MA` would use a dot.
 */
export function formatNumber(n: number, options: Intl.NumberFormatOptions = {}): string {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0, ...options }).format(n);
}

/** Formats an integer MAD amount for display, rounded to the nearest 500 MAD. */
export function formatMAD(amount: number, locale: Locale): string {
  return format(messages[locale].currency, { amount: formatNumber(roundForDisplay(amount)) });
}
