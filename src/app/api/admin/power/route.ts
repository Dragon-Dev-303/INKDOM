import { cleanPower } from '@/game/config/power';
import { requireAdmin } from '@/lib/server/admin/access';
import { parsePower } from '@/lib/server/admin/actions';
import { audit } from '@/lib/server/admin/audit';
import { callGameServer } from '@/lib/server/admin/gameServer';
import { errorResponse, json, requireJson } from '@/lib/server/http';
import { readJson } from '@/lib/server/validate';

const MIGRATION = 'Apply supabase/migrations/20261226000000_admin_stats_settings.sql.';

/** GET /api/admin/power — strength of every fighter and bot type that is not normal. */
export async function GET() {
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { data, error } = await gate.db.from('game_settings').select('value,updated_at,updated_by').eq('key', 'power').maybeSingle();
  if (error) return json({ error: `Power settings unavailable (${error.message}). ${MIGRATION}` }, 503);
  return json({ items: cleanPower(data?.value), updatedAt: data?.updated_at ?? null, updatedBy: data?.updated_by ?? null });
}

/** POST /api/admin/power {items: {"fighter:mage": {hp: 90}}} — replaces all values, then tells the running game server. */
export async function POST(req: Request) {
  const bad = requireJson(req);
  if (bad) return bad;
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { db, admin } = gate;
  try {
    const items = parsePower(await readJson(req, 6_000));
    const { error } = await db.from('game_settings').upsert({ key: 'power', value: { items }, updated_at: new Date().toISOString(), updated_by: admin.email });
    if (error) return json({ error: `Not saved (${error.message}). ${MIGRATION}` }, 503);
    const live = await callGameServer('/admin/power', { items });
    await audit(db, admin, 'power', 'server', null, { items, live: live.ok });
    return json({ ok: true, live: live.ok });
  } catch (e) {
    return errorResponse(e, 'admin power');
  }
}
