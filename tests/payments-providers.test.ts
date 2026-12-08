import { generateKeyPairSync, createSign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  applyBankDeposits, applyPayPalOrder, findDeposit, handlePayPalEvent, handleXsollaWebhook, newBankReference,
  normalizeReference, toCents, xsollaReply, type PaymentRow, type PaymentStore, type PayPalLikeEvent,
} from '@/lib/server/payments/core';
import { verifyWiseWebhook } from '@/lib/server/payments/bank';
import { signXsolla, verifyXsolla } from '@/lib/server/payments/xsolla';

/** Same in-memory store as payments.test.ts (mirrors the SQL functions' rules). */
class FakeStore implements PaymentStore {
  rows = new Map<string, PaymentRow>();
  balance = 0;
  ledger = 0;
  add(p: Partial<PaymentRow> & { id: string; provider: PaymentRow['provider'] }): PaymentRow {
    const row: PaymentRow = {
      user_id: 'user-1', provider_ref: null, provider_payment_intent: null, pack_id: 'pack_550', points: 550,
      amount_cents: 499, currency: 'usd', status: 'pending', provider_status: null, ...p,
    };
    this.rows.set(row.id, row);
    return row;
  }
  async get(id: string) { const r = this.rows.get(id); return r ? { ...r } : null; }
  async findByPaymentIntent(pi: string) { const r = [...this.rows.values()].find((x) => x.provider_payment_intent === pi); return r ? { ...r } : null; }
  async findByProviderRef(provider: PaymentRow['provider'], ref: string) { const r = [...this.rows.values()].find((x) => x.provider === provider && x.provider_ref === ref); return r ? { ...r } : null; }
  async credit(id: string, ps: string, pi?: string | null) {
    const r = this.rows.get(id)!;
    if (r.status === 'paid' || r.status === 'refunded') return { credited: false, balance: this.balance };
    r.status = 'paid'; r.provider_status = ps; r.provider_payment_intent = pi ?? r.provider_payment_intent;
    this.balance += r.points; this.ledger++;
    return { credited: true, balance: this.balance };
  }
  async refund(id: string, ps: string) {
    const r = this.rows.get(id)!;
    if (r.status !== 'paid') return { refunded: false };
    r.status = 'refunded'; r.provider_status = ps; this.balance -= r.points; this.ledger++;
    return { refunded: true };
  }
  async mark(id: string, status: 'pending' | 'failed' | 'expired', ps: string) {
    const r = this.rows.get(id)!;
    if (!['pending', 'failed', 'expired'].includes(r.status)) return false;
    r.status = status; r.provider_status = ps;
    return true;
  }
}

const PID = '11111111-2222-4333-8444-555555555555';
const PID2 = '99999999-2222-4333-8444-555555555555';
const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

describe('helpers', () => {
  it('converts money to cents', () => {
    expect([toCents('4.99'), toCents(4.99), toCents('19.990'), toCents(''), toCents('x'), toCents(null)]).toEqual([499, 499, 1999, null, null, null]);
  });
});

describe('Xsolla signature', () => {
  const secret = 'xsolla-secret';
  const raw = JSON.stringify({ notification_type: 'payment', transaction: { external_id: PID } });
  it('accepts sha1(body + secret) and rejects tampering', () => {
    const sig = signXsolla(raw, secret);
    expect(sig).toMatch(/^[0-9a-f]{40}$/);
    expect(verifyXsolla(raw, `Signature ${sig}`, secret)).toMatchObject({ notification_type: 'payment' });
    expect(verifyXsolla(raw, `Signature ${sig.toUpperCase()}`, secret)).not.toBeNull();
    expect(verifyXsolla(raw.replace('payment', 'refund'), `Signature ${sig}`, secret)).toBeNull();
    expect(verifyXsolla(raw, `Signature ${sig}`, 'other')).toBeNull();
    expect(verifyXsolla(raw, sig, secret)).toBeNull();
    expect(verifyXsolla(raw, null, secret)).toBeNull();
  });
});

