import { describe, expect, it } from 'vitest';
import { BOT_TYPE_IDS, botKit, DEFAULT_SQUAD, drawSquad, isSquad, SQUAD_BUDGET, squadCost, type BotTypeId } from '@/game/config/botTypes';
import { TUNING } from '@/game/config/tuning';
import { applySnapshot, encodeState } from '@/game/net/codec';
import { defaultConfig, drawFighters } from '@/game/modes/build';
import { killFighter } from '@/game/sim/combat';
import { createMatch, stepMatch } from '@/game/sim/match';
import { frontFloor } from '@/game/sim/siege';
import { EMPTY_INPUT, type GameEvent, type MatchState } from '@/game/sim/types';
import { duelState, input, level, P1, P2, place, run } from './helpers';

const siege = (over: Partial<ReturnType<typeof defaultConfig>['players'][0]> = {}, seed = 9): MatchState => {
  const c = defaultConfig('siege', { map: 'tower' });
  const s = createMatch({ ...c, players: c.players.map((p) => ({ ...p, controller: 'HUMAN' as const, ...over })) }, seed);
  s.phase = 'PLAYING';
  return s;
};
const states = (s: MatchState) => s.doors.map((d) => d.state[0]).join('');
const breakUpTo = (s: MatchState, n: number) => s.doors.forEach((d, i) => { if (i < n) { d.state = 'BROKEN'; d.hp = 0; } });
const mash = (t: number) => input({ kickPressed: t % 40 === 0 });

describe('building', () => {
  it('has two windows on every floor and a door between every two floors', () => {
    for (const fl of [0, 1, 2, 3]) expect(level.panes!.filter((p) => p.floor === fl), `F${fl + 1}`).toHaveLength(2);
    expect(level.gates!.map((g) => [g.from, g.to])).toEqual([[-1, 0], [0, 1], [1, 2], [2, 3], [3, 4]]);
  });

  it('only sieges have doors', () => {
    expect(siege().doors).toHaveLength(5);
    expect(createMatch(defaultConfig('tdm', { map: 'tower' }), 1).doors).toEqual([]);
  });

  it('starts with a guard on the lower floors; the boss lands on the roof and is on the top floor before anyone can get there', () => {
    const s = siege({ controller: 'CPU' });
    const floors = () => s.fighters.filter((f) => f.team === 'DEFENDER').map((f) => f.floor).sort();
    expect(floors()).toEqual([0, 1, 2, 4]);
    run(s, 240);
    expect(s.doors[0].state).not.toBe('BROKEN');
    expect(floors()).toEqual([0, 1, 2, 3]);
  });
});

