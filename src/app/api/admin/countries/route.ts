import { requireAdmin } from '@/lib/server/admin/access';
import { errorResponse, json } from '@/lib/server/http';

/** GET /api/admin/countries — players, activity and revenue per country. */
export async function GET() {
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  try {
    const { data, error } = await gate.db.rpc('admin_countries');
    if (error) return json({ error: `Countries are not available yet (${error.message}). Apply supabase/migrations/20261231000000_player_country.sql.` }, 503);
    return json({ countries: data ?? [] });
  } catch (e) {
    return errorResponse(e, 'admin countries');
  }
}
