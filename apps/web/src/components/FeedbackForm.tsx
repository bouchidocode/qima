'use client';

import type { ApiErrorCode, Messages, TransactionType } from '@qima/shared';
import { useId, useState } from 'react';

/** "I sold / bought it at X": the most valuable data we can collect (SPEC §6.2). */
export function FeedbackForm({ valuationId, t }: { valuationId: string; t: Messages }) {
  const id = useId();
  const [type, setType] = useState<TransactionType>('sale');
  const [price, setPrice] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  const priceMAD = Number(price.replace(/\s/g, ''));
  const valid = /^\d+$/.test(price.replace(/\s/g, '')) && priceMAD > 0;

  const submit = async () => {
    setState('sending');
    setError(null);
    try {
      const res = await fetch('/api/v1/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ valuationId, type, priceMAD }),
      });
      if (res.ok) return setState('done');
      const data = (await res.json()) as { error?: { code: ApiErrorCode } };
      if (data.error?.code === 'ALREADY_REPORTED') return setState('done');
      setError((data.error && t.errors[data.error.code]) || t.errors.generic);
    } catch {
      setError(t.errors.generic);
    }
    setState('idle');
  };

  if (state === 'done') {
    return (
      <section className="card">
        <p className="notice" role="status" style={{ margin: 0 }}>
          {t.feedback.thanks}
        </p>
      </section>
    );
  }

  return (
    <section className="card" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{t.feedback.title}</h2>
      <p className="muted small">{t.feedback.intro}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) void submit();
        }}
      >
        <div className="grid">
          <fieldset className="field">
            <div className="choices">
              {(['sale', 'purchase'] as const).map((value) => (
                <label key={value} className="choice">
                  <input
                    type="radio"
                    name={`${id}-type`}
                    checked={type === value}
                    onChange={() => setType(value)}
                  />
                  {value === 'sale' ? t.feedback.sold : t.feedback.bought}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="field">
            <label htmlFor={`${id}-price`}>{t.feedback.price}</label>
            <input
              id={`${id}-price`}
              type="text"
              inputMode="numeric"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </div>
        </div>
        {error && (
          <p className="alert" role="alert" style={{ marginBlockStart: 16 }}>
            {error}
          </p>
        )}
        <div className="actions">
          <span />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!valid || state === 'sending'}
          >
            {t.feedback.submit}
          </button>
        </div>
      </form>
    </section>
  );
}
