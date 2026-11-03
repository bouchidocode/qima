// Hedonic model of Moroccan new-car prices:
//   log(price) ~ brand tier + size class + body + fuel + gearbox + power + displacement + year
// fitted by ridge regression (closed form). Used to estimate the new price of versions we
// have no price for, with a cross-validated error, instead of collecting every price.

export interface HedonicRow {
  /** Group used for cross-validation (make/model): the model must predict unseen models. */
  group: string;
  versionKey: string;
  brandTier: string;
  sizeClass: string;
  body: string;
  fuel: string;
  gearbox: string;
  /** Power in hp parsed from the version name; null when the name does not state it. */
  powerHp: number | null;
  /** Engine displacement in litres parsed from the engine name; null for unknown/electric. */
  displacementL: number | null;
  year: number;
  priceMAD: number;
}

const CATEGORICAL = ['brandTier', 'sizeClass', 'body', 'fuel', 'gearbox'] as const;

/** First number in a version label that looks like a power figure (60–700 hp). */
export function parsePowerHp(label: string): number | null {
  for (const m of label.matchAll(/(?<![\d.])(\d{2,3})(?![\d.])/g)) {
    const n = Number(m[1]);
    if (n >= 60 && n <= 700) return n;
  }
  return null;
}

/** "1.5 dCi" → 1.5, "1.7/1.6 CRDi" → 1.7 (first value). Null when absent. */
export function parseDisplacement(engine: string): number | null {
  const m = /(\d)[.,](\d)/.exec(engine);
  return m ? Number(`${m[1]}.${m[2]}`) : null;
}

interface Encoder {
  categories: Record<(typeof CATEGORICAL)[number], string[]>;
  numeric: { power: [number, number]; displacement: [number, number]; year: [number, number] };
}

function meanStd(xs: number[]): [number, number] {
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length) || 1;
  return [mean, sd];
}

function buildEncoder(rows: HedonicRow[]): Encoder {
  const categories = Object.fromEntries(
    CATEGORICAL.map((k) => [k, [...new Set(rows.map((r) => r[k]))].sort()]),
  ) as Encoder['categories'];
  const known = <T>(xs: (T | null)[]) => xs.filter((x): x is T => x !== null);
  return {
    categories,
    numeric: {
      power: meanStd(known(rows.map((r) => r.powerHp)).map(Math.log)),
      displacement: meanStd(known(rows.map((r) => r.displacementL))),
      year: meanStd(rows.map((r) => r.year)),
    },
  };
}

/**
 * Feature vector: intercept, one-hot categories (first level dropped; unseen levels → all
 * zeros, i.e. the reference level), standardized log-power / displacement / year, and
 * missing-value indicators (a missing number is set to the mean).
 */
function encode(r: HedonicRow, e: Encoder): number[] {
  const x = [1];
  for (const k of CATEGORICAL) {
    for (const level of e.categories[k].slice(1)) x.push(r[k] === level ? 1 : 0);
  }
  const z = (v: number | null, [m, sd]: [number, number]) => (v === null ? 0 : (v - m) / sd);
  x.push(
    z(r.powerHp === null ? null : Math.log(r.powerHp), e.numeric.power),
    r.powerHp === null ? 1 : 0,
  );
  x.push(z(r.displacementL, e.numeric.displacement), r.displacementL === null ? 1 : 0);
  x.push(z(r.year, e.numeric.year));
  return x;
}

/** Solves A x = b for a symmetric positive-definite A (Cholesky). */
function solveSpd(a: number[][], b: number[]): number[] {
  const n = b.length;
  const l = a.map(() => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = a[i]![j]!;
      for (let k = 0; k < j; k++) s -= l[i]![k]! * l[j]![k]!;
      if (i === j) {
        if (s <= 0) throw new Error('Matrix is not positive definite');
        l[i]![i] = Math.sqrt(s);
      } else l[i]![j] = s / l[j]![j]!;
    }
  }
  const y = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    let s = b[i]!;
    for (let k = 0; k < i; k++) s -= l[i]![k]! * y[k]!;
    y[i] = s / l[i]![i]!;
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = y[i]!;
    for (let k = i + 1; k < n; k++) s -= l[k]![i]! * x[k]!;
    x[i] = s / l[i]![i]!;
  }
  return x;
}

