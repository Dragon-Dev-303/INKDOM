import { describe, expect, it } from 'vitest';
import { DEFAULT_BINDINGS, RESERVED_KEYS, type SchemeId } from '@/game/config/controls';
import { STYLE_IDS } from '@/game/config/styles';
import { getWeapon } from '@/game/config/weapons';
import { BattleShop } from '@/game/core/battleShop';
import { filterPanels, GearPanel } from '@/game/core/gearPanel';
import { SnapshotDecoder, SnapshotEncoder } from '@/game/net/binary';
import { applySnapshot, encodeOwn, encodeState } from '@/game/net/codec';
import { GEAR_MAX, gearItem, gearOfStyle, gearOfWeapon } from '@/game/sim/gear';
import { respawnFighter } from '@/game/sim/match';
import { WEAPON_IDS, type MatchState } from '@/game/sim/types';
import { duelState, input, level, P1, P2, place, run } from './helpers';

const calm = (over: Parameters<typeof duelState>[0] = {}) => {
  const s = duelState(over);
  place(P1(s), -8, 0);
  place(P2(s), 12, 0, -1);
  return s;
};
const order = (s: MatchState, gear: number, ticks = 1) => run(s, ticks, (t) => input({ gear: t === 0 ? gear : 0 }));

describe('changing gear during the battle', () => {
  it('numbers cover every weapon and method, and fit the 7 bits of the protocol', () => {
    expect(WEAPON_IDS.map((w) => gearItem(gearOfWeapon(w))?.weapon)).toEqual([...WEAPON_IDS]);
    expect(STYLE_IDS.map((x) => gearItem(gearOfStyle(x))?.style)).toEqual([...STYLE_IDS]);
    expect(GEAR_MAX).toBeLessThan(128);
    for (const n of [0, -1, GEAR_MAX + 1, 1.5]) expect(gearItem(n)).toBeNull();
  });

  it('takes a weapon, a gun, a method, or nothing', () => {
    const s = calm();
    for (const w of ['BASEBALL_BAT', 'PISTOL', 'FISTS'] as const) {
      const events = order(s, gearOfWeapon(w));
      expect(P1(s).weapon).toBe(w);
      expect(events.some((e) => e.type === 'GEAR' && e.gear === gearOfWeapon(w))).toBe(true);
    }
    order(s, gearOfStyle('karate'));
    expect(P1(s)).toMatchObject({ weapon: 'FISTS', style: 'karate' });
  });

  it('waits for the end of an attack', () => {
    const s = calm();
    run(s, 2, (t) => input({ punchPressed: t === 0 }));
    expect(P1(s).action).toBe('ATTACK');
    order(s, gearOfWeapon('PISTOL'));
    expect(P1(s).weapon).toBe('SHORT_SWORD');
    run(s, 60);
    expect(P1(s).weapon).toBe('PISTOL');
  });

  it('putting a gun away does not refill it, and a new life does', () => {
    const s = calm({ weapons: ['PISTOL', 'IRON_BAR'] });
    P1(s).ammo = 0;
    order(s, gearOfWeapon('FISTS'), 5);
    order(s, gearOfWeapon('PISTOL'), 1);
    expect(P1(s).ammo).toBe(0);
    const { reloadTicks, mag } = getWeapon('PISTOL').gun!;
    run(s, reloadTicks + 2);
    expect(P1(s).ammo).toBe(mag);
    P1(s).ammo = 1;
    order(s, gearOfWeapon('FISTS'), 5);
    P1(s).action = 'DEAD';
    respawnFighter(s, P1(s), level, []);
    expect(P1(s).rounds).toEqual({});
  });

  it('an order given while down is carried out after the respawn', () => {
    const s = calm();
    P1(s).action = 'DEAD';
    P1(s).respawnAt = s.tick + 200;
    order(s, gearOfWeapon('PISTOL'));
    run(s, 260);
    expect(P1(s).weapon).toBe('PISTOL');
  });

  it('snapshots carry weapon and method through the binary format', () => {
    const s = calm();
    order(s, gearOfWeapon('PISTOL'));
    order(s, gearOfStyle('judo'));
    const enc = new SnapshotEncoder();
    enc.next(s.tick, encodeState(s), []);
    const snap = new SnapshotDecoder().decode(enc.packet({ own: null }, encodeOwn(P1(s), 0)))!;
    const other = calm();
    applySnapshot(other, snap.s);
    expect(P1(other)).toMatchObject({ weapon: 'PISTOL', style: 'judo' });
  });
});

describe('gear panel', () => {
  const press = (panel: GearPanel, shop: BattleShop, s: MatchState, over = {}, gear = false, number = 0, shopKey = false) =>
    filterPanels(shop, panel, s, 0, input(over), { gear, shop: shopKey }, number);

  it('opens with its key, chooses with up and down, and never lets the punch through', () => {
    const s = calm();
    const [panel, shop] = [new GearPanel(), new BattleShop()];
    expect(press(panel, shop, s, { punchPressed: true }).punchPressed).toBe(true);
    press(panel, shop, s, {}, true);
    expect(panel.open).toBe(true);
    press(panel, shop, s, { down: true });
    const f = press(panel, shop, s, { punchPressed: true, left: true });
    expect(f).toMatchObject({ punchPressed: false, left: true });
    expect(getWeapon(gearItem(f.gear)!.weapon!).kind).toBe('melee');
    expect(gearItem(f.gear)!.weapon).not.toBe('SHORT_SWORD');
  });

  it('keeps counting on while the server has not answered, and number keys choose a row', () => {
    const s = calm();
    const [panel, shop] = [new GearPanel(), new BattleShop()];
    press(panel, shop, s, {}, true);
    const a = press(panel, shop, s, {}, false, 1).gear;
    const b = press(panel, shop, s, {}, false, 1).gear;
    expect(gearItem(a)!.style).toBeDefined();
    expect(b).toBe(a + 1);
    expect(gearItem(press(panel, shop, s, {}, false, 4).gear)!.weapon).toBe('FISTS');
    expect(panel.view(s, 0).find((r) => r.row === 'hands')!.active).toBe(true);
  });

  it('only one panel is open at a time', () => {
    const s = calm();
    const [panel, shop] = [new GearPanel(), new BattleShop()];
    press(panel, shop, s, {}, true);
    press(panel, shop, s, {}, false, 0, true);
    expect([panel.open, shop.open]).toEqual([false, true]);
    press(panel, shop, s, {}, true);
    expect([panel.open, shop.open]).toEqual([true, false]);
  });

  it('every key layout has a gear key that nothing else uses', () => {
    for (const id of Object.keys(DEFAULT_BINDINGS) as SchemeId[]) {
      const all = Object.values(DEFAULT_BINDINGS[id]).flat();
      expect(new Set(all).size).toBe(all.length);
      expect(DEFAULT_BINDINGS[id].gear.some((c) => RESERVED_KEYS.has(c))).toBe(false);
    }
  });
});
