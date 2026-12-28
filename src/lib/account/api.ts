'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Catalog, CosmeticSlot, Loadout } from '@/game/config/shop';
import type { Sale } from '@/meta/sale';
import { getBrowserSupabase } from '../supabase/browser';
import { DEFAULT_AFTER_AUTH, friendlyAuthError, interpretSignUp, safeNext, type AuthResult } from './flow';

export type { AuthResult } from './flow';

/** Client wrapper for the wallet/shop API and Supabase sign-in (INKDOM_Payments_Plan.md §6, §8). */

export interface PaymentSummary {
  id: string;
  provider: 'stripe' | 'nowpayments' | 'xsolla' | 'paypal' | 'bank';
  /** Bank transfers only: the reference the player must put on the transfer. */
  reference?: string | null;
  pack_id: string;
  points: number;
  /** Extra points of a first purchase. */
  bonus_points?: number;
  amount_cents: number;
  currency: string;
  status: 'pending' | 'paid' | 'failed' | 'expired' | 'refunded';
  provider_status: string | null;
  created_at: string;
  paid_at: string | null;
}

export interface LedgerEntry {
  id: number;
  delta: number;
  reason: 'purchase' | 'spend' | 'refund' | 'adjust' | 'reward' | 'team';
  note?: string | null;
  item_id: string | null;
  payment_id: string | null;
  balance_after: number;
  created_at: string;
}

/** Payment methods as the shop shows them, in display order (gamer payments first). */
export type PayMethod = 'xsolla' | 'stripe' | 'paypal' | 'crypto' | 'bank';

export interface PayMethodInfo { id: PayMethod; label: string; detail: string; tag?: string }

export const PAY_METHODS: readonly PayMethodInfo[] = [
  { id: 'xsolla', label: 'Gamer Pay', detail: 'paysafecard, gift cards, mobile billing, e-wallets, cards and 700+ local methods', tag: 'Gamers’ choice' },
  { id: 'stripe', label: 'Card · Apple Pay · Google Pay', detail: 'Visa, Mastercard, Amex, Link and bank debits' },
  { id: 'paypal', label: 'PayPal', detail: 'PayPal balance, or bank / card through PayPal' },
  { id: 'crypto', label: 'Crypto', detail: 'BTC, ETH, USDT, USDC, SOL, LTC and 300+ more' },
  { id: 'bank', label: 'Bank transfer · Wise', detail: 'Send from your bank or Wise with a reference code (1–3 business days)' },
];

export const PROVIDER_LABELS: Record<PaymentSummary['provider'], string> = {
  xsolla: 'Gamer Pay', stripe: 'Card / Wallet', paypal: 'PayPal', nowpayments: 'Crypto', bank: 'Bank transfer',
};

export interface BankDetailLine { label: string; value: string }

export interface BankInstructions {
  reference: string;
  amountCents: number;
  currency: string;
  points: number;
  details: BankDetailLine[];
  expiresInDays: number;
}

export interface AccountState {
  authEnabled: boolean;
  /** The server could not be asked (offline, or it failed): nothing is known about the player. */
  unreachable?: boolean;
  walletEnabled: boolean;
  providers: Record<PayMethod, boolean>;
  /** Bank details for transfers (signed in and bank transfer configured). */
  bankDetails?: BankDetailLine[] | null;
  signedIn: boolean;
  /** Listed in ADMIN_EMAILS or MODERATOR_EMAILS (shows the Admin entry in the navigation). */
  isAdmin?: boolean;
  /** Suspended by an admin: cannot buy, equip or play online. */
  banned?: boolean;
  email?: string | null;
  username?: string | null;
  displayName?: string | null;
  balance?: number;
  owned?: string[];
  loadout?: Loadout;
  /** Prices that differ from the normal ones, and items not for sale. */
  catalog?: Catalog;
  /** Sale of point packs running now. */
  sale?: Sale | null;
  /** Extra points on the next purchase, in %; 0 once something was bought. */
  firstBuyPct?: number;
  payments?: PaymentSummary[];
  ledger?: LedgerEntry[];
}

export const OFFLINE_ACCOUNT: AccountState = {
  authEnabled: false, walletEnabled: false, providers: { xsolla: false, stripe: false, paypal: false, crypto: false, bank: false }, signedIn: false,
};

type Result<T> = ({ ok: true } & T) | { ok: false; error: string; status: number };

async function call<T>(path: string, init?: RequestInit): Promise<Result<T>> {
  try {
    const res = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...init });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) return { ok: false, error: String(data.error ?? `HTTP ${res.status}`), status: res.status };
    return { ok: true, ...(data as T) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error', status: 0 };
  }
}

const postJson = <T>(path: string, body: unknown) =>
  call<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export async function fetchAccount(): Promise<AccountState> {
  const r = await call<AccountState>('/api/account');
  if (!r.ok) return { ...OFFLINE_ACCOUNT, unreachable: true };
  const { ok: _ok, ...state } = r;
  void _ok;
  return state;
}

/**
 * Creates a checkout. Hosted methods send the browser to the provider's page; a bank transfer
 * returns the instructions to show instead.
 */
