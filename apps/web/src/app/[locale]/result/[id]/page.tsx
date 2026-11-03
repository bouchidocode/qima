import { getValuation } from '@qima/db';
import { format, messages, valuationOutputSchema, type Locale, type Messages } from '@qima/shared';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { FeedbackForm } from '@/components/FeedbackForm';
import { getDb } from '@/lib/db';
import { formatMAD, formatNumber, getLocale } from '@/lib/i18n';
import type { StoredValuationInput } from '@/lib/valuation-service';

export const dynamic = 'force-dynamic';

function formatImpact(mad: number, locale: Locale): string {
  // Factor impacts are differences, not prices: round to 100 MAD so small factors stay visible.
  const amount = formatNumber(Math.round(mad / 100) * 100, { signDisplay: 'exceptZero' });
  return format(messages[locale].currency, { amount });
}

const formatPct = (n: number) =>
  `${formatNumber(n, { signDisplay: 'exceptZero', maximumFractionDigits: 1 })} %`;

function confidenceLevel(c: number): 'low' | 'medium' | 'high' {
  return c < 0.45 ? 'low' : c < 0.7 ? 'medium' : 'high';
}

export default async function ResultPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale: param, id } = await params;
  const { locale, t } = getLocale(param);
  if (!z.string().uuid().safeParse(id).success) notFound();
  const row = await getValuation(getDb(), id);
  if (!row) notFound();

  const v = valuationOutputSchema.parse(row.output);
  const stored = row.input as StoredValuationInput;
  const newPrice = v.privateSale.fair - v.factors.reduce((s, f) => s + f.impactMAD, 0);
  return (
    <main className="container">
      <h1>{t.result.title}</h1>

      <section className="card" aria-labelledby="private-sale">
        <h2 id="private-sale">{t.result.privateSale}</h2>
        <p className="muted small">{t.result.privateSaleHint}</p>
        <Range range={v.privateSale} locale={locale} t={t} />
      </section>

      <section className="card" aria-labelledby="trade-in">
        <h2 id="trade-in">{t.result.tradeIn}</h2>
        <p className="muted small">{t.result.tradeInHint}</p>
        <Range range={v.tradeIn} locale={locale} t={t} />
        <p className="small" style={{ marginBlockEnd: 0 }}>
          {t.result.dealerRetail} : <strong>{formatMAD(v.dealerRetail.fair, locale)}</strong>
        </p>
      </section>

      <section className="card" aria-labelledby="confidence">
        <h2 id="confidence">
          {t.result.confidence} : {t.result.confidenceLevel[confidenceLevel(v.confidence)]}
        </h2>
        <div
          className="meter"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(v.confidence * 100)}
          aria-labelledby="confidence"
        >
          <span style={{ width: `${Math.round(v.confidence * 100)}%` }} />
        </div>
        {stored.vehicle?.newPriceIsEstimated && (
          <p className="notice small">{t.result.factorsEstimatedPrice}</p>
        )}
        <p className="muted small" style={{ marginBlockEnd: 0 }}>
          {v.compsUsed > 0
            ? format(t.result.compsSome, { count: v.compsUsed })
            : t.result.compsNone}
        </p>
      </section>

      <section className="card" aria-labelledby="factors">
        <h2 id="factors">{t.result.factorsTitle}</h2>
        <p className="muted small">
          {format(t.result.factorsIntro, { price: formatMAD(newPrice, locale) })}
        </p>
        <table>
          <tbody>
            {v.factors.map((f) => (
              <tr key={f.key}>
                <td>{locale === 'ar' ? f.labelAr : f.labelFr}</td>
                <td className={`num ${f.impactPct >= 0 ? 'up' : 'down'}`} dir="ltr">
                  {formatPct(f.impactPct)}
                </td>
                <td className={`num ${f.impactMAD >= 0 ? 'up' : 'down'}`} dir="ltr">
                  {formatImpact(f.impactMAD, locale)}
                </td>
              </tr>
            ))}
            <tr>
              <th>{t.result.fairPrice}</th>
              <td />
              <th className="num">{formatMAD(v.privateSale.fair, locale)}</th>
            </tr>
          </tbody>
        </table>
      </section>

      <FeedbackForm valuationId={id} t={t} />

      <p className="disclaimer">{t.disclaimer}</p>
      <p className="muted small">
        {format(t.result.engine, { engine: v.engineVersion, coefficients: v.coefficientsVersion })}
      </p>
      <Link href={`/${locale}`} className="btn btn-primary">
        {t.result.newEstimate}
      </Link>
    </main>
  );
}

function Range({
  range,
  locale,
  t,
}: {
  range: { low: number; fair: number; high: number };
  locale: Locale;
  t: Messages;
}) {
  return (
    <div className="range">
      {(['low', 'fair', 'high'] as const).map((k) => (
        <div key={k} className={k}>
          <div className="label">{t.result[k]}</div>
          <div className="value">{formatMAD(range[k], locale)}</div>
        </div>
      ))}
    </div>
  );
}
