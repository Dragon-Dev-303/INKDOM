import { afterEach, describe, expect, it } from 'vitest';
import { getMove } from '@/game/combat/moves';
import { SHOP, toolIndex } from '@/game/config/tools';
import { getLevel } from '@/game/level/maps';
import { buildConfig, defaultChoices, normalizeChoices } from '@/game/modes/build';
import { getMode } from '@/game/modes/registry';
import { SnapshotDecoder, SnapshotEncoder } from '@/game/net/binary';
import { applySnapshot, encodeOwn, encodeState } from '@/game/net/codec';
import { parseClientMsg, type ServerMsg } from '@/game/net/protocol';
import { OnlineView } from '@/game/net/onlineView';
import { applyShotHit, shielded } from '@/game/sim/combat';
import { bossForPlayer, createMatch, stepMatch } from '@/game/sim/match';
import { buyTool } from '@/game/sim/tools';
import { EMPTY_INPUT, type GameEvent, type InputFrame, type MatchState } from '@/game/sim/types';
import { memoryMatchStore } from '../server/persistence';
import type { Conn } from '../server/Room';
import { RoomManager } from '../server/RoomManager';

const run = (s: MatchState, ticks: number, input: (i: number) => Partial<InputFrame> = () => ({})): GameEvent[] => {
  const events: GameEvent[] = [];
  for (let t = 0; t < ticks; t++) stepMatch(s, s.config.players.map((_, i) => ({ ...EMPTY_INPUT, ...input(i) })), events);
  return events;
};

describe('carried shield', () => {
  const duel = () => {
    const mode = getMode('duel')!;
    const c = defaultChoices(mode);
    const s = createMatch(buildConfig(mode, { ...c, slots: c.slots.map((x) => ({ ...x, controller: 'HUMAN' as const })) }), 5);
    while (s.phase !== 'PLAYING') run(s, 1);
    s.wallets[0].coins = 200;
    expect(buyTool(s, 0, toolIndex('shield'), [])).toBe(true);
    const [v, a] = [bossForPlayer(s, 0), bossForPlayer(s, 1)];
    v.pos = { ...a.pos, x: a.pos.x - 3 };
    v.facing = 1;
    v.invulnUntil = a.invulnUntil = 0;
    v.spawnProtected = a.spawnProtected = false;
    run(s, 2, (i) => (i === 0 ? { block: true } : {}));
    return { s, v, a };
  };
  const shot = getMove('pistol-shot') ?? getMove('pistol_shot');

  it('costs coins and takes bullets from the front without losing health', () => {
    const { s, v, a } = duel();
    expect(v.action).toBe('BLOCK');
    expect(shielded(s, v, a)).toBe(true);
    expect(s.wallets[0].shield).toBe(SHOP.shield);
    const hp = v.hp;
    const events: GameEvent[] = [];
    const bullet = shot ?? { ...getMove('jab')! };
    applyShotHit(s, a, v, bullet, -1, 1, events);
    expect(v.hp).toBe(hp);
    expect(s.wallets[0].shield).toBeLessThan(SHOP.shield);
    expect(events.some((e) => e.type === 'SHIELD')).toBe(true);
    // From behind it does not help.
    applyShotHit(s, a, v, bullet, 1, 1, events);
    expect(v.hp).toBeLessThan(hp);
  });

  it('breaks after enough damage', () => {
    const { s, v, a } = duel();
    const events: GameEvent[] = [];
    s.wallets[0].shield = 1;
    applyShotHit(s, a, v, shot ?? getMove('jab')!, -1, 1, events);
    expect(s.wallets[0].shield).toBe(0);
    expect(events.find((e) => e.type === 'SHIELD')).toMatchObject({ broken: true });
    expect(shielded(s, v, a)).toBe(false);
  });
});

