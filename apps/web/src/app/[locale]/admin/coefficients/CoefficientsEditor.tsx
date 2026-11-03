'use client';

import type { CoefficientValue } from '@qima/db';
import { format, type Messages } from '@qima/shared';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { activateCoefficients, publishCoefficients } from './actions';

interface Props {
  t: Messages;
  activeVersion: string;
  rows: CoefficientValue[];
  versions: { version: string; active: boolean }[];
}

const rowId = (r: CoefficientValue) => `${r.key}|${r.segment ?? ''}`;

export function CoefficientsEditor({ t, activeVersion, rows, versions }: Props) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((r) => [rowId(r), String(r.value)])),
  );
  const [version, setVersion] = useState('');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const changed = rows.filter((r) => Number(values[rowId(r)]) !== r.value);
  const invalid = rows.some(
    (r) => !Number.isFinite(Number(values[rowId(r)])) || values[rowId(r)] === '',
  );

  const save = () =>
    startTransition(async () => {
      const res = await publishCoefficients({
        version,
        note,
        rows: rows.map((r) => ({ ...r, value: Number(values[rowId(r)]) })),
      });
      setMessage(
        res.ok
          ? { ok: true, text: format(t.admin.saved, { version: res.version }) }
          : { ok: false, text: res.error },
      );
      if (res.ok) {
        setVersion('');
        setNote('');
        router.refresh();
      }
    });

  const activate = (v: string) =>
    startTransition(async () => {
      const res = await activateCoefficients(v);
      setMessage(res.ok ? null : { ok: false, text: res.error });
      if (res.ok) router.refresh();
    });

  return (
    <>
      <section className="card">
        <h2>
          {t.admin.active} : <code>{activeVersion}</code>
        </h2>
        <table>
          <thead>
            <tr>
              <th>{t.admin.key}</th>
              <th>{t.admin.segment}</th>
              <th className="num">{t.admin.value}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const id = rowId(r);
              return (
                <tr key={id} className={Number(values[id]) !== r.value ? 'changed' : undefined}>
                  <td>
                    <code>{r.key}</code>
                  </td>
                  <td>{r.segment ?? '—'}</td>
                  <td className="num">
                    <input
                      type="number"
                      step="any"
                      aria-label={`${r.key} ${r.segment ?? ''}`}
                      value={values[id]}
                      onChange={(e) => setValues((v) => ({ ...v, [id]: e.target.value }))}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="card">
        <p className="muted small">{format(t.admin.changed, { count: changed.length })}</p>
        <div className="grid">
          <div className="field">
            <label htmlFor="coef-version">{t.admin.newVersion}</label>
            <input
              id="coef-version"
              type="text"
              value={version}
              onChange={(e) => setVersion(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="coef-note">{t.admin.note}</label>
            <input
              id="coef-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
        {message && (
          <p
            className={message.ok ? 'notice' : 'alert'}
            role="status"
            style={{ marginBlockStart: 16 }}
          >
            {message.text}
          </p>
        )}
        <div className="actions">
          <span />
          <button
            type="button"
            className="btn btn-primary"
            disabled={pending || invalid || !version.trim() || changed.length === 0}
            onClick={save}
          >
            {t.admin.save}
          </button>
        </div>
      </section>

      <section className="card">
        <h2>{t.admin.versions}</h2>
        <table>
          <tbody>
            {versions.map((v) => (
              <tr key={v.version}>
                <td>
                  <code>{v.version}</code>
                </td>
                <td className="num">
                  {v.active ? (
                    <strong>{t.admin.isActive}</strong>
                  ) : (
                    <button
                      type="button"
                      className="btn"
                      disabled={pending}
                      onClick={() => activate(v.version)}
                    >
                      {t.admin.activate}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
