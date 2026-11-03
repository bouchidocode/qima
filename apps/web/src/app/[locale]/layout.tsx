import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { getLocale } from '@/lib/i18n';
import '../globals.css';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { t } = getLocale((await params).locale);
  return { title: t.meta.title, description: t.meta.description };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale, t, dir } = getLocale((await params).locale);
  const other = locale === 'fr' ? 'ar' : 'fr';
  return (
    <html lang={locale} dir={dir}>
      <body>
        <header className="header">
          <div className="header-inner">
            <Link href={`/${locale}`} className="brand">
              Qima
            </Link>
            <nav>
              <Link href={`/${locale}`}>{t.nav.home}</Link>
              <Link href={`/${other}`} hrefLang={other} lang={other}>
                {t.nav.switchLocale}
              </Link>
            </nav>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
