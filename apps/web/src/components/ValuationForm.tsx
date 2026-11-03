'use client';

import type { CatalogMake } from '@qima/db';
import {
  ACCIDENT_HISTORY,
  CITIES,
  COLOURS,
  CONDITION_LEVELS,
  OPTIONS,
  ORIGINS,
  TYRE_STATES,
  format,
  type ApiErrorCode,
  type CarOption,
  type Locale,
  type Messages,
} from '@qima/shared';
import { useRouter } from 'next/navigation';
import { useId, useMemo, useState, type ReactNode } from 'react';

interface Props {
  locale: Locale;
  t: Messages;
  catalog: CatalogMake[];
  currentYear: number;
}

type StepIndex = 0 | 1 | 2;
const STEP_KEYS = ['identification', 'history', 'condition'] as const;

interface FormState {
  make: string;
  model: string;
  versionId: string;
  year: string;
  mileageKm: string;
  origin: string;
  numberOfOwners: string;
  city: string;
  serviceBook: 'yes' | 'no' | '';
  bodyCondition: string;
  mechanicalCondition: string;
  accident: string;
  tyres: string;
  options: CarOption[];
  colour: string;
}

const EMPTY: FormState = {
  make: '',
  model: '',
  versionId: '',
  year: '',
  mileageKm: '',
  origin: 'maroc',
  numberOfOwners: '1',
  city: '',
  serviceBook: '',
  bodyCondition: 'good',
  mechanicalCondition: 'good',
  accident: 'none',
  tyres: 'good',
  options: [],
  colour: '',
};

const STEP_FIELDS: Record<StepIndex, (keyof FormState)[]> = {
  0: ['make', 'model', 'versionId', 'year'],
  1: ['mileageKm', 'origin', 'numberOfOwners', 'city', 'serviceBook'],
  2: ['bodyCondition', 'mechanicalCondition', 'accident', 'tyres', 'colour'],
};

const isPositiveInt = (s: string, min: number) => /^\d+$/.test(s) && Number(s) >= min;

