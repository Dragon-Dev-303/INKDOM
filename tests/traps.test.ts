import { describe, expect, it } from 'vitest';
import { EMOTE_GAP_MS, EMOTES } from '@/game/config/emotes';
import { PREP, TRAPS, type TrapKind } from '@/game/config/traps';
import { toolIndex } from '@/game/config/tools';
import { getLevel } from '@/game/level/maps';
import { validateLevel } from '@/game/level/validate';
import { buildConfig, defaultChoices, defaultConfig, validateChoices } from '@/game/modes/build';
import { getMode } from '@/game/modes/registry';
import { SnapshotDecoder, SnapshotEncoder } from '@/game/net/binary';
import { applySnapshot, encodeState } from '@/game/net/codec';
import { parseClientMsg, type ServerMsg } from '@/game/net/protocol';
import { EmoteBoard } from '@/game/presentation/EmoteBoard';
import { breakSlab, openSlabs } from '@/game/sim/floors';
import { createMatch, stepMatch } from '@/game/sim/match';
import type { GameEvent, InputFrame, MatchState, Team } from '@/game/sim/types';
import type { Conn } from '../server/Room';
import { RoomManager } from '../server/RoomManager';
import { memoryMatchStore } from '../server/persistence';
import { input, place } from './helpers';

const L = getLevel('tower');
const kind = (id: TrapKind) => TRAPS.findIndex((t) => t.id === id);
const boss = (s: MatchState, team: Team) => s.fighters.find((f) => f.isBoss && f.team === team)!;

/** Attacker = player 0, defender = player 1; bots out of the way. */
function siege(prep = 0): MatchState {
  const c = defaultConfig('siege', { map: 'tower' });
  c.players.forEach((p) => { p.controller = 'HUMAN'; });
  c.rules.prepSeconds = prep;
  const s = createMatch(c, 5);
  s.phase = 'PLAYING';
  for (const f of s.fighters) if (!f.isBoss) { f.action = 'DEAD'; f.respawnAt = Number.MAX_SAFE_INTEGER; }
  return s;
}
function step(s: MatchState, a: InputFrame = input(), d: InputFrame = input(), n = 1): GameEvent[] {
  const e: GameEvent[] = [];
  for (let i = 0; i < n; i++) stepMatch(s, [a, d], e);
  return e;
}
const put = (s: MatchState, id: TrapKind, x: number, y = 0) => {
  const d = TRAPS[kind(id)];
  s.traps.push({ kind: kind(id), owner: 1, x, y, hp: d.hp, seen: false, uses: d.uses, readyAt: 0 });
  return s.traps[s.traps.length - 1];
};

describe('trap time', () => {
  it('lasts 20 seconds in every siege; clock and attackers wait', () => {
    expect(PREP.seconds).toBe(20);
    const c = defaultConfig('siege');
    expect(c.rules.prepSeconds).toBe(20);
    expect(defaultConfig('ctf').rules.prepSeconds).toBeUndefined();
    const s = siege(20);
    const a = boss(s, 'ATTACKER');
    const at = a.pos.x;
    const clock = s.timeLeftTicks;
    const e = step(s, input({ right: true }), input(), 1199);
    expect([a.pos.x, s.timeLeftTicks, s.prep.left]).toEqual([at, clock, 1]);
    expect(e.some((x) => x.type === 'TRAP' && x.action === 'START')).toBe(false);
    expect(step(s, input({ right: true })).some((x) => x.type === 'TRAP' && x.action === 'START')).toBe(true);
    step(s, input({ right: true }), input(), 30);
    expect(a.pos.x).toBeGreaterThan(at + 0.5);
    expect(s.timeLeftTicks).toBeLessThan(clock);
  });

  it('a defender chooses, sets and takes back traps until the points are gone', () => {
    const s = siege(20);
    const d = boss(s, 'DEFENDER');
    place(d, 9, 0);
    step(s);
    const start = s.prep.points[1];
    expect(start).toBe(PREP.points[0]);
    step(s, input(), input({ useToolPressed: true }));
    expect(s.traps).toHaveLength(1);
    expect(s.prep.points[1]).toBe(start - 1);
    step(s, input(), input({ useToolPressed: true })); // same place: takes it back
    expect([s.traps.length, s.prep.points[1]]).toEqual([0, start]);
    step(s, input(), input({ nextToolPressed: true }));
    expect(s.prep.pick[1]).toBe(1);
    s.prep.points[1] = 0;
    expect(step(s, input(), input({ useToolPressed: true })).some((e) => e.type === 'TRAP' && e.action === 'DENIED')).toBe(true);
    // An attacker sets nothing.
    step(s, input({ useToolPressed: true }));
    expect(s.traps).toHaveLength(0);
  });

  it('the drone flies with the movement keys and finds hidden traps; a punch brings it down', () => {
    const s = siege(20);
    const t = put(s, 'banana', 12);
    s.drones[0] = { x: 6, y: 1.6, up: true };
    expect(t.seen).toBe(false);
    const e = step(s, input({ right: true }), input(), 40);
    expect(s.drones[0].x).toBeGreaterThan(10);
    expect(t.seen).toBe(true);
    expect(e.filter((x) => x.type === 'TRAP' && x.action === 'SPOTTED')).toHaveLength(1);
    const d = boss(s, 'DEFENDER');
    place(d, s.drones[0].x - 0.7, 0, 1);
    s.drones[0].y = 1.35;
    step(s, input(), input({ punchPressed: true }));
    step(s, input(), input(), 20);
    expect(s.drones[0].up).toBe(false);
  });
});

