import { createSign, createVerify, randomBytes } from 'node:crypto';
import { applyBankDeposits, newBankReference, type BankDeposit, type HandleResult } from './core';
import type { SupabasePaymentStore } from './store';

/**
 * Bank transfer (works with any bank; Wise recommended). The player gets your bank details and a
 * unique reference such as INK7KQ2M9XA, sends the money, and the points are credited when a
 * deposit with that reference arrives:
 * - automatically, when WISE_* is set (Wise webhook + balance statement, plus the sync endpoint), or
 * - by hand: `npm run payments:bank -- confirm INK7KQ2M9XA` (any bank).
 */

export const bankConfigured = () => Boolean(process.env.BANK_ACCOUNT_HOLDER && (process.env.BANK_IBAN || process.env.BANK_ACCOUNT_NUMBER));
export const bankExpiryDays = () => Math.max(1, Number(process.env.BANK_TRANSFER_EXPIRY_DAYS) || 7);
export const createBankReference = () => newBankReference((n) => randomBytes(n));

export interface BankDetailLine { label: string; value: string }

/** The account details shown to players (only the lines you filled in). These are not secrets. */
export function bankDetails(): BankDetailLine[] {
  const e = process.env;
  const lines: [string, string | undefined][] = [
    ['Account holder', e.BANK_ACCOUNT_HOLDER],
    ['Bank', e.BANK_NAME],
    ['IBAN', e.BANK_IBAN],
    ['BIC / SWIFT', e.BANK_BIC_SWIFT],
    ['Account number', e.BANK_ACCOUNT_NUMBER],
    ['Routing number (ACH)', e.BANK_ROUTING_NUMBER],
    ['Sort code', e.BANK_SORT_CODE],
    ['Bank address', e.BANK_ADDRESS],
  ];
  return lines.filter((l): l is [string, string] => Boolean(l[1])).map(([label, value]) => ({ label, value }));
}

// ---------------------------------------------------------------- Wise (automatic matching)

export const wiseConfigured = () => Boolean(process.env.WISE_API_TOKEN && process.env.WISE_PROFILE_ID);
export const wiseApiBase = () => (process.env.WISE_SANDBOX === 'true' ? 'https://api.wise-sandbox.com' : 'https://api.wise.com');

/** PEM values may be pasted on one line with literal "\n". */
const pem = (v: string | undefined) => (v ? v.replace(/\\n/g, '\n').trim() : '');

/** Wise signs webhooks with RSA-SHA256 (header X-Signature-SHA256, base64) using Wise's public key. */
export function verifyWiseWebhook(rawBody: string, signature: string | null, publicKey = pem(process.env.WISE_WEBHOOK_PUBLIC_KEY)): boolean {
  if (!signature || !publicKey) return false;
  try {
    const v = createVerify('RSA-SHA256');
    v.update(rawBody);
    return v.verify(publicKey, signature, 'base64');
  } catch {
    return false;
  }
}

/**
 * GET with Wise's Strong Customer Authentication: if Wise answers 403 with a one-time token in
 * x-2fa-approval, sign it with WISE_PRIVATE_KEY (its public key is registered in Wise → Settings →
 * API tokens → Manage public keys) and repeat the request.
 */
async function wiseGet(path: string, fetchImpl: typeof fetch): Promise<unknown> {
  const headers: Record<string, string> = { Authorization: `Bearer ${process.env.WISE_API_TOKEN}` };
  let res = await fetchImpl(`${wiseApiBase()}${path}`, { headers, signal: AbortSignal.timeout(20000) });
  const ott = res.headers.get('x-2fa-approval');
  if (res.status === 403 && ott) {
    const key = pem(process.env.WISE_PRIVATE_KEY);
    if (!key) throw new Error('Wise asks for SCA: set WISE_PRIVATE_KEY (see docs/PAYMENTS.md)');
    const s = createSign('RSA-SHA256');
    s.update(ott);
    res = await fetchImpl(`${wiseApiBase()}${path}`, {
      headers: { ...headers, 'x-2fa-approval': ott, 'X-Signature': s.sign(key, 'base64') },
      signal: AbortSignal.timeout(20000),
    });
  }
  if (!res.ok) throw new Error(`Wise ${path.split('?')[0]} failed (${res.status})`);
  return res.json();
}

