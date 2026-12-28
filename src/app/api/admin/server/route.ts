import { MODERATOR_SERVER_ACTIONS } from '@/lib/admin/rules';
import { requireAdmin } from '@/lib/server/admin/access';
import { parseServerAction } from '@/lib/server/admin/actions';
import { audit } from '@/lib/server/admin/audit';
import { callGameServer, gameServerAdminBase } from '@/lib/server/admin/gameServer';
import { errorResponse, json, requireJson } from '@/lib/server/http';
import { readJson } from '@/lib/server/validate';

/** GET /api/admin/server — live state of the game server (rooms, players, queue, maintenance). */
export async function GET() {
  const gate = await requireAdmin('moderator');
  if (gate instanceof Response) return gate;
  const r = await callGameServer('/admin/state');
  if (!r.ok) return json({ error: r.error, base: gameServerAdminBase() }, r.status === 503 ? 503 : 502);
  return json({ ...r.data, base: gameServerAdminBase() });
}

/** POST /api/admin/server {action: close_room|end_match|message|kick|broadcast|maintenance, …}. */
export async function POST(req: Request) {
  const bad = requireJson(req);
  if (bad) return bad;
  const gate = await requireAdmin('moderator');
  if (gate instanceof Response) return gate;
  const { db, admin } = gate;
  try {
    const a = parseServerAction(await readJson(req, 2_000));
    if (admin.role !== 'admin' && !MODERATOR_SERVER_ACTIONS.includes(a.action)) return json({ error: 'Only admins can do this.' }, 403);
    const call = (() => {
      switch (a.action) {
        case 'close_room': return callGameServer('/admin/rooms/close', { code: a.code, reason: 'closed_by_admin' });
        case 'end_match': return callGameServer('/admin/rooms/end', { code: a.code });
        case 'message': return callGameServer('/admin/message', { ...(a.code ? { code: a.code } : { userId: a.userId }), message: a.message, level: a.level });
        case 'kick': return callGameServer('/admin/kick', { userId: a.userId });
        case 'broadcast': return callGameServer('/admin/broadcast', { message: a.message, level: a.level });
        case 'maintenance': return callGameServer('/admin/maintenance', { enabled: a.enabled, message: a.message });
      }
    })();
    const r = await call;
    if (!r.ok) return json({ error: r.error }, r.status === 404 || r.status === 409 ? r.status : r.status === 503 ? 503 : 502);
    const code = 'code' in a ? a.code : '';
    const userId = 'userId' in a ? a.userId : '';
    const target = code ? 'room' : userId ? 'player' : 'server';
    const targetId = code || userId || null;
    const { action: _omit, ...details } = a;
    void _omit;
    await audit(db, admin, `server_${a.action}`, target, targetId, { ...details, result: r.data });
    return json({ ok: true, ...r.data });
  } catch (e) {
    return errorResponse(e, 'admin server action');
  }
}