describe('Xsolla webhooks (gamer payments)', () => {
  const live = { sandbox: false };
  const payment = (extra: Record<string, unknown> = {}) => ({
    notification_type: 'payment',
    user: { id: USER },
    purchase: { checkout: { amount: 4.99, currency: 'USD' }, total: { amount: 5.39, currency: 'USD' } },
    transaction: { id: 87654321, external_id: PID },
    ...extra,
  });

  it('validates players by id', async () => {
    const s = new FakeStore();
    expect((await handleXsollaWebhook({ notification_type: 'user_validation', user: { id: USER } }, s, live)).outcome).toBe('valid_user');
    const bad = await handleXsollaWebhook({ notification_type: 'user_validation', user: { id: 'nobody' } }, s, live);
    expect(bad.outcome).toBe('invalid_user');
    expect(xsollaReply(bad.outcome)).toMatchObject({ status: 400, body: { error: { code: 'INVALID_USER' } } });
  });
  it('credits a payment exactly once and replies 204', async () => {
    const s = new FakeStore(); s.add({ id: PID, provider: 'xsolla' });
    const r = await handleXsollaWebhook(payment(), s, live);
    expect(r.outcome).toBe('credited');
    expect(xsollaReply(r.outcome).status).toBe(204);
    expect((await handleXsollaWebhook(payment(), s, live)).outcome).toBe('already_processed');
    expect(s.balance).toBe(550);
    expect(s.rows.get(PID)!.provider_payment_intent).toBe('xs_87654321');
  });
  it('rejects a wrong checkout amount with INCORRECT_AMOUNT and unknown orders with INCORRECT_INVOICE', async () => {
    const s = new FakeStore(); s.add({ id: PID, provider: 'xsolla' });
    const r = await handleXsollaWebhook(payment({ purchase: { checkout: { amount: 0.99, currency: 'USD' } } }), s, live);
    expect(r.outcome).toBe('amount_mismatch');
    expect(xsollaReply(r.outcome).body).toMatchObject({ error: { code: 'INCORRECT_AMOUNT' } });
    const u = await handleXsollaWebhook(payment({ transaction: { id: 1, external_id: PID2 } }), s, live);
    expect(xsollaReply(u.outcome).body).toMatchObject({ error: { code: 'INCORRECT_INVOICE' } });
    expect(s.balance).toBe(0);
  });
  it('never credits a test (dry-run) payment on a live server, but does in sandbox', async () => {
    const s = new FakeStore(); s.add({ id: PID, provider: 'xsolla' });
    expect((await handleXsollaWebhook(payment({ transaction: { id: 1, external_id: PID, dry_run: 1 } }), s, live)).outcome).toBe('ignored');
    expect(s.balance).toBe(0);
    expect((await handleXsollaWebhook(payment({ transaction: { id: 1, external_id: PID, dry_run: 1 } }), s, { sandbox: true })).outcome).toBe('credited');
  });
  it('handles order_paid (catalog mode) via custom_parameters or order id, checking the SKU', async () => {
    const s = new FakeStore(); s.add({ id: PID, provider: 'xsolla', provider_ref: '5551' }); s.add({ id: PID2, provider: 'xsolla', provider_ref: '5552' });
    const order = (id: number, extra: Record<string, unknown> = {}) => ({
      notification_type: 'order_paid', user: { id: USER }, order: { id, amount: '4.99', currency: 'USD', status: 'paid' },
      items: [{ sku: 'inkdom_pack_550', quantity: 1 }], ...extra,
    });
    expect((await handleXsollaWebhook(order(5551, { items: [{ sku: 'inkdom_pack_2600', quantity: 1 }] }), s, live)).outcome).toBe('amount_mismatch');
    expect((await handleXsollaWebhook(order(5551), s, live)).outcome).toBe('credited');
    expect((await handleXsollaWebhook(order(9999, { custom_parameters: { payment_id: PID2 }, order: { id: 9999, amount: '4.60', currency: 'EUR' } }), s, live)).outcome).toBe('credited');
    expect(s.balance).toBe(1100);
  });
  it('refunds paid payments once and fails unpaid ones on refund / order_canceled', async () => {
    const s = new FakeStore(); s.add({ id: PID, provider: 'xsolla' }); s.add({ id: PID2, provider: 'xsolla' });
    await handleXsollaWebhook(payment(), s, live);
    expect((await handleXsollaWebhook(payment({ notification_type: 'refund' }), s, live)).outcome).toBe('refunded');
    expect((await handleXsollaWebhook(payment({ notification_type: 'refund' }), s, live)).outcome).toBe('already_processed');
    expect(s.balance).toBe(0);
    expect((await handleXsollaWebhook({ notification_type: 'order_canceled', custom_parameters: { payment_id: PID2 } }, s, live)).outcome).toBe('failed');
  });
  it('ignores payments of other providers and other notification types', async () => {
    const s = new FakeStore(); s.add({ id: PID, provider: 'stripe' });
    expect((await handleXsollaWebhook(payment(), s, live)).outcome).toBe('unknown_payment');
    expect((await handleXsollaWebhook({ notification_type: 'user_search' }, s, live)).outcome).toBe('ignored');
  });
});

