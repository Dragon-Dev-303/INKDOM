import { requireAdmin } from '@/lib/server/admin/access';
import { pageOf } from '@/lib/server/admin/query';
import { errorResponse, json } from '@/lib/server/http';

/** GET /api/admin/feedback?page=&build= — playtest feedback forms, newest first. */
export async function GET(req: Request) {
  const gate = await requireAdmin('moderator');
  if (gate instanceof Response) return gate;
  const { db } = gate;
  const url = new URL(req.url);
  const { page, from, to } = pageOf(url);
  try {
    let query = db.from('feedback').select('*', { count: 'exact' }).order('created_at', { ascending: false }).range(from, to);
    const build = (url.searchParams.get('build') ?? '').trim().slice(0, 32);
    if (build) query = query.eq('build_version', build);
    const { data, error, count } = await query;
    if (error) throw new Error(error.message);
    return json({ page, total: count ?? 0, feedback: data ?? [] });
  } catch (e) {
    return errorResponse(e, 'admin feedback');
  }
}
