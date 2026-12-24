/** Building fight balance: `npx tsx scripts/siege-balance.ts [matches] [doorHpScale] [guardDamageTaken] [seed] [building]` — CPU sieges with random fighters and squads. */
import { TUNING } from '../src/game/config/tuning';
import { defaultConfig, drawFighters } from '../src/game/modes/build';
import { nextRandom } from '../src/game/core/rng';
import { createMatch, stepMatch } from '../src/game/sim/match';
import type { GameEvent, MapId } from '../src/game/sim/types';

const n = Number(process.argv[2] ?? 40);
/** Door HP multiplier and home-ground factor, to try values without editing tuning.ts. */
const scale = Number(process.argv[3] ?? 1);
if (process.argv[4]) (TUNING.doors as { guardDamageTaken: number }).guardDamageTaken = Number(process.argv[4]);
let wins = 0, stuck = 0, kos = 0, secs = 0;
const broken: number[] = [];
const at: number[] = [];
let timer = 0;
for (let i = 0; i < n; i++) {
  const rng = { rngState: 77 + i * 991 } as Parameters<typeof nextRandom>[0];
  const base = defaultConfig('siege', { map: (process.argv[6] ?? 'tower') as MapId });
  const s = createMatch(drawFighters({ ...base, players: base.players.map((p) => ({ ...p, controller: 'CPU' as const })) }, () => nextRandom(rng)), Number(process.argv[5] ?? 500) + i * 7919);
  timer = s.config.rules.timerSeconds;
  s.doors.forEach((_, k) => { broken[k] ??= 0; at[k] ??= 0; });
  for (const d of s.doors) { d.hp *= scale; d.maxHp *= scale; }
  while (s.phase !== 'ENDED') {
    const ev: GameEvent[] = [];
    stepMatch(s, [], ev);
    for (const e of ev) {
      if (e.type === 'KO') kos++;
      if (e.type === 'STUCK' && e.level > 1) {
        stuck++;
        const f = s.fighters[e.bot];
        console.log(`stuck: seed ${500 + i * 7919} tick ${s.tick} bot ${e.bot} ${f.team} ${f.weapon} at ${e.x.toFixed(1)},${e.y.toFixed(1)} floor ${f.floor} goal ${s.bots[f.id].goalKey} doors ${s.doors.map((d) => d.state[0]).join('')} order ${s.squads[f.owner].command}`);
      }
      if (e.type === 'DOOR' && e.action === 'BROKEN') { broken[e.door]++; at[e.door] += s.playTicks / 60; }
    }
  }
  if (s.winner === 'ATTACKER') wins++;
  secs += s.playTicks / 60;
}
console.log(`${process.argv[6] ?? 'tower'}: ${n} sieges of ${timer} s: attackers win ${Math.round((100 * wins) / n)}%, avg ${Math.round(secs / n)} s, ${(kos / n).toFixed(1)} KOs, stuck>1: ${stuck}`);
broken.forEach((b, i) => console.log(`door ${i + 1}: broken in ${Math.round((100 * b) / n)}% of matches, on average at ${Math.round(at[i] / Math.max(1, b))} s`));
