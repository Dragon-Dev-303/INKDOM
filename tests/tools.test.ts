import { describe, expect, it } from 'vitest';
import { DEFAULT_SQUAD, isSquad } from '@/game/config/botTypes';
import { BattleShop } from '@/game/core/battleShop';
import { isLoadout, SHOP, toolIndex, type ToolId } from '@/game/config/tools';
import { getLevel } from '@/game/level/maps';
import { validateLevel } from '@/game/level/validate';
import { defaultConfig, drawFighters } from '@/game/modes/build';
import { applySnapshot, encodeState } from '@/game/net/codec';
import { createMatch, stepMatch } from '@/game/sim/match';
import { flagLocked, intruders } from '@/game/sim/siege';
import { MAP_IDS, type Fighter, type GameEvent, type MatchState, type PlayerSlot, type Team } from '@/game/sim/types';
import { input, place } from './helpers';

const idx = toolIndex;
/** A siege with one human per side; bots stand idle far away unless kept. */
function siege(over: Partial<PlayerSlot> = {}, keepBots = false, map: MatchState['config']['map'] = 'tower'): MatchState {
  const c = defaultConfig('siege', { map });
  c.players.forEach((p) => { p.controller = 'HUMAN'; });
  c.rules.prepSeconds = 0; // no trap time here (tests/traps.test.ts)
  Object.assign(c.players[0], over);
  const s = createMatch(c, 7);
  s.phase = 'PLAYING';
  if (!keepBots) for (const f of s.fighters) if (!f.isBoss) { f.action = 'DEAD'; f.respawnAt = Number.MAX_SAFE_INTEGER; }
  return s;
}
const boss = (s: MatchState, team: Team) => s.fighters.find((f) => f.isBoss && f.team === team)!;
const step = (s: MatchState, a = input(), n = 1): GameEvent[] => { const e: GameEvent[] = []; for (let i = 0; i < n; i++) stepMatch(s, [a, input()], e); return e; };
const rope = (s: MatchState, floor: number) => getLevel(s.config.map).ladders.find((l) => l.inside && l.bottomFloor === floor)!;
const giveTool = (s: MatchState, p: number, id: ToolId) => { s.wallets[p].bag[idx(id)] = 1; s.wallets[p].pick = idx(id); };

describe('ropes and ladders between floors', () => {
  it('every floor of every building has one, and the levels stay valid', () => {
    for (const id of MAP_IDS) {
      const L = getLevel(id);
      expect(validateLevel(L), id).toEqual([]);
      if (L.gates) expect(L.ladders.filter((l) => l.inside && l.slab === undefined).map((l) => l.bottomFloor), id).toEqual(L.floors.slice(0, -1).map((f) => f.id));
    }
  });

  it('Special Forces fit into the standard squad', () => {
    for (let i = 0; i < DEFAULT_SQUAD.length; i++) expect(isSquad(DEFAULT_SQUAD.map((b, n) => (n === i ? 'commando' : b)))).toBe(true);
  });

  it('a player climbs past a locked door and comes down again', () => {
    for (const map of ['tower', 'skyscraper', 'warehouse'] as const) {
      const s = siege({}, false, map);
      const a = boss(s, 'ATTACKER');
      const d = boss(s, 'DEFENDER');
      for (let k = 0; k < getLevel(map).floors.length - 1; k++) {
        place(a, rope(s, k).x, k * 4);
        place(d, getLevel(map).garrison![k === 0 ? 2 : 0], k === 0 ? 8 : 0);
        step(s, input({ up: true }), 100);
        expect([map, a.floor, a.mode], `floor ${k}`).toEqual([map, k + 1, 'GROUND']);
        step(s, input({ down: true }), 100);
        expect([map, a.floor, a.mode]).toEqual([map, k, 'GROUND']);
      }
      expect(s.doors[1].state).toBe('LOCKED');
    }
  });

  it('only Special Forces follow the boss; the others stay at the door', () => {
    const s = siege({ squad: ['commando', 'basic', 'heavy', 'basic'] }, true);
    const L = getLevel('tower');
    s.doors[0].state = 'BROKEN';
    const bots = s.fighters.filter((f) => f.team === 'ATTACKER' && !f.isBoss);
    // One guard keeps the F1 door locked, out of everybody's reach.
    for (const f of s.fighters) if (f.team === 'DEFENDER') { f.action = 'DEAD'; f.respawnAt = Number.MAX_SAFE_INTEGER; }
    bots.forEach((f, i) => place(f, 8 + i, 0));
    const a = boss(s, 'ATTACKER');
    place(a, 9, 4);
    let highest: number[] = bots.map(() => 0);
    // With the floor empty the door opens; stop the others from getting through by restoring it.
    for (let t = 0; t < 900; t++) {
      s.doors[1].hp = s.doors[1].maxHp;
      step(s);
      highest = bots.map((f, i) => Math.max(highest[i], f.floor));
    }
    expect(bots[0].floor).toBe(1);
    expect(highest.slice(1)).toEqual([0, 0]);
    expect(s.doors[1].hitTick).toBeGreaterThan(0);
    expect(L.ladders.filter((l) => l.slab === undefined).length).toBe(5);
  });

  it('the flag stays chained until the roof door is broken, which works from behind', () => {
    const s = siege();
    const a = boss(s, 'ATTACKER');
    const d = boss(s, 'DEFENDER');
    place(a, 17, 16);
    place(d, 12, 0);
    step(s, input(), 60);
    expect(flagLocked(s)).toBe(true);
    expect(s.capture.progress).toBe(0);
    expect(intruders(s, getLevel('tower'))).toContain(a);
    // Behind the F4 door (from the stair side) a locked door takes damage.
    place(a, 6.2, 12, 1);
    a.weapon = 'HAMMER';
    for (let t = 0; t < 60; t++) step(s, input({ weaponPressed: t === 0 }));
    expect(s.doors[4].hp).toBeLessThan(s.doors[4].maxHp);
    s.doors[4].state = 'BROKEN';
    place(a, 17, 16);
    step(s, input(), 60);
    expect(s.capture.progress).toBeGreaterThan(0);
  });
});

