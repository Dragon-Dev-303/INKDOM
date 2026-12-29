import { describe, expect, it } from 'vitest';
import { ARSENAL, CLASSES } from '@/game/config/arsenal';
import { ROUNDS } from '@/game/config/rounds';
import { getWeapon, gunOf, GUN_IDS, weaponsOf } from '@/game/config/weapons';
import { BuyMenu } from '@/game/core/buyMenu';
import { aimNumber, MouseInput } from '@/game/core/mouse';
import { buildConfig, defaultChoices } from '@/game/modes/build';
import { getMode } from '@/game/modes/registry';
import { gearOfWeapon } from '@/game/sim/gear';
import { createMatch, stepMatch } from '@/game/sim/match';
import { EMPTY_INPUT, type ArmsRule, type Fighter, type GameEvent, type InputFrame, type MatchState } from '@/game/sim/types';
import { duelState, input, P1, P2, place, run } from './helpers';

/** Showdown, one against one, both human, countdown over. */
function showdown(arms: ArmsRule = 'BUY', seed = 5): MatchState {
  const mode = getMode('showdown')!;
  const base = buildConfig(mode, { ...defaultChoices(mode), arms, slotsPerTeam: 1, scoreLimit: 3 });
  const s = createMatch({ ...base, players: base.players.map((p) => ({ ...p, controller: 'HUMAN' as const })) }, seed);
  step(s, 1, () => s.phase !== 'PLAYING');
  return s;
}
function step(s: MatchState, n: number, more?: () => boolean, one: InputFrame = EMPTY_INPUT): GameEvent[] {
  const ev: GameEvent[] = [];
  for (let i = 0; more ? more() && i < 20_000 : i < n; i++) stepMatch(s, [one, EMPTY_INPUT], ev);
  return ev;
}
const until = (s: MatchState, phase: string) => step(s, 0, () => s.rounds!.phase !== phase && s.phase === 'PLAYING');
const kill = (f: Fighter) => { f.hp = 1; };
/** The first player shoots the second one, who has one health left. */
function win(s: MatchState) {
  const [a, b] = [P1(s), P2(s)];
  a.weapon = 'PISTOL'; a.ammo = 5; a.shotAt = 0;
  place(a, 0, 0, 1); place(b, 3, 0, -1); kill(b);
  return step(s, 0, () => s.rounds!.phase === 'LIVE', input({ aim: aimNumber(1, 0), fire: true }));
}

describe('arsenal', () => {
  it('has more than ten weapons of every type, each with its own numbers', () => {
    for (const c of CLASSES) {
      const list = weaponsOf(c.id);
      expect(list.length, c.id).toBeGreaterThan(10);
      expect(new Set(list.map((w) => JSON.stringify([w.base, w.gun ?? w.melee, w.length]))).size, c.id).toBe(list.length);
    }
    expect(new Set(ARSENAL.map((w) => w.name)).size).toBe(ARSENAL.length);
  });
});

describe('mouse', () => {
  const at = (id: (typeof GUN_IDS)[number], gap: number, up = 0) => {
    const s = duelState({ weapons: [id, 'FISTS'] });
    place(P1(s), -10, 0, 1); place(P2(s), -10 + gap, up, up ? 1 : -1);
    return s;
  };

  it('every gun fires in the direction of the mouse while the button is held', () => {
    for (const id of GUN_IDS) {
      const s = at(id, 2.2);
      const ev = run(s, 100, input({ aim: aimNumber(1, 0), fire: true }));
      expect(ev.some((e) => e.type === 'SHOT'), id).toBe(true);
      expect(P2(s).hp, id).toBeLessThan(P2(s).maxHp);
    }
  });

  it('turns the shooter round, aims steeply and keeps the rate of the gun', () => {
    const s = at('SMG', 8);
    const ev = run(s, 60, input({ aim: aimNumber(-1, 2), fire: true }));
    expect(P1(s).facing).toBe(-1);
    expect(P1(s).aim).toBeCloseTo(Math.atan2(2, 1), 1);
    const shots = ev.filter((e) => e.type === 'SHOT').length;
    expect(shots).toBeGreaterThan(1);
    expect(shots).toBeLessThanOrEqual(Math.ceil(60 / gunOf('SMG')!.rate) + 1);
    expect(run(s, 30, input({ aim: aimNumber(1, 0) })).some((e) => e.type === 'SHOT')).toBe(false);
  });

  it('shoots while running, and the head counts double', () => {
    const s = at('PISTOL', 6);
    const x = P1(s).pos.x;
    expect(run(s, 25, input({ right: true, aim: aimNumber(1, 0), fire: true })).some((e) => e.type === 'SHOT')).toBe(true);
    expect(P1(s).pos.x).toBeGreaterThan(x + 0.5);
    const hurt = (dy: number) => {
      const t = at('MARKSMAN_RIFLE', 4);
      const ev = run(t, 10, (n) => input({ aim: aimNumber(4, dy), fire: n === 1 }));
      return { lost: P2(t).maxHp - P2(t).hp, head: ev.some((e) => e.type === 'HEADSHOT') };
    };
    const body = hurt(-0.3);
    const head = [0.2, 0.3, 0.4, 0.5].map(hurt).find((h) => h.head)!;
    expect(body.head).toBe(false);
    expect(head.lost).toBeGreaterThan(body.lost * 1.5);
  });

  it('starts with a click and stops with the weapon key', () => {
    const m = new MouseInput();
    const s = at('PISTOL', 6);
    expect(m.apply(input(), s, 0, { x: 0, y: 1 })).toEqual(input());
    m.active = true;
    expect(m.apply(input(), s, 0, { x: P1(s).pos.x + 5, y: 50 }).aim).toBeGreaterThan(0);
    expect(m.apply(input({ weaponPressed: true }), s, 0, { x: 0, y: 1 }).aim).toBe(0);
    expect(m.active).toBe(false);
  });
});

