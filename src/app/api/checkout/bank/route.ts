import { startCheckout } from '@/lib/server/payments/checkout';

/** POST /api/checkout/bank {packId} → {paymentId, bank:{reference, amountCents, details…}} to show the player. */
export async function POST(req: Request) {
  return startCheckout(req, 'bank');
}
