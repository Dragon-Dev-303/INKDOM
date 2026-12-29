import { describe, expect, it } from 'vitest';
import { getClip } from '@/game/anim/library';
import { DEFAULT_BINDINGS } from '@/game/config/controls';
import { formatInputs, listMoveDocs } from '@/game/combat/movelist';
import { getMove, moveTotal } from '@/game/combat/moves';
import { STUNT_MOVES } from '@/game/combat/stuntMoves';
import { buildConfig, defaultChoices, normalizeChoices, validateChoices } from '@/game/modes/build';
import { MODES, getMode } from '@/game/modes/registry';
import { parseClientMsg } from '@/game/net/protocol';
import { createMatch, stepMatch } from '@/game/sim/match';
import { EMPTY_INPUT, type Fighter, type InputFrame, type MatchState } from '@/game/sim/types';
import { Room, type Conn } from '../server/Room';

type Keys = Partial<InputFrame>;
const P: Keys = { punchPressed: true };
const K: Keys = { kickPressed: true };
const H: Keys = { heavyPressed: true };
const W: Keys = { weaponPressed: true };

function duel(gap: number, room?: 'moon'): { s: MatchState; a: Fighter; b: Fighter; run: (n: number, keys?: (t: number) => Keys) => void } {
  const duelMode = getMode('duel')!;
  const c = normalizeChoices(duelMode, { ...defaultChoices(duelMode), map: 'rooftops' as never, slots: [{ controller: 'HUMAN', weapon: 'FISTS' }, { controller: 'HUMAN', weapon: 'FISTS' }], ...(room ? { room } : {}) });
  const s = createMatch(buildConfig(duelMode, c), 3);
  s.phase = 'PLAYING';
  const [a, b] = s.fighters;
  const x = (a.pos.x + b.pos.x) / 2;
  // Settle on the ground where the first fighter stands, clear of walls.
  const base = Math.abs(a.pos.x - x) > 4 ? a.pos.x : x;
  const dir = Math.sign(x - base) || 1;
  Object.assign(b, { pos: { x: base + dir * gap, y: a.pos.y }, prevPos: { x: base + dir * gap, y: a.pos.y }, facing: -dir, floor: a.floor });
  a.facing = dir as 1 | -1;
  for (const f of [a, b]) { f.invulnUntil = 0; f.spawnProtected = false; f.hp = f.maxHp = 500; }
  let t = 0;
  const run = (n: number, keys?: (t: number) => Keys) => { for (let i = 0; i < n; i++, t++) stepMatch(s, [{ ...EMPTY_INPUT, ...keys?.(t) }, EMPTY_INPUT], []); };
  run(5);
  t = 0;
  return { s, a, b, run };
}
const forward = (a: Fighter): Keys => (a.facing > 0 ? { right: true } : { left: true });

describe('keys pressed together', () => {
  it.each([
    ['two keys at once', (t: number) => (t === 0 ? { ...P, ...K } : {}), 'flip_over'],
    ['two keys, 2 ticks apart', (t: number) => (t === 0 ? K : t === 2 ? P : {}), 'flip_over'],
    ['three keys at once', (t: number) => (t === 0 ? { ...P, ...K, ...H } : {}), 'meteor'],
    ['three keys one after the other', (t: number) => (t === 0 ? P : t === 2 ? K : t === 5 ? H : {}), 'meteor'],
    ['another three', (t: number) => (t === 0 ? { ...P, ...K } : t === 3 ? W : {}), 'flip_throw'],
    ['kick, heavy and weapon', (t: number) => (t === 0 ? { ...K, ...H, ...W } : {}), 'helicopter'],
    ['down and two keys', (t: number) => ({ down: true, ...(t === 1 ? { ...P, ...K } : {}) }), 'slide_through'],
  ] as const)('%s', (_name, keys, move) => {
    const d = duel(1.5);
    d.run(7, keys);
    expect(d.a.moveId).toBe(move);
  });

  it('forward and two keys is another move than the two keys alone', () => {
    const d = duel(2.5);
    d.run(2, (t) => ({ ...forward(d.a), ...(t === 1 ? { ...K, ...W } : {}) }));
    expect(d.a.moveId).toBe('leapfrog');
  });

  it('keys pressed one by one are still a combo', () => {
    const d = duel(0.9);
    const seen = new Set<string>();
    d.run(40, (t) => { if (d.a.moveId) seen.add(d.a.moveId); return t === 0 ? P : t === 9 ? K : {}; });
    expect([...seen]).toEqual(['jab', 'roundhouse']);
  });
});

