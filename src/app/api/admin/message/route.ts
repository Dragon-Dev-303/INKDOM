import { requireAdmin } from '@/lib/server/admin/access';
import { audit } from '@/lib/server/admin/audit';
import { parseMessage } from '@/lib/server/admin/metaActions';
import { json, requireJson } from '@/lib/server/http';
import { call } from '@/lib/server/meta/db';
import { metaError } from '@/lib/server/meta/route';
import { readJson } from '@/lib/server/validate';

/** POST /api/admin/message {player|null, subject, body} — into the inbox of one player, or of everybody. */
export async function POST(req: Request) {
  const bad = requireJson(req);
  if (bad) return bad;
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { db, admin } = gate;
  try {
    const m = parseMessage(await readJson(req, 6_000));
    const delivered = await call<number>(db, 'admin_message', { p_user: m.player, p_subject: m.subject, p_body: m.body });
    if (m.player && !delivered) return json({ error: 'Player not found' }, 404);
    await audit(db, admin, 'inbox_message', m.player ? 'player' : 'server', m.player, { subject: m.subject, body: m.body, delivered });
    return json({ ok: true, delivered });
  } catch (e) {
    return metaError(e, 'admin message');
  }
}
