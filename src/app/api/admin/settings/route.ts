import { requireAdmin } from '@/lib/server/admin/access';
import { parseGameSettings } from '@/lib/server/admin/actions';
import { audit } from '@/lib/server/admin/audit';
import { callGameServer } from '@/lib/server/admin/gameServer';
import { errorResponse, json, requireJson } from '@/lib/server/http';
import { readJson } from '@/lib/server/validate';

const MIGRATION = 'Apply supabase/migrations/20261226000000_admin_stats_settings.sql.';

/** GET /api/admin/settings — saved game settings. */
export async function GET() {
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { data, error } = await gate.db.from('game_settings').select('value,updated_at,updated_by').eq('key', 'online').maybeSingle();
  if (error) return json({ error: `Settings unavailable (${error.message}). ${MIGRATION}` }, 503);
  return json({ settings: data?.value ?? { closedModes: [], closedRooms: [], motd: '' }, updatedAt: data?.updated_at ?? null, updatedBy: data?.updated_by ?? null });
}

/** POST /api/admin/settings {closedModes, closedRooms, motd} — save, then tell the running game server. */
export async function POST(req: Request) {
  const bad = requireJson(req);
  if (bad) return bad;
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { db, admin } = gate;
  try {
    const value = parseGameSettings(await readJson(req, 4_000));
    const { error } = await db.from('game_settings').upsert({ key: 'online', value, updated_at: new Date().toISOString(), updated_by: admin.email });
    if (error) return json({ error: `Not saved (${error.message}). ${MIGRATION}` }, 503);
    const live = await callGameServer('/admin/settings', { ...value });
    await audit(db, admin, 'game_settings', 'server', null, { ...value, live: live.ok });
    return json({ ok: true, live: live.ok, ...(live.ok ? {} : { liveError: live.error }) });
  } catch (e) {
    return errorResponse(e, 'admin settings');
  }
}
