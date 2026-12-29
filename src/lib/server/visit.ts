import { isIP } from 'node:net';
import { visitCountry } from '../country';
import { clientKey } from './validate';

/** Where a visit comes from. Behind a VPN or proxy the country says nothing about the player, so it is null. */
export interface Visit { country: string | null; vpn: boolean }

const CHECK_MS = 2_500;
const KEEP_MS = { clean: 3_600_000, vpn: 5 * 60_000 };
/** Answers of the last minutes, in memory only: IP addresses are never stored. */
const known = new Map<string, { vpn: boolean; country: string | null; until: number }>();

/** The VPN check is on as soon as PROXYCHECK_KEY is set. */
export const vpnCheckOn = () => Boolean(process.env.PROXYCHECK_KEY);

/** Asks proxycheck.io (v3) about one address. Null = no answer: a player is never kept out because of that. */
async function lookUp(ip: string): Promise<{ vpn: boolean; country: string | null } | null> {
  try {
    // tag=0: the address is not kept in the log of the proxycheck.io account.
    const q = new URLSearchParams({ key: process.env.PROXYCHECK_KEY ?? '', tag: '0', p: '0' });
    const res = await fetch(`https://proxycheck.io/v3/${encodeURIComponent(ip)}?${q}`, { cache: 'no-store', signal: AbortSignal.timeout(CHECK_MS) });
    const data = (await res.json()) as Record<string, unknown>;
    type Entry = { detections?: Record<string, unknown>; location?: { isocode?: unknown } };
    // An IPv6 address may come back written differently, so take the entry rather than the key.
    const entry = Object.values(data).find((v): v is Entry => typeof v === 'object' && v !== null && 'detections' in v);
    if (!entry?.detections) {
      console.error('vpn check:', res.status, String(data.message ?? 'no answer'));
      return null;
    }
    const d = entry.detections;
    const code = String(entry.location?.isocode ?? '');
    return { vpn: d.vpn === true || d.proxy === true || d.tor === true, country: /^[A-Z]{2}$/.test(code) ? code : null };
  } catch (e) {
    console.error('vpn check:', e instanceof Error ? e.message : 'failed');
    return null;
  }
}

export async function checkVisit(req: Request): Promise<Visit> {
  const country = visitCountry(req.headers);
  const ip = clientKey(req);
  if (!vpnCheckOn() || !isIP(ip)) return { country, vpn: false };
  const now = Date.now();
  let hit = known.get(ip);
  if (!hit || hit.until < now) {
    const found = await lookUp(ip);
    if (!found) return { country, vpn: false };
    if (known.size > 5_000) known.clear();
    hit = { ...found, until: now + (found.vpn ? KEEP_MS.vpn : KEEP_MS.clean) };
    known.set(ip, hit);
  }
  return hit.vpn ? { country: null, vpn: true } : { country: country ?? hit.country, vpn: false };
}
