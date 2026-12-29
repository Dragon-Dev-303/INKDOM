/** Promo codes for promoters (database: 20270103000000_promo_codes.sql). Used by the admin form and the server. */
export interface PromoTerms {
  code: string; promoter: string;
  percent: number; /** 0 = first purchase only, else every purchase in the first N months. */ months: number;
  /** Points for the new player. */ gift: number; active: boolean;
}
export const PROMO_START: PromoTerms = { code: '', promoter: '', percent: 50, months: 0, gift: 0, active: true };
const whole = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;

/** First problem, or null. */
export function promoProblem(t: PromoTerms): string | null {
  if (!/^[A-Z0-9]{3,16}$/.test(t.code)) return 'Code: 3 to 16 letters and numbers, no spaces';
  if (t.promoter.length < 2 || t.promoter.length > 60) return 'Promoter: 2 to 60 characters';
  if (!whole(t.percent, 0, 100)) return 'Commission: a whole number from 0 to 100 %';
  if (!whole(t.months, 0, 60)) return 'Months: a whole number from 0 to 60';
  if (!whole(t.gift, 0, 5000)) return 'Points for the player: a whole number from 0 to 5000';
  return null;
}

/** "50% of the first purchase" */
export const promoTerms = (percent: number, months: number): string =>
  percent < 1 ? 'no commission' : months === 0 ? `${percent}% of each player’s first purchase` : `${percent}% of every purchase in the first ${months === 1 ? 'month' : `${months} months`} after joining`;

/** What a typed or linked code is. */
export interface CodeInfo { kind: 'promo' | 'friend' | null; gift: number }
/** Asks the server; null = no answer (offline, no database), which must never stop a sign-up. */
export async function lookUpCode(code: string, visit = false): Promise<CodeInfo | null> {
  try {
    const r = await fetch('/api/promo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, visit }) });
    return r.ok ? ((await r.json()) as CodeInfo) : null;
  } catch {
    return null;
  }
}
