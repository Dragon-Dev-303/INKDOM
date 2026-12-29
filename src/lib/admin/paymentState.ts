import { PROVIDER_LABEL, type PaymentProvider, type PaymentStatus } from './rules';

/** What the status of a payment means in plain words, and whether somebody should look at it. Pure: shared by API and page. */

const HOUR = 3_600_000;
/** A payment that waits longer than this is worth a look. Bank transfers take days. */
export const CHECK_AFTER = 24 * HOUR;
export const CHECK_AFTER_BANK = 5 * 24 * HOUR;

export const PAYMENT_STATUSES: readonly PaymentStatus[] = ['paid', 'pending', 'failed', 'expired', 'refunded'];
export const STATUS_LABEL: Record<PaymentStatus, string> = { paid: 'Paid', pending: 'Waiting', failed: 'Failed', expired: 'Expired', refunded: 'Refunded' };

export interface PaymentState { label: string; text: string; /** Money may have arrived, or nothing has happened for too long. */ check: boolean }
type Input = { status: PaymentStatus; provider: PaymentProvider; provider_status: string | null; created_at: string };

/** The same rule as `paymentState().check`, as a PostgREST filter. */
export function checkFilter(now: number): string {
  const at = (ms: number) => `"${new Date(now - ms).toISOString()}"`;
  return [
    'and(status.in.(pending,failed,expired),provider_status.eq.amount_mismatch)',
    'and(status.eq.pending,provider_status.eq."np:partially_paid")',
    `and(status.eq.pending,provider.neq.bank,created_at.lt.${at(CHECK_AFTER)})`,
    `and(status.eq.pending,provider.eq.bank,created_at.lt.${at(CHECK_AFTER_BANK)})`,
  ].join(',');
}

export function paymentState(p: Input, now: number): PaymentState {
  const code = p.provider_status ?? '';
  const label = STATUS_LABEL[p.status] ?? p.status;
  const where = PROVIDER_LABEL[p.provider] ?? p.provider;
  const say = (text: string, check = false): PaymentState => ({ label, text, check });

  if (p.status === 'paid') return say(code === 'admin:manual_credit' ? 'An admin confirmed the money. The points were added.' : 'The money arrived and the points were added.');
  if (p.status === 'refunded') {
    if (code === 'admin:manual_refund') return say(`The points were taken back. Return the money in ${where} if you have not done it yet.`);
    if (code.includes('dispute')) return say('The buyer disputed the payment. The points were taken back.');
    return say('The money went back to the buyer. The points were taken back.');
  }
  if (code === 'amount_mismatch') return say(`Money arrived, but not the right amount. No points were added. Check it in ${where}.`, true);
  if (p.status === 'failed') return say(code.startsWith('admin:') ? 'An admin closed it. No points were added.' : 'The payment was declined or cancelled. No points were added.');
  if (p.status === 'expired') return say(code.startsWith('admin:') ? 'An admin closed it. No points were added.' : 'The player did not pay in time. No points were added.');

  if (code === 'np:partially_paid') return say(`The player sent too little crypto. No points were added. Check it in ${where}.`, true);
  if (now - Date.parse(p.created_at) > (p.provider === 'bank' ? CHECK_AFTER_BANK : CHECK_AFTER)) return say(`No money for a long time. The player probably gave up. Check ${where}, then close it.`, true);
  if (['np:confirming', 'np:confirmed', 'np:sending'].includes(code)) return say('The crypto was sent. The network is still confirming it.');
  if (code.startsWith('paypal:pending') || code.startsWith('stripe:')) return say(`The player confirmed the payment. ${where} is still processing it.`);
  if (code === 'xsolla:test_payment_on_live') return say('Only a test payment arrived. No points were added.');
  if (p.provider === 'bank') return say('Waiting for the bank transfer. This can take a few days.');
  return say('The player opened the payment page and has not paid yet.');
}
