import { describe, expect, it } from 'vitest';
import { CHARACTER_IDS, type CharacterId } from '@/game/config/characters';
import { EVADES, evadeOf, PLAIN_EVADE } from '@/game/config/evades';
import { TUNING } from '@/game/config/tuning';
import { getLevel } from '@/game/level/maps';
import { defaultConfig } from '@/game/modes/build';
import { evadeAlpha } from '@/game/render/evadeArt';
import { poseFor } from '@/game/render/rig';
import { createMatch, stepMatch } from '@/game/sim/match';
import { EMPTY_INPUT, type InputFrame, type MatchState } from '@/game/sim/types';

function duel(a?: CharacterId, controller: 'HUMAN' | 'CPU' = 'HUMAN', gap = 1.2): MatchState {
  const c = defaultConfig('duel');
  c.players[0] = { ...c.players[0], controller, character: a };
  c.players[1] = { ...c.players[1], controller: 'HUMAN' };
  const s = createMatch(c, 1);
  s.phase = 'PLAYING';
  s.tick = 1000;
  const [p, q] = s.fighters;
  const mid = (getLevel(s.config.map).floors[0].x0 + getLevel(s.config.map).floors[0].x1) / 2;
  p.pos = { x: mid, y: p.pos.y };
  q.pos = { x: mid + gap, y: p.pos.y };
  p.facing = 1;
  q.facing = -1;
  for (const f of s.fighters) { f.invulnUntil = 0; f.spawnProtected = false; }
  return s;
}
const run = (s: MatchState, n: number, i: Partial<InputFrame> = {}) => {
  for (let k = 0; k < n; k++) stepMatch(s, [{ ...EMPTY_INPUT, ...i }, EMPTY_INPUT], [], getLevel(s.config.map));
};
/** Press dodge once and wait until it is over. */
const dodge = (s: MatchState, i: Partial<InputFrame> = {}) => {
  const f = s.fighters[0];
  const x = f.pos.x;
  run(s, 1, { ...i, dodgePressed: true });
  expect(f.action).toBe('DODGE');
  run(s, evadeOf(f.character).ticks);
  return f.pos.x - x;
};

describe('every fighter gets out of the way differently', () => {
  it('ten types, ten styles', () => {
    expect(new Set(CHARACTER_IDS.map((c) => EVADES[c].style)).size).toBe(CHARACTER_IDS.length);
    expect(evadeOf(undefined)).toBe(PLAIN_EVADE);
    for (const c of CHARACTER_IDS) {
      expect(EVADES[c].safe, c).toBeGreaterThanOrEqual(TUNING.combat.dodge.invulnTo);
      expect(EVADES[c].safe, c).toBeLessThan(EVADES[c].ticks);
    }
  });

  it.each(CHARACTER_IDS)('%s ends up where the table says', (c) => {
    expect(Math.abs(dodge(duel(c)) - EVADES[c].by)).toBeLessThan(0.45);
  });

  it('a held direction decides the way', () => {
    expect(dodge(duel('mage'), { right: true })).toBeGreaterThan(2);
    expect(dodge(duel('mage'), { left: true })).toBeLessThan(-2);
  });

  it('nothing hits during it: dodging a jab', () => {
    for (const c of CHARACTER_IDS) {
      const s = duel(c, 'HUMAN', 0.9);
      const hp = s.fighters[0].hp;
      stepMatch(s, [EMPTY_INPUT, { ...EMPTY_INPUT, punchPressed: true }], [], getLevel(s.config.map));
      run(s, 1, { dodgePressed: true });
      run(s, 11);
      expect(s.fighters[0].hp, c).toBe(hp);
    }
  });

  it('the assassin comes out behind the enemy, facing them', () => {
    const s = duel('assassin');
    dodge(s);
    const [a, v] = s.fighters;
    expect(a.pos.x).toBeGreaterThan(v.pos.x);
    expect(a.facing).toBe(-1);
  });

  it('the pilot takes off and the medic heals', () => {
    const p = duel('pilot');
    run(p, 1, { dodgePressed: true });
    run(p, 8);
    expect(p.fighters[0].pos.y).toBeGreaterThan(p.fighters[1].pos.y + 0.8);
    const m = duel('medic');
    m.fighters[0].hp = 50;
    run(m, 1, { dodgePressed: true });
    expect(m.fighters[0].hp).toBeCloseTo(52, 0);
  });

  it('the mage really disappears and comes back', () => {
    const s = duel('mage');
    const f = s.fighters[0];
    run(s, 1, { dodgePressed: true });
    run(s, 9);
    expect(evadeAlpha(f)).toBe(0);
    run(s, 15);
    expect(evadeAlpha(f)).toBe(1);
  });

  it('tapping block dodges, holding it blocks', () => {
    const s = duel('commander');
    run(s, 4, { block: true });
    expect(s.fighters[0].action).toBe('BLOCK');
    run(s, 1);
    expect(s.fighters[0].action).toBe('DODGE');
    const h = duel('commander');
    run(h, 25, { block: true });
    run(h, 1);
    expect(h.fighters[0].action).toBe('NONE');
  });

  it('every dodge has its own body movement', () => {
    const looks = CHARACTER_IDS.map((c) => {
      const s = duel(c);
      run(s, 1, { dodgePressed: true });
      run(s, 6);
      return JSON.stringify(poseFor(s.fighters[0], s.tick));
    });
    expect(new Set(looks).size).toBe(CHARACTER_IDS.length);
  });
});
