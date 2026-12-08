import { paymentActions } from '@/lib/admin/rules';
import { requireAdmin } from '@/lib/server/admin/access';
import { parsePaymentAction } from '@/lib/server/admin/actions';
import { audit } from '@/lib/server/admin/audit';
import { isUuid } from '@/lib/server/admin/query';
import { errorResponse, json, requireJson } from '@/lib/server/http';
import { SupabasePaymentStore } from '@/lib/server/payments/store';
import { getStripe } from '@/lib/server/payments/stripe';
import { readJson } from '@/lib/server/validate';

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/admin/payments/:id {action, note} — refund | credit | mark_failed | mark_expired.
 * Uses the same idempotent SQL functions as the webhooks, so a later webhook for the same
 * payment is a no-op (e.g. Stripe's charge.refunded after an admin refund).
 */
export async function POST(req: Request, ctx: Ctx) {
  const bad = requireJson(req);
  if (bad) return bad;
  const gate = await requireAdmin();
  if (gate instanceof Response) return gate;
  const { db, admin } = gate;
  const { id } = await ctx.params;
  if (!isUuid(id)) return json({ error: 'Invalid payment id' }, 400);

  try {
    const req2 = parsePaymentAction(await readJson(req, 2_000));
    const store = new SupabasePaymentStore(db);
    const pay = await store.get(id);
    if (!pay) return json({ error: 'Payment not found' }, 404);

    const stripe = getStripe();
    const allowed = paymentActions(pay, { stripeApi: Boolean(stripe) }).map((a) => a.id);
    if (!allowed.includes(req2.action)) return json({ error: `"${req2.action}" is not possible for a ${pay.status} payment` }, 409);

    switch (req2.action) {
      case 'refund': {
        let providerRefund: string | null = null;
        if (pay.provider === 'stripe' && stripe && pay.provider_payment_intent) {
          // Money first: if Stripe refuses, the wallet stays untouched.
          try {
            const r = await stripe.refunds.create(
              { payment_intent: pay.provider_payment_intent, reason: 'requested_by_customer', metadata: { payment_id: pay.id, admin: admin.email } },
              { idempotencyKey: `admin_refund_${pay.id}` },
            );
            providerRefund = r.id;
          } catch (e) {
            return json({ error: `Stripe refused the refund: ${e instanceof Error ? e.message : String(e)}` }, 502);
          }
        }
        const r = await store.refund(pay.id, providerRefund ? 'admin:stripe_refund' : 'admin:manual_refund');
        await audit(db, admin, 'payment_refund', 'payment', pay.id, { user: pay.user_id, points: pay.points, amount_cents: pay.amount_cents, providerRefund, note: req2.note });
        return json({ ok: true, refunded: r.refunded, providerRefund, manualMoneyReturn: !providerRefund });
      }
      case 'credit': {
        const r = await store.credit(pay.id, 'admin:manual_credit');
        await audit(db, admin, 'payment_credit', 'payment', pay.id, { user: pay.user_id, points: pay.points, note: req2.note });
        return json({ ok: true, credited: r.credited, balance: r.balance });
      }
      case 'mark_failed':
      case 'mark_expired': {
        const status = req2.action === 'mark_failed' ? 'failed' : 'expired';
        const changed = await store.mark(pay.id, status, `admin:${status}`);
        await audit(db, admin, `payment_${status}`, 'payment', pay.id, { note: req2.note || undefined });
        return json({ ok: true, changed });
      }
    }
  } catch (e) {
    return errorResponse(e, 'admin payment action');
  }
}
