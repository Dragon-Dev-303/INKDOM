import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkFilter, paymentState } from '@/lib/admin/paymentState';
import type { PaymentProvider, PaymentStatus } from '@/lib/admin/rules';
import { methodStates } from '@/lib/server/payments/checkout';

const NOW = Date.UTC(2026, 11, 28, 12);
const state = (status: PaymentStatus, provider: PaymentProvider = 'stripe', code: string | null = null, hoursAgo = 1) =>
  paymentState({ status, provider, provider_status: code, created_at: new Date(NOW - hoursAgo * 3_600_000).toISOString() }, NOW);

describe('payment status in plain words', () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it('names every status and never shows a code', () => {
    for (const [s, label] of [['paid', 'Paid'], ['pending', 'Waiting'], ['failed', 'Failed'], ['expired', 'Expired'], ['refunded', 'Refunded']] as const) {
      expect(state(s).label).toBe(label);
      expect(state(s, 'nowpayments', 'np:something').text).not.toContain('np:');
    }
  });

  it('asks for a look when money may be there or nothing happens', () => {
    expect(state('pending', 'stripe', null, 2).check).toBe(false);
    expect(state('pending', 'stripe', null, 30).check).toBe(true);
    expect(state('pending', 'bank', null, 72).check).toBe(false);
    expect(state('pending', 'bank', null, 130).check).toBe(true);
    expect(state('pending', 'nowpayments', 'np:partially_paid').check).toBe(true);
    for (const s of ['pending', 'failed', 'expired'] as const) expect(state(s, 'stripe', 'amount_mismatch').check).toBe(true);
    // Settled payments are done, however old they are.
    for (const s of ['paid', 'refunded', 'failed', 'expired'] as const) expect(state(s, 'stripe', null, 999).check).toBe(false);
  });

  it('tells crypto on its way from an open payment page', () => {
    expect(state('pending', 'nowpayments', 'np:confirming').text).toMatch(/network/);
    expect(state('pending', 'nowpayments', 'np:waiting').text).toMatch(/not paid yet/);
    expect(state('refunded', 'nowpayments', 'admin:manual_refund').text).toMatch(/Return the money/);
  });

  it('quotes the times in the database filter', () => {
    expect(checkFilter(NOW)).toContain('created_at.lt."2026-12-27T12:00:00.000Z"');
  });

  it('shows test keys as test mode', () => {
    vi.stubEnv('NOWPAYMENTS_API_KEY', 'k'); vi.stubEnv('NOWPAYMENTS_IPN_SECRET', 's'); vi.stubEnv('NOWPAYMENTS_SANDBOX', 'true');
    vi.stubEnv('PAYPAL_CLIENT_ID', '');
    const of = (p: string) => methodStates().find((m) => m.provider === p);
    expect(of('nowpayments')).toEqual({ provider: 'nowpayments', on: true, test: true });
    expect(of('paypal')).toEqual({ provider: 'paypal', on: false, test: false });
  });
});
