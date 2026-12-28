/**
 * Stikaboom game server entry point.  Run: `npm run server` (dev: `npm run dev:server`).
 * Env: PORT (default 3001), ALLOWED_ORIGINS (comma list), ALLOW_GUESTS=true (development and home-network games),
 * SNAPSHOT_HZ (30 or 60, default 30), LAN_URL (address shown in invites; set by scripts/lan.mjs),
 * SUPABASE_URL / NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SECRET_KEY (verify players, save results),
 * ADMIN_API_TOKEN (enables the /admin HTTP API used by the web admin panel; long random string).
 */
import { supabaseAuthenticator } from './auth';
import { startGameServer } from './gameServer';
import { supabaseMatchStore } from './persistence';
import { loadPlan, loadPower, loadRules } from './settings';
import { supabaseSiegeStore } from './sieges';

const port = Number(process.env.PORT ?? 3001);
const origins = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const allowGuests = process.env.ALLOW_GUESTS === 'true';
const adminToken = process.env.ADMIN_API_TOKEN || undefined;
if (adminToken && adminToken.length < 24) {
  console.warn('[game] ADMIN_API_TOKEN is shorter than 24 characters: use a long random value.');
}

if (!process.env.SUPABASE_SECRET_KEY) {
  console.warn('[game] SUPABASE_SECRET_KEY not set: players are verified with the public key; online matches and rewards are not saved.' + (allowGuests ? ' Guests allowed.' : ''));
}

async function main() {
  const rules = await loadRules().catch(() => null) ?? undefined;
  const power = await loadPower().catch(() => ({}));
  const plan = await loadPlan().catch(() => null);
  const server = await startGameServer({
    sieges: supabaseSiegeStore(), plan,
    port, origins, lanUrl: process.env.LAN_URL || undefined, snapshotEvery: process.env.SNAPSHOT_HZ === '60' ? 1 : undefined, allBlades: allowGuests || !!process.env.LAN_URL, auth: supabaseAuthenticator({ allowGuests }), store: supabaseMatchStore, adminToken, rules, power,
  });
  const shutdown = async () => {
    console.log('[game] shutting down');
    await server.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void main();
