import { PAYMENT_PROVIDERS } from '@/lib/admin/rules';
import { checkFilter, PAYMENT_STATUSES } from '@/lib/admin/paymentState';
import { requireAdmin } from '@/lib/server/admin/access';
import { isUuid, pageOf, resolvePlayerQuery, usernamesFor } from '@/lib/server/admin/query';
import { errorResponse, json } from '@/lib/server/http';
import { methodStates } from '@/lib/server/payments/checkout';
import { getStripe } from '@/lib/server/payments/stripe';
import type { SupabaseClient } from '@supabase/supabase-js';

/** How many payments have each status, the money, and which payment methods are on. */
async function summaryOf(db: SupabaseClient, now: number) {
  const count = () => db.from('payments').select('id', { count: 'exact', head: true });
  const [numbers, check, ...counts] = await Promise.all([db.rpc('admin_overview'), count().or(checkFilter(now)), ...PAYMENT_STATUSES.map((s) => count().eq('status', s))]);
  const error = check.error ?? counts.find((c) => c.error)?.error;
  if (error) throw new Error(error.message || 'payments cannot be counted');
  const n = numbers.error ? null : (numbers.data as Record<string, number>);
  return {
    counts: Object.fromEntries(PAYMENT_STATUSES.map((s, i) => [s, counts[i].count ?? 0])),
    check: check.count ?? 0,
    money: n && { revenue_cents: n.revenue_cents, revenue_cents_30d: n.revenue_cents_30d, refunded_cents: n.refunded_cents },
    methods: methodStates(),
  };
}

/** GET /api/admin/payments?status=&provider=&q=&page= — status: one of the five, or "check" for those that need a look. q: payment id, user id, email or username. */
export async function GET(req: Request) {
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { db } = gate;
  const url = new URL(req.url);
  const { page, from, to } = pageOf(url);
  const now = Date.now();
  try {
    const summary = await summaryOf(db, now);
    let query = db.from('payments')
      .select('*', { count: 'exact' }) // the bonus columns come with a later migration
      .order('created_at', { ascending: false })
      .range(from, to);
    const status = url.searchParams.get('status');
    const provider = url.searchParams.get('provider');
    if (status === 'check') query = query.or(checkFilter(now));
    else if (status && (PAYMENT_STATUSES as readonly string[]).includes(status)) query = query.eq('status', status);
    if (provider && (PAYMENT_PROVIDERS as readonly string[]).includes(provider)) query = query.eq('provider', provider);

    const q = (url.searchParams.get('q') ?? '').trim();
    if (q && isUuid(q)) {
      query = query.or(`id.eq.${q.toLowerCase()},user_id.eq.${q.toLowerCase()}`);
    } else if (q) {
      const ids = await resolvePlayerQuery(db, q);
      if (ids && ids.length === 0) return json({ now, summary, payments: [], total: 0, page, stripeApi: Boolean(getStripe()) });
      if (ids) query = query.in('user_id', ids);
    }

    const { data, error, count } = await query;
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    const names = await usernamesFor(db, rows.map((r) => r.user_id as string));
    return json({
      now,
      summary,
      page,
      total: count ?? rows.length,
      stripeApi: Boolean(getStripe()),
      payments: rows.map((r) => ({ ...r, username: names.get(r.user_id as string) ?? null })),
    });
  } catch (e) {
    return errorResponse(e, 'admin payments');
  }
}
