import { startCheckout } from '@/lib/server/payments/checkout';

/** POST /api/checkout/paypal {packId} → {url} of the PayPal approval page. */
export async function POST(req: Request) {
  return startCheckout(req, 'paypal');
}
