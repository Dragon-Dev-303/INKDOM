import { STAT_DAYS } from '@/lib/admin/rules';
import { requireAdmin } from '@/lib/server/admin/access';
import { errorResponse, json } from '@/lib/server/http';

/** GET /api/admin/stats?days=7|30|90 — numbers per day, matches per mode and per room type. */
export async function GET(req: Request) {
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const asked = Number(new URL(req.url).searchParams.get('days'));
  const days = (STAT_DAYS as readonly number[]).includes(asked) ? asked : 30;
  try {
    const { data, error } = await gate.db.rpc('admin_stats', { p_days: days });
    if (error) return json({ error: `Statistics unavailable (${error.message}). Apply supabase/migrations/20261226000000_admin_stats_settings.sql.` }, 503);
    return json({ range: days, ...(data as Record<string, unknown>) });
  } catch (e) {
    return errorResponse(e, 'admin stats');
  }
}