describe('battle shop', () => {
  it('the loadout is paid from the starting coins and must fit in them', () => {
    expect(isLoadout(['medkit', 'vest'])).toBe(true);
    expect(isLoadout(['medkit', 'vest', 'drink'])).toBe(false);
    expect(isLoadout(['laser'])).toBe(false);
    const s = siege({ tools: ['medkit', 'vest'] });
    expect(s.wallets[0].coins).toBe(SHOP.startCoins - 95);
    expect(s.wallets[0].armor).toBe(SHOP.armor);
    expect(s.wallets[0].bag[idx('medkit')]).toBe(1);
  });

  it('buys during the fight, refuses without coins or for the other side', () => {
    const s = siege();
    step(s, input({ buy: idx('grenade') + 1 }));
    expect(s.wallets[0].coins).toBe(65);
    const denied = step(s, input({ buy: idx('repairKit') + 1 }));
    expect(denied).toContainEqual({ type: 'TOOL', player: 0, tool: idx('repairKit'), action: 'DENIED' });
    step(s, input({ buy: idx('backup') + 1 }));
    expect(s.wallets[0].coins).toBe(65);
    s.wallets[0].coins = 70;
    const left = s.reserves[0].left;
    step(s, input({ buy: idx('backup') + 1 }));
    expect(s.reserves[0].left).toBe(left + 1);
  });

  it('every tool does what its label says', () => {
    const s = siege();
    const a = boss(s, 'ATTACKER');
    const d = boss(s, 'DEFENDER');
    const use = (id: ToolId, ticks = 1) => { giveTool(s, 0, id); return step(s, input({ useToolPressed: true }), 1).concat(step(s, input(), ticks)); };
    place(a, 3, 0); place(d, 12, 12);
    a.hp = 10; use('medkit');
    expect(a.hp).toBeCloseTo(10 + a.maxHp * SHOP.heal, 3);
    a.hp = a.maxHp; use('medkit');
    expect(s.wallets[0].bag[idx('medkit')]).toBe(1); // not wasted at full health
    a.weapon = 'PISTOL'; a.ammo = 0; use('ammo');
    expect(a.ammo).toBeGreaterThan(0);
    use('drink');
    const x0 = a.pos.x;
    step(s, input({ right: true }), 60);
    const fast = a.pos.x - x0;
    s.wallets[0].hasteUntil = 0;
    place(a, x0, 0);
    step(s, input({ right: true }), 60);
    expect(fast).toBeGreaterThan((a.pos.x - x0) * 1.2);

    place(a, 5, 0); place(d, 10, 0); d.hp = d.maxHp;
    use('grenade', 60);
    expect(d.hp).toBeLessThan(d.maxHp);
    place(a, 5, 0); place(d, 10, 0); d.action = 'NONE'; d.hp = d.maxHp;
    let stunned = 0;
    use('flash');
    for (let t = 0; t < 140; t++) { step(s); if ((d.action as string) === 'HITSTUN') stunned++; }
    expect(stunned).toBeGreaterThan(60);
    expect(d.hp).toBe(d.maxHp);

    place(a, -1, 0); place(d, 12, 12);
    use('doorBomb');
    expect(s.doors[0].hp).toBeCloseTo(s.doors[0].maxHp * (1 - SHOP.doorBomb), 0);

    s.wallets[1].bag[idx('repairKit')] = 1; s.wallets[1].pick = idx('repairKit');
    place(d, 5, 0);
    s.parts[0] = 1;
    stepMatch(s, [input(), input({ useToolPressed: true })], []);
    expect(s.doors[0].hp).toBe(s.doors[0].maxHp);
    expect(s.parts[0]).toBeGreaterThan(1);
  });

  it('a vest takes damage first and is lost with a KO', () => {
    const s = siege({ tools: ['vest'] });
    const a = boss(s, 'ATTACKER');
    const d = boss(s, 'DEFENDER');
    place(a, 5, 0); place(d, 5.9, 0, -1);
    for (let t = 0; t < 30; t++) stepMatch(s, [input(), input({ punchPressed: t === 0 })], []);
    expect(a.hp).toBe(a.maxHp);
    expect(s.wallets[0].armor).toBeLessThan(SHOP.armor);
    a.hp = 1; s.wallets[0].armor = 0.5;
    for (let t = 0; t < 40; t++) stepMatch(s, [input(), input({ punchPressed: t % 20 === 0 })], []);
    expect(s.wallets[0].armor).toBe(0);
  });

  it('coins come from KOs and time; training has no shop', () => {
    const s = siege();
    const c = s.wallets[0].coins;
    step(s, input(), SHOP.coinEveryTicks * 2);
    expect(s.wallets[0].coins).toBe(c + 2);
    const t = createMatch(defaultConfig('training'), 1);
    expect(t.wallets[0].coins).toBe(0);
  });

  it('the panel turns keys into purchases and leaves walking alone', () => {
    const s = siege();
    const shop = new BattleShop();
    const f = (over = {}, toggle = false, n = 0) => shop.filter(s, 0, input(over), toggle, n);
    expect(f({ punchPressed: true }).punchPressed).toBe(true);
    f({}, true);
    expect(shop.open).toBe(true);
    f({ down: true });
    expect(f({ down: true }).down).toBe(false); // held: one step only
    expect(shop.cursor).toBe(1);
    expect(f({ punchPressed: true, left: true })).toMatchObject({ buy: idx('vest') + 1, punchPressed: false, left: true });
    expect(f({}, false, 1).buy).toBe(idx('medkit') + 1);
    expect(BattleShop.items(s, 0)).not.toContain(idx('repairKit'));
    expect(BattleShop.items(s, 1)).not.toContain(idx('doorBomb'));
  });

  it('wallets reach online players', () => {
    const c = drawFighters(defaultConfig('siege'), () => 0.3);
    const a = createMatch(c, 5);
    a.wallets[0] = { ...a.wallets[0], coins: 77, armor: 12.5, pick: 3 };
    const b = createMatch(c, 5);
    applySnapshot(b, JSON.parse(JSON.stringify(encodeState(a))));
    expect(b.wallets).toEqual(a.wallets);
  });
});

