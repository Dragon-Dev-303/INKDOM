import { describe, expect, it } from 'vitest';
import { NO_POINTS, traitsOf } from '@/game/config/attributes';
import { buildConfig, defaultChoices, normalizeChoices } from '@/game/modes/build';
import { getMode } from '@/game/modes/registry';
import { encodeState, applySnapshot } from '@/game/net/codec';
import { createMatch, orderSquad, stepMatch } from '@/game/sim/match';
import { airStrike, callSupport, strikeTargets } from '@/game/sim/support';
import { SQUAD_COMMANDS, type GameEvent, type MatchState } from '@/game/sim/types';

const siege = (slots = 2) => {
  const mode = getMode('siege')!;
  const c = normalizeChoices(mode, { ...defaultChoices(mode), slotsPerTeam: slots }, 0);
  return createMatch(buildConfig(mode, { ...c, slots: c.slots.map((s) => ({ ...s, controller: 'CPU' as const })) }), 7);
};
const run = (s: MatchState, seconds: number, ev: GameEvent[] = []) => { for (let i = 0; i < seconds * 60; i++) stepMatch(s, [], ev); return ev; };
const live = (s: MatchState) => { run(s, 4); s.prep.left = 0; return s; };
const squad = (s: MatchState, p: number) => s.fighters.filter((f) => f.owner === p && !f.isBoss);
const attacker = (s: MatchState) => s.config.players.findIndex((p) => p.team === 'ATTACKER');

describe('six squad orders', () => {
  it('every order is carried out without anybody getting stuck, and survives the network', () => {
    for (const order of SQUAD_COMMANDS) {
      const s = live(siege());
      const p = attacker(s);
      orderSquad(s, p, order, []);
      const ev = run(s, 25);
      expect(s.squads[p].command).toBe(order);
      expect(ev.filter((e) => e.type === 'STUCK' && e.level === 3), order).toEqual([]);
      const copy = siege();
      applySnapshot(copy, encodeState(s));
      expect(copy.squads[p].command).toBe(order);
    }
  });

  it('a retreating squad goes back to the start and stays there; an attacking one goes on', () => {
    const far = (order: 'RETREAT' | 'ATTACK') => {
      const s = live(siege());
      const p = attacker(s);
      orderSquad(s, p, 'ATTACK', []);
      run(s, 15);
      orderSquad(s, p, order, []);
      run(s, 14);
      const alive = squad(s, p).filter((f) => f.action !== 'DEAD');
      return alive.reduce((n, f) => n + f.pos.x + f.pos.y * 3, 0) / Math.max(1, alive.length);
    };
    expect(far('RETREAT')).toBeLessThan(far('ATTACK'));
  });
});

describe('support calls', () => {
  it('insertion, medevac and supply do what they say', () => {
    const s = live(siege());
    const p = attacker(s);
    const n = squad(s, p).length;
    expect(callSupport(s, p, 'insertion', [], 'heavy')).toBe(true);
    expect(squad(s, p)).toHaveLength(n + 1);
    expect(squad(s, p)[n].botType).toBe('heavy');
    expect(callSupport(s, p, 'insertion', [], 'heavy')).toBe(false); // cooldown of the reinforcements
    // Nobody is down: the new bot is still on the truck and stays there.
    for (const x of squad(s, p).slice(0, n)) if (x.action === 'DEAD') Object.assign(x, { action: 'NONE', hp: x.maxHp });
    expect(callSupport(s, p, 'medevac', [])).toBe(false);
    const [f] = squad(s, p);
    Object.assign(f, { action: 'DEAD', hp: 0, respawnAt: 1e9 });
    expect(callSupport(s, p, 'medevac', [])).toBe(true);
    expect(f.hp).toBe(f.maxHp);
    f.hp = 1;
    callSupport(s, p, 'supply', []);
    expect(f.hp).toBeCloseTo(1 + f.maxHp * 0.4);
  });

  it('an air strike only reaches the roof and the street', () => {
    const s = live(siege());
    const p = attacker(s);
    const [out, inside] = s.fighters.filter((f) => f.team === 'DEFENDER' && !f.isBoss);
    Object.assign(out, { floor: s.config.map === 'office' ? 5 : 4, invulnUntil: 0 });
    Object.assign(inside, { floor: 2, invulnUntil: 0 });
    for (const f of s.fighters) if (f.team === 'DEFENDER' && f !== out && f !== inside) f.floor = 2;
    expect(strikeTargets(s, 'ATTACKER')).toEqual([out]);
    const hp = inside.hp;
    expect(airStrike(s, p, [])).toBe(1);
    expect(out.hp).toBeLessThan(out.maxHp);
    expect(inside.hp).toBe(hp);
  });
});

describe('boss attributes in the match', () => {
  it('change the boss who has them and nobody else', () => {
    const mode = getMode('siege')!;
    const cfg = buildConfig(mode, defaultChoices(mode));
    const plain = createMatch(structuredClone(cfg), 1);
    cfg.players[0].traits = traitsOf(null, { ...NO_POINTS, defense: 10, strength: 5 });
    const s = createMatch(cfg, 1);
    const [a, b] = [s.fighters.find((f) => f.playerIndex === 0)!, plain.fighters.find((f) => f.playerIndex === 0)!];
    expect(a.maxHp).toBeGreaterThan(b.maxHp);
    expect(a.boost.damage).toBeGreaterThan(b.boost.damage);
    expect(a.boost.speed).toBe(b.boost.speed);
    expect(s.fighters.filter((f) => f !== a).map((f) => f.maxHp)).toEqual(plain.fighters.filter((f) => f !== b).map((f) => f.maxHp));
  });
});