export function ValuationForm({ locale, t, catalog, currentYear }: Props) {
  const router = useRouter();
  const [step, setStep] = useState<StepIndex>(0);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const make = catalog.find((m) => m.slug === form.make);
  const model = make?.models.find((m) => m.slug === form.model);
  const version = model?.versions.find((v) => v.id === form.versionId);

  // Models we can value first; the rest of the reference catalog after ("bientôt").
  const modelOptions = useMemo(() => {
    const all = make?.models ?? [];
    const toOption = (m: (typeof all)[number]): [string, string] => [m.slug, m.name];
    const priced = all.filter((m) => m.versions.length > 0).map(toOption);
    const soon = all.filter((m) => m.versions.length === 0).map(toOption);
    if (priced.length === 0 || soon.length === 0) return [...priced, ...soon];
    return [
      { label: t.form.modelsPriced, options: priced },
      { label: t.form.modelsSoon, options: soon },
    ];
  }, [make, t]);

  const years = useMemo(() => {
    if (!version) return [];
    const end = Math.min(version.yearEnd ?? currentYear, currentYear);
    const out: number[] = [];
    for (let y = end; y >= version.yearStart; y--) out.push(y);
    return out;
  }, [version, currentYear]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setApiError(null);
    setForm((f) => {
      const next = { ...f, [key]: value };
      // Changing a parent selection resets its children.
      if (key === 'make') Object.assign(next, { model: '', versionId: '', year: '' });
      if (key === 'model') Object.assign(next, { versionId: '', year: '' });
      if (key === 'versionId') next.year = '';
      return next;
    });
  };

  const errorFor = (key: keyof FormState): string | null => {
    const v = form[key];
    if (key === 'mileageKm') return isPositiveInt(String(v), 0) ? null : t.form.invalidNumber;
    if (key === 'numberOfOwners') return isPositiveInt(String(v), 1) ? null : t.form.invalidNumber;
    if (key === 'options') return null;
    return v === '' ? t.form.required : null;
  };
  const stepValid = (s: StepIndex) => STEP_FIELDS[s].every((k) => errorFor(k) === null);
  const showError = (key: keyof FormState) => (touched ? errorFor(key) : null);

  const next = () => {
    setTouched(true);
    if (!stepValid(step)) return;
    setTouched(false);
    setStep((s) => Math.min(2, s + 1) as StepIndex);
  };

  const submit = async () => {
    setTouched(true);
    if (!stepValid(2)) return;
    setSubmitting(true);
    setApiError(null);
    try {
      const res = await fetch('/api/v1/valuate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          make: form.make,
          model: form.model,
          versionId: form.versionId,
          yearOfRegistration: Number(form.year),
          fuel: version!.fuel,
          gearbox: version!.gearbox,
          body: version!.body,
          mileageKm: Number(form.mileageKm),
          origin: form.origin,
          numberOfOwners: Number(form.numberOfOwners),
          city: form.city,
          serviceBook: form.serviceBook === 'yes',
          bodyCondition: form.bodyCondition,
          mechanicalCondition: form.mechanicalCondition,
          accident: form.accident,
          tyres: form.tyres,
          options: form.options,
          colour: form.colour,
        }),
      });
      const data = (await res.json()) as { id?: string; error?: { code: ApiErrorCode } };
      if (!res.ok || !data.id) {
        setApiError((data.error && t.errors[data.error.code]) || t.errors.generic);
        setSubmitting(false);
        return;
      }
      router.push(`/${locale}/result/${data.id}`);
    } catch {
      setApiError(t.errors.generic);
      setSubmitting(false);
    }
  };

  return (
    <form
      className="card"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (step < 2) next();
        else void submit();
      }}
    >
      <p className="muted small">{format(t.form.stepOf, { current: step + 1, total: 3 })}</p>
      <ol className="steps" aria-label={t.form.title}>
        {STEP_KEYS.map((k, i) => (
          <li
            key={k}
            className={i === step ? 'active' : i < step ? 'done' : undefined}
            aria-current={i === step ? 'step' : undefined}
          >
            {t.form.steps[k]}
          </li>
        ))}
      </ol>

      <div className="grid" style={{ marginBlockStart: 20 }}>
        {step === 0 && (
          <>
            <Select
              label={t.form.fields.make}
              value={form.make}
              onChange={(v) => set('make', v)}
              placeholder={t.form.select}
              error={showError('make')}
              options={catalog.map((m) => [m.slug, m.name])}
            />
            <Select
              label={t.form.fields.model}
              value={form.model}
              onChange={(v) => set('model', v)}
              placeholder={t.form.select}
              error={showError('model')}
              disabled={!make}
              options={modelOptions}
            />
            {model && model.versions.length === 0 ? (
              <p className="notice" role="status" style={{ gridColumn: '1 / -1', margin: 0 }}>
                {t.form.notPriced}
              </p>
            ) : (
              <>
                <Select
                  label={t.form.fields.version}
                  hint={t.form.hints.version}
                  value={form.versionId}
                  onChange={(v) => set('versionId', v)}
                  placeholder={t.form.select}
                  error={showError('versionId')}
                  disabled={!model}
                  options={(model?.versions ?? []).map((v) => [
                    v.id,
                    `${v.generation} · ${v.name} · ${t.enums.fuel[v.fuel as keyof Messages['enums']['fuel']]} · ${t.enums.gearbox[v.gearbox as keyof Messages['enums']['gearbox']]}`,
                  ])}
                />
                <Select
                  label={t.form.fields.year}
                  value={form.year}
                  onChange={(v) => set('year', v)}
                  placeholder={t.form.select}
                  error={showError('year')}
                  disabled={!version}
                  options={years.map((y) => [String(y), String(y)])}
                />
              </>
            )}
          </>
        )}

        {step === 1 && (
          <>
            <NumberField
              label={t.form.fields.mileageKm}
              value={form.mileageKm}
              onChange={(v) => set('mileageKm', v)}
              error={showError('mileageKm')}
              step={1000}
            />
            <NumberField
              label={t.form.fields.numberOfOwners}
              hint={t.form.hints.numberOfOwners}
              value={form.numberOfOwners}
              onChange={(v) => set('numberOfOwners', v)}
              error={showError('numberOfOwners')}
              min={1}
            />
            <Select
              label={t.form.fields.origin}
              value={form.origin}
              onChange={(v) => set('origin', v)}
              placeholder={t.form.select}
              error={showError('origin')}
              options={ORIGINS.map((o) => [o, t.enums.origin[o]])}
            />
            <Select
              label={t.form.fields.city}
              value={form.city}
              onChange={(v) => set('city', v)}
              placeholder={t.form.select}
              error={showError('city')}
              options={CITIES.map((c) => [c, t.enums.city[c]])}
            />
            <Radios
              label={t.form.fields.serviceBook}
              name="serviceBook"
              value={form.serviceBook}
              onChange={(v) => set('serviceBook', v as FormState['serviceBook'])}
              error={showError('serviceBook')}
              options={[
                ['yes', t.form.yes],
                ['no', t.form.no],
              ]}
            />
          </>
        )}

        {step === 2 && (
          <>
            <Radios
              label={t.form.fields.bodyCondition}
              name="bodyCondition"
              value={form.bodyCondition}
              onChange={(v) => set('bodyCondition', v)}
              options={CONDITION_LEVELS.map((c) => [c, t.enums.condition[c]])}
            />
            <Radios
              label={t.form.fields.mechanicalCondition}
              name="mechanicalCondition"
              value={form.mechanicalCondition}
              onChange={(v) => set('mechanicalCondition', v)}
              options={CONDITION_LEVELS.map((c) => [c, t.enums.condition[c]])}
            />
            <Radios
              label={t.form.fields.accident}
              name="accident"
              value={form.accident}
              onChange={(v) => set('accident', v)}
              options={ACCIDENT_HISTORY.map((a) => [a, t.enums.accident[a]])}
            />
            <Radios
              label={t.form.fields.tyres}
              name="tyres"
              value={form.tyres}
              onChange={(v) => set('tyres', v)}
              options={TYRE_STATES.map((s) => [s, t.enums.tyres[s]])}
            />
            <Select
              label={t.form.fields.colour}
              value={form.colour}
              onChange={(v) => set('colour', v)}
              placeholder={t.form.select}
              error={showError('colour')}
              options={COLOURS.map((c) => [c, t.enums.colour[c]])}
            />
            <fieldset className="field" style={{ gridColumn: '1 / -1' }}>
              <legend>{t.form.fields.options}</legend>
              <div className="choices">
                {OPTIONS.map((o) => (
                  <label key={o} className="choice">
                    <input
                      type="checkbox"
                      checked={form.options.includes(o)}
                      onChange={(e) =>
                        set(
                          'options',
                          e.target.checked
                            ? [...form.options, o]
                            : form.options.filter((x) => x !== o),
                        )
                      }
                    />
                    {t.enums.options[o]}
                  </label>
                ))}
              </div>
            </fieldset>
          </>
        )}
      </div>

      {apiError && (
        <p className="alert" role="alert" style={{ marginBlockStart: 16 }}>
          {apiError}
        </p>
      )}

      <div className="actions">
        {step > 0 ? (
          <button
            type="button"
            className="btn"
            onClick={() => setStep((s) => (s - 1) as StepIndex)}
          >
            {t.form.back}
          </button>
        ) : (
          <span />
        )}
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {step < 2 ? t.form.next : submitting ? t.form.submitting : t.form.submit}
        </button>
      </div>
    </form>
  );
}