describe('16 v 16', () => {
  const big = (id: 'tdm' | 'showdown' | 'siege' | 'ctf' | 'territory') => {
    const mode = getMode(id)!;
    const c = normalizeChoices(mode, { slotsPerTeam: 16 }, 0);
    return createMatch(buildConfig(mode, c), 9);
  };
  it.each(['tdm', 'showdown', 'siege', 'ctf', 'territory'] as const)('%s: 32 players, every one inside the map and in the snapshot', (id) => {
    const s = big(id);
    expect(s.config.players).toHaveLength(32);
    expect(s.fighters).toHaveLength(32);
    s.config.players[31].controller = 'HUMAN';
    run(s, 400);
    const enc = new SnapshotEncoder();
    enc.next(s.tick, encodeState(s), []);
    const got = new SnapshotDecoder().decode(enc.packet({ own: null }, encodeOwn(bossForPlayer(s, 31), 0)))!;
    const copy = createMatch(structuredClone(s.config), 9);
    applySnapshot(copy, got.s);
    expect(copy.config.players.map((p) => p.controller)).toEqual(s.config.players.map((p) => p.controller));
    if (s.rounds) expect(copy.rounds!.own).toEqual(s.rounds.own);
    const L = getLevel(s.config.map);
    s.fighters.forEach((f, i) => {
      expect(copy.fighters[i].pos.x).toBeCloseTo(f.pos.x, 2);
      expect(f.pos.x).toBeGreaterThan(L.camera.x0 - 5);
      expect(f.pos.x).toBeLessThan(L.camera.x1 + 5);
    });
  });
});

