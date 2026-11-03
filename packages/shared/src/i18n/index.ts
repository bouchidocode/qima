import ar from './ar.json';
import fr from './fr.json';

export const LOCALES = ['fr', 'ar'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'fr';

export type Messages = typeof fr;

export const messages: Record<Locale, Messages> = { fr, ar };

export const localeDirection: Record<Locale, 'ltr' | 'rtl'> = { fr: 'ltr', ar: 'rtl' };

export function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

/** Replaces `{name}` placeholders in a message. */
export function format(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match,
  );
}
