import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Xsolla Pay Station: the payment UI built for games. Players pay with paysafecard, gift cards,
 * mobile carrier billing, local e-wallets, cards, PayPal and 700+ other methods.
 *
 * Two ways to create the payment token (XSOLLA_MODE):
 * - simple  (default): Pay Station token with a fixed amount (`purchase.checkout`). Nothing to set up in
 *           the Xsolla catalog. Uses XSOLLA_MERCHANT_ID + XSOLLA_API_KEY.
 * - catalog: In-Game Store payment token for the item with SKU = XSOLLA_SKU_PREFIX + pack id
 *           (e.g. "inkdom_pack_550"). Create those items in Publisher Account → Store first.
 *           Use this if your account rejects simple checkout.
 */

export type XsollaMode = 'simple' | 'catalog';

export const xsollaMode = (): XsollaMode => (process.env.XSOLLA_MODE === 'catalog' ? 'catalog' : 'simple');
export const xsollaSandbox = () => process.env.XSOLLA_SANDBOX === 'true';
export const xsollaSkuPrefix = () => process.env.XSOLLA_SKU_PREFIX ?? 'inkdom_';

export const xsollaConfigured = () => {
  const e = process.env;
  if (!e.XSOLLA_PROJECT_ID || !e.XSOLLA_API_KEY || !e.XSOLLA_WEBHOOK_SECRET) return false;
  return xsollaMode() === 'catalog' || Boolean(e.XSOLLA_MERCHANT_ID);
};

export const xsollaPayStationUrl = (token: string) =>
  `https://${xsollaSandbox() ? 'sandbox-secure' : 'secure'}.xsolla.com/paystation4/?token=${encodeURIComponent(token)}`;

/** Xsolla signs webhooks as `Authorization: Signature <sha1(rawBody + secret)>`. */
export function signXsolla(rawBody: string, secret: string): string {
  return createHash('sha1').update(rawBody + secret).digest('hex');
}

export function verifyXsolla(rawBody: string, authorization: string | null, secret: string): Record<string, unknown> | null {
  if (!authorization || !secret) return null;
  const m = /^Signature\s+([0-9a-f]{40})$/i.exec(authorization.trim());
  if (!m) return null;
  const expected = Buffer.from(signXsolla(rawBody, secret), 'hex');
  const given = Buffer.from(m[1].toLowerCase(), 'hex');
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const body: unknown = JSON.parse(rawBody);
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export interface XsollaTokenRequest {
  paymentId: string;
  userId: string;
  email: string | null;
  packId: string;
  points: number;
  priceCents: number;
  currency: string;
  returnUrl: string;
  /** The price differs from the one in the Xsolla catalog, so it has to be sent along. */
  onSale?: boolean;
}

const basic = (user: string, pass: string) => `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;

/** Creates a Pay Station token. Returns the URL to send the player to and the Xsolla order id (catalog mode). */
export async function createXsollaPayment(req: XsollaTokenRequest, fetchImpl: typeof fetch = fetch): Promise<{ url: string; orderId: string | null }> {
  const projectId = process.env.XSOLLA_PROJECT_ID;
  const apiKey = process.env.XSOLLA_API_KEY;
  if (!projectId || !apiKey) throw new Error('Xsolla is not configured');
  const currency = req.currency.toUpperCase();
  const user = {
    id: { value: req.userId },
    ...(req.email ? { email: { value: req.email } } : {}),
  };

  let url: string;
  let auth: string;
  let body: Record<string, unknown>;
  if (xsollaMode() === 'catalog' && !req.onSale) {
    url = `https://store.xsolla.com/api/v3/project/${encodeURIComponent(projectId)}/admin/payment/token`;
    auth = basic(projectId, apiKey);
    body = {
      user,
      purchase: { items: [{ sku: `${xsollaSkuPrefix()}${req.packId}`, quantity: 1 }] },
      sandbox: xsollaSandbox(),
      settings: { return_url: req.returnUrl, currency, external_id: req.paymentId },
      custom_parameters: { payment_id: req.paymentId },
    };
  } else {
    const merchantId = process.env.XSOLLA_MERCHANT_ID;
    if (!merchantId) throw new Error('XSOLLA_MERCHANT_ID is required in simple mode');
    url = `https://api.xsolla.com/merchant/v2/merchants/${encodeURIComponent(merchantId)}/token`;
    auth = basic(merchantId, apiKey);
    body = {
      user,
      settings: {
        project_id: Number(projectId),
        external_id: req.paymentId,
        currency,
        return_url: req.returnUrl,
        ...(xsollaSandbox() ? { mode: 'sandbox' } : {}),
      },
      purchase: {
        checkout: { amount: Number((req.priceCents / 100).toFixed(2)), currency },
        description: { value: `${req.points} Stikaboom Points` },
      },
    };
  }

  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || typeof data.token !== 'string') {
    throw new Error(`Xsolla token failed (${res.status}): ${String(data.message ?? data.errorMessage ?? 'no details')}`);
  }
  return { url: xsollaPayStationUrl(data.token), orderId: data.order_id === undefined || data.order_id === null ? null : String(data.order_id) };
}
