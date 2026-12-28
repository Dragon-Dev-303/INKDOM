import { describe, expect, it } from 'vitest';
import { getMove } from '@/game/combat/moves';
import { cleanPower, POWER_KEYS, POWER_STATS, powerOf, type PowerTable } from '@/game/config/power';
import { defaultConfig } from '@/game/modes/build';
import { killFighter, resolveHits, startMove } from '@/game/sim/combat';
import { addBot, createMatch } from '@/game/sim/match';
import { runSpeed } from '@/game/sim/physics';
import { ValidationError } from '@/lib/server/validate';
import { parsePower } from '@/lib/server/admin/actions';

const match = (power?: PowerTable, mode = 'duel') => {
  const c = defaultConfig(mode);
  c.players = c.players.map((p) => ({ ...p, controller: 'HUMAN' as const, character: 'warrior' as const }));
  const s = createMatch({ ...c, power }, 1);
  s.phase = 'PLAYING';
  s.tick = 1000;
  return s;
};
const jab = (power?: PowerTable) => {
  const s = match(power);
  const [a, v] = s.fighters;
  v.pos = { x: a.pos.x + 0.9, y: a.pos.y };
  a.facing = 1;
  v.facing = -1;
  v.invulnUntil = 0;
  const m = getMove('jab')!;
  startMove(s, a, m, []);
  a.actionTick = m.frames.startup;
  const before = v.hp;
  resolveHits(s, []);
  return before - v.hp;
};

describe('power set by the admin', () => {
  it('health, damage and speed reach the fighter', () => {
    const normal = match().fighters[0];
    const strong = match({ 'fighter:warrior': { hp: 150, damage: 200, speed: 120 } }).fighters[0];
    expect(strong.maxHp / normal.maxHp).toBeCloseTo(1.5, 1);
    expect(strong.hp).toBe(strong.maxHp);
    expect(runSpeed(strong)).toBeCloseTo(runSpeed(normal) * 1.2);
    expect(jab()).toBeGreaterThan(0);
    expect(jab({ 'fighter:warrior': { damage: 200 } })).toBeCloseTo(jab() * 2);
    expect(jab({ 'fighter:mage': { damage: 200 } })).toBeCloseTo(jab());
  });

  it('bots have their own power, also when they join later', () => {
    const plain = addBot(match(undefined, 'tdm'), 0, 'heavy');
    const weak = addBot(match({ 'bot:heavy': { hp: 50, damage: 60 } }, 'tdm'), 0, 'heavy');
    expect(weak.maxHp).toBe(Math.round(plain.maxHp / 2));
    expect(weak.boost.damage).toBeCloseTo(0.6);
    expect(powerOf({ 'bot:basic': { hp: 80 } }, { isBoss: false, character: null, botType: null }).hp).toBe(0.8);
  });

  it('a commander without a squad gets a bot with one life', () => {
    const c = defaultConfig('duel');
    c.players[0] = { ...c.players[0], character: 'commander' };
    const s = createMatch(c, 1);
    const b = addBot(s, 0, 'basic');
    killFighter(s, b, 1, []);
    expect(b.respawnAt).toBe(-1);
  });

  it('the admin request is checked, and junk in the table is ignored', () => {
    const items = { 'fighter:mage': { hp: 90 }, 'bot:ninja': { speed: 110, damage: 100 } };
    expect(parsePower({ items })).toEqual({ 'fighter:mage': { hp: 90 }, 'bot:ninja': { speed: 110 } });
    expect(parsePower({ items: {} })).toEqual({});
    for (const bad of [null, [], { 'fighter:nobody': { hp: 90 } }, { 'fighter:mage': { hp: 9999 } }, { 'fighter:mage': { hp: 90.5 } }, { 'fighter:mage': { hp: '90' } }, { 'fighter:mage': { luck: 90 } }, { 'fighter:mage': null }]) {
      expect(() => parsePower({ items: bad })).toThrow(ValidationError);
    }
    expect(cleanPower({ items: { 'fighter:mage': { hp: 1e9, damage: 80 }, x: { hp: 80 } } })).toEqual({ 'fighter:mage': { damage: 80 } });
    expect(cleanPower(null)).toEqual({});
    // Everything changed still fits in one request.
    const all = Object.fromEntries(POWER_KEYS.map((k) => [k, Object.fromEntries(POWER_STATS.map((s) => [s, 105]))]));
    expect(JSON.stringify({ items: all }).length).toBeLessThan(6000);
  });
});