describe('PayPal', () => {
  const order = (capture: Record<string, unknown> | null, extra: Record<string, unknown> = {}) => ({
    id: 'ORDER1', status: capture ? 'COMPLETED' : 'APPROVED',
    purchase_units: [{ custom_id: PID, payments: capture ? { captures: [capture] } : undefined }],
    ...extra,
  });
  const done = { id: 'CAP1', status: 'COMPLETED', amount: { currency_code: 'USD', value: '4.99' } };
  const noCapture = { captureOrder: async () => { throw new Error('should not capture'); } };

  it('credits a completed capture once, keyed by the capture id', async () => {
    const s = new FakeStore(); s.add({ id: PID, provider: 'paypal', provider_ref: 'ORDER1' });
    expect((await applyPayPalOrder(order(done), s)).outcome).toBe('credited');
    expect((await applyPayPalOrder(order(done), s)).outcome).toBe('already_processed');
    expect(s.rows.get(PID)!.provider_payment_intent).toBe('CAP1');
    expect(s.balance).toBe(550);
  });
  it('rejects wrong amounts, foreign orders and other providers', async () => {
    const s = new FakeStore(); s.add({ id: PID, provider: 'paypal', provider_ref: 'ORDER1' });
    expect((await applyPayPalOrder(order({ ...done, amount: { currency_code: 'USD', value: '0.01' } }), s)).outcome).toBe('amount_mismatch');
    expect((await applyPayPalOrder(order(done, { id: 'OTHER' }), s)).outcome).toBe('unknown_payment');
    const s2 = new FakeStore(); s2.add({ id: PID, provider: 'stripe' });
    expect((await applyPayPalOrder(order(done), s2)).outcome).toBe('unknown_payment');
    expect(s.balance + s2.balance).toBe(0);
  });
  it('keeps pending captures pending and declined ones failed', async () => {
    const s = new FakeStore(); s.add({ id: PID, provider: 'paypal', provider_ref: 'ORDER1' });
    expect((await applyPayPalOrder(order({ ...done, status: 'PENDING', status_details: { reason: 'ECHECK' } }), s)).outcome).toBe('pending');
    expect(s.rows.get(PID)!.provider_status).toBe('paypal:pending:echeck');
    expect((await applyPayPalOrder(order({ ...done, status: 'DECLINED' }), s)).outcome).toBe('failed');
  });
  it('captures on CHECKOUT.ORDER.APPROVED and credits on PAYMENT.CAPTURE.COMPLETED', async () => {
    const s = new FakeStore(); s.add({ id: PID, provider: 'paypal', provider_ref: 'ORDER1' });
    let captured = 0;
    const deps = { captureOrder: async () => { captured++; return order(done); } };
    const approved: PayPalLikeEvent = { id: 'WH1', event_type: 'CHECKOUT.ORDER.APPROVED', resource: order(null) };
    expect((await handlePayPalEvent(approved, s, deps)).outcome).toBe('credited');
    expect((await handlePayPalEvent(approved, s, deps)).outcome).toBe('already_processed');
    expect(captured).toBe(1);
    const completed: PayPalLikeEvent = { id: 'WH2', event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: { ...done, custom_id: PID } };
    expect((await handlePayPalEvent(completed, s, noCapture)).outcome).toBe('already_processed');
    expect(s.balance).toBe(550);
  });
  it('removes points on a full refund (found via the capture link), a reversal or a dispute; ignores partial refunds', async () => {
    const s = new FakeStore(); s.add({ id: PID, provider: 'paypal', provider_ref: 'ORDER1' });
    await applyPayPalOrder(order(done), s);
    const refund = (value: string): PayPalLikeEvent => ({
      id: 'R', event_type: 'PAYMENT.CAPTURE.REFUNDED',
      resource: { id: 'REF1', amount: { value, currency_code: 'USD' }, seller_payable_breakdown: { total_refunded_amount: { value, currency_code: 'USD' } }, links: [{ rel: 'up', href: 'https://api-m.paypal.com/v2/payments/captures/CAP1' }] },
    });
    expect((await handlePayPalEvent(refund('1.00'), s, noCapture)).outcome).toBe('ignored');
    expect((await handlePayPalEvent(refund('4.99'), s, noCapture)).outcome).toBe('refunded');
    const dispute: PayPalLikeEvent = { id: 'D', event_type: 'CUSTOMER.DISPUTE.CREATED', resource: { disputed_transactions: [{ seller_transaction_id: 'CAP1' }] } };
    expect((await handlePayPalEvent(dispute, s, noCapture)).outcome).toBe('already_processed');
    expect(s.balance).toBe(0);
  });
});

