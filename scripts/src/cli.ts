import {
  createDb,
  getActiveCoefficients,
  resolveVehicle,
  type Executor,
  type MarketSample,
} from '@qima/db';
import { fromCoefficientRows, type CoefficientSet } from '@qima/engine';
import type { VehicleContext } from '@qima/shared';
import { vehicleKey } from './backtest-core';

/** Opens the database from DATABASE_URL, or exits with a clear message. */
export function openDb() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is not set (see .env.example).');
    process.exit(1);
  }
  return createDb(url, { max: 1 });
}

export async function loadActiveCoefficients(db: Executor): Promise<CoefficientSet> {
  const active = await getActiveCoefficients(db);
  if (!active) throw new Error('No active coefficients: run `pnpm seed:import` first.');
  return fromCoefficientRows(active.version, active.rows);
}

/** Resolves segment, brand tier and new price once per (version, year). */
export async function loadVehicles(
  db: Executor,
  samples: MarketSample[],
): Promise<Map<string, VehicleContext | null>> {
  const out = new Map<string, VehicleContext | null>();
  for (const s of samples) {
    const key = vehicleKey(s.versionId, s.year);
    if (out.has(key)) continue;
    const v = await resolveVehicle(db, s.versionId, s.year);
    out.set(
      key,
      v && v.newPriceMAD !== null
        ? {
            segment: v.segment,
            brandTier: v.brandTier,
            newPriceMAD: v.newPriceMAD,
            newPriceIsEstimated: v.newPriceIsEstimated,
          }
        : null,
    );
  }
  return out;
}

/** Reads `--name value` from argv. */
export function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
export const flag = (name: string) => process.argv.includes(`--${name}`);

export const pct = (n: number) => (Number.isNaN(n) ? '   —  ' : `${n.toFixed(1).padStart(5)} %`);
