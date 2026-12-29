import { requireAdmin } from '@/lib/server/admin/access';
import { emailsFor, pageOf, resolvePlayerQuery } from '@/lib/server/admin/query';
import { errorResponse, json } from '@/lib/server/http';

/** GET /api/admin/players?q=&filter=banned&country=DE|unknown&page= — search by username, email or user id. */
export async function GET(req: Request) {
  const gate = await requireAdmin('moderator');
  if (gate instanceof Response) return gate;
  const { db, admin } = gate;
  /** Moderators see neither emails nor balances. */
  const full = admin.role === 'admin';
  const url = new URL(req.url);
  const { page, from, to } = pageOf(url);
  try {
    const q = url.searchParams.get('q');
    if (!full && q?.includes('@')) return json({ error: 'Search by username or user id.' }, 403);
    const ids = await resolvePlayerQuery(db, q);
    if (ids && ids.length === 0) return json({ players: [], total: 0, page });
    let query = db.from('profiles')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);
    if (ids) query = query.in('user_id', ids);
    if (url.searchParams.get('filter') === 'banned') query = query.not('banned_at', 'is', null);
    const country = url.searchParams.get('country') ?? '';
    if (country === 'unknown') query = query.is('country', null);
    else if (/^[A-Z]{2}$/.test(country)) query = query.eq('country', country);
    const { data, error, count } = await query;
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    const emails = full ? await emailsFor(db, rows.map((r) => r.user_id as string)).catch(() => new Map()) : new Map();
    return json({
      page,
      total: count ?? rows.length,
      players: rows.map((r) => {
        const e = emails.get(r.user_id as string);
        return {
          user_id: r.user_id, username: r.username, display_name: r.display_name, banned_at: r.banned_at, ban_reason: r.ban_reason, created_at: r.created_at,
          country: r.country ?? null, balance: full ? r.balance : null, email: e?.email ?? null, last_sign_in_at: e?.last_sign_in_at ?? null,
        };
      }),
    });
  } catch (e) {
    return errorResponse(e, 'admin players');
  }
}
