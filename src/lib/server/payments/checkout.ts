import { CURRENCY, findPack, packPoints } from '@/game/config/shop';
import { packPrice } from '@/meta/sale';
import type { SessionUser } from '../auth';
import { rejectIfBanned } from '../bans';
import { errorResponse, json, requireJson, requireUser, siteUrl } from '../http';
import { loadOffer } from '../catalog';
import { getSupabaseAdmin } from '../supabaseAdmin';
import { limited } from '../rateLimit';
import { readJson } from '../validate';
import { bankConfigured, bankDetails, bankExpiryDays, createBankReference } from './bank';
import type { Provider } from './core';
import { createInvoice, nowPaymentsConfigured } from './nowpayments';
import { createPayPalOrder, paypalConfigured, paypalSandbox } from './paypal';
import { SupabasePaymentStore } from './store';
import { createCheckoutSession, stripeConfigured } from './stripe';
import { createXsollaPayment, xsollaConfigured, xsollaSandbox } from './xsolla';

/** Which providers have all their keys. Shown to the client (no values). */
export function configuredProviders(): Record<Provider, boolean> {
  return {
    xsolla: xsollaConfigured(),
    stripe: stripeConfigured(),
    paypal: paypalConfigured(),
    nowpayments: nowPaymentsConfigured(),
    bank: bankConfigured(),
  };
}

/** For the admin: every method, whether it is on, and whether it only takes test money. */
export function methodStates(): { provider: Provider; on: boolean; test: boolean }[] {
  const test: Record<Provider, boolean> = {
    xsolla: xsollaSandbox(),
    stripe: /^(sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY ?? ''),
    paypal: paypalSandbox(),
    nowpayments: process.env.NOWPAYMENTS_SANDBOX === 'true',
    bank: false,
  };
  return (Object.entries(configuredProviders()) as [Provider, boolean][]).map(([provider, on]) => ({ provider, on, test: on && test[provider] }));
}

const LABEL: Record<Provider, string> = {
  xsolla: 'Gamer payments',
  stripe: 'Card payments',
  paypal: 'PayPal',
  nowpayments: 'Crypto payments',
  bank: 'Bank transfer',
};

/**
 * Shared POST handler for /api/checkout/{xsolla,stripe,paypal,crypto,bank}: authenticate, validate
 * the pack, create a pending payment row, then ask the provider for its payment page. Prices always
 * come from src/game/config/shop.ts and the sale set in the admin panel, never from the request.
 *
 * Reply: {url, paymentId} to redirect to, or for bank transfers {paymentId, bank:{…}} to show.
 */
export async function startCheckout(req: Request, provider: Provider): Promise<Response> {
  const bad = requireJson(req);
  if (bad) return bad;
  const auth = await requireUser();
  if (auth instanceof Response) return auth;
  const user: SessionUser = auth;

  if (!configuredProviders()[provider]) return json({ error: `${LABEL[provider]} are not configured yet` }, 503);
  const db = getSupabaseAdmin();
  if (!db) return json({ error: 'Wallet storage is not configured' }, 503);
  if (await limited(`checkout:${user.id}`, 10, 10 * 60_000)) return json({ error: 'Too many checkout attempts, try again in a few minutes' }, 429);

  try {
    const banned = await rejectIfBanned(db, user.id);
    if (banned) return banned;
    const body = await readJson(req, 2_000);
    const pack = findPack(body.packId);
    if (!pack) return json({ error: 'Unknown pack' }, 400);
    const points = packPoints(pack);
    const { sale, firstBuyPct } = await loadOffer(db, user.id);
    const priceCents = packPrice(pack, sale, Date.now());
    // The page may be older than the sale: never charge more than the player saw.
    if (typeof body.priceCents === 'number' && body.priceCents < priceCents) return json({ error: 'The price has changed. Reload the shop to see it.' }, 409);

    const store = new SupabasePaymentStore(db);
    const payment = await store.createPending({ userId: user.id, provider, packId: pack.id, points, amountCents: priceCents, currency: CURRENCY, firstBonusPct: firstBuyPct });
    const base = siteUrl(req);
    const successUrl = `${base}/shop?checkout=success&payment=${payment.id}`;
    const cancelUrl = `${base}/shop?checkout=cancelled&payment=${payment.id}`;

    try {
      switch (provider) {
        case 'xsolla': {
          const r = await createXsollaPayment({
            paymentId: payment.id, userId: user.id, email: user.email, packId: pack.id, points,
            priceCents, currency: CURRENCY, returnUrl: successUrl, onSale: priceCents !== pack.priceCents,
          });
          if (r.orderId) await store.setProviderRef(payment.id, r.orderId);
          return json({ url: r.url, paymentId: payment.id });
        }
        case 'stripe': {
          const session = await createCheckoutSession({
            paymentId: payment.id, userId: user.id, email: user.email, packId: pack.id, points,
            priceCents, currency: CURRENCY, successUrl, cancelUrl,
          });
          await store.setProviderRef(payment.id, session.id);
          return json({ url: session.url, paymentId: payment.id });
        }
        case 'paypal': {
          const order = await createPayPalOrder({
            paymentId: payment.id, points, priceCents, currency: CURRENCY,
            returnUrl: `${base}/api/checkout/paypal/return?payment=${payment.id}`, cancelUrl,
          });
          await store.setProviderRef(payment.id, order.id);
          return json({ url: order.url, paymentId: payment.id });
        }
        case 'nowpayments': {
          const invoice = await createInvoice({
            priceCents, currency: CURRENCY, orderId: payment.id,
            description: `${points} Stikaboom Points`, ipnCallbackUrl: `${base}/api/webhooks/nowpayments`, successUrl, cancelUrl,
          });
          await store.setProviderRef(payment.id, invoice.id);
          return json({ url: invoice.invoiceUrl, paymentId: payment.id });
        }
        case 'bank': {
          // References are random; retry on the rare unique-constraint collision.
          let reference = createBankReference();
          try {
            await store.setProviderRef(payment.id, reference);
          } catch {
            reference = createBankReference();
            await store.setProviderRef(payment.id, reference);
          }
          await store.mark(payment.id, 'pending', 'bank:awaiting_transfer');
          return json({
            paymentId: payment.id,
            bank: { reference, amountCents: priceCents, currency: CURRENCY, points, details: bankDetails(), expiresInDays: bankExpiryDays() },
          });
        }
      }
    } catch (e) {
      await store.mark(payment.id, 'failed', 'checkout_create_failed').catch(() => undefined);
      console.error(`${provider} checkout failed:`, e instanceof Error ? e.message : e);
      return json({ error: 'The payment provider is unavailable. Please try again.' }, 502);
    }
  } catch (e) {
    return errorResponse(e, `${provider} checkout`);
  }
}
