import ar from './ar.json';
import fr from './fr.json';

export const LOCALES = ['fr', 'ar'] as const;
export type Locale = (typeof LOCALES)[number];

export type Messages = typeof fr;

export const messages: Record<Locale, Messages> = { fr, ar };

export const localeDirection: Record<Locale, 'ltr' | 'rtl'> = { fr: 'ltr', ar: 'rtl' };
