import type { CodeInfo } from './promo';

/** Code of a friend or a promoter from a link (/?ref=CODE), kept in this browser until the new member has an account. */
const KEY = 'inkdom.ref.v1';
const VISIT_KEY = 'inkdom.visit.v1';
const KEEP_MS = 30 * 86_400_000;
/** Friends' codes have 8 characters; promo codes are chosen by the admin and have 3 to 16. */
export const CODE_MAX = 16;
export const cleanRef = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v.trim().toUpperCase() : '';
  return /^[A-Z0-9]{3,16}$/.test(s) ? s : null;
};
export interface Invite { code: string; /** null = not known (yet). */ info: CodeInfo | null }
export function loadInvite(now = Date.now()): Invite | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as { code?: unknown; at?: number; info?: CodeInfo | null } | null;
    const code = v && now - Number(v.at) < KEEP_MS ? cleanRef(v.code) : null;
    return code ? { code, info: v!.info ?? null } : null;
  } catch {
    return null;
  }
}
export const loadRef = (now = Date.now()): string | null => loadInvite(now)?.code ?? null;
/** The newest link counts. */
export function saveRef(code: string, info: CodeInfo | null = null, now = Date.now()): void {
  try { window.localStorage.setItem(KEY, JSON.stringify({ code, at: now, info })); } catch { /* storage blocked: the code can be typed in */ }
}
export function clearRef(): void {
  try { window.localStorage.removeItem(KEY); } catch { /* nothing was stored */ }
}
/** True once a day per code and browser: that is what "visitors" of a promoter means. */
export function isNewVisit(code: string, now = Date.now()): boolean {
  const mark = `${code} ${new Date(now).toISOString().slice(0, 10)}`;
  try {
    if (window.localStorage.getItem(VISIT_KEY) === mark) return false;
    window.localStorage.setItem(VISIT_KEY, mark);
  } catch { /* storage blocked: counts every time */ }
  return true;
}
export const inviteLink = (origin: string, code: string) => `${origin.replace(/\/+$/, '')}/?ref=${code}`;
