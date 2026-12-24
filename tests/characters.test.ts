import { describe, expect, it } from 'vitest';
import { getMove } from '@/game/combat/moves';
import { CHARACTER_IDS, CHARACTERS, getCharacter, kitOf, NEUTRAL_KIT, type CharacterId } from '@/game/config/characters';
import { TUNING } from '@/game/config/tuning';
import { getLevel } from '@/game/level/maps';
import { buildConfig, defaultChoices, defaultConfig, drawFighters, normalizeChoices, validateChoices } from '@/game/modes/build';
import { getMode } from '@/game/modes/registry';
import { killFighter, regenHealth, resolveHits, startMove } from '@/game/sim/combat';
import { createMatch, stepMatch } from '@/game/sim/match';
import { runSpeed } from '@/game/sim/physics';
import { EMPTY_INPUT, type GameEvent, type InputFrame, type MatchState } from '@/game/sim/types';
import { ARCHETYPES } from '@/services/boss';

/** A 1v1 in progress with both bosses alive and next to each other, facing each other. */
function duel(a?: CharacterId, b?: CharacterId): MatchState {
  const c = defaultConfig('duel');
  c.players[0] = { ...c.players[0], controller: 'HUMAN', character: a };
  c.players[1] = { ...c.players[1], controller: 'HUMAN', character: b };
  const s = createMatch(c, 1);
  s.phase = 'PLAYING';
  s.tick = 1000;
  const [p, q] = s.fighters;
  q.pos = { x: p.pos.x + 0.9, y: p.pos.y };
  p.facing = 1;
  q.facing = -1;
  return s;
}

/** Land one move from fighter 0 on fighter 1 and return the damage. */
function strike(s: MatchState, move: string): number {
  const [a, v] = s.fighters;
  const m = getMove(move)!;
  startMove(s, a, m, []);
  a.actionTick = m.frames.startup;
  const before = v.hp;
  resolveHits(s, []);
  return before - v.hp;
}

