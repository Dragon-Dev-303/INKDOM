import { timingSafeEqual } from 'node:crypto';
import { json } from '@/lib/server/http';
import { syncBankTransfers } from '@/lib/server/payments/bank';
import { SupabasePaymentStore } from '@/lib/server/payments/store';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';

/**
 * GET|POST /api/payments/bank/sync with `Authorization: Bearer <CRON_SECRET>` — matches Wise deposits
 * to open bank transfers and expires old ones. Safe to run as often as you like (e.g. a Vercel Cron
 * job, which sends this header automatically when CRON_SECRET is set).
 */
async function run(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return json({ error: 'CRON_SECRET is not set' }, 503);
  const given = Buffer.from(req.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return json({ error: 'Unauthorized' }, 401);

  const db = getSupabaseAdmin();
  if (!db) return json({ error: 'Wallet storage is not configured' }, 503);
  try {
    return json(await syncBankTransfers(new SupabasePaymentStore(db)));
  } catch (e) {
    console.error('bank sync failed:', e instanceof Error ? e.message : e);
    return json({ error: 'Sync failed' }, 500);
  }
}

export const GET = run;
export const POST = run;