export interface HedonicModel {
  lambda: number;
  predict(r: Omit<HedonicRow, 'priceMAD' | 'group' | 'versionKey'>): number;
  /** Named coefficients on the log-price scale (exp(β) − 1 ≈ % effect). */
  coefficients: { name: string; beta: number }[];
}

/** Ridge fit on log(price); the intercept is not penalized. */
export function fitHedonic(rows: HedonicRow[], lambda: number): HedonicModel {
  if (rows.length === 0) throw new RangeError('No rows to fit');
  const e = buildEncoder(rows);
  const X = rows.map((r) => encode(r, e));
  const y = rows.map((r) => Math.log(r.priceMAD));
  const p = X[0]!.length;
  const xtx = Array.from({ length: p }, (_, i) =>
    Array.from({ length: p }, (_, j) => X.reduce((s, row) => s + row[i]! * row[j]!, 0)),
  );
  for (let i = 1; i < p; i++) xtx[i]![i]! += lambda;
  const xty = Array.from({ length: p }, (_, i) => X.reduce((s, row, k) => s + row[i]! * y[k]!, 0));
  const beta = solveSpd(xtx, xty);

  const names = [
    'intercept',
    ...CATEGORICAL.flatMap((k) => e.categories[k].slice(1).map((l) => `${k}=${l}`)),
    'log(power)',
    'power missing',
    'displacement',
    'displacement missing',
    'year',
  ];
  return {
    lambda,
    predict: (r) =>
      Math.exp(
        encode({ ...r, group: '', versionKey: '', priceMAD: 1 }, e).reduce(
          (s, v, i) => s + v * beta[i]!,
          0,
        ),
      ),
    coefficients: names.map((name, i) => ({ name, beta: beta[i]! })),
  };
}

export interface CvResult {
  lambda: number;
  /** Mean absolute percentage error over all held-out rows, in percent. */
  mape: number;
  /** Median absolute percentage error, in percent. */
  medianApe: number;
  perGroup: { group: string; n: number; mape: number }[];
  predictions: {
    group: string;
    versionKey: string;
    year: number;
    actual: number;
    predicted: number;
  }[];
}

/**
 * Leave-one-group-out cross-validation: each make/model is predicted by a model fitted on
 * all the others, which is exactly the situation of a model we have never priced.
 */
export function crossValidate(rows: HedonicRow[], lambda: number): CvResult {
  const groups = [...new Set(rows.map((r) => r.group))];
  const predictions: CvResult['predictions'] = [];
  for (const g of groups) {
    const train = rows.filter((r) => r.group !== g);
    const model = fitHedonic(train, lambda);
    for (const r of rows.filter((x) => x.group === g)) {
      predictions.push({
        group: g,
        versionKey: r.versionKey,
        year: r.year,
        actual: r.priceMAD,
        predicted: model.predict(r),
      });
    }
  }
  const ape = (p: { actual: number; predicted: number }) =>
    (Math.abs(p.predicted - p.actual) / p.actual) * 100;
  const apes = predictions.map(ape).sort((a, b) => a - b);
  const mid = Math.floor(apes.length / 2);
  return {
    lambda,
    mape: apes.reduce((s, a) => s + a, 0) / apes.length,
    medianApe: apes.length % 2 ? apes[mid]! : (apes[mid - 1]! + apes[mid]!) / 2,
    perGroup: groups
      .map((group) => {
        const ps = predictions.filter((p) => p.group === group);
        return { group, n: ps.length, mape: ps.reduce((s, p) => s + ape(p), 0) / ps.length };
      })
      .sort((a, b) => b.mape - a.mape),
    predictions,
  };
}
