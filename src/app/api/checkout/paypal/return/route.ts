import { NextResponse } from 'next/server';
import { siteUrl } from '@/lib/server/http';
import { applyPayPalOrder, isUuid } from '@/lib/server/payments/core';
import { capturePayPalOrder } from '@/lib/server/payments/paypal';
import { SupabasePaymentStore } from '@/lib/server/payments/store';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';

/**
 * GET /api/checkout/paypal/return?payment=<id>&token=<order id> — PayPal sends the player here after
 * approval. We capture the order server-side (the money moves now) and credit on COMPLETED. The
 * order id must match the one stored for this payment, so the link cannot be replayed for another order.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const paymentId = url.searchParams.get('payment');
  const orderId = url.searchParams.get('token');
  const base = siteUrl(req);
  const back = (state: 'success' | 'cancelled' | 'failed') =>
    NextResponse.redirect(`${base}/shop?checkout=${state}${isUuid(paymentId) ? `&payment=${paymentId}` : ''}`, 303);

  const db = getSupabaseAdmin();
  if (!db || !isUuid(paymentId) || !orderId) return back('failed');
  const store = new SupabasePaymentStore(db);
  try {
    const pay = await store.get(paymentId);
    if (!pay || pay.provider !== 'paypal' || pay.provider_ref !== orderId) return back('failed');
    if (pay.status === 'paid') return back('success');
    const result = await applyPayPalOrder(await capturePayPalOrder(orderId, pay.id), store);
    if (result.outcome === 'failed') return back('failed');
    return back('success'); // credited, or pending (the webhook finishes it)
  } catch (e) {
    console.error('paypal return failed:', e instanceof Error ? e.message : e);
    // The webhook (CHECKOUT.ORDER.APPROVED) retries the capture, so let the shop keep polling.
    return back('success');
  }
}