describe('Showdown', () => {
  it('buying costs money, the weapon stays in its pocket, nobody walks before the start', () => {
    const s = showdown();
    expect(s.rounds).toMatchObject({ n: 1, phase: 'BUY' });
    expect(s.wallets[0].coins).toBe(ROUNDS.startMoney);
    const x = P1(s).pos.x;
    step(s, 20, undefined, input({ right: true }));
    expect(P1(s).pos.x).toBeCloseTo(x, 1);
    expect(step(s, 1, undefined, input({ gear: gearOfWeapon('ROCKET') }))).toContainEqual(expect.objectContaining({ type: 'ROUND', action: 'DENIED' }));
    const cheap = weaponsOf('shotgun').find((w) => w.price <= 800)!;
    step(s, 2, undefined, input({ gear: gearOfWeapon(cheap.id) }));
    expect(s.wallets[0].coins).toBe(800 - cheap.price);
    expect(s.rounds!.own[0][0]).toBe(cheap.id);
    expect(P1(s).weapon).toBe(cheap.id);
    until(s, 'LIVE');
    s.wallets[0].coins = 9000;
    step(s, 2, undefined, input({ gear: gearOfWeapon('ROCKET') }));
    expect(s.rounds!.own[0]).not.toContain('ROCKET');
  });

  it('one life a round, pay for both sides, winners keep their weapons, first to three wins', () => {
    const s = showdown();
    s.wallets.forEach((w) => { w.coins = 16000 });
    const gun = weaponsOf('rifle')[1].id;
    step(s, 2, undefined, input({ gear: gearOfWeapon(gun) }));
    stepMatch(s, [EMPTY_INPUT, input({ gear: gearOfWeapon(gun) })], []);
    s.wallets.forEach((w) => { w.coins = 0 });
    until(s, 'LIVE');
    const ev = win(s);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'ROUND', action: 'END', winner: P1(s).team }));
    expect(s.wallets.map((w) => w.coins)).toEqual([ROUNDS.ko + ROUNDS.win, ROUNDS.loss]);
    expect(P2(s).action).toBe('DEAD');
    until(s, 'BUY');
    expect(s.rounds!.n).toBe(2);
    expect(P2(s).hp).toBe(P2(s).maxHp);
    expect(s.rounds!.own[0][0]).toBe(gun);
    expect(s.rounds!.own[1][0]).toBeNull();
    for (let i = 0; i < 2; i++) { until(s, 'LIVE'); win(s); if (s.phase === 'PLAYING') until(s, 'BUY'); }
    expect(s.score[P1(s).team]).toBe(3);
    expect(s.phase).toBe('ENDED');
  });

  it('when the time is up the healthier side wins', () => {
    const s = showdown();
    until(s, 'LIVE');
    P2(s).hp -= 10;
    const ev = until(s, 'OVER');
    expect(ev).toContainEqual(expect.objectContaining({ action: 'END', winner: P1(s).team }));
  });

  it('random weapons: the same class for everybody, new ones every round, nothing to buy', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 25; seed++) {
      const s = showdown('RANDOM', seed);
      const [a, b] = s.rounds!.own.map((o) => o.find((w) => w)!);
      expect(getWeapon(a).cls).toBe(getWeapon(b).cls);
      seen.add(getWeapon(a).cls!);
      const coins = s.wallets[0].coins;
      step(s, 2, undefined, input({ gear: gearOfWeapon('ROCKET') }));
      expect(s.wallets[0].coins).toBe(coins);
    }
    expect(seen.size).toBeGreaterThan(4);
  });

  it('the buy menu opens by itself and sells by number keys and by mouse', () => {
    const s = showdown();
    const menu = new BuyMenu();
    const none = { shop: false, gear: false };
    menu.filter(s, 0, input(), none, 0, null);
    expect(menu.open).toBe(true);
    expect(menu.filter(s, 0, input({ right: true }), none, 0, null).right).toBe(false);
    menu.filter(s, 0, input(), none, 3, null);
    const row = BuyMenu.items(s, 0, 2);
    expect(menu.filter(s, 0, input(), none, 2, null).gear).toBe(row[1].gear);
    const m = new MouseInput();
    menu.hits = [{ x: 10, y: 10, w: 20, h: 20, page: 2, item: 4 }];
    m.x = 15; m.y = 15;
    expect(menu.filter(s, 0, input(), none, 0, m).gear).toBe(0);
    m.takeClick = () => true;
    expect(menu.filter(s, 0, input(), none, 0, m).gear).toBe(row[4].gear);
    until(s, 'LIVE');
    // During the round the number keys change between the owned weapons.
    expect(menu.filter(s, 0, input(), none, 3, null).gear).toBe(gearOfWeapon('COMBAT_KNIFE'));
    expect(menu.open).toBe(false);
  });
});
