import { listCatalog } from '@qima/db';
import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** Make → model → version tree for the form (web and, later, mobile). */
export async function GET() {
  return NextResponse.json({ makes: await listCatalog(getDb()) });
}
