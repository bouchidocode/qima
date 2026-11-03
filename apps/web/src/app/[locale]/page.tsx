import { listCatalog } from '@qima/db';
import { ValuationForm } from '@/components/ValuationForm';
import { getDb } from '@/lib/db';
import { getLocale } from '@/lib/i18n';
import { moroccoToday } from '@/lib/valuation-service';

export const dynamic = 'force-dynamic';

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = getLocale((await params).locale);
  const catalog = await listCatalog(getDb());
  return (
    <main className="container">
      <h1>{t.form.title}</h1>
      <p className="subtitle">{t.form.subtitle}</p>
      <ValuationForm
        locale={locale}
        t={t}
        catalog={catalog}
        currentYear={Number(moroccoToday().slice(0, 4))}
      />
      <p className="disclaimer">{t.disclaimer}</p>
    </main>
  );
}