describe('running matches: join and watch', () => {
  const managers: RoomManager[] = [];
  afterEach(() => { for (const m of managers.splice(0)) m.shutdown(); });
  const manager = () => { const m = new RoomManager(memoryMatchStore()); managers.push(m); return m; };
  const person = (name: string) => {
    const msgs: ServerMsg[] = [];
    const packets: Uint8Array[] = [];
    const conn: Conn = { identity: { userId: name, name, guest: true, level: 1 }, send: (m) => { msgs.push(structuredClone(m)); }, raw: (b) => { packets.push(b); return true; } };
    return { conn, msgs, packets, start: () => msgs.filter((m) => m.t === 'start').at(-1) as Extract<ServerMsg, { t: 'start' }> };
  };
  const playing = (settings: Record<string, unknown>, mode: 'tdm' | 'showdown' | 'duo' | 'duel' = 'tdm') => {
    const m = manager();
    const [a, b] = [person('ann'), person('bob')];
    const room = m.create(a.conn, mode, settings, false, { open: true });
    if (typeof room === 'string') throw new Error(room);
    m.join(b.conn, room.code);
    for (const p of ['ann', 'bob']) room.update(p, { ready: true });
    room.hostStart('ann');
    expect(room.phase).toBe('PLAYING');
    room.runner!.stop(); // stepped by hand
    return { m, room, a, b };
  };
  const query = { mode: 'tdm' as const, slotsPerTeam: 2, limit: 20 };

  it('shows the score, the clock and the free places', () => {
    const { m } = playing({}, 'duo');
    const { playing: live, total } = m.list(query, 1);
    expect(total).toBe(0);
    expect(live[0]).toMatchObject({ players: 2, live: { open: 2, watching: 0, round: null } });
    expect(live[0].live!.score.map((s) => s.team)).toEqual(['ATTACKER', 'DEFENDER']);
    expect(live[0].live!.left).toBeGreaterThan(0);
  });

  it('a newcomer takes over a fighter of the CPU; the others learn the name', () => {
    const { m, room, a } = playing({}, 'duo');
    const c = person('cat');
    expect(m.join(c.conn, room.code)).toBe(room);
    const st = c.start();
    expect(st.names[st.you]).toBe('cat');
    expect(room.runner!.state.config.players[st.you].controller).toBe('HUMAN');
    expect(a.msgs.at(-2)).toMatchObject({ t: 'joined', slot: st.you, name: 'cat' });
    expect(room.runner!.state.fighters.filter((f) => f.isBoss)).toHaveLength(4);
    m.join(person('dan').conn, room.code);
    expect(m.join(person('eve').conn, room.code)).toBe('room_full');
  });

  it.each(['tdm', 'showdown'] as const)('%s without bots: a newcomer is one more fighter, the same on every screen', (mode) => {
    const { m, room, a } = playing({ slotsPerTeam: 3, noBots: true }, mode);
    const r = room.runner!;
    const early = new OnlineView(a.start());
    for (let i = 0; i < 1300; i++) r.tick();
    const [c, d] = [person('cat'), person('dan')];
    m.join(c.conn, room.code);
    m.join(d.conn, room.code);
    expect(r.state.fighters).toHaveLength(4);
    expect(c.start().names).toEqual(['ann', 'bob', 'cat']);
    expect(d.start().names).toEqual(['ann', 'bob', 'cat', 'dan']);
    const teams = r.state.config.players.map((p) => p.team);
    expect(teams.filter((t) => t === 'ATTACKER')).toHaveLength(2);
    if (mode === 'showdown' && r.state.rounds!.phase !== 'BUY') expect(bossForPlayer(r.state, 2).action).toBe('DEAD');
    for (const x of a.msgs) if (x.t === 'joined') early.joined(x.slot, x.player);
    const late = new OnlineView(d.start());
    for (const v of [early, late]) {
      expect(v.state.fighters.map((f) => [f.id, f.team, f.playerIndex])).toEqual(r.state.fighters.map((f) => [f.id, f.team, f.playerIndex]));
      expect(v.state.wallets).toHaveLength(4);
    }
    d.packets.length = 0;
    for (let i = 0; i < 60; i++) r.tick();
    const decoder = new SnapshotDecoder();
    expect(d.packets.every((p) => decoder.decode(p))).toBe(true);
    // Everybody plays on without trouble.
    for (let i = 0; i < 4000 && r.state.phase !== 'ENDED'; i++) r.tick();
    expect(bossForPlayer(r.state, 2)).toBeDefined();
  });

  it('a place somebody gave up is free again; a lost connection keeps its place', () => {
    const { m, room } = playing({ noBots: true }, 'duel');
    expect(m.join(person('cat').conn, room.code)).toBe('room_full');
    m.disconnect('bob');
    expect(m.join(person('cat').conn, room.code)).toBe('room_full');
    m.leave('bob');
    const c = person('cat');
    expect(m.join(c.conn, room.code)).toBe(room);
    expect(c.start().names).toEqual(['ann', 'cat']);
  });

  it('watching: gets the match without a fighter, then may take a place', () => {
    const { m, room } = playing({}, 'duo');
    const w = person('wes');
    expect(m.watch(w.conn, room.code)).toBe(true);
    expect(w.start().you).toBe(-1);
    for (let i = 0; i < 40; i++) room.runner!.tick();
    const decoder = new SnapshotDecoder();
    const view = new OnlineView(w.start());
    w.packets.forEach((p, i) => { const s = decoder.decode(p)!; expect(s).toBeTruthy(); view.receive({ t: 'snap', ...s }, i * 33); });
    view.advance(5000);
    view.drawn(5000, 0, () => {});
    expect(view.state.tick).toBeGreaterThan(20);
    expect(m.list(query, 1).playing[0].live!.watching).toBe(1);
    m.join(w.conn, room.code);
    expect(w.start().you).toBeGreaterThanOrEqual(0);
    expect(m.list(query, 1).playing[0].live!.watching).toBe(0);
  });

  it('private matches cannot be watched', () => {
    const { m, room } = playing({}, 'duo');
    (room as { open: boolean }).open = false;
    expect(m.watch(person('wes').conn, room.code)).toBe(false);
    expect(m.list(query, 1).playing).toHaveLength(0);
  });

  it('late players get a share of the XP and the scoreboard keeps everyone', () => {
    const { m, room, a } = playing({ noBots: true }, 'duo');
    const r = room.runner!;
    for (let i = 0; i < 6000; i++) r.tick();
    const c = person('cat');
    m.join(c.conn, room.code);
    for (let i = 0; i < 200; i++) r.tick();
    r.endNow();
    for (let i = 0; i < 1200 && room.phase === 'PLAYING'; i++) r.tick();
    const end = c.msgs.find((x) => x.t === 'end') as Extract<ServerMsg, { t: 'end' }>;
    expect(end.results.players).toHaveLength(3);
    expect(end.rewards[2]!.xp).toBeLessThan(end.rewards[0]!.xp || 1);
    expect(a.msgs.some((x) => x.t === 'end')).toBe(true);
  });

  it('accepts the new messages', () => {
    expect(parseClientMsg('{"t":"room.watch","code":"abc234"}')).toEqual({ t: 'room.watch', code: 'ABC234' });
    expect(parseClientMsg('{"t":"room.watch","code":"x"}')).toBeNull();
    expect(parseClientMsg('{"t":"room.update","seat":31}')).toEqual({ t: 'room.update', seat: 31 });
    expect(parseClientMsg('{"t":"room.update","seat":32}')).toBeNull();
  });
});
