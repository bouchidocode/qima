import { listMarketSamples, publishCoefficientVersion } from '@qima/db';
import { calibrateDepreciation, toCoefficientRows } from '@qima/engine';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { toCalibrationSamples } from './backtest-core';
import { arg, flag, loadActiveCoefficients, loadVehicles, openDb, pct } from './cli';
import { moroccoDate } from './dates';

// Usage: pnpm calibrate [--min-samples 30] [--publish]
// Fits the depreciation curve per segment on market data and writes a proposal.
// With --publish, the proposal becomes the new active coefficients version.
const minSamples = Number(arg('min-samples') ?? 30);
const { db, close } = openDb();
try {
  const c = await loadActiveCoefficients(db);
  const samples = await listMarketSamples(db);
  const calib = toCalibrationSamples(samples, await loadVehicles(db, samples), c);
  if (calib.length === 0) {
    console.log('No market data yet: nothing to calibrate.');
    process.exit(0);
  }
  const version = `${c.version}-cal-${moroccoDate()}`;
  const { coefficients, report } = calibrateDepreciation(calib, c, { minSamples, version });

  console.log(`Base ${c.version} · ${calib.length} samples · min ${minSamples} per segment\n`);
  console.log('Segment    n   MAPE before   after   firstYearDrop  annualRate  applied');
  for (const r of report) {
    console.log(
      `${r.segment.padEnd(7)} ${String(r.n).padStart(4)}   ${pct(r.mapeBefore)}   ${pct(r.mapeAfter)}   ${r.firstYearDrop.toFixed(3).padStart(10)}  ${r.annualRate.toFixed(3).padStart(10)}  ${r.applied ? 'yes' : 'no (too few)'}`,
    );
  }

  const dir = fileURLToPath(new URL('../../reports/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  const file = `${dir}calibration-${moroccoDate()}.json`;
  writeFileSync(file, JSON.stringify({ base: c.version, report, coefficients }, null, 2));
  console.log(`\nProposal: ${file}`);

  if (flag('publish')) {
    if (!report.some((r) => r.applied)) {
      console.log('Nothing applied: not publishing.');
    } else {
      await publishCoefficientVersion(
        db,
        version,
        toCoefficientRows(coefficients),
        `Depreciation calibrated on ${calib.length} market samples`,
      );
      console.log(`Published and activated ${version}. Run pnpm backtest to compare.`);
    }
  } else {
    console.log('Not published. Re-run with --publish to activate it (or edit it in the admin).');
  }
} finally {
  await close();
}
