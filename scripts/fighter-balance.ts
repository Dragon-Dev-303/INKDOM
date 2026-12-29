/** CPU round robin between fighter types: `npx tsx scripts/fighter-balance.ts [duels per pairing] [mode]`. */
import { CHARACTER_IDS } from '../src/game/config/characters';
import { defaultConfig } from '../src/game/modes/build';
import { computeResults, createMatch, stepMatch } from '../src/game/sim/match';

const rounds = Number(process.argv[2] ?? 6);
const mode = process.argv[3] ?? 'duel';
const score = Object.fromEntries(CHARACTER_IDS.map((id) => [id, { won: 0, n: 0 }]));
const t0 = Date.now();
for (const a of CHARACTER_IDS) {
  for (const b of CHARACTER_IDS) {
    if (a >= b) continue;
    for (let r = 0; r < rounds; r++) {
      // Alternate sides so neither type keeps a spawn advantage.
      const pair = r % 2 ? [b, a] : [a, b];
      const c = defaultConfig(mode);
      c.players = c.players.map((p) => ({ ...p, controller: 'CPU', character: pair[p.team === c.players[0].team ? 0 : 1], weapon: (['FISTS', 'SHORT_SWORD', 'IRON_BAR'] as const)[(r >> 1) % 3] }));
      const s = createMatch(c, 1000 + r * 7919);
      while (s.phase !== 'ENDED' && s.tick < 60_000) stepMatch(s, [], []);
      const w = computeResults(s).winner;
      pair.forEach((id, i) => {
        score[id].n++;
        score[id].won += w === null ? 0.5 : w === c.players[i ? c.players.length - 1 : 0].team ? 1 : 0;
      });
    }
  }
}
console.log(`${mode}, ${rounds} per pairing, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
for (const [id, v] of Object.entries(score).sort((x, y) => y[1].won / y[1].n - x[1].won / x[1].n)) console.log(id.padEnd(12), `${Math.round((100 * v.won) / v.n)}%`);