describe('new bots', () => {
  const hitBy = (type: PlayerSlot['squad'], facing: 1 | -1) => {
    const c = defaultConfig('siege');
    c.players.forEach((p) => { p.controller = 'HUMAN'; p.weapon = 'PISTOL'; });
    c.players[1].squad = type;
    c.rules.prepSeconds = 0;
    const s = createMatch(c, 3);
    s.phase = 'PLAYING';
    const v = s.fighters.find((f) => f.team === 'DEFENDER' && f.botIndex === 1) as Fighter;
    for (const f of s.fighters) if (f !== v && !f.isBoss) { f.action = 'DEAD'; f.respawnAt = Number.MAX_SAFE_INTEGER; }
    place(boss(s, 'DEFENDER'), 17, 16);
    place(boss(s, 'ATTACKER'), 5, 0);
    place(v, 9, 0, facing);
    v.action = 'HITSTUN'; v.actionDuration = 200; v.maxHp = v.hp = 100;
    step(s, input({ weaponPressed: true }), 1);
    step(s, input(), 25);
    return 100 - v.hp;
  };
  it('the riot shield stops most of a bullet, from the front only', () => {
    const front = hitBy(['riot', 'basic', 'basic', 'basic'], -1);
    const behind = hitBy(['riot', 'basic', 'basic', 'basic'], 1);
    expect(front).toBeGreaterThan(0);
    expect(front).toBeLessThan(behind * 0.5);
  });

  it('Grenadiers and Special Forces throw things in a normal fight', () => {
    const thrown = new Set<string>();
    for (let seed = 1; seed <= 3; seed++) {
      const c = defaultConfig('siege');
      c.players.forEach((p) => { p.controller = 'CPU'; p.squad = ['grenadier', 'commando', 'basic', 'basic']; });
      const s = createMatch(c, seed);
      const e: GameEvent[] = [];
      for (let t = 0; t < 60 * 90; t++) stepMatch(s, [], e);
      for (const x of e) if (x.type === 'SHOT' && !s.fighters[x.fighter].isBoss) thrown.add(x.move);
    }
    expect([...thrown]).toEqual(expect.arrayContaining(['grenade_throw', 'flash_throw']));
  });

  it('defenders go after an attacker who climbed past them', () => {
    const c = defaultConfig('siege');
    c.players[0].controller = 'HUMAN';
    const s = createMatch(c, 4);
    s.phase = 'PLAYING';
    const a = boss(s, 'ATTACKER');
    place(a, 13, 12);
    a.maxHp = a.hp = 5000;
    step(s, input(), 600);
    expect(a.hp).toBeLessThan(5000);
  });
});
