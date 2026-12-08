/**
 * Provider-independent payment logic (INKDOM_Payments_Plan.md §6). Webhook handlers turn a
 * verified provider event into calls on a PaymentStore. The store's SQL functions are
 * idempotent, so duplicated or out-of-order events never credit points twice.
 */

/**
 * stripe: cards, Apple Pay, Google Pay, Link, bank debits · xsolla: gamer payments (paysafecard,
 * gift cards, mobile billing, e-wallets) · paypal · nowpayments: crypto · bank: bank transfer / Wise.
 */
export type Provider = 'stripe' | 'nowpayments' | 'xsolla' | 'paypal' | 'bank';
export const PROVIDERS: readonly Provider[] = ['xsolla', 'stripe', 'paypal', 'nowpayments', 'bank'];
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'expired' | 'refunded';

export interface PaymentRow {
  id: string;
  user_id: string;
  provider: Provider;
  provider_ref: string | null;
  provider_payment_intent: string | null;
  pack_id: string;
  points: number;
  amount_cents: number;
  currency: string;
  status: PaymentStatus;
  provider_status: string | null;
  created_at?: string;
  paid_at?: string | null;
}

export interface PaymentStore {
  get(id: string): Promise<PaymentRow | null>;
  findByPaymentIntent(paymentIntent: string): Promise<PaymentRow | null>;
  findByProviderRef(provider: Provider, ref: string): Promise<PaymentRow | null>;
  credit(id: string, providerStatus: string, paymentIntent?: string | null): Promise<{ credited: boolean; balance: number | null }>;
  refund(id: string, providerStatus: string): Promise<{ refunded: boolean }>;
  /** pending/failed/expired → given status (never touches paid/refunded rows). */
  mark(id: string, status: 'pending' | 'failed' | 'expired', providerStatus: string): Promise<boolean>;
}

export type Outcome =
  | 'credited'
  | 'already_processed'
  | 'pending'
  | 'failed'
  | 'expired'
  | 'refunded'
  | 'amount_mismatch'
  | 'unknown_payment'
  | 'ignored'
  | 'valid_user'
  | 'invalid_user';

export interface HandleResult { outcome: Outcome; paymentId?: string }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

const asRecord = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const asString = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
/** Stripe fields such as payment_intent are either an id string or an expanded object. */
const idOf = (v: unknown): string | null => asString(v) ?? asString(asRecord(v).id);

// ---------------------------------------------------------------- Stripe

/** The parts of a Stripe event this module reads (works with Stripe.Event). */
export interface StripeLikeEvent { id: string; type: string; data: { object: unknown } }

async function loadByStripeSession(store: PaymentStore, session: Record<string, unknown>) {
  const meta = asRecord(session.metadata);
  const id = asString(meta.payment_id) ?? asString(session.client_reference_id);
  if (!isUuid(id)) return null;
  return store.get(id);
}

function amountMatches(pay: PaymentRow, amountCents: unknown, currency: unknown): boolean {
  return amountCents === pay.amount_cents && typeof currency === 'string' && currency.toLowerCase() === pay.currency.toLowerCase();
}

async function creditChecked(store: PaymentStore, pay: PaymentRow, ok: boolean, providerStatus: string, intent: string | null): Promise<HandleResult> {
  if (!ok) {
    // Keep the current status; only record why it was not credited (no-op on paid rows).
    await store.mark(pay.id, pay.status === 'failed' || pay.status === 'expired' ? pay.status : 'pending', 'amount_mismatch');
    return { outcome: pay.status === 'paid' ? 'already_processed' : 'amount_mismatch', paymentId: pay.id };
  }
  const r = await store.credit(pay.id, providerStatus, intent);
  return { outcome: r.credited ? 'credited' : 'already_processed', paymentId: pay.id };
}