describe('traps', () => {
  const walkInto = (id: TrapKind, ticks = 60) => {
    const s = siege();
    s.doors.forEach((x) => { x.state = 'BROKEN'; });
    const a = boss(s, 'ATTACKER');
    place(boss(s, 'DEFENDER'), 6, 12);
    place(a, 8, 0);
    const t = put(s, id, 10);
    const e = step(s, input({ right: true }), input(), ticks);
    return { s, a, t, e };
  };

  it('a banana peel trips one attacker and is gone', () => {
    const { s, a, e } = walkInto('banana', 25);
    expect(e.some((x) => x.type === 'HIT' && x.attack === 'trap_banana')).toBe(true);
    expect(a.action).toBe('KNOCKDOWN');
    expect(s.traps).toHaveLength(0);
  });

  it('a spring throws back, an electric door shocks and recharges', () => {
    const spring = walkInto('spring', 45);
    expect(spring.e.some((x) => x.type === 'HIT' && x.attack === 'trap_spring')).toBe(true);
    expect(spring.a.pos.x).toBeLessThan(9.8);
    expect(spring.t.uses).toBe(2);
    const shock = walkInto('shock', 45);
    expect(shock.e.some((x) => x.type === 'HIT' && x.attack === 'trap_shock')).toBe(true);
    expect(shock.t.readyAt).toBeGreaterThan(shock.s.tick);
    expect(shock.s.traps).toHaveLength(1);
  });

  it('a barricade stops attackers until it is smashed; defenders walk through', () => {
    const { s, a, t } = walkInto('barricade', 90);
    expect(a.pos.x).toBeLessThan(t.x);
    const d = boss(s, 'DEFENDER');
    place(d, 12, 0, -1);
    a.pos.x = a.prevPos.x = 2;
    step(s, input(), input({ left: true }), 60);
    expect(d.pos.x).toBeLessThan(t.x - 0.5);
    place(d, 6, 12);
    place(a, t.x - 0.9, 0, 1);
    for (let i = 0; i < 1500 && s.traps.length; i++) step(s, input({ heavyPressed: i % 45 === 0, punchPressed: i % 45 === 22, right: i % 3 === 0 }));
    expect(s.traps).toHaveLength(0);
  });

  it('the automatic gun shoots attackers only', () => {
    const { s, a, e } = walkInto('turret', 90);
    expect(e.some((x) => x.type === 'TRAP' && x.action === 'SHOT')).toBe(true);
    expect(a.hp).toBeLessThan(a.maxHp);
    const d = boss(s, 'DEFENDER');
    expect(d.hp).toBe(d.maxHp);
  });

  it('defenders never set off their own traps', () => {
    const s = siege();
    place(boss(s, 'ATTACKER'), -6, 0);
    const d = boss(s, 'DEFENDER');
    place(d, 8, 0);
    for (const id of ['banana', 'spring', 'shock'] as const) put(s, id, 9 + kind(id));
    step(s, input(), input({ right: true }), 80);
    expect([d.hp, s.traps.length]).toEqual([d.maxHp, 3]);
  });
});

