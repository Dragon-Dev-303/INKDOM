/** Invite code from a link (/?ref=ABCDEFGH), kept in this browser until the new member has an account. */
const KEY = 'inkdom.ref.v1';
const KEEP_MS = 30 * 86_400_000;
export const cleanRef = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v.trim().toUpperCase() : '';
  return /^[A-Z2-9]{8}$/.test(s) ? s : null;
};
export function loadRef(now = Date.now()): string | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as { code?: unknown; at?: number } | null;
    return v && now - Number(v.at) < KEEP_MS ? cleanRef(v.code) : null;
  } catch {
    return null;
  }
}
/** The newest link counts. */
export function saveRef(code: string, now = Date.now()): void {
  try { window.localStorage.setItem(KEY, JSON.stringify({ code, at: now })); } catch { /* storage blocked: the code can be typed in */ }
}
export function clearRef(): void {
  try { window.localStorage.removeItem(KEY); } catch { /* nothing was stored */ }
}
export const inviteLink = (origin: string, code: string) => `${origin.replace(/\/+$/, '')}/?ref=${code}`;