describe('Bank transfer / Wise', () => {
  it('creates readable unique-looking references', () => {
    const ref = newBankReference((n) => Uint8Array.from({ length: n }, (_, i) => i * 37));
    expect(ref).toMatch(/^INK[A-HJ-NP-Z2-9]{8}$/);
    expect(normalizeReference(' ink-7kq2 m9xa ')).toBe('INK7KQ2M9XA');
  });
  it('matches deposits by reference (any formatting), currency and a sufficient amount', () => {
    const pay = { id: PID, provider: 'bank', provider_ref: 'INK7KQ2M9XA', amount_cents: 499, currency: 'usd', status: 'pending' } as PaymentRow;
    const dep = (text: string, amountCents = 499, currency = 'USD') => ({ id: 'T', text, amountCents, currency });
    expect(findDeposit(pay, [dep('Payment ink-7kq2-m9xa thanks')])).not.toBeNull();
    expect(findDeposit(pay, [dep('INK7KQ2M9XA', 500)])).not.toBeNull();
    expect(findDeposit(pay, [dep('INK7KQ2M9XA', 498)])).toBeNull();
    expect(findDeposit(pay, [dep('INK7KQ2M9XA', 499, 'EUR')])).toBeNull();
    expect(findDeposit(pay, [dep('INK7KQ2M9XB')])).toBeNull();
  });
  it('credits each matching payment once and never uses one deposit twice', async () => {
    const s = new FakeStore();
    const a = s.add({ id: PID, provider: 'bank', provider_ref: 'INKAAAAAAAA' });
    const b = s.add({ id: PID2, provider: 'bank', provider_ref: 'INKBBBBBBBB', status: 'expired' });
    const deposits = [
      { id: 'W1', text: 'INKAAAAAAAA', amountCents: 499, currency: 'USD' },
      { id: 'W2', text: 'INK BBBB BBBB', amountCents: 499, currency: 'USD' },
    ];
    const r = await applyBankDeposits([a, b], deposits, s, 'wise');
    expect(r.map((x) => x.outcome)).toEqual(['credited', 'credited']);
    expect(s.rows.get(PID2)!.provider_payment_intent).toBe('wise_W2');
    const again = await applyBankDeposits([...s.rows.values()], deposits, s, 'wise');
    expect(again).toEqual([]);
    expect(s.balance).toBe(1100);
  });
  it('verifies Wise RSA-SHA256 webhook signatures', () => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const pub = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const body = JSON.stringify({ event_type: 'balances#credit', data: { amount: 4.99 } });
    const sign = createSign('RSA-SHA256'); sign.update(body);
    const sig = sign.sign(privateKey, 'base64');
    expect(verifyWiseWebhook(body, sig, pub)).toBe(true);
    expect(verifyWiseWebhook(body, sig, pub.replace(/\n/g, '\\n').replace(/\\n/g, '\n'))).toBe(true);
    expect(verifyWiseWebhook(body.replace('4.99', '9.99'), sig, pub)).toBe(false);
    expect(verifyWiseWebhook(body, null, pub)).toBe(false);
    expect(verifyWiseWebhook(body, sig, '')).toBe(false);
  });
});