describe('doors', () => {
  it('a closed door stops attackers but not defenders', () => {
    const s = duelState();
    place(P1(s), -4, 0);
    run(s, 180, input({ right: true }));
    expect(P1(s).pos.x).toBeCloseTo(-0.7, 5);
    place(P2(s), 12, 0);
    run(s, 90, EMPTY_INPUT, input({ right: true }));
    expect(P2(s).pos.x).toBeGreaterThan(18);
  });

  it('no attack, dodge or knockback carries an attacker through', () => {
    const s = duelState();
    breakUpTo(s, 1);
    const a = P1(s);
    place(P2(s), 12, 0); // keeps the F1 door locked
    P2(s).invulnUntil = Number.MAX_SAFE_INTEGER;
    place(a, 16.4, 0);
    for (let t = 0; t < 60; t++) { a.vel.x = 18; run(s, 1); expect(a.pos.x).toBeLessThanOrEqual(16.65 + 1e-6); }
  });

  it('the front door breaks under attack', () => {
    const s = duelState();
    place(P1(s), -0.75, 0);
    const events = run(s, 60 * 40, mash);
    expect(s.doors[0].state).toBe('BROKEN');
    expect(events.filter((e) => e.type === 'DOOR' && e.action === 'BROKEN')).toHaveLength(1);
  });

  it('an inner door cannot be damaged while a defender lives on the floor, and opens to attack once all are dead', () => {
    const s = duelState();
    breakUpTo(s, 1);
    place(P1(s), 16.6, 0);
    place(P2(s), 3, 0);
    P2(s).invulnUntil = Number.MAX_SAFE_INTEGER;
    const events = run(s, 300, mash);
    expect(states(s)).toBe('BLLLL');
    expect(s.doors[1].hp).toBe(s.doors[1].maxHp);
    expect(events.some((e) => e.type === 'DOOR' && e.action === 'BLOCKED')).toBe(true);
    killFighter(s, P2(s), 0, []);
    run(s, 2);
    expect(states(s)).toBe('BULLL');
    run(s, 60 * 50, mash);
    expect(s.doors[1].state).toBe('BROKEN');
  });

  it('a floor nobody has entered stays locked, and a defender behind the door cannot hold it', () => {
    const s = duelState();
    breakUpTo(s, 1);
    place(P1(s), -6, 0);
    place(P2(s), 11, 12);
    run(s, 60);
    expect(states(s)).toBe('BLLLL');
    place(P2(s), 19, 0);
    place(P1(s), 5, 0);
    run(s, 2);
    expect(states(s)).toBe('BULLL');
  });

  it('nobody hits or is hit through a closed door', () => {
    const s = duelState();
    place(P1(s), -0.75, 0, 1);
    place(P2(s), 0.3, 0, -1);
    run(s, 120, mash, mash);
    expect(P1(s).hp).toBe(P1(s).maxHp);
    expect(P2(s).hp).toBe(P2(s).maxHp);
  });

  it('fallen defenders return above the fight, never on the contested floor', () => {
    for (let front = 0; front < 4; front++) {
      const s = siege();
      breakUpTo(s, front + 1);
      expect(frontFloor(s, level)).toBe(front);
      const guard = s.fighters.find((f) => f.team === 'DEFENDER' && f.botIndex === 1)!;
      killFighter(s, guard, 0, []);
      guard.respawnAt = s.tick;
      run(s, 1);
      expect(guard.action).not.toBe('DEAD');
      expect(guard.floor).toBe(front + 1);
    }
  });

  it('the ladder shutter stays shut until the F2 door is broken', () => {
    for (const [n, floor] of [[2, 0], [3, 1]] as const) {
      const s = duelState();
      breakUpTo(s, n);
      place(P1(s), -1, 0);
      run(s, 120, input({ up: true }));
      expect(P1(s).floor).toBe(floor);
    }
  });
});

describe('passing through', () => {
  it('enemies walk through each other', () => {
    const s = duelState();
    breakUpTo(s, 5);
    place(P1(s), 5, 0);
    place(P2(s), 8, 0);
    P2(s).invulnUntil = Number.MAX_SAFE_INTEGER;
    run(s, 72, input({ right: true }));
    expect(P1(s).pos.x).toBeGreaterThan(9.5);
    expect(P2(s).pos.x).toBe(8);
  });
});

describe('bot types', () => {
  it('chosen types reach the battle with their stats', () => {
    const squad: BotTypeId[] = ['heavy', 'scout', 'engineer', 'medic'];
    const s = siege({ squad });
    const bots = s.fighters.filter((f) => f.owner === 0 && !f.isBoss);
    expect(bots.map((b) => b.botType)).toEqual(squad.slice(0, 3));
    bots.forEach((b) => expect(b.maxHp).toBe(Math.round(TUNING.fighters.botHp * botKit(b.botType).hp)));
    expect(s.reserves[0].pick).toBe('medic');
  });

  it('squads stay within budget and invalid ones are refused', () => {
    expect(isSquad([...DEFAULT_SQUAD])).toBe(true);
    expect(isSquad(['special', 'special', 'special', 'basic'])).toBe(false);
    expect(isSquad(['basic', 'nope', 'basic', 'basic'])).toBe(false);
    let x = 1;
    const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 200; i++) expect(squadCost(drawSquad(rnd))).toBeLessThanOrEqual(SQUAD_BUDGET);
    const c = drawFighters(defaultConfig('siege', { map: 'tower' }), rnd);
    expect(c.players.every((p) => isSquad(p.squad))).toBe(true);
  });

  it('a medic bot heals, an engineer breaks doors faster', () => {
    const s = siege({ squad: ['medic', 'engineer', 'basic', 'basic'] });
    const [boss, medic] = s.fighters;
    boss.hp = 50;
    place(medic, boss.pos.x + 1, 0);
    run(s, 60);
    expect(boss.hp).toBeCloseTo(50 + botKit('medic').healAlly, 1);
    expect(botKit('engineer').doorDamage).toBeGreaterThan(1);
  });
});

