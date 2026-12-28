import { incomeRates } from '@/meta/economy';
import { rejectUnlessCron } from '@/lib/server/cron';
import { json } from '@/lib/server/http';
import { NO_DATABASE, metaError } from '@/lib/server/meta/route';
import { call } from '@/lib/server/meta/db';
import { loadEconomy } from '@/lib/server/meta/handlers';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';

/**
 * GET|POST /api/meta/settle with `Authorization: Bearer <CRON_SECRET>`: pays the territory income of
 * the days that are over. Optional: the first visitor of the day to the map or team page does the same.
 */
async function run(req: Request) {
  const no = rejectUnlessCron(req);
  if (no) return no;
  const db = getSupabaseAdmin();
  if (!db) return json({ error: NO_DATABASE }, 503);
  try {
    return json({ paid: await call(db, 'settle_territory', { p_rates: incomeRates(await loadEconomy(db)) }) });
  } catch (e) {
    return metaError(e, 'meta settle');
  }
}
export const GET = run;
export const POST = run;
