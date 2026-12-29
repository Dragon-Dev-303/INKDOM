/**
 * Admin rules shared by the admin API and the admin UI (INKDOM_Admin_Plan.md §6). Pure: no
 * browser, Node or Supabase imports, so the UI shows exactly the actions the server accepts.
 */

export const MAX_POINT_ADJUST = 100_000;
export const NOTE_MIN = 3;
export const NOTE_MAX = 200;
export const NOTICE_MAX = 280;
export const PAGE_SIZE = 25;
/** Periods of the statistics tab. */
export const STAT_DAYS = [7, 30, 90] as const;

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'expired' | 'refunded';
export type PaymentProvider = 'stripe' | 'nowpayments' | 'xsolla' | 'paypal' | 'bank';
export const PAYMENT_PROVIDERS: readonly PaymentProvider[] = ['stripe', 'nowpayments', 'xsolla', 'paypal', 'bank'];
/** Where the admin returns money by hand for each provider. */
export const PROVIDER_LABEL: Record<PaymentProvider, string> = {
  stripe: 'Stripe', nowpayments: 'NOWPayments', xsolla: 'Xsolla', paypal: 'PayPal', bank: 'Bank transfer / Wise',
};
export type PaymentActionId = 'refund' | 'credit' | 'mark_failed' | 'mark_expired';

export interface PaymentActionDef {
  id: PaymentActionId;
  label: string;
  /** What happens, in plain words (shown in the confirm dialog). */
  effect: string;
  danger: boolean;
  needsNote: boolean;
}

/**
 * Which actions a payment allows.
 * - paid → refund. Stripe payments with a payment intent are refunded through the Stripe API
 *   when Stripe is configured; otherwise the points are removed and the money must be returned
 *   by hand in the provider dashboard.
 * - pending/failed/expired → manual credit (a webhook was lost; check the provider first).
 * - pending → mark failed / expired.
 * - refunded → nothing.
 */
export function paymentActions(p: { status: PaymentStatus; provider: PaymentProvider; provider_payment_intent?: string | null }, opts: { stripeApi: boolean }): PaymentActionDef[] {
  const out: PaymentActionDef[] = [];
  if (p.status === 'paid') {
    const viaApi = p.provider === 'stripe' && opts.stripeApi && Boolean(p.provider_payment_intent);
    out.push({
      id: 'refund',
      label: viaApi ? 'Refund via Stripe' : 'Record refund',
      effect: viaApi
        ? 'Stripe refunds the full amount to the buyer, then the points are removed from the wallet (balance may go negative).'
        : `The points are removed from the wallet (balance may go negative). Return the money yourself in the ${PROVIDER_LABEL[p.provider] ?? p.provider} dashboard.`,
      danger: true,
      needsNote: true,
    });
  }
  if (p.status === 'pending' || p.status === 'failed' || p.status === 'expired') {
    out.push({
      id: 'credit',
      label: 'Credit manually',
      effect: 'Marks the payment paid and adds its points. Only do this after confirming the money arrived in the provider dashboard.',
      danger: true,
      needsNote: true,
    });
  }
  if (p.status === 'pending') {
    out.push({ id: 'mark_failed', label: 'Mark failed', effect: 'Closes the payment as failed. No points change.', danger: false, needsNote: false });
    out.push({ id: 'mark_expired', label: 'Mark expired', effect: 'Closes the payment as expired. No points change.', danger: false, needsNote: false });
  }
  return out;
}

export const PLAYER_ACTIONS = ['adjust_points', 'grant_item', 'revoke_item', 'ban', 'unban', 'rename', 'kick'] as const;
export type PlayerActionId = (typeof PLAYER_ACTIONS)[number];

export const SERVER_ACTIONS = ['close_room', 'end_match', 'message', 'kick', 'broadcast', 'maintenance'] as const;
export type ServerActionId = (typeof SERVER_ACTIONS)[number];

export type StaffRole = 'admin' | 'moderator';
/** What a moderator may do; everything else is for admins. */
export const MODERATOR_PLAYER_ACTIONS: readonly PlayerActionId[] = ['ban', 'unban', 'kick', 'rename'];
export const MODERATOR_SERVER_ACTIONS: readonly ServerActionId[] = ['close_room', 'kick', 'message'];

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