describe('fighter types', () => {
  it('match the hub boss classes and show a real move', () => {
    expect([...CHARACTER_IDS]).toEqual(ARCHETYPES.map((a) => a.id));
    for (const c of CHARACTERS) {
      expect(getMove(c.showMove), c.id).not.toBeNull();
      const hub = ARCHETYPES.find((a) => a.id === c.id)!;
      expect([c.name, c.icon]).toEqual([hub.name, hub.icon]);
    }
  });

  it('an untyped boss keeps the baseline', () => {
    const f = duel().fighters[0];
    expect(kitOf(f.character)).toBe(NEUTRAL_KIT);
    expect(f.maxHp).toBe(TUNING.fighters.bossHp);
    expect(f.scale).toBe(TUNING.fighters.bossScale);
    expect(runSpeed(f)).toBe(TUNING.movement.bossRunSpeed);
  });

  it('health and speed reach the simulation', () => {
    const [tank, assassin] = duel('tank', 'assassin').fighters;
    expect(tank.maxHp).toBe(Math.round(TUNING.fighters.bossHp * kitOf('tank').hp));
    expect(tank.maxHp).toBeGreaterThan(assassin.maxHp);
    expect(runSpeed(assassin)).toBeGreaterThan(runSpeed(tank));
  });

  it('assassin: backstab only from behind', () => {
    const front = strike(duel('assassin'), 'jab');
    const s = duel('assassin');
    s.fighters[1].facing = 1;
    expect(strike(s, 'jab')).toBeCloseTo(front * 1.5);
  });

  it('warrior heavies, mage specials and pilot air attacks hit harder', () => {
    for (const [id, move, bonus] of [['warrior', 'overhand', 1.15], ['mage', 'spin_backfist', 1.3], ['pilot', 'dive_punch', 1.4]] as const) {
      expect(strike(duel(id), move) / strike(duel(), move), id).toBeCloseTo(kitOf(id).damage * bonus);
      expect(strike(duel(id), 'jab') / strike(duel(), 'jab'), id).toBeCloseTo(kitOf(id).damage);
    }
  });

  it('mage gains energy faster', () => {
    const plain = duel();
    const mage = duel('mage');
    strike(plain, 'jab');
    strike(mage, 'jab');
    expect(mage.fighters[0].energy).toBeCloseTo(plain.fighters[0].energy * 2.5);
  });

  it('engineer takes nothing through a block and pays half the stamina', () => {
    const run = (b?: CharacterId) => {
      const s = duel(undefined, b);
      const v = s.fighters[1];
      v.action = 'BLOCK';
      v.actionTick = 10;
      return { dmg: strike(s, 'jab'), spent: TUNING.combat.stamina.max - v.stamina };
    };
    expect(run().dmg).toBeGreaterThan(0);
    expect(run('engineer').dmg).toBe(0);
    expect(run('engineer').spent).toBeCloseTo(run().spent / 2);
  });

  it('medic heals only after the delay and never past full', () => {
    const f = duel('medic').fighters[0];
    f.hp = f.maxHp - 1;
    f.lastHitTick = 1000;
    regenHealth(f, 1179);
    expect(f.hp).toBe(f.maxHp - 1);
    for (let t = 1180; t < 1300; t++) regenHealth(f, t);
    expect(f.hp).toBe(f.maxHp);
  });

  it('sniper lands from a distance others miss', () => {
    const at = (id?: CharacterId) => {
      const s = duel(id);
      const reach = getMove('front_kick')!.hit.reach * TUNING.fighters.bossScale;
      s.fighters[1].pos.x = s.fighters[0].pos.x + 2 * TUNING.movement.bodyHalfWidth + reach + 0.05;
      return strike(s, 'front_kick');
    };
    expect(at()).toBe(0);
    expect(at('sniper')).toBeGreaterThan(0);
  });

  it('tank is pushed less and survives more stagger', () => {
    const plain = duel();
    const tank = duel(undefined, 'tank');
    for (const s of [plain, tank]) { s.fighters[1].stagger = TUNING.combat.stagger.threshold - 0.1; s.fighters[1].lastHitTick = s.tick; strike(s, 'front_kick'); }
    expect(plain.fighters[1].action).toBe('KNOCKDOWN');
    expect(tank.fighters[1].action).toBe('HITSTUN');
    expect(tank.fighters[1].vel.x).toBeCloseTo(plain.fighters[1].vel.x * 0.6);
  });

  it('strategist dodges for half the stamina', () => {
    const spent = (id?: CharacterId) => {
      const s = duel(id);
      const dodge: InputFrame = { ...EMPTY_INPUT, dodgePressed: true };
      stepMatch(s, [dodge, EMPTY_INPUT], [], getLevel(s.config.map));
      expect(s.fighters[0].action).toBe('DODGE');
      return TUNING.combat.stamina.max - s.fighters[0].stamina;
    };
    expect(spent('strategist')).toBeCloseTo(spent() / 2);
  });

  it('commander and strategist help their own squad only', () => {
    const c = defaultConfig('siege');
    c.players[0].character = 'strategist';
    const s = createMatch(c, 1);
    const wait = (owner: number) => {
      const bot = s.fighters.find((f) => !f.isBoss && f.owner === owner)!;
      killFighter(s, bot, -1, []);
      return bot.respawnAt - s.tick;
    };
    expect(wait(0)).toBeCloseTo(wait(1) * 0.6);

    const botHit = (id?: CharacterId) => {
      const cfg = defaultConfig('siege');
      cfg.players[0].character = id;
      const st = createMatch(cfg, 1);
      const bot = st.fighters.find((f) => !f.isBoss && f.owner === 0)!;
      const foe = st.fighters.find((f) => f.isBoss && f.owner === 1)!;
      for (const f of st.fighters) if (f !== bot && f !== foe) f.action = 'DEAD';
      foe.pos = { x: bot.pos.x + 0.9, y: bot.pos.y };
      bot.facing = 1;
      foe.facing = -1;
      const m = getMove('jab')!;
      startMove(st, bot, m, []);
      bot.actionTick = m.frames.startup;
      resolveHits(st, []);
      return foe.maxHp - foe.hp;
    };
    expect(botHit()).toBeGreaterThan(0);
    expect(botHit('commander')).toBeCloseTo(botHit() * 1.25);
  });
});

describe('fighter choices', () => {
  const duelMode = getMode('duel')!;

  it('picks survive normalising and reach the match; unknown ids are dropped', () => {
    const d = defaultChoices(duelMode);
    const c = normalizeChoices(duelMode, { ...d, slots: [{ ...d.slots[0], character: 'tank' }, { ...d.slots[1], character: 'nope' as CharacterId }] });
    expect(validateChoices(duelMode, c)).toEqual([]);
    const cfg = buildConfig(duelMode, c);
    expect(cfg.players.map((p) => p.character)).toEqual(['tank', undefined]);
    expect(createMatch(cfg, 1).fighters[0].character).toBe('tank');
  });

  it('random slots are drawn without repeats, picks are kept', () => {
    const base = defaultConfig('ffa');
    base.players[0].character = 'commander';
    const ids = drawFighters(base, () => 0).players.map((p) => p.character);
    expect(ids[0]).toBe('commander');
    expect(ids.every((id) => getCharacter(id))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('training dummies stay plain', () => {
    const cfg = drawFighters(defaultConfig('training'));
    for (const p of cfg.players) expect(!!p.character).toBe(p.controller === 'HUMAN');
  });

  it('CPU fighters of every type finish a duel', () => {
    for (let i = 0; i < CHARACTER_IDS.length; i++) {
      const c = defaultConfig('duel');
      c.players = c.players.map((p, k) => ({ ...p, controller: 'CPU', character: CHARACTER_IDS[(i + k) % CHARACTER_IDS.length] }));
      const s = createMatch(c, 50 + i);
      const events: GameEvent[] = [];
      while (s.phase !== 'ENDED' && s.tick < 40_000) { events.length = 0; stepMatch(s, [], events); }
      expect(s.phase, CHARACTER_IDS[i]).toBe('ENDED');
      for (const f of s.fighters) expect(f.hp).toBeLessThanOrEqual(f.maxHp);
    }
  });
});
