import { describe, expect, it } from 'vitest';
import { BURN_FLOOR, getRoomType, ROOM_TYPE_IDS, ROOM_TYPES, roomWeapon, weaponAllowed, type RoomTypeId } from '@/game/config/rooms';
import { GearPanel } from '@/game/core/gearPanel';
import { getLevel } from '@/game/level/maps';
import { buildConfig, defaultChoices, normalizeChoices, validateChoices } from '@/game/modes/build';
import { getMode } from '@/game/modes/registry';
import { parseClientMsg } from '@/game/net/protocol';
import { Fx } from '@/game/render/fx';
import { PALETTES, Renderer } from '@/game/render/renderer';
import { gearOfWeapon } from '@/game/sim/gear';
import { createMatch, stepMatch } from '@/game/sim/match';
import { EMPTY_INPUT, WEAPON_IDS, type GameEvent } from '@/game/sim/types';
import { duelState, input, P1, P2, place, run } from './helpers';

const inRoom = (room: RoomTypeId) => {
  const s = duelState();
  s.config.rules.room = room;
  place(P1(s), -8, 0);
  place(P2(s), 12, 0, -1);
  return s;
};
const cpuMatch = (room: RoomTypeId, modeId: 'tdm' | 'siege', seed: number) => {
  const mode = getMode(modeId)!;
  const c = normalizeChoices(mode, { ...defaultChoices(mode), room });
  c.slots = c.slots.map((x) => ({ ...x, controller: 'CPU' as const }));
  return createMatch(buildConfig(mode, c), seed);
};

