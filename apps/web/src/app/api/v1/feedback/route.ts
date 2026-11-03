import { getValuation, saveTransactionFeedback } from '@qima/db';
import { valuationOutputSchema } from '@qima/shared';
import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { handleFeedback, moroccoToday } from '@/lib/valuation-service';

/** "I sold / bought it at X": stores a real transaction price (no personal data). */
export async function POST(req: Request) {
  const db = getDb();
  const result = await handleFeedback(await req.json().catch(() => undefined), {
    getValuationFair: async (id) => {
      const row = await getValuation(db, id);
      return row ? valuationOutputSchema.parse(row.output).privateSale.fair : null;
    },
    saveTransactionFeedback: (f) => saveTransactionFeedback(db, f),
    today: () => moroccoToday(),
  });
  return NextResponse.json(result.body, { status: result.status });
}