export async function handleStripeEvent(event: StripeLikeEvent, store: PaymentStore): Promise<HandleResult> {
  const obj = asRecord(event.data?.object);
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const pay = await loadByStripeSession(store, obj);
      if (!pay || pay.provider !== 'stripe') return { outcome: 'unknown_payment' };
      const intent = idOf(obj.payment_intent);
      const paid = obj.payment_status === 'paid' || obj.payment_status === 'no_payment_required';
      if (!paid) {
        await store.mark(pay.id, 'pending', `stripe:${String(obj.payment_status ?? 'unpaid')}`);
        return { outcome: 'pending', paymentId: pay.id };
      }
      return creditChecked(store, pay, amountMatches(pay, obj.amount_total, obj.currency), `stripe:${event.type}`, intent);
    }
    case 'checkout.session.async_payment_failed':
    case 'checkout.session.expired': {
      const pay = await loadByStripeSession(store, obj);
      if (!pay || pay.provider !== 'stripe') return { outcome: 'unknown_payment' };
      const status = event.type === 'checkout.session.expired' ? 'expired' : 'failed';
      await store.mark(pay.id, status, `stripe:${event.type}`);
      return { outcome: status, paymentId: pay.id };
    }
    case 'charge.refunded':
    case 'charge.dispute.created': {
      if (event.type === 'charge.refunded') {
        // Only a full refund removes points; partial refunds are a manual decision.
        const full = obj.refunded === true || (typeof obj.amount === 'number' && obj.amount_refunded === obj.amount);
        if (!full) return { outcome: 'ignored' };
      }
      const intent = idOf(obj.payment_intent);
      let pay = intent ? await store.findByPaymentIntent(intent) : null;
      if (!pay) {
        const metaId = asString(asRecord(obj.metadata).payment_id);
        if (isUuid(metaId)) pay = await store.get(metaId);
      }
      if (!pay || pay.provider !== 'stripe') return { outcome: 'unknown_payment' };
      const r = await store.refund(pay.id, `stripe:${event.type}`);
      return { outcome: r.refunded ? 'refunded' : 'already_processed', paymentId: pay.id };
    }
    default:
      return { outcome: 'ignored' };
  }
}

// ---------------------------------------------------------------- NOWPayments

export interface NowPaymentsOptions { creditOnConfirmed: boolean }

export async function handleNowPaymentsIpn(body: Record<string, unknown>, store: PaymentStore, opt: NowPaymentsOptions): Promise<HandleResult> {
  const orderId = asString(body.order_id);
  if (!isUuid(orderId)) return { outcome: 'unknown_payment' };
  const pay = await store.get(orderId);
  if (!pay || pay.provider !== 'nowpayments') return { outcome: 'unknown_payment' };

  const status = String(body.payment_status ?? '').toLowerCase();
  const providerStatus = `np:${status}`.slice(0, 60);
  const creditable = status === 'finished' || (opt.creditOnConfirmed && status === 'confirmed');

  if (creditable) {
    const priceCents = Math.round(Number(body.price_amount) * 100);
    const ok = Number.isFinite(priceCents) && priceCents === pay.amount_cents &&
      typeof body.price_currency === 'string' && body.price_currency.toLowerCase() === pay.currency.toLowerCase();
    const npPaymentId = body.payment_id === undefined || body.payment_id === null ? null : String(body.payment_id);
    return creditChecked(store, pay, ok, providerStatus, npPaymentId ? `np_${npPaymentId}` : null);
  }
  switch (status) {
    case 'waiting':
    case 'confirming':
    case 'confirmed':
    case 'sending':
    case 'partially_paid':
      await store.mark(pay.id, 'pending', providerStatus);
      return { outcome: 'pending', paymentId: pay.id };
    case 'failed':
    case 'expired':
      // A failed attempt never overrides a paid one (mark ignores paid rows).
      await store.mark(pay.id, status, providerStatus);
      return { outcome: status, paymentId: pay.id };
    case 'refunded': {
      const r = await store.refund(pay.id, providerStatus);
      return { outcome: r.refunded ? 'refunded' : 'already_processed', paymentId: pay.id };
    }
    default:
      return { outcome: 'ignored', paymentId: pay.id };
  }
}

// ---------------------------------------------------------------- shared helpers for the providers below

