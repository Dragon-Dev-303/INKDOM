/** PayPal Checkout (Orders API v2): redirect to PayPal, capture on return, signed webhooks. */

export const paypalConfigured = () => Boolean(process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET && process.env.PAYPAL_WEBHOOK_ID);
export const paypalSandbox = () => process.env.PAYPAL_SANDBOX === 'true';
export const paypalApiBase = () => (paypalSandbox() ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com');

let cached: { token: string; until: number } | null = null;

async function accessToken(fetchImpl: typeof fetch): Promise<string> {
  if (cached && cached.until > Date.now()) return cached.token;
  const id = process.env.PAYPAL_CLIENT_ID;
  const secret = process.env.PAYPAL_CLIENT_SECRET;
  if (!id || !secret) throw new Error('PayPal is not configured');
  const res = await fetchImpl(`${paypalApiBase()}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(15000),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!res.ok || !data.access_token) throw new Error(`PayPal auth failed (${res.status})`);
  cached = { token: data.access_token, until: Date.now() + Math.max(60, (data.expires_in ?? 600) - 120) * 1000 };
  return data.access_token;
}

async function api(path: string, init: { method: string; body?: string; headers?: Record<string, string> }, fetchImpl: typeof fetch = fetch) {
  const token = await accessToken(fetchImpl);
  const res = await fetchImpl(`${paypalApiBase()}${path}`, {
    method: init.method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
    body: init.body,
    signal: AbortSignal.timeout(20000),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, data };
}

export interface PayPalOrderRequest {
  paymentId: string;
  points: number;
  priceCents: number;
  currency: string;
  returnUrl: string;
  cancelUrl: string;
}

export async function createPayPalOrder(req: PayPalOrderRequest, fetchImpl: typeof fetch = fetch): Promise<{ id: string; url: string }> {
  const r = await api('/v2/checkout/orders', {
    method: 'POST',
    headers: { 'PayPal-Request-Id': `order_${req.paymentId}`, Prefer: 'return=representation' },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [{
        reference_id: req.paymentId,
        custom_id: req.paymentId,
        invoice_id: req.paymentId,
        description: `${req.points} Stikaboom Points (in-game currency, no cash value)`,
        amount: { currency_code: req.currency.toUpperCase(), value: (req.priceCents / 100).toFixed(2) },
      }],
      payment_source: {
        paypal: {
          experience_context: {
            brand_name: process.env.PAYPAL_BRAND_NAME || 'Stikaboom',
            shipping_preference: 'NO_SHIPPING',
            user_action: 'PAY_NOW',
            return_url: req.returnUrl,
            cancel_url: req.cancelUrl,
          },
        },
      },
    }),
  }, fetchImpl);
  const links = Array.isArray(r.data.links) ? (r.data.links as { rel?: string; href?: string }[]) : [];
  const approve = links.find((l) => l.rel === 'payer-action') ?? links.find((l) => l.rel === 'approve');
  if (!r.ok || typeof r.data.id !== 'string' || !approve?.href) {
    throw new Error(`PayPal order failed (${r.status}): ${String(r.data.message ?? r.data.name ?? 'no details')}`);
  }
  return { id: r.data.id, url: approve.href };
}

export async function getPayPalOrder(orderId: string, fetchImpl: typeof fetch = fetch): Promise<Record<string, unknown>> {
  const r = await api(`/v2/checkout/orders/${encodeURIComponent(orderId)}`, { method: 'GET' }, fetchImpl);
  if (!r.ok) throw new Error(`PayPal get order failed (${r.status})`);
  return r.data;
}

/** Captures an approved order. Safe to call twice: an already captured order is read back instead. */
export async function capturePayPalOrder(orderId: string, paymentId: string, fetchImpl: typeof fetch = fetch): Promise<Record<string, unknown>> {
  const r = await api(`/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
    method: 'POST',
    headers: { 'PayPal-Request-Id': `capture_${paymentId}`, Prefer: 'return=representation' },
    body: '{}',
  }, fetchImpl);
  if (r.ok) return r.data;
  const issue = JSON.stringify(r.data.details ?? '');
  if (r.status === 422 && issue.includes('ORDER_ALREADY_CAPTURED')) return getPayPalOrder(orderId, fetchImpl);
  if (r.status === 422 && (issue.includes('INSTRUMENT_DECLINED') || issue.includes('ORDER_NOT_APPROVED'))) return getPayPalOrder(orderId, fetchImpl);
  throw new Error(`PayPal capture failed (${r.status}): ${String(r.data.name ?? '')} ${issue}`.trim());
}

/**
 * Asks PayPal whether a webhook is genuine. The raw event body is embedded unchanged so the
 * check does not depend on how JSON is re-serialised.
 */
export async function verifyPayPalWebhook(rawBody: string, headers: Headers, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const webhookId = process.env.PAYPAL_WEBHOOK_ID;
  const h = (k: string) => headers.get(k) ?? '';
  if (!webhookId || !h('paypal-transmission-sig')) return false;
  try {
    JSON.parse(rawBody);
  } catch {
    return false;
  }
  const meta = JSON.stringify({
    auth_algo: h('paypal-auth-algo'),
    cert_url: h('paypal-cert-url'),
    transmission_id: h('paypal-transmission-id'),
    transmission_sig: h('paypal-transmission-sig'),
    transmission_time: h('paypal-transmission-time'),
    webhook_id: webhookId,
  });
  const body = `${meta.slice(0, -1)},"webhook_event":${rawBody}}`;
  const r = await api('/v1/notifications/verify-webhook-signature', { method: 'POST', body }, fetchImpl);
  return r.ok && r.data.verification_status === 'SUCCESS';
}
