import { describe, expect, it } from 'vitest';
import { botKit } from '@/game/config/botTypes';
import { TUNING } from '@/game/config/tuning';
import { defaultConfig } from '@/game/modes/build';
import { applySnapshot, encodeState } from '@/game/net/codec';
import { damageAt, doorWeakness, floorCondition, partsOf, repairSpot } from '@/game/sim/damage';
import { createMatch, stepMatch } from '@/game/sim/match';
import type { GameEvent, MatchState } from '@/game/sim/types';
import { duelState, input, level, P1, P2, place, run } from './helpers';

const parts = partsOf(level);
const total = (s: MatchState) => s.parts.reduce((a, b) => a + b, 0);
const full = parts.reduce((a, p) => a + p.hp, 0);
const middle = (i: number) => (parts[i].rect.x0 + parts[i].rect.x1) / 2;
const find = (kind: string, floor: number) => parts.findIndex((p) => p.kind === kind && p.floor === floor);
const hold = input({ repair: true });
/** The defender alone on F1, next to a damaged piece of furniture. */
const mending = () => {
  const s = duelState();
  const i = find('furniture', 0);
  s.parts[i] = 10;
  place(P2(s), middle(i), 0);
  place(P1(s), -10, 0);
  return { s, i };
};

describe('building damage', () => {
  it('covers walls, both windows and furniture of every floor, only in sieges', () => {
    const s = duelState();
    expect(s.parts).toHaveLength(parts.length);
    for (const floor of [0, 1, 2, 3]) {
      expect(parts.filter((p) => p.floor === floor && p.kind === 'window')).toHaveLength(2);
      expect(parts.filter((p) => p.floor === floor && p.kind === 'wall')).toHaveLength(TUNING.damage.wallsPerFloor);
      expect(find('furniture', floor)).toBeGreaterThanOrEqual(0);
    }
    for (const p of parts) expect(p.rect.x0).toBeGreaterThanOrEqual(level.building.x0);
    expect(createMatch(defaultConfig('tdm', { map: 'tower' }), 1).parts).toEqual([]);
  });

  it('a swing next to furniture damages it, and less when a defender does it', () => {
    const hit = (who: typeof P1) => {
      const s = duelState();
      const i = find('furniture', 0);
      place(P1(s), -10, 0);
      place(P2(s), -9, 0);
      place(who(s), middle(i), 0);
      const press = (t: number) => input({ kickPressed: t === 0 });
      if (who === P1) run(s, 40, press); else run(s, 40, undefined, press);
      return full - total(s);
    };
    expect(hit(P1)).toBeGreaterThan(0);
    expect(hit(P2)).toBeGreaterThan(0);
    expect(hit(P2)).toBeLessThan(hit(P1));
  });

  it('a missed bullet leaves a mark, and a rocket much more', () => {
    const shoot = (weapon: 'PISTOL' | 'ROCKET') => {
      const s = duelState({ weapons: [weapon, 'IRON_BAR'] });
      place(P1(s), 6, 0);
      place(P2(s), -10, 0);
      run(s, 240, (t) => input({ weaponPressed: t === 0 }));
      return full - total(s);
    };
    expect(shoot('PISTOL')).toBeGreaterThan(0);
    expect(shoot('ROCKET')).toBeGreaterThan(shoot('PISTOL'));
  });

  it('breaks things once, with an event', () => {
    const s = duelState();
    const i = find('window', 1);
    const events: GameEvent[] = [];
    for (let k = 0; k < 3; k++) damageAt(s, level, middle(i), parts[i].rect.y0 + 0.5, 0.1, P1(s), 100, events);
    expect(s.parts[i]).toBe(0);
    expect(events.filter((e) => e.type === 'BREAK' && e.part === 'window')).toHaveLength(1);
  });

  it('a wrecked floor weakens its own door only', () => {
    const s = duelState();
    parts.forEach((p, i) => { if (p.floor === 1) s.parts[i] = 0; });
    expect(floorCondition(s, level, 1)).toBe(0);
    const gate = (from: number) => level.gates!.find((g) => g.from === from)!;
    expect(doorWeakness(s, level, gate(1))).toBeCloseTo(1 + TUNING.damage.doorWeakness);
    expect(doorWeakness(s, level, gate(2))).toBe(1);
    expect(doorWeakness(s, level, gate(-1))).toBe(1);
  });
});

describe('repair', () => {
  it('a defender holding the key mends furniture and stands still', () => {
    const { s, i } = mending();
    const x = P2(s).pos.x;
    const events = run(s, 180, undefined, input({ repair: true, right: true }));
    expect(s.parts[i]).toBeCloseTo(parts[i].hp);
    expect(events.some((e) => e.type === 'REPAIRED')).toBe(true);
    expect(P2(s).pos.x).toBeGreaterThan(x); // free to walk again once it is whole
  });

  it('attackers cannot repair', () => {
    const { s, i } = mending();
    place(P1(s), middle(i), 0);
    place(P2(s), -10, 0);
    run(s, 60, hold);
    expect(s.parts[i]).toBe(10);
    expect(P1(s).repairing).toBe(false);
  });

  it('mends a standing door but never a broken one', () => {
    const s = duelState();
    const g = level.gates![1];
    place(P1(s), -10, 0);
    place(P2(s), g.dir > 0 ? g.rect.x0 - 0.5 : g.rect.x1 + 0.5, 0);
    s.doors[1].hp = 20;
    run(s, 60, undefined, hold);
    expect(s.doors[1].hp).toBeCloseTo(20 + TUNING.damage.repairDoorPerSecond, 0);
    s.doors[1].state = 'BROKEN';
    s.doors[1].hp = 0;
    run(s, 60, undefined, hold);
    expect(s.doors[1].hp).toBe(0);
  });

  it('a blow interrupts it', () => {
    const { s, i } = mending();
    stepMatch(s, [input(), hold], []);
    expect(P2(s).repairing).toBe(true);
    P2(s).action = 'HITSTUN';
    P2(s).actionDuration = 30;
    const hp = s.parts[i];
    stepMatch(s, [input(), hold], []);
    expect(P2(s).repairing).toBe(false);
    expect(s.parts[i]).toBe(hp);
    expect(repairSpot(s, level, P2(s))).toBeNull();
  });

  it('an engineer bot is faster', () => expect(botKit('engineer').repair).toBeGreaterThan(botKit('basic').repair));

  it('idle defending bots put their floor back together', () => {
    const c = defaultConfig('siege', { map: 'tower' });
    const s = createMatch({ ...c, players: c.players.map((p) => ({ ...p, controller: 'CPU' as const })) }, 5);
    s.phase = 'PLAYING';
    for (const f of s.fighters) if (f.team === 'ATTACKER') { f.action = 'DEAD'; f.respawnAt = Number.MAX_SAFE_INTEGER; f.pos = { x: -11, y: 0 }; }
    parts.forEach((p, i) => { s.parts[i] = p.hp * 0.3; });
    const before = total(s);
    for (let t = 0; t < 1200; t++) stepMatch(s, [], []);
    expect(total(s)).toBeGreaterThan(before * 1.5);
  });

  it('damage reaches online players', () => {
    const { s, i } = mending();
    const copy = duelState();
    P2(s).repairing = true;
    applySnapshot(copy, encodeState(s));
    expect(copy.parts[i]).toBeCloseTo(10, -1);
    expect(copy.parts).toHaveLength(parts.length);
    expect(P2(copy).repairing).toBe(true);
  });
});