describe('breaking floors', () => {
  const slab = L.slabs![0];
  const mid = (slab.rect.x0 + slab.rect.x1) / 2;
  const y = slab.rect.y1;

  it('whoever stands on it falls to the floor below, and a player climbs back up through the hole', () => {
    const s = siege();
    const d = boss(s, 'DEFENDER');
    const a = boss(s, 'ATTACKER');
    place(a, -6, 0);
    place(d, mid, y);
    step(s, input(), input(), 5);
    expect(d.pos.y).toBeCloseTo(y);
    breakSlab(s, L, 0, a.id, []);
    expect(openSlabs(s, L)).toEqual([0]);
    step(s, input(), input(), 60);
    expect(d.pos.y).toBeCloseTo(y - 4, 1);
    place(d, mid, y - 4);
    step(s, input(), input({ up: true }), 110);
    expect([d.floor, Math.round(d.pos.y)]).toEqual([slab.floor, y]);
  });

  it('the floor bomb opens the ceiling for attackers', () => {
    const s = siege();
    s.doors[0].state = 'BROKEN';
    const a = boss(s, 'ATTACKER');
    place(boss(s, 'DEFENDER'), 6, 12);
    place(a, mid, y - 4);
    s.wallets[0].bag[toolIndex('breach')] = 1;
    s.wallets[0].pick = toolIndex('breach');
    const e = step(s, input({ useToolPressed: true }));
    expect(e.some((x) => x.type === 'BREAK' && x.part === 'slab')).toBe(true);
    expect(openSlabs(s, L)).toContain(0);
  });

  it('furniture on it lands on the people below', () => {
    // Find a building where something stands on a weak piece.
    for (const id of ['tower', 'office', 'hotel', 'skyscraper'] as const) {
      const lv = getLevel(id);
      const i = lv.slabs!.findIndex((q) => lv.decor!.some((d) => Math.abs(d.y - q.rect.y1) < 0.1 && d.x > q.rect.x0 + 0.5 && d.x < q.rect.x1 - 0.5 && ['sofa', 'piano', 'dining', 'desk', 'bed', 'armchair', 'chair', 'plant'].includes(d.kind)));
      if (i < 0) continue;
      const c = defaultConfig('siege', { map: id });
      c.rules.prepSeconds = 0;
      c.players.forEach((p) => { p.controller = 'HUMAN'; });
      const s = createMatch(c, 1);
      s.phase = 'PLAYING';
      const r = lv.slabs![i].rect;
      const a = boss(s, 'ATTACKER');
      const d = boss(s, 'DEFENDER');
      const thing = lv.decor!.find((q) => Math.abs(q.y - r.y1) < 0.1 && q.x > r.x0 + 0.5 && q.x < r.x1 - 0.5)!;
      place(a, thing.x, r.y1 - 4);
      place(d, r.x0 - 0.8, r.y1);
      s.wallets[1].bag[toolIndex('breach')] = 1;
      s.wallets[1].pick = toolIndex('breach');
      const e = step(s, input(), input({ useToolPressed: true }), 60);
      expect(e.some((x) => x.type === 'EXPLODE')).toBe(true);
      expect(e.some((x) => x.type === 'HIT' && x.attack === 'object_throw' && x.victim === a.id), id).toBe(true);
      return;
    }
    throw new Error('no furniture on any weak floor');
  });
});

describe('Sky Flag: players only', () => {
  const mode = getMode('flagrun')!;
  const sky = getLevel('skyflag');

  it('has no bots and no computer players; both sides need somebody', () => {
    const c = defaultChoices(mode);
    const config = buildConfig(mode, c);
    expect(config.players.map((p) => [p.controller, p.bots])).toEqual([['HUMAN', 0], ['HUMAN', 0]]);
    expect(validateChoices(mode, c)).toEqual([]);
    expect(validateChoices(mode, { ...c, slots: c.slots.map((s, i) => ({ ...s, controller: i ? 'CPU' as const : 'HUMAN' as const })) })).not.toEqual([]);
    expect(validateLevel(sky)).toEqual([]);
    const s = createMatch(config, 3);
    expect(s.fighters).toHaveLength(2);
    expect(s.doors).toHaveLength(0);
  });

  const game = () => { const s = createMatch(buildConfig(mode, defaultChoices(mode)), 3); s.phase = 'PLAYING'; return s; };

  it('one jumps up through platforms, drops through them, and climbs the tower', () => {
    const s = game();
    const f = s.fighters[0];
    const low = sky.platforms!.find((p) => p.y1 === 1.4)!;
    place(f, low.x0 + 1, 0);
    step(s, input({ jumpPressed: true, up: true }));
    step(s, input(), input(), 60);
    expect(f.pos.y).toBeCloseTo(1.4);
    step(s, input({ down: true, up: true, jumpPressed: true }));
    step(s, input({ down: true }), input(), 40);
    expect(f.pos.y).toBeCloseTo(0);
    place(f, 0, 0);
    step(s, input({ up: true }), input(), 150);
    expect(f.pos.y).toBeGreaterThan(5);
    // Every platform can be reached from the ladder or by a jump from another one.
    expect(sky.ladders[0].y1).toBeGreaterThan(Math.max(...sky.platforms!.map((p) => p.y1)));
  });

  it('taking the enemy flag home scores', () => {
    const s = game();
    const f = s.fighters[0];
    place(s.fighters[1], 0, 0);
    place(f, 16, 1.2);
    step(s, input(), input(), 3);
    expect(s.ctf.find((x) => x.team === 'DEFENDER')!.carrier).toBe(f.id);
    place(f, -16, 1.2);
    const e = step(s, input(), input(), 3);
    expect(e.some((x) => x.type === 'FLAG' && x.action === 'CAPTURED')).toBe(true);
    expect(s.score.ATTACKER).toBe(1);
  });
});

