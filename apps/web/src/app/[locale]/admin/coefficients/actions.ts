'use server';

import { activateCoefficientVersion, publishCoefficientVersion } from '@qima/db';
import { fromCoefficientRows } from '@qima/engine';
import { SEGMENTS } from '@qima/shared';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { z } from 'zod';
import { isAuthorizedAdmin } from '@/lib/admin-auth';
import { getDb } from '@/lib/db';

export type ActionResult = { ok: true; version: string } | { ok: false; error: string };

/**
 * Server actions can be POSTed to any route, so the path-based middleware check is not
 * enough: verify the admin credentials here too.
 */
async function assertAdmin() {
  const h = await headers();
  if (!isAuthorizedAdmin(h.get('authorization'), process.env.ADMIN_PASSWORD)) {
    throw new Error('Unauthorized');
  }
}

const publishSchema = z.object({
  version: z.string().trim().min(1).max(64),
  note: z.string().trim().max(500).optional(),
  rows: z
    .array(
      z.object({
        key: z.string().min(1),
        segment: z.enum(SEGMENTS).nullable(),
        value: z.number().finite(),
      }),
    )
    .min(1),
});

export async function publishCoefficients(input: unknown): Promise<ActionResult> {
  await assertAdmin();
  const parsed = publishSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid' };
  const { version, note, rows } = parsed.data;
  try {
    // Reject incomplete or out-of-range sets before they can reach the engine.
    fromCoefficientRows(version, rows);
    await publishCoefficientVersion(getDb(), version, rows, note || undefined);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  revalidatePath('/[locale]/admin/coefficients', 'page');
  return { ok: true, version };
}

export async function activateCoefficients(version: string): Promise<ActionResult> {
  await assertAdmin();
  try {
    await activateCoefficientVersion(getDb(), z.string().min(1).parse(version));
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  revalidatePath('/[locale]/admin/coefficients', 'page');
  return { ok: true, version };
}
