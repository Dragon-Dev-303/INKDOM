import { requireAdmin } from '@/lib/server/admin/access';
import { audit } from '@/lib/server/admin/audit';
import { parseReportAction } from '@/lib/server/admin/metaActions';
import { pageOf } from '@/lib/server/admin/query';
import { json, requireJson } from '@/lib/server/http';
import { call } from '@/lib/server/meta/db';
import { metaError } from '@/lib/server/meta/route';
import { readJson } from '@/lib/server/validate';
import { PAGE_SIZE } from '@/lib/admin/rules';

/** GET /api/admin/reports?status=open&page= — what players reported. Moderators too. */
export async function GET(req: Request) {
  const gate = await requireAdmin('moderator');
  if (gate instanceof Response) return gate;
  const url = new URL(req.url);
  const { page, from } = pageOf(url);
  const status = url.searchParams.get('status');
  try {
    const data = await call<object>(gate.db, 'admin_reports', { p_status: status && ['open', 'resolved', 'dismissed'].includes(status) ? status : null, p_from: from, p_limit: PAGE_SIZE });
    return json({ page, ...data });
  } catch (e) {
    return metaError(e, 'admin reports');
  }
}

/** POST /api/admin/reports {id, status, note} — close or reopen a report. */
export async function POST(req: Request) {
  const bad = requireJson(req);
  if (bad) return bad;
  const gate = await requireAdmin('moderator');
  if (gate instanceof Response) return gate;
  const { db, admin } = gate;
  try {
    const a = parseReportAction(await readJson(req, 2_000));
    const done = a.status !== 'open';
    const { data, error } = await db.from('player_reports')
      .update({ status: a.status, resolution: a.note || null, handled_by: done ? admin.email : null, handled_at: done ? new Date().toISOString() : null }).eq('id', a.id).select('id,target_name').maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return json({ error: 'Report not found' }, 404);
    await audit(db, admin, 'report_' + a.status, 'report', String(a.id), { player: data.target_name, note: a.note });
    return json({ ok: true });
  } catch (e) {
    return metaError(e, 'admin report action');
  }
}