describe('room types', () => {
  it('there are ten, each with a look, rules and a name of its own', () => {
    expect(ROOM_TYPES).toHaveLength(10);
    expect(new Set(ROOM_TYPES.map((r) => r.name)).size).toBe(10);
    for (const r of ROOM_TYPES) expect(r.rules.length).toBeGreaterThan(0);
    for (const r of ROOM_TYPES.slice(1)) expect(Object.keys(r.view.colors).length).toBeGreaterThan(0);
    expect(getRoomType('unknown').id).toBe('classic');
  });

  it('weapon rules: a forbidden weapon is swapped, bare hands always stay', () => {
    for (const r of ROOM_TYPES) {
      expect(weaponAllowed(r, 'FISTS')).toBe(true);
      for (const w of WEAPON_IDS) expect(weaponAllowed(r, roomWeapon(r, w))).toBe(true);
    }
    for (const [room, kinds] of [['fightclub', ['FISTS']], ['western', null], ['dojo', null]] as const) {
      const s = cpuMatch(room, 'tdm', 3);
      for (const f of s.fighters) {
        expect(weaponAllowed(getRoomType(room), f.weapon)).toBe(true);
        if (kinds) expect(kinds).toContain(f.weapon);
      }
    }
  });

  it('gear orders obey the room, and the panel hides what is not on offer', () => {
    const s = inRoom('fightclub');
    P1(s).weapon = 'FISTS';
    run(s, 3, (t) => input({ gear: t === 0 ? gearOfWeapon('PISTOL') : 0 }));
    expect(P1(s).weapon).toBe('FISTS');
    expect(GearPanel.rows(s)).toEqual(['method', 'hands']);
    expect(GearPanel.rows(inRoom('western'))).toEqual(['method', 'gun', 'hands']);
    expect(GearPanel.rows(inRoom('classic'))).toEqual(['method', 'melee', 'gun', 'hands']);
  });

  it('house rules change the physics: moon jumps, ice slides, neon runs, titans are big', () => {
    const jump = (room: RoomTypeId) => { const s = inRoom(room); let top = 0; run(s, 150, (t) => { top = Math.max(top, P1(s).pos.y); return input({ up: t < 2, jumpPressed: t === 0 }); }); return top; };
    expect(jump('moon')).toBeGreaterThan(jump('classic') * 1.8);
    const slide = (room: RoomTypeId) => { const s = inRoom(room); place(P1(s), -9, 0); run(s, 40, input({ right: true })); const x = P1(s).pos.x; run(s, 60); return P1(s).pos.x - x; };
    expect(slide('ice')).toBeGreaterThan(slide('classic') * 2);
    const pace = (room: RoomTypeId) => { const s = inRoom(room); place(P1(s), -9, 0); run(s, 40, input({ right: true })); return P1(s).vel.x; };
    expect(pace('neon')).toBeCloseTo(pace('classic') * 1.3, 1);
    const [big, normal] = [cpuMatch('titans', 'tdm', 1).fighters[0], cpuMatch('classic', 'tdm', 1).fighters[0]];
    expect(big.scale).toBeCloseTo(normal.scale * 1.35);
    expect(big.maxHp).toBeCloseTo(normal.maxHp * 1.6, -1);
  });

  it('inferno burns down to a quarter, never further', () => {
    const s = inRoom('inferno');
    run(s, 60);
    expect(P1(s).hp).toBeCloseTo(P1(s).maxHp - 2, 1);
    P1(s).hp = P1(s).maxHp * BURN_FLOOR + 0.5;
    run(s, 120);
    expect(P1(s).hp).toBeCloseTo(P1(s).maxHp * BURN_FLOOR);
  });

  it('choices and messages carry the type; unknown ones are refused', () => {
    const mode = getMode('duel')!;
    expect(defaultChoices(mode).room).toBe('classic');
    const c = normalizeChoices(mode, { ...defaultChoices(mode), room: 'moon' });
    expect(buildConfig(mode, c).rules.room).toBe('moon');
    expect(validateChoices(mode, { ...c, room: 'disco' as RoomTypeId }).length).toBeGreaterThan(0);
    const create = (room: string) => parseClientMsg(JSON.stringify({ t: 'room.create', mode: 'duel', settings: { room } }));
    expect(create('ice')).toMatchObject({ settings: { room: 'ice' } });
    expect(create('disco')).toBeNull();
  });

  it.each(ROOM_TYPE_IDS)('%s: computer matches stay sound, get fought out, and draw without errors', (room) => {
    let bad = 0;
    const gradient = { addColorStop: () => {} };
    const ctx: Record<string, unknown> = new Proxy({} as Record<string, unknown>, {
      get(target, prop: string) {
        if (prop in target) return target[prop];
        if (prop.startsWith('create')) return () => gradient;
        if (prop === 'measureText') return () => ({ width: 20 });
        return (...args: unknown[]) => { if (args.some((a) => typeof a === 'number' && !Number.isFinite(a))) bad++; };
      },
      set(target, prop: string, value) { target[prop] = value; return true; },
    });
    const canvas = { width: 0, height: 0, getContext: () => ctx, getBoundingClientRect: () => ({ width: 1366, height: 768 }) } as unknown as HTMLCanvasElement;
    Object.assign(globalThis, { window: { devicePixelRatio: 1 }, document: { createElement: () => canvas } });
    for (const mode of ['tdm', 'siege'] as const) {
      const s = cpuMatch(room, mode, 11);
      const r = new Renderer(canvas, getLevel(s.config.map));
      const fx = new Fx();
      const events: GameEvent[] = [];
      for (let i = 0; i < 60 * (mode === 'siege' ? 180 : 90) && s.phase !== 'ENDED'; i++) {
        // A siege starts slowly; long enough is when a few have fallen.
        if (i > 60 * 90 && events.filter((e) => e.type === 'KO').length > 2) break;
        stepMatch(s, s.config.players.map(() => EMPTY_INPUT), events);
        if (i % 40 === 0) r.render(s, 0.5, fx, { palette: PALETTES.standard, showHints: true, debug: false, showFps: false, fps: 60, stepMs: 0, now: i * 16, banners: [], toasts: [], smallWindow: false });
      }
      for (const f of s.fighters) {
        expect(Number.isFinite(f.pos.x + f.pos.y + f.hp)).toBe(true);
        expect(weaponAllowed(getRoomType(room), f.weapon)).toBe(true);
      }
      expect(events.filter((e) => e.type === 'KO').length).toBeGreaterThan(2);
    }
    expect(bad).toBe(0);
  });
});