describe('online', () => {
  it('traps, drones, holes and points arrive as they are', () => {
    const s = siege(20);
    put(s, 'banana', 9.3);
    put(s, 'turret', 14, 4).hp = 33;
    s.prep.points[1] = 3;
    s.drones[0] = { x: 7.5, y: 9, up: true };
    breakSlab(s, L, 1, 0, []);
    step(s);
    const enc = new SnapshotEncoder();
    enc.next(s.tick, encodeState(s), []);
    const got = new SnapshotDecoder().decode(enc.packet({ own: null }, { seq: 0, v: [], log: [] } as never))!;
    const c = createMatch(s.config, s.seed);
    applySnapshot(c, got.s);
    expect(c.traps.map((t) => [t.kind, Math.round(t.x * 10), t.y, t.hp, t.seen])).toEqual(s.traps.map((t) => [t.kind, Math.round(t.x * 10), t.y, t.hp, t.seen]));
    expect([c.prep.left, c.prep.points[1], c.drones[0].up]).toEqual([s.prep.left, 3, true]);
    expect(Math.abs(c.drones[0].x - s.drones[0].x)).toBeLessThan(0.06);
    expect(openSlabs(c, L)).toEqual([1]);
  });

  const conn = (id: string) => { const got: ServerMsg[] = []; return { got, identity: { userId: id, name: id, guest: true }, send: (m: ServerMsg) => { got.push(m); } } as unknown as Conn & { got: ServerMsg[] }; };

  it('a 4 v 4 Sky Flag room starts with three players and without computer players', () => {
    const m = new RoomManager(memoryMatchStore());
    const [a, b, c] = ['a', 'b', 'c'].map(conn);
    const room = m.create(a, 'flagrun', { slotsPerTeam: 4 }, false, { open: true });
    if (typeof room === 'string') throw new Error(room);
    m.join(b, room.code);
    m.join(c, room.code);
    // Make sure both sides have somebody.
    room.update('a', { seat: 0 });
    room.update('b', { seat: 5 });
    room.update('c', { seat: 2 });
    for (const id of ['a', 'b', 'c']) room.update(id, { ready: true });
    expect(room.hostStart('a')).toBeNull();
    const starts = [a, c, b].map((x) => x.got.find((g) => g.t === 'start') as Extract<ServerMsg, { t: 'start' }>);
    expect(starts.map((x) => [x.you, x.names[x.you], x.config.players[x.you].team])).toEqual([[0, 'a', 'ATTACKER'], [1, 'c', 'ATTACKER'], [2, 'b', 'DEFENDER']]);
    expect(starts[0].config.players).toHaveLength(3);
    room.emote('b', 2);
    room.emote('b', 3); // too soon
    expect(a.got.filter((g) => g.t === 'emote')).toEqual([{ t: 'emote', seat: 5, slot: 2, e: 2 }]);
    room.close('test');
  });

  it('emotions: only known ones, not too fast', () => {
    expect(parseClientMsg(JSON.stringify({ t: 'emote', e: 0 }))).toEqual({ t: 'emote', e: 0 });
    for (const e of [-1, EMOTES.length, 1.5, 'x']) expect(parseClientMsg(JSON.stringify({ t: 'emote', e }))).toBeNull();
    const b = new EmoteBoard();
    expect(b.show(0, 'laugh', 1000)).toBe(true);
    expect(b.show(0, 'cry', 1000 + EMOTE_GAP_MS - 1)).toBe(false);
    expect(b.current(0, 1200)).toEqual({ id: 'laugh', since: 200 });
    expect(b.current(0, 9000)).toBeNull();
  });
});
