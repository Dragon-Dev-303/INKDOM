/**
 * CPU duels between weapons: `npx tsx scripts/weapon-balance.ts [duels per weapon: 8] [part/parts: 0/1]`.
 * Every weapon meets random others (all pairs would be thousands). Parts can run side by side.
 */
import { WEAPONS } from '../src/game/config/weapons';
import { defaultConfig } from '../src/game/modes/build';
import { computeResults, createMatch, stepMatch } from '../src/game/sim/match';

const duels = Number(process.argv[2] ?? 8);
const [part, parts] = (process.argv[3] ?? '0/1').split('/').map(Number);
let seed = 12345 + part;
const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const rows = WEAPONS.map((w) => ({ w, won: 0, n: 0 }));
rows.forEach((mine, i) => {
  if (i % parts !== part) return;
  for (let r = 0; r < duels; r++) {
    let other = mine;
    while (other === mine) other = rows[Math.floor(random() * rows.length)];
    const pair = r % 2 ? [other, mine] : [mine, other];
    const c = defaultConfig('duel');
    c.players = c.players.map((p, k) => ({ ...p, controller: 'CPU', weapon: pair[k].w.id }));
    const s = createMatch(c, 1000 + i * 101 + r * 7919);
    while (s.phase !== 'ENDED' && s.tick < 60_000) stepMatch(s, [], []);
    const w = computeResults(s).winner;
    pair.forEach((p, k) => { p.n++; p.won += w === null ? 0.5 : w === c.players[k].team ? 1 : 0; });
  }
});
// One line per weapon: class, id, duels, won. Add the parts up by id.
for (const r of rows) console.log(`${r.w.cls ?? 'fists'} ${r.w.id} ${r.n} ${r.won}`);
