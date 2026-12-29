/**
 * Long soak run: `npm run soak -- 500` (default 200 siege matches), or per mode:
 * `npm run soak -- 50 1 ctf` / `npm run soak -- 20 1 all` (every mode).
 * A fourth value picks the room type, or `all`: `npm run soak -- 5 1 tdm all`.
 * Exits with code 1 if any invariant fails or a bot needed a forced respawn.
 */
import { MODES } from '../src/game/modes/registry';
import { isRoomTypeId, ROOM_TYPE_IDS } from '../src/game/config/rooms';
import { runSoak } from './soakCore';

const n = Number(process.argv[2] ?? 200);
const seed = Number(process.argv[3] ?? 1);
const which = process.argv[4] ?? 'siege';
const modes = which === 'all' ? MODES.map((m) => m.id) : [which];
const type = process.argv[5] ?? 'classic';
const rooms = type === 'all' ? ROOM_TYPE_IDS : isRoomTypeId(type) ? [type] : [];
if (!rooms.length) throw new Error(`unknown room type ${type}`);
let bad = 0;
for (const mode of modes) for (const room of rooms) {
  const r = runSoak(n, seed, mode, 120, room);
  const teams = Object.entries(r.wins).filter(([, w]) => w > 0).map(([t, w]) => `${t.toLowerCase()} ${w}`).join(', ');
  console.log(`[${mode}${room === 'classic' ? '' : ` · ${room}`}] matches ${r.matches} · wins: ${teams || 'none'} · draws ${r.draws} · KOs ${r.kos}${mode === 'siege' ? ` · captures ${r.captures}` : ''}`);
  console.log(`  average ${r.avgMinutes.toFixed(2)} min · stuck recoveries: teleport ${r.level2Stuck}, forced respawn ${r.level3Stuck} · ${r.msPerMatch.toFixed(0)} ms/match`);
  if (r.failures.length) {
    console.error('  FAILURES:');
    for (const f of r.failures) console.error('    ' + f);
  }
  bad += r.failures.length + r.level3Stuck;
}
process.exit(bad ? 1 : 0);
