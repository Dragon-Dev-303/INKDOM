/**
 * Server-to-server client for the game server's /admin API (server/admin.ts).
 * Base URL: GAME_SERVER_ADMIN_URL, or derived from NEXT_PUBLIC_GAME_SERVER_URL
 * (wss://host/ws → https://host). Token: ADMIN_API_TOKEN (same value on both services).
 */

export function gameServerAdminBase(env: Record<string, string | undefined> = process.env): string | null {
  const explicit = env.GAME_SERVER_ADMIN_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  const ws = env.NEXT_PUBLIC_GAME_SERVER_URL?.trim();
  if (!ws) return null;
  try {
    const u = new URL(ws);
    if (u.protocol !== 'ws:' && u.protocol !== 'wss:') return null;
    u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
    u.pathname = u.pathname.replace(/\/ws\/?$/, '') || '/';
    u.search = '';
    return u.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export const gameServerAdminConfigured = () => Boolean(gameServerAdminBase() && process.env.ADMIN_API_TOKEN);

export type GameServerResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

export async function callGameServer<T = Record<string, unknown>>(path: string, body?: Record<string, unknown>, fetchImpl: typeof fetch = fetch): Promise<GameServerResult<T>> {
  const base = gameServerAdminBase();
  const token = process.env.ADMIN_API_TOKEN;
  if (!base) return { ok: false, status: 503, error: 'The online game server is not connected yet, so online matches do not work. Host it (docs/ONLINE.md, Deploy), then set NEXT_PUBLIC_GAME_SERVER_URL on the website.' };
  if (!token) return { ok: false, status: 503, error: 'The admin page has no key for the game server. Set the same ADMIN_API_TOKEN on the website and on the game server.' };
  try {
    const res = await fetchImpl(`${base}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) return { ok: false, status: res.status, error: String(data.error ?? `Game server answered HTTP ${res.status}`) };
    return { ok: true, data: data as T };
  } catch (e) {
    return { ok: false, status: 502, error: `Game server unreachable: ${e instanceof Error ? e.message : String(e)}` };
  }
}
