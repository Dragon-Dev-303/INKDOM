import { PAYMENT_PROVIDERS } from '@/lib/admin/rules';
import { requireAdmin } from '@/lib/server/admin/access';
import { isUuid, pageOf, resolvePlayerQuery, usernamesFor } from '@/lib/server/admin/query';
import { errorResponse, json } from '@/lib/server/http';
import { getStripe } from '@/lib/server/payments/stripe';

const STATUSES = ['pending', 'paid', 'failed', 'expired', 'refunded'];

/** GET /api/admin/payments?status=&provider=&q=&page= — q: payment id, user id, email or username. */
export async function GET(req: Request) {
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { db } = gate;
  const url = new URL(req.url);
  const { page, from, to } = pageOf(url);
  try {
    let query = db.from('payments')
      .select('id,user_id,provider,provider_ref,provider_payment_intent,pack_id,points,amount_cents,currency,status,provider_status,created_at,paid_at', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);
    const status = url.searchParams.get('status');
    const provider = url.searchParams.get('provider');
    if (status && STATUSES.includes(status)) query = query.eq('status', status);
    if (provider && (PAYMENT_PROVIDERS as readonly string[]).includes(provider)) query = query.eq('provider', provider);

    const q = (url.searchParams.get('q') ?? '').trim();
    if (q && isUuid(q)) {
      query = query.or(`id.eq.${q.toLowerCase()},user_id.eq.${q.toLowerCase()}`);
    } else if (q) {
      const ids = await resolvePlayerQuery(db, q);
      if (ids && ids.length === 0) return json({ payments: [], total: 0, page, stripeApi: Boolean(getStripe()) });
      if (ids) query = query.in('user_id', ids);
    }

    const { data, error, count } = await query;
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    const names = await usernamesFor(db, rows.map((r) => r.user_id as string));
    return json({
      page,
      total: count ?? rows.length,
      stripeApi: Boolean(getStripe()),
      payments: rows.map((r) => ({ ...r, username: names.get(r.user_id as string) ?? null })),
    });
  } catch (e) {
    return errorResponse(e, 'admin payments');
  }
}
