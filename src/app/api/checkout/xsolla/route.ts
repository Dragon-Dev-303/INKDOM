import { startCheckout } from '@/lib/server/payments/checkout';

/** POST /api/checkout/xsolla {packId} → {url} of Xsolla Pay Station (paysafecard, gift cards, mobile billing, e-wallets, 700+ methods). */
export async function POST(req: Request) {
  return startCheckout(req, 'xsolla');
}