/** "4.99" | 4.99 → 499. Null when not a finite amount. */
export function toCents(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

const sameCurrency = (a: unknown, b: string) => typeof a === 'string' && a.toLowerCase() === b.toLowerCase();

// ---------------------------------------------------------------- Xsolla (gamer payments)

export interface XsollaOptions {
  /** true while XSOLLA_SANDBOX=true. Test (dry-run) payments are never credited on a live server. */
  sandbox: boolean;
}

async function loadXsollaPayment(store: PaymentStore, body: Record<string, unknown>): Promise<PaymentRow | null> {
  const tx = asRecord(body.transaction);
  const custom = asRecord(body.custom_parameters);
  const order = asRecord(body.order);
  for (const id of [asString(tx.external_id), asString(custom.payment_id), asString(asRecord(body.settings).external_id)]) {
    if (isUuid(id)) {
      const pay = await store.get(id);
      if (pay) return pay;
    }
  }
  const orderId = order.id === undefined || order.id === null ? null : String(order.id);
  return orderId ? store.findByProviderRef('xsolla', orderId) : null;
}

/**
 * Checks the amount Xsolla charged against the payment row. `purchase.checkout` is the amount we
 * set (simple checkout) and must match exactly. Otherwise a USD total must cover the price; a
 * total in another currency (Xsolla converted it for the player) is accepted because the price
 * itself comes from the token we created server-side.
 */
function xsollaAmountOk(pay: PaymentRow, body: Record<string, unknown>): boolean {
  const purchase = asRecord(body.purchase);
  const checkout = asRecord(purchase.checkout);
  if (checkout.amount !== undefined) return toCents(checkout.amount) === pay.amount_cents && sameCurrency(checkout.currency, pay.currency);

  const order = asRecord(body.order);
  const items = Array.isArray(body.items) ? body.items.map(asRecord) : [];
  if (items.length > 0 && !items.some((i) => typeof i.sku === 'string' && i.sku.endsWith(pay.pack_id))) return false;

  const total = order.amount !== undefined ? { amount: order.amount, currency: order.currency } : asRecord(purchase.total);
  if (total.amount === undefined) return items.length > 0;
  if (!sameCurrency(total.currency, pay.currency)) return true;
  const cents = toCents(total.amount);
  return cents !== null && cents >= pay.amount_cents;
}

/**
 * Xsolla webhooks: `user_validation`, `payment` / `refund` (older accounts) and
 * `order_paid` / `order_canceled` (accounts created from 2025). Map the outcome to an HTTP reply
 * with xsollaReply().
 */
export async function handleXsollaWebhook(body: Record<string, unknown>, store: PaymentStore, opt: XsollaOptions): Promise<HandleResult> {
  const type = String(body.notification_type ?? '');
  if (type === 'user_validation') {
    return { outcome: isUuid(asString(asRecord(body.user).id)) ? 'valid_user' : 'invalid_user' };
  }
  if (!['payment', 'order_paid', 'refund', 'order_canceled'].includes(type)) return { outcome: 'ignored' };

  const pay = await loadXsollaPayment(store, body);
  if (!pay || pay.provider !== 'xsolla') return { outcome: 'unknown_payment' };

  if (type === 'refund' || type === 'order_canceled') {
    if (pay.status === 'refunded') return { outcome: 'already_processed', paymentId: pay.id };
    if (pay.status !== 'paid') {
      await store.mark(pay.id, 'failed', `xsolla:${type}`);
      return { outcome: 'failed', paymentId: pay.id };
    }
    const r = await store.refund(pay.id, `xsolla:${type}`);
    return { outcome: r.refunded ? 'refunded' : 'already_processed', paymentId: pay.id };
  }

  const tx = asRecord(body.transaction);
  const order = asRecord(body.order);
  const isTest = tx.dry_run === 1 || tx.dry_run === '1' || tx.dry_run === true || order.mode === 'sandbox';
  if (isTest && !opt.sandbox) {
    if (pay.status === 'pending') await store.mark(pay.id, 'pending', 'xsolla:test_payment_on_live');
    return { outcome: 'ignored', paymentId: pay.id };
  }
  const ref = tx.id !== undefined ? `xs_${String(tx.id)}` : order.id !== undefined ? `xso_${String(order.id)}` : null;
  return creditChecked(store, pay, xsollaAmountOk(pay, body), `xsolla:${type}`, ref);
}

/** The HTTP reply Xsolla expects: 204 on success, 400 with an error code when it should cancel. */
export function xsollaReply(outcome: Outcome): { status: number; body: unknown } {
  switch (outcome) {
    case 'invalid_user':
      return { status: 400, body: { error: { code: 'INVALID_USER', message: 'Unknown player' } } };
    case 'unknown_payment':
      return { status: 400, body: { error: { code: 'INCORRECT_INVOICE', message: 'Unknown payment' } } };
    case 'amount_mismatch':
      return { status: 400, body: { error: { code: 'INCORRECT_AMOUNT', message: 'Amount does not match the order' } } };
    default:
      return { status: 204, body: null };
  }
}

// ---------------------------------------------------------------- PayPal

export interface PayPalLikeEvent { id: string; event_type: string; resource: unknown }

async function applyPayPalCapture(store: PaymentStore, pay: PaymentRow, capture: Record<string, unknown>, source: string): Promise<HandleResult> {
  const status = String(capture.status ?? '').toUpperCase();
  const captureId = asString(capture.id);
  if (status === 'COMPLETED') {
    const amount = asRecord(capture.amount);
    const ok = toCents(amount.value) === pay.amount_cents && sameCurrency(amount.currency_code, pay.currency);
    return creditChecked(store, pay, ok, `paypal:${source}`, captureId);
  }
  if (status === 'PENDING') {
    const reason = asString(asRecord(capture.status_details).reason) ?? 'pending';
    await store.mark(pay.id, 'pending', `paypal:pending:${reason}`.toLowerCase());
    return { outcome: 'pending', paymentId: pay.id };
  }
  if (status === 'DECLINED' || status === 'FAILED') {
    await store.mark(pay.id, 'failed', `paypal:${status.toLowerCase()}`);
    return { outcome: 'failed', paymentId: pay.id };
  }
  if (status === 'REFUNDED' || status === 'PARTIALLY_REFUNDED') return { outcome: 'ignored', paymentId: pay.id };
  return { outcome: 'pending', paymentId: pay.id };
}

/** Applies a captured (or capture-attempted) PayPal order, e.g. the response of the capture call. */
export async function applyPayPalOrder(order: Record<string, unknown>, store: PaymentStore): Promise<HandleResult> {
  const units = Array.isArray(order.purchase_units) ? order.purchase_units.map(asRecord) : [];
  const unit = units[0] ?? {};
  const id = asString(unit.custom_id) ?? asString(unit.invoice_id) ?? asString(unit.reference_id);
  if (!isUuid(id)) return { outcome: 'unknown_payment' };
  const pay = await store.get(id);
  if (!pay || pay.provider !== 'paypal') return { outcome: 'unknown_payment' };
  if (pay.provider_ref && asString(order.id) && pay.provider_ref !== order.id) return { outcome: 'unknown_payment', paymentId: pay.id };

  const captures = Array.isArray(asRecord(unit.payments).captures) ? (asRecord(unit.payments).captures as unknown[]).map(asRecord) : [];
  if (captures.length === 0) {
    const status = String(order.status ?? '').toUpperCase();
    if (status === 'VOIDED') {
      await store.mark(pay.id, 'failed', 'paypal:voided');
      return { outcome: 'failed', paymentId: pay.id };
    }
    await store.mark(pay.id, 'pending', `paypal:${status.toLowerCase() || 'created'}`);
    return { outcome: 'pending', paymentId: pay.id };
  }
  return applyPayPalCapture(store, pay, captures[0], 'capture');
}

/** Capture ID that a refund resource points at (its "up" link ends in /captures/{id}). */
function capturedIdOfRefund(refund: Record<string, unknown>): string | null {
  const links = Array.isArray(refund.links) ? refund.links.map(asRecord) : [];
  const up = links.find((l) => l.rel === 'up' && typeof l.href === 'string' && l.href.includes('/captures/'));
  return up ? String(up.href).split('/captures/')[1]?.split(/[/?]/)[0] ?? null : null;
}

export interface PayPalDeps {
  /** Captures an approved order (idempotent) and returns the order representation. */
  captureOrder(orderId: string, paymentId: string): Promise<Record<string, unknown>>;
}

export async function handlePayPalEvent(event: PayPalLikeEvent, store: PaymentStore, deps: PayPalDeps): Promise<HandleResult> {
  const res = asRecord(event.resource);
  switch (event.event_type) {
    case 'CHECKOUT.ORDER.APPROVED': {
      // The player approved but may have closed the tab before returning: capture here too.
      const units = Array.isArray(res.purchase_units) ? res.purchase_units.map(asRecord) : [];
      const id = asString(units[0]?.custom_id) ?? asString(units[0]?.invoice_id);
      const orderId = asString(res.id);
      if (!isUuid(id) || !orderId) return { outcome: 'unknown_payment' };
      const pay = await store.get(id);
      if (!pay || pay.provider !== 'paypal' || (pay.provider_ref && pay.provider_ref !== orderId)) return { outcome: 'unknown_payment' };
      if (pay.status === 'paid' || pay.status === 'refunded') return { outcome: 'already_processed', paymentId: pay.id };
      return applyPayPalOrder(await deps.captureOrder(orderId, pay.id), store);
    }
    case 'PAYMENT.CAPTURE.COMPLETED':
    case 'PAYMENT.CAPTURE.PENDING':
    case 'PAYMENT.CAPTURE.DENIED':
    case 'PAYMENT.CAPTURE.DECLINED': {
      const id = asString(res.custom_id) ?? asString(res.invoice_id);
      let pay = isUuid(id) ? await store.get(id) : null;
      if (!pay && asString(res.id)) pay = await store.findByPaymentIntent(String(res.id));
      if (!pay || pay.provider !== 'paypal') return { outcome: 'unknown_payment' };
      return applyPayPalCapture(store, pay, res, event.event_type.toLowerCase());
    }
    case 'PAYMENT.CAPTURE.REFUNDED':
    case 'PAYMENT.CAPTURE.REVERSED': {
      const id = asString(res.custom_id) ?? asString(res.invoice_id);
      let pay = isUuid(id) ? await store.get(id) : null;
      const captureId = capturedIdOfRefund(res);
      if (!pay && captureId) pay = await store.findByPaymentIntent(captureId);
      if (!pay || pay.provider !== 'paypal') return { outcome: 'unknown_payment' };
      if (event.event_type === 'PAYMENT.CAPTURE.REFUNDED') {
        // Only a full refund removes points; partial refunds are a manual decision.
        const total = asRecord(asRecord(res.seller_payable_breakdown).total_refunded_amount);
        const refunded = toCents(total.value ?? asRecord(res.amount).value);
        if (refunded === null || refunded < pay.amount_cents) return { outcome: 'ignored', paymentId: pay.id };
      }
      const r = await store.refund(pay.id, `paypal:${event.event_type.toLowerCase()}`);
      return { outcome: r.refunded ? 'refunded' : 'already_processed', paymentId: pay.id };
    }
    case 'CUSTOMER.DISPUTE.CREATED': {
      const txs = Array.isArray(res.disputed_transactions) ? res.disputed_transactions.map(asRecord) : [];
      let last: HandleResult = { outcome: 'unknown_payment' };
      for (const t of txs) {
        const captureId = asString(t.seller_transaction_id);
        const pay = captureId ? await store.findByPaymentIntent(captureId) : null;
        if (!pay || pay.provider !== 'paypal') continue;
        const r = await store.refund(pay.id, 'paypal:dispute');
        last = { outcome: r.refunded ? 'refunded' : 'already_processed', paymentId: pay.id };
      }
      return last;
    }
    default:
      return { outcome: 'ignored' };
  }
}

// ---------------------------------------------------------------- Bank transfer (Wise or any bank)

/** One incoming bank deposit, e.g. a CREDIT line of a Wise balance statement. */
export interface BankDeposit {
  /** Unique id of the deposit at the bank (used as the payment's provider reference). */
  id: string;
  amountCents: number;
  currency: string;
  /** Payment reference / description text the sender typed. */
  text: string;
}

const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const BANK_REF_PREFIX = 'INK';

/** "INK" + 8 unambiguous characters, e.g. INK7KQ2M9XA. */
export function newBankReference(random: (n: number) => Uint8Array): string {
  const bytes = random(8);
  let out = BANK_REF_PREFIX;
  for (let i = 0; i < 8; i++) out += REF_ALPHABET[bytes[i] % REF_ALPHABET.length];
  return out;
}

/** Upper-case and strip everything except letters and digits ("ink-7kq2 m9xa" → "INK7KQ2M9XA"). */
export const normalizeReference = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** The first deposit whose text contains the payment's reference and that covers the price. */
export function findDeposit(pay: PaymentRow, deposits: readonly BankDeposit[]): BankDeposit | null {
  if (!pay.provider_ref) return null;
  const ref = normalizeReference(pay.provider_ref);
  return deposits.find((d) => normalizeReference(d.text).includes(ref) && sameCurrency(d.currency, pay.currency) && d.amountCents >= pay.amount_cents) ?? null;
}

/** Credits every open bank payment that has a matching deposit. Idempotent. */
export async function applyBankDeposits(open: readonly PaymentRow[], deposits: readonly BankDeposit[], store: PaymentStore, source = 'bank'): Promise<HandleResult[]> {
  const out: HandleResult[] = [];
  const used = new Set<string>();
  for (const pay of open) {
    if (pay.provider !== 'bank' || pay.status === 'paid' || pay.status === 'refunded') continue;
    const dep = findDeposit(pay, deposits.filter((d) => !used.has(d.id)));
    if (!dep) continue;
    used.add(dep.id);
    const r = await store.credit(pay.id, `${source}:deposit`, `${source}_${dep.id}`);
    out.push({ outcome: r.credited ? 'credited' : 'already_processed', paymentId: pay.id });
  }
  return out;
}
