import { requireAdmin } from '@/lib/server/admin/access';
import { audit } from '@/lib/server/admin/audit';
import { parseTeamAction } from '@/lib/server/admin/metaActions';
import { pageOf } from '@/lib/server/admin/query';
import { json, requireJson } from '@/lib/server/http';
import { call } from '@/lib/server/meta/db';
import { metaError } from '@/lib/server/meta/route';
import { readJson } from '@/lib/server/validate';
import { PAGE_SIZE } from '@/lib/admin/rules';

/** GET /api/admin/teams?q=&page= — teams by name or tag. */
export async function GET(req: Request) {
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const url = new URL(req.url);
  const { page, from } = pageOf(url);
  try {
    const data = await call<object>(gate.db, 'admin_teams', { p_q: (url.searchParams.get('q') ?? '').trim().slice(0, 40), p_from: from, p_limit: PAGE_SIZE });
    return json({ page, ...data });
  } catch (e) {
    return metaError(e, 'admin teams');
  }
}

/** POST /api/admin/teams {team, action: rename | treasury | disband, …}. */
export async function POST(req: Request) {
  const bad = requireJson(req);
  if (bad) return bad;
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { db, admin } = gate;
  try {
    const { team, action, ...a } = parseTeamAction(await readJson(req, 2_000));
    const v = a as { name?: string; tag?: string; delta?: number; note?: string };
    await call(db, 'admin_team', { p_faction: team, p_action: action, p_name: v.name ?? '', p_tag: v.tag ?? '', p_delta: v.delta ?? 0, p_note: v.note ?? '' });
    await audit(db, admin, 'team_' + action, 'team', team, a);
    return json({ ok: true });
  } catch (e) {
    return metaError(e, 'admin team action');
  }
}