describe('reinforcements', () => {
  it('a player adds the picked bot during the match, limited in number and rate', () => {
    const s = siege({ squad: ['basic', 'basic', 'basic', 'scout'] });
    run(s, 1, input({ nextBotPressed: true }));
    const pick = BOT_TYPE_IDS[(BOT_TYPE_IDS.indexOf('scout') + 1) % BOT_TYPE_IDS.length];
    expect(s.reserves[0].pick).toBe(pick);
    const events = run(s, 2, input({ addBotPressed: true }));
    expect(events.filter((e) => e.type === 'REINFORCE')).toHaveLength(1);
    const added = s.fighters[8];
    expect([added.team, added.botType, added.botIndex]).toEqual(['ATTACKER', pick, 4]);
    for (let i = 0; i < 6; i++) run(s, TUNING.reinforcements.cooldownSeconds * 60 + 1, (t) => input({ addBotPressed: t === 0 }));
    expect(s.fighters.filter((f) => f.owner === 0 && !f.isBoss)).toHaveLength(3 + TUNING.reinforcements.perMatch);
  });

  it('modes without bots offer none', () => {
    const s = createMatch(defaultConfig('duel'), 1);
    s.phase = 'PLAYING';
    stepMatch(s, [input({ addBotPressed: true }), EMPTY_INPUT], []);
    expect(s.fighters).toHaveLength(2);
  });

  it('the CPU answers a human reinforcement but never calls first', () => {
    const c = defaultConfig('siege', { map: 'tower' });
    const s = createMatch(c, 4);
    s.phase = 'PLAYING';
    expect(c.players.map((p) => p.controller)).toEqual(['HUMAN', 'CPU']);
    run(s, 300);
    expect(s.fighters).toHaveLength(8);
    run(s, 61, (t) => input({ addBotPressed: t === 0 }));
    expect(s.fighters.map((f) => f.owner).slice(8)).toEqual([0, 1]);
  });

  it('online clients receive doors and added bots, also when joining late', () => {
    const s = siege();
    breakUpTo(s, 2);
    run(s, 5, input({ addBotPressed: true }));
    const wire = JSON.parse(JSON.stringify(encodeState(s)));
    for (const late of [false, true]) {
      const c = siege();
      if (!late) applySnapshot(c, wire);
      applySnapshot(c, wire);
      expect(c.fighters).toHaveLength(9);
      expect(c.fighters[8].botType).toBe(s.fighters[8].botType);
      expect(c.fighters[8].pos.x).toBeCloseTo(s.fighters[8].pos.x, 2);
      expect(states(c)).toBe('BBLLL');
      expect(c.reserves[0].left).toBe(TUNING.reinforcements.perMatch - 1);
    }
  });

  it('stays deterministic with doors, types and reinforcements', () => {
    const play = () => {
      const s = siege({ controller: 'CPU', squad: ['engineer', 'medic', 'berserker', 'scout'] }, 77);
      const ev: GameEvent[] = [];
      for (let t = 0; t < 2400; t++) stepMatch(s, [], ev);
      return JSON.stringify([s, ev.length]);
    };
    expect(play()).toBe(play());
  });
});
