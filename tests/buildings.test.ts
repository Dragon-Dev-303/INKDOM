import { describe, expect, it } from 'vitest';
import { navigate } from '@/game/ai/nav';
import { decorWidth, isTall } from '@/game/level/furnish';
import { getLevel, MAPS, SIEGE_MAPS } from '@/game/level/maps';
import { applySnapshot, encodeState } from '@/game/net/codec';
import { defaultConfig, mapSupports } from '@/game/modes/build';
import { killFighter } from '@/game/sim/combat';
import { createMatch, stepMatch } from '@/game/sim/match';
import { frontFloor } from '@/game/sim/siege';
import { EMPTY_INPUT } from '@/game/sim/types';
import { place } from './helpers';

const siege = (map: (typeof SIEGE_MAPS)[number], seed = 5) => {
  const s = createMatch(defaultConfig('siege', { map }), seed);
  s.phase = 'PLAYING';
  return s;
};

describe.each([...SIEGE_MAPS])('building: %s', (id) => {
  const L = getLevel(id);
  const roof = L.floors.length - 1;

  it('has two windows on every floor and a door between every two floors', () => {
    for (let k = 0; k < roof; k++) expect(L.panes!.filter((p) => p.floor === k)).toHaveLength(2);
    expect(L.gates!.map((g) => [g.from, g.to])).toEqual(Array.from({ length: roof + 1 }, (_, i) => [i - 1, i]));
    expect(L.garrison).toHaveLength(roof + 1);
  });

  it('keeps windows clear of stairs and inside the walls', () => {
    for (const { floor, rect } of L.panes!) {
      const st = L.stairs[floor];
      const [a, b] = [Math.min(st.foot.x, st.top.x), Math.max(st.foot.x, st.top.x)];
      expect(rect.x1 < a || rect.x0 > b).toBe(true);
      expect(rect.x0).toBeGreaterThan(0);
      expect(rect.x1).toBeLessThan(L.building.x1);
    }
  });

  it('furnishes every floor without blocking windows, stairs or other furniture', () => {
    for (let k = 0; k < roof; k++) {
      const st = L.stairs[k];
      const [a, b] = [Math.min(st.foot.x, st.top.x), Math.max(st.foot.x, st.top.x)];
      const pieces = L.decor!.filter((d) => d.y === L.floors[k].y && decorWidth(d.kind) > 0)
        .map((d) => ({ ...d, x0: d.x - decorWidth(d.kind) / 2, x1: d.x + decorWidth(d.kind) / 2 })).sort((p, q) => p.x0 - q.x0);
      expect(pieces.length).toBeGreaterThanOrEqual(4);
      expect(new Set(pieces.map((p) => p.kind)).size).toBeGreaterThanOrEqual(3);
      pieces.forEach((p, i) => {
        expect(p.x0).toBeGreaterThan(0);
        expect(p.x1).toBeLessThan(L.building.x1);
        expect(p.x1 <= a || p.x0 >= b).toBe(true);
        if (i) expect(p.x0).toBeGreaterThanOrEqual(pieces[i - 1].x1);
        if (isTall(p.kind)) for (const w of L.panes!.filter((q) => q.floor === k)) expect(p.x1 <= w.rect.x0 || p.x0 >= w.rect.x1).toBe(true);
      });
    }
  });

  it('attackers can walk from the street to the flag', () => {
    const s = siege(id);
    const a = s.fighters.find((f) => f.team === 'ATTACKER')!;
    place(a, -7, 0);
    expect(Number.isFinite(navigate(L, a, { floor: roof, x: L.flagPoleX! }, false, 0.35).cost)).toBe(true);
  });

  it('posts guards, brings the fallen back above the fight and ends on the roof', () => {
    for (let front = 0; front <= roof; front++) {
      const s = siege(id);
      s.doors.forEach((d, i) => { if (i <= front) { d.state = 'BROKEN'; d.hp = 0; } });
      expect(frontFloor(s, L)).toBe(front);
      const guard = s.fighters.find((f) => f.team === 'DEFENDER' && f.botIndex === 1)!;
      killFighter(s, guard, 0, []);
      guard.respawnAt = s.tick;
      stepMatch(s, [EMPTY_INPUT, EMPTY_INPUT], []);
      expect(guard.action).not.toBe('DEAD');
      expect(guard.floor).toBe(front === roof ? roof - 1 : front + 1);
    }
  });

  it('survives the trip through an online snapshot', () => {
    const s = siege(id);
    for (let t = 0; t < 120; t++) stepMatch(s, [EMPTY_INPUT, EMPTY_INPUT], []);
    const copy = siege(id);
    applySnapshot(copy, JSON.parse(JSON.stringify(encodeState(s))));
    expect(copy.fighters.map((f) => f.floor)).toEqual(s.fighters.map((f) => f.floor));
    expect(copy.doors.map((d) => d.state)).toEqual(s.doors.map((d) => d.state));
  });
});

it('new buildings are bigger than the Tower and only offered for sieges', () => {
  for (const id of SIEGE_MAPS.filter((m) => m !== 'tower')) {
    expect(MAPS[id].building.x1).toBeGreaterThan(MAPS.tower.building.x1);
    expect(mapSupports(id, 'SIEGE', 2)).toBe(true);
    expect(mapSupports(id, 'DEATHMATCH', 2)).toBe(false);
  }
});

it('a big building suggests a longer battle', () => {
  expect(defaultConfig('siege', { map: 'skyscraper' }).rules.timerSeconds).toBe(600);
  expect(defaultConfig('siege', { map: 'tower' }).rules.timerSeconds).toBe(300);
});
