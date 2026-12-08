import { json } from '@/lib/server/http';
import { handlePayPalEvent, type PayPalLikeEvent } from '@/lib/server/payments/core';
import { capturePayPalOrder, verifyPayPalWebhook } from '@/lib/server/payments/paypal';
import { SupabasePaymentStore } from '@/lib/server/payments/store';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';

/**
 * POST /api/webhooks/paypal — PayPal webhooks, verified with PayPal's verify-webhook-signature API.
 * Returns 500 on storage errors so PayPal retries.
 */
export async function POST(req: Request) {
  const db = getSupabaseAdmin();
  if (!process.env.PAYPAL_WEBHOOK_ID || !db) return json({ error: 'PayPal webhooks are not configured' }, 503);

  const raw = await req.text();
  if (raw.length > 100_000) return json({ error: 'Payload too large' }, 413);
  let ok = false;
  try {
    ok = await verifyPayPalWebhook(raw, req.headers);
  } catch (e) {
    console.error('paypal webhook verification error:', e instanceof Error ? e.message : e);
    return json({ error: 'Verification unavailable' }, 500);
  }
  if (!ok) return json({ error: 'Invalid signature' }, 400);

  const event = JSON.parse(raw) as PayPalLikeEvent;
  try {
    const result = await handlePayPalEvent(event, new SupabasePaymentStore(db), { captureOrder: (orderId, paymentId) => capturePayPalOrder(orderId, paymentId) });
    if (result.outcome === 'amount_mismatch' || result.outcome === 'unknown_payment') {
      console.warn(`paypal ${event.event_type} ${event.id}: ${result.outcome}`, result.paymentId ?? '');
    }
    return json({ received: true, outcome: result.outcome });
  } catch (e) {
    console.error(`paypal webhook ${event.event_type} ${event.id} failed:`, e instanceof Error ? e.message : e);
    return json({ error: 'Processing failed' }, 500);
  }
}
