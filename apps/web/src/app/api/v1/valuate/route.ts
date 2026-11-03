import { findCompCandidates, getActiveCoefficients, resolveVehicle, saveValuation } from '@qima/db';
import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { handleValuate, moroccoToday } from '@/lib/valuation-service';

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = undefined; // reported as VALIDATION_ERROR below
  }
  const db = getDb();
  const result = await handleValuate(body, {
    resolveVehicle: (versionId, year) => resolveVehicle(db, versionId, year),
    getActiveCoefficients: () => getActiveCoefficients(db),
    saveValuation: (v) => saveValuation(db, v),
    findCompCandidates: (q) => findCompCandidates(db, q),
    today: () => moroccoToday(),
  });
  return NextResponse.json(result.body, { status: result.status });
}
