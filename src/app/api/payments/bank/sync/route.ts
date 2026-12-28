import { rejectUnlessCron } from '@/lib/server/cron';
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
  const no = rejectUnlessCron(req);
  if (no) return no;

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