export async function startCheckout(method: PayMethod, packId: string, /** What the player saw. */ priceCents?: number): Promise<{ ok: false; error: string } | { ok: true; bank?: BankInstructions }> {
  const r = await postJson<{ url?: string; bank?: BankInstructions }>(`/api/checkout/${method}`, { packId, priceCents });
  if (!r.ok) return { ok: false, error: r.error };
  if (r.bank) return { ok: true, bank: r.bank };
  if (!r.url) return { ok: false, error: 'The payment provider returned no page' };
  window.location.assign(r.url);
  return { ok: true };
}

/** `price` = what the player saw; the server refuses when it has gone up since. */
export const buyItem = (itemId: string, price: number) => postJson<{ balance: number; itemId: string }>('/api/shop/buy', { itemId, price });
export const equipItem = (slot: CosmeticSlot, itemId: string | null) => postJson<{ loadout: Loadout }>('/api/shop/equip', { slot, itemId });

/** Email links and Google return here; the callback then sends the player on to `next` (the game by default). */
const callbackUrl = (next = DEFAULT_AFTER_AUTH) => `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext(next))}`;

const NOT_CONFIGURED = 'Accounts are not configured on this server.';

/** Runs one Supabase Auth call. Every failure, including a dropped connection, becomes a readable message. */
async function withAuth(run: (auth: SupabaseClient['auth']) => Promise<{ error: { message: string } | null }>): Promise<AuthResult> {
  const sb = getBrowserSupabase();
  if (!sb) return { ok: false, error: NOT_CONFIGURED };
  try {
    const { error } = await run(sb.auth);
    return error ? { ok: false, error: friendlyAuthError(error.message) } : { ok: true };
  } catch (e) {
    return { ok: false, error: friendlyAuthError(e instanceof Error ? e.message : 'Network error') };
  }
}

export const signInWithEmail = (email: string, next?: string): Promise<AuthResult> =>
  withAuth((auth) => auth.signInWithOtp({ email, options: { emailRedirectTo: callbackUrl(next), shouldCreateUser: true } }));

export const signInWithGoogle = (next?: string): Promise<AuthResult> =>
  withAuth((auth) => auth.signInWithOAuth({ provider: 'google', options: { redirectTo: callbackUrl(next) } }));

/** Whether Google sign-in is switched on in Supabase. The button is only shown when it can work. */
export async function googleEnabled(): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return false;
  try {
    const res = await fetch(`${url.replace(/\/+$/, '')}/auth/v1/settings`, { headers: { apikey: key } });
    const data = (await res.json()) as { external?: { google?: boolean } };
    return res.ok && data.external?.google === true;
  } catch {
    return false;
  }
}

export async function signOut(): Promise<void> {
  await withAuth((auth) => auth.signOut());
}

// ---------------- Email + password accounts (INKDOM_v2_Plan.md §5) ----------------

/** `available: null` = the check could not run; sign-up still works and the database keeps names unique. */
export async function checkUsername(u: string): Promise<{ available: boolean | null; problem: string | null }> {
  try {
    const res = await fetch(`/api/account/username?u=${encodeURIComponent(u)}`, { cache: 'no-store' });
    if (!res.ok) return { available: null, problem: null };
    const data = (await res.json()) as { available?: boolean; problem?: string | null; unchecked?: boolean };
    return { available: data.unchecked ? null : Boolean(data.available), problem: data.problem ?? null };
  } catch {
    return { available: null, problem: null };
  }
}

export async function signUp(p: { email: string; password: string; username: string; next?: string; /** Invite code of a friend. */ ref?: string | null }): Promise<AuthResult> {
  const sb = getBrowserSupabase();
  if (!sb) return { ok: false, error: NOT_CONFIGURED };
  try {
    const r = await sb.auth.signUp({
      email: p.email,
      password: p.password,
      // The confirmation email's link signs the player in and drops them into the game.
      options: { emailRedirectTo: callbackUrl(p.next), data: { username: p.username, display_name: p.username, ...(p.ref ? { ref: p.ref } : {}) } },
    });
    return interpretSignUp(r);
  } catch (e) {
    return { ok: false, error: friendlyAuthError(e instanceof Error ? e.message : 'Network error') };
  }
}

export async function signInWithPassword(email: string, password: string): Promise<AuthResult> {
  let unconfirmed = false;
  const r = await withAuth(async (auth) => {
    const res = await auth.signInWithPassword({ email, password });
    unconfirmed = /email not confirmed/i.test(res.error?.message ?? '');
    return res;
  });
  return !r.ok && unconfirmed ? { ...r, unconfirmed: true } : r;
}

/** Sends the sign-up confirmation email again. */
export const resendConfirmation = (email: string, next?: string): Promise<AuthResult> =>
  withAuth((auth) => auth.resend({ type: 'signup', email, options: { emailRedirectTo: callbackUrl(next) } }));

export const sendPasswordReset = (email: string): Promise<AuthResult> =>
  withAuth((auth) => auth.resetPasswordForEmail(email, { redirectTo: callbackUrl('/account/reset') }));

export const updatePassword = (password: string): Promise<AuthResult> =>
  withAuth((auth) => auth.updateUser({ password }));

/** Current access token (sent to the game server to identify the player). */
export async function getAccessToken(): Promise<string | null> {
  const sb = getBrowserSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}