// ── Field components ─────────────────────────────────────────────────────

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && (
        <span className="hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
      {error && (
        <span className="error" id={`${id}-error`}>
          {error}
        </span>
      )}
    </div>
  );
}

/** Options, optionally in labelled groups (`<optgroup>`). */
type SelectOptions = [string, string][] | { label: string; options: [string, string][] }[];

function Select(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: SelectOptions;
  placeholder: string;
  hint?: string;
  error?: string | null;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <Field id={id} label={props.label} hint={props.hint} error={props.error}>
      <select
        id={id}
        value={props.value}
        disabled={props.disabled}
        aria-invalid={!!props.error}
        aria-describedby={props.error ? `${id}-error` : props.hint ? `${id}-hint` : undefined}
        onChange={(e) => props.onChange(e.target.value)}
      >
        <option value="">{props.placeholder}</option>
        {props.options.map((o) =>
          Array.isArray(o) ? (
            <option key={o[0]} value={o[0]}>
              {o[1]}
            </option>
          ) : (
            <optgroup key={o.label} label={o.label}>
              {o.options.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </optgroup>
          ),
        )}
      </select>
    </Field>
  );
}

function NumberField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  error?: string | null;
  min?: number;
  step?: number;
}) {
  const id = useId();
  return (
    <Field id={id} label={props.label} hint={props.hint} error={props.error}>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={props.min ?? 0}
        step={props.step ?? 1}
        value={props.value}
        aria-invalid={!!props.error}
        aria-describedby={props.error ? `${id}-error` : props.hint ? `${id}-hint` : undefined}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </Field>
  );
}

function Radios(props: {
  label: string;
  name: string;
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
  error?: string | null;
}) {
  return (
    <fieldset className="field">
      <legend>{props.label}</legend>
      <div className="choices">
        {props.options.map(([value, label]) => (
          <label key={value} className="choice">
            <input
              type="radio"
              name={props.name}
              value={value}
              checked={props.value === value}
              onChange={() => props.onChange(value)}
            />
            {label}
          </label>
        ))}
      </div>
      {props.error && <span className="error">{props.error}</span>}
    </fieldset>
  );
}
