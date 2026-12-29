import { requireAdmin } from '@/lib/server/admin/access';
import { pageOf } from '@/lib/server/admin/query';
import { errorResponse, json } from '@/lib/server/http';

const TARGETS = ['player', 'payment', 'room', 'server', 'team', 'world', 'event', 'shop', 'report'];

/** GET /api/admin/audit?target=&page= — every admin action, newest first. */
export async function GET(req: Request) {
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { db } = gate;
  const url = new URL(req.url);
  const { page, from, to } = pageOf(url);
  try {
    let query = db.from('admin_audit').select('*', { count: 'exact' }).order('created_at', { ascending: false }).range(from, to);
    const target = url.searchParams.get('target');
    if (target && TARGETS.includes(target)) query = query.eq('target_type', target);
    const { data, error, count } = await query;
    if (error) throw new Error(error.message);
    return json({ page, total: count ?? 0, entries: data ?? [] });
  } catch (e) {
    return errorResponse(e, 'admin audit');
  }
}