async function wiseBalanceId(currency: string, fetchImpl: typeof fetch): Promise<string> {
  if (process.env.WISE_BALANCE_ID) return process.env.WISE_BALANCE_ID;
  const list = (await wiseGet(`/v4/profiles/${process.env.WISE_PROFILE_ID}/balances?types=STANDARD`, fetchImpl)) as { id: number; currency: string }[];
  const bal = Array.isArray(list) ? list.find((b) => b.currency?.toLowerCase() === currency.toLowerCase()) : undefined;
  if (!bal) throw new Error(`No ${currency.toUpperCase()} balance in this Wise profile`);
  return String(bal.id);
}

interface WiseTx {
  type?: string;
  referenceNumber?: string;
  amount?: { value?: number; currency?: string };
  details?: { description?: string; paymentReference?: string; senderName?: string };
}

/** Incoming deposits on the Wise balance between `from` and now. */
export async function fetchWiseDeposits(currency: string, from: Date, fetchImpl: typeof fetch = fetch): Promise<BankDeposit[]> {
  const balanceId = await wiseBalanceId(currency, fetchImpl);
  const q = new URLSearchParams({
    currency: currency.toUpperCase(),
    intervalStart: from.toISOString(),
    intervalEnd: new Date().toISOString(),
    type: 'COMPACT',
  });
  const data = (await wiseGet(`/v1/profiles/${process.env.WISE_PROFILE_ID}/balance-statements/${balanceId}/statement.json?${q}`, fetchImpl)) as { transactions?: WiseTx[] };
  return (data.transactions ?? [])
    .filter((t) => t.type === 'CREDIT' && t.referenceNumber && typeof t.amount?.value === 'number')
    .map((t) => ({
      id: String(t.referenceNumber),
      amountCents: Math.round((t.amount!.value as number) * 100),
      currency: String(t.amount!.currency ?? currency),
      text: `${t.details?.paymentReference ?? ''} ${t.details?.description ?? ''}`,
    }));
}

export interface BankSyncResult {
  checked: number;
  credited: string[];
  expired: number;
  wise: 'synced' | 'not-configured' | 'error';
  error?: string;
}

/**
 * Matches open bank payments against Wise deposits, then marks pending ones older than
 * BANK_TRANSFER_EXPIRY_DAYS as expired (a late deposit still credits an expired payment).
 */
export async function syncBankTransfers(store: SupabasePaymentStore, fetchImpl: typeof fetch = fetch): Promise<BankSyncResult> {
  const now = Date.now();
  const lookback = new Date(now - 30 * 86_400_000);
  const open = await store.listOpen('bank', lookback);
  const result: BankSyncResult = { checked: open.length, credited: [], expired: 0, wise: wiseConfigured() ? 'synced' : 'not-configured' };

  if (open.length > 0 && wiseConfigured()) {
    try {
      const from = new Date(Math.min(...open.map((p) => Date.parse(p.created_at ?? '') || now)) - 86_400_000);
      const byCurrency = new Map<string, BankDeposit[]>();
      for (const cur of new Set(open.map((p) => p.currency))) byCurrency.set(cur, await fetchWiseDeposits(cur, from, fetchImpl));
      const results: HandleResult[] = await applyBankDeposits(open, [...byCurrency.values()].flat(), store, 'wise');
      result.credited = results.filter((r) => r.outcome === 'credited').map((r) => r.paymentId!);
    } catch (e) {
      result.wise = 'error';
      result.error = e instanceof Error ? e.message : String(e);
    }
  }
  result.expired = await store.expireOlderThan('bank', new Date(now - bankExpiryDays() * 86_400_000), 'bank:no_deposit_yet');
  return result;
}
