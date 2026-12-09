/**
 * Long soak run: `npm run soak -- 500` (default 200 siege matches), or per mode:
 * `npm run soak -- 50 1 ctf` / `npm run soak -- 20 1 all` (every mode).
 * Exits with code 1 if any invariant fails or a bot needed a forced respawn.
 */
import { MODES } from '../src/game/modes/registry';
import { runSoak } from './soakCore';

const n = Number(process.argv[2] ?? 200);
const seed = Number(process.argv[3] ?? 1);
const which = process.argv[4] ?? 'siege';
const modes = which === 'all' ? MODES.map((m) => m.id) : [which];
let bad = 0;
for (const mode of modes) {
  const r = runSoak(n, seed, mode);
  const teams = Object.entries(r.wins).filter(([, w]) => w > 0).map(([t, w]) => `${t.toLowerCase()} ${w}`).join(', ');
  console.log(`[${mode}] matches ${r.matches} · wins: ${teams || 'none'} · draws ${r.draws} · KOs ${r.kos}${mode === 'siege' ? ` · captures ${r.captures}` : ''}`);
  console.log(`  average ${r.avgMinutes.toFixed(2)} min · stuck recoveries: teleport ${r.level2Stuck}, forced respawn ${r.level3Stuck} · ${r.msPerMatch.toFixed(0)} ms/match`);
  if (r.failures.length) {
    console.error('  FAILURES:');
    for (const f of r.failures) console.error('    ' + f);
  }
  bad += r.failures.length + r.level3Stuck;
}
process.exit(bad ? 1 : 0);