describe('acrobatics', () => {
  it.each([['close', 0.8, undefined], ['further away', 2.6, undefined], ['in low gravity', 1.8, 'moon' as const]])('flips over an enemy %s and faces their back', (_n, gap, room) => {
    const d = duel(gap, room);
    const side = Math.sign(d.b.pos.x - d.a.pos.x);
    let top = 0;
    const y0 = d.a.pos.y;
    d.run(60, (t) => { top = Math.max(top, d.a.pos.y - y0); return t === 0 ? { ...P, ...K } : {}; });
    expect(Math.sign(d.a.pos.x - d.b.pos.x)).toBe(side);
    expect(Math.abs(d.a.pos.x - d.b.pos.x)).toBeLessThan(1.3);
    expect(d.a.facing).toBe(-side);
    expect(d.a.grounded).toBe(true);
    expect(d.a.action).toBe('NONE');
    expect(top).toBeGreaterThan(1);
    expect(d.b.hp).toBe(500);
  });

  it('goes on into a combo on landing', () => {
    const d = duel(1.2);
    d.run(75, (t) => (t === 0 ? { ...P, ...K } : t === 40 ? P : {}));
    expect(d.b.hp).toBeLessThan(500);
  });

  it('every attacking stunt hits a standing enemy in reach', () => {
    for (const m of STUNT_MOVES) {
      if (!m.hit.damage || m.trigger?.air === 'air') continue;
      const d = duel(0.85);
      const name = { P: 'punchPressed', K: 'kickPressed', H: 'heavyPressed', W: 'weaponPressed', S: 'specialPressed' } as const;
      const keys = Object.fromEntries([m.trigger!.button, ...m.trigger!.chord!].map((b) => [name[b], true]));
      const dir = m.trigger!.dir === 'F' ? forward(d.a) : m.trigger!.dir === 'D' ? { down: true } : {};
      d.run(80, (t) => (t < 2 ? { ...dir, ...(t === 1 ? keys : {}) } : {}));
      expect(d.b.hp, m.id).toBeLessThan(500);
    }
  });

  it('bounces off a head and may act again', () => {
    const d = duel(0.1);
    d.a.pos.y += 2.4;
    d.a.mode = 'AIR';
    d.a.grounded = false;
    d.a.vel.y = 0;
    let up = 0;
    d.run(40, (t) => { up = Math.max(up, d.a.vel.y); return t === 0 ? { ...P, ...K } : {}; });
    expect(d.b.hp).toBeLessThan(500);
    expect(up).toBeGreaterThan(8);
  });

  it('has an animation for each, long enough for the flight, and shows its keys', () => {
    const docs = listMoveDocs();
    for (const m of STUNT_MOVES) {
      expect(getClip(m.clip), m.id).not.toBeNull();
      if (m.stunt) expect(m.stunt.at + m.stunt.ticks, m.id).toBeLessThanOrEqual(moveTotal(m));
      expect(m.stunt?.at ?? 9, m.id).toBeGreaterThan(4);
    }
    const inputs = (id: string) => formatInputs(docs.find((x) => x.id === id)!.inputs, DEFAULT_BINDINGS.solo);
    expect(inputs('flip_over')).toBe('J + K');
    expect(inputs('meteor')).toBe('J + K + U');
    expect(inputs('leapfrog')).toBe('Fwd + K + I');
    expect(getMove('flip_over')!.hit.damage).toBe(0);
  });
});

describe('rooms without bots', () => {
  const conn = (id: string): Conn & { last?: string } => {
    const c: Conn & { last?: string } = { identity: { userId: id, name: id, guest: true } as Conn['identity'], send: (m) => { if (m.t === 'start') c.last = JSON.stringify(m.config); } };
    return c;
  };
  const store = { save: async () => {} } as never;

  it('is part of the settings a host may send', () => {
    expect(parseClientMsg(JSON.stringify({ t: 'room.settings', settings: { noBots: true } }))).toMatchObject({ settings: { noBots: true } });
    expect(parseClientMsg(JSON.stringify({ t: 'room.settings', settings: { noBots: 1 } }))).toBeNull();
  });

  it.each(MODES.filter((m) => m.online).map((m) => [m.id, m] as const))('%s: only the players are in the match', (_id, mode) => {
    const room = new Room('ABC234', conn('a').identity, false, store, {}, mode, { noBots: true });
    const [a, b] = [conn('a'), conn('b')];
    room.join(a);
    room.join(b);
    room.update('a', { ready: true });
    room.update('b', { ready: true });
    if (room.phase === 'LOBBY') expect(room.hostStart('a')).toBeNull();
    expect(room.phase).toBe('PLAYING');
    const state = room.runner!.state;
    expect(state.fighters).toHaveLength(2);
    expect(state.fighters.every((f) => f.isBoss)).toBe(true);
    expect(state.config.players.map((p) => p.controller)).toEqual(['HUMAN', 'HUMAN']);
    expect(a.last).toBeDefined();
    room.close('test');
  });

  it('needs players on two sides, and the host can bring the bots back', () => {
    const mode = getMode('tdm')!;
    const room = new Room('ABC235', conn('a').identity, false, store, {}, mode, { noBots: true });
    room.join(conn('a'), 0);
    room.join(conn('b'), 1);
    room.update('a', { ready: true });
    room.update('b', { ready: true });
    room.hostStart('a');
    expect(room.phase).toBe('LOBBY');
    expect(room.changeSettings('a', { noBots: false })).toBeNull();
    expect(room.settings.noBots).toBe(false);
    const c = normalizeChoices(mode, { ...defaultChoices(mode), noBots: true }, 99);
    expect(validateChoices(mode, c, { online: true })).toHaveLength(1);
  });
});
