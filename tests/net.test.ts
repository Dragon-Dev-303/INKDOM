import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { supabaseAuthenticator, tokenIsIdentity } from '../server/auth';
import { startGameServer, type GameServer } from '../server/gameServer';
import { MatchRunner } from '../server/MatchRunner';
import { memoryMatchStore } from '../server/persistence';
import type { Conn } from '../server/Room';
import { RoomManager } from '../server/RoomManager';
import { decodeInputPacket, encodeInputPacket, SnapshotDecoder, SnapshotEncoder, type Receiver } from '@/game/net/binary';
import { encodeInput, encodeOwn, encodeState } from '@/game/net/codec';
import { gameServerUrl, isLanHost } from '@/game/net/OnlineClient';
import { OnlineView } from '@/game/net/onlineView';
import { parseClientMsg, type ServerMsg } from '@/game/net/protocol';
import { defaultConfig, drawFighters } from '@/game/modes/build';
import { bossForPlayer, createMatch, stepMatch } from '@/game/sim/match';
import { EMPTY_INPUT, type GameEvent, type InputFrame, type MatchConfig } from '@/game/sim/types';

/** Repeatable randomness for delays. */
function rng(seed: number) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}
const cpuConfig = (mode: string, slotsPerTeam?: number): MatchConfig => {
  const c = drawFighters(defaultConfig(mode, slotsPerTeam ? { slotsPerTeam } : {}), rng(3));
  return { ...c, players: c.players.map((p) => ({ ...p, controller: 'CPU' as const })) };
};

describe('binary packets', () => {
  it('inputs round-trip and broken packets are refused', () => {
    for (const [seq, bits] of [[0, 0], [127, 1], [70000, 32767], [3_000_000_000, 65535], [9, 2 ** 41 + 5]]) expect(decodeInputPacket(encodeInputPacket(seq, bits))).toEqual({ seq, bits });
    expect(encodeInputPacket(100, 2)).toHaveLength(3);
    for (const bad of [[], [1, 2, 3], [3, 255], [3, 1, 128, 128, 128, 128, 128, 128, 128, 1], [3, 255, 255, 255, 255, 255, 255, 255, 255, 1]]) expect(decodeInputPacket(new Uint8Array(bad))).toBeNull();
  });

  it('snapshots survive the round trip in every mode, also after skipped packets', () => {
    for (const mode of ['siege', 'ctf', 'territory', 'ffa', 'tdm']) {
      const state = createMatch(cpuConfig(mode), 11);
      const enc = new SnapshotEncoder();
      const steady = { rx: { own: null } as Receiver, dec: new SnapshotDecoder() };
      const patchy = { rx: { own: null } as Receiver, dec: new SnapshotDecoder() };
      let events: GameEvent[] = [];
      for (let t = 1; t <= 1500; t++) {
        stepMatch(state, [], events);
        if (t % 2) continue;
        const s = encodeState(state);
        const own = encodeOwn(bossForPlayer(state, 1), t);
        enc.next(state.tick, s, events);
        const got = steady.dec.decode(enc.packet(steady.rx, own))!;
        expect(got.tick).toBe(state.tick);
        expect(got.ev.map((e) => e.type)).toEqual(events.map((e) => e.type));
        const check = (a: number[], b: number[], digits: number) => a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThan(digits));
        s.f.forEach((r, i) => check(r, got.s.f[i], 0.06));
        check(s.m, got.s.m, 0.002);
        check(own.v, got.own.v, 0.006);
        expect(got.own.log).toEqual(own.log);
        for (const k of ['fl', 'zn', 'dr', 'sh', 'rs', 'ad', 'pt'] as const) expect(got.s.o![k]?.length ?? 0).toBe(s.o![k]?.length ?? 0);
        // A connection that was backed up for a while gets a packet that stands alone.
        if (t % 300 < 40) patchy.rx.own = null;
        else expect(patchy.dec.decode(enc.packet(patchy.rx, own))?.s).toEqual(got.s);
        events = [];
      }
    }
  });

  it('a 4 v 4 siege needs a small fraction of the old JSON traffic', () => {
    const state = createMatch(cpuConfig('siege', 4), 5);
    const enc = new SnapshotEncoder();
    const rx: Receiver = { own: null };
    let bytes = 0; let json = 0; let n = 0; let ev: GameEvent[] = [];
    for (let t = 1; t <= 3600; t++) {
      stepMatch(state, [], ev);
      if (t % 2) continue;
      const s = encodeState(state);
      enc.next(state.tick, s, ev);
      const b = enc.packet(rx, encodeOwn(bossForPlayer(state, 0), t)).length;
      if (n++) { bytes += b; json += JSON.stringify({ t: 'snap', tick: state.tick, s, ev }).length; }
      ev = [];
    }
    console.log(`4 v 4 siege: ${Math.round(bytes / n)} bytes per snapshot (JSON ${Math.round(json / n)})`);
    expect(bytes).toBeLessThan(json * 0.25);
  });

  it('junk never crashes the decoder', () => {
    const r = rng(9);
    for (let i = 0; i < 2000; i++) expect(() => new SnapshotDecoder().decode(new Uint8Array(Array.from({ length: Math.floor(r() * 60) }, (_, k) => (k ? Math.floor(r() * 256) : 2))))).not.toThrow();
  });
});

/** A player on a slow, uneven line against the real match runner, in simulated time. */
function playRemote(opts: { oneWay: number; jitter: number; ms: number; keys: (t: number) => Partial<InputFrame>; mode?: string }) {
  const TICK = 1000 / 60;
  const config = defaultConfig(opts.mode ?? 'duel');
  config.players[0].controller = 'HUMAN';
  const rand = rng(21);
  const toClient: { at: number; b: Uint8Array }[] = [];
  const toServer: { at: number; b: Uint8Array }[] = [];
  let now = 0;
  // In order, like a WebSocket: a late packet holds up the ones behind it.
  const post = (line: { at: number; b: Uint8Array }[], b: Uint8Array) => line.push({ at: Math.max(line.at(-1)?.at ?? 0, now + opts.oneWay + rand() * opts.jitter), b });
  const rx: Receiver = { own: null };
  const runner: MatchRunner = new MatchRunner(config, 77, (enc: SnapshotEncoder) => { post(toClient, enc.packet(rx, runner.own(0))); }, () => {});
  const view = new OnlineView({ t: 'start', seed: 77, config: structuredClone(config), you: 0, names: [], timeLeftTicks: runner.state.timeLeftTicks });
  const dec = new SnapshotDecoder();
  const log = { corrections: [] as number[], reaction: Infinity, backwards: 0, frames: 0, delay: 0, serverJumps: 0, events: [] as GameEvent[], stalls: 0 };
  let lastDrawn: number | null = null;
  let otherX: number | null = null;
  let keyAt = -1;
  let xAtKey = 0;
  for (let i = 0; now < opts.ms; i++) {
    now = i * TICK;
    while (toServer.length && toServer[0].at <= now) { const p = decodeInputPacket(toServer.shift()!.b)!; runner.pushInput(0, p.bits, p.seq); }
    runner.tick();
    while (toClient.length && toClient[0].at <= now) {
      const m = dec.decode(toClient.shift()!.b)!;
      log.serverJumps += m.ev.filter((e) => e.type === 'JUMP' && e.fighter === view.meId).length;
      const before = { ...view.me.pos };
      view.receive({ t: 'snap', ...m }, now);
      if (now > 5000) log.corrections.push(Math.hypot(view.me.pos.x - before.x, view.me.pos.y - before.y));
    }
    const keys = { ...EMPTY_INPUT, ...opts.keys(now) };
    if (keyAt < 0 && (keys.left || keys.right)) { keyAt = now; xAtKey = view.me.pos.x; }
    const { seq, events } = view.input(keys);
    log.events.push(...events);
    post(toServer, encodeInputPacket(seq, encodeInput(keys)));
    if (keyAt >= 0 && log.reaction === Infinity && Math.abs(view.me.pos.x - xAtKey) > 0.005) log.reaction = now - keyAt + TICK;
    log.events.push(...view.advance(now));
    view.drawn(now, 0.5, () => { const x = view.me.pos.x; if (lastDrawn !== null && Math.abs(x - lastDrawn) > 0.45) log.backwards++; lastDrawn = x; });
    const o = view.state.fighters.find((f) => f.id !== view.meId)!;
    const a = view.alpha(now);
    const x = o.prevPos.x + (o.pos.x - o.prevPos.x) * a;
    if (now > 5000 && otherX !== null && a === 1 && o.pos.x !== o.prevPos.x) log.stalls++;
    otherX = x;
    log.frames++;
  }
  log.delay = view.delayMs;
  return { ...log, view, runner };
}

describe('playing over a slow connection', () => {
  const walk = (t: number): Partial<InputFrame> => ({ right: t > 4000 && t % 3000 < 1400, left: t > 4000 && t % 3000 >= 1500, jumpPressed: t > 4000 && Math.floor(t / 1000) !== Math.floor((t - 17) / 1000) });

  it('the own fighter reacts at once, whatever the delay', () => {
    for (const oneWay of [5, 50, 120]) expect(playRemote({ oneWay, jitter: 0, ms: 4600, keys: walk }).reaction).toBeLessThan(40);
  });

  it('the prediction matches the server: walking and jumping need no visible corrections', () => {
    const r = playRemote({ oneWay: 60, jitter: 0, ms: 9000, keys: walk, mode: 'training' });
    const sorted = [...r.corrections].sort((a, b) => a - b);
    expect(sorted[Math.floor(sorted.length * 0.95)]).toBeLessThan(0.02);
    expect(r.backwards).toBe(0);
  });

  it('stays smooth on an uneven line and keeps the delay of the others low', () => {
    const calm = playRemote({ oneWay: 40, jitter: 0, ms: 12000, keys: walk });
    const rough = playRemote({ oneWay: 40, jitter: 50, ms: 12000, keys: walk });
    console.log(`others drawn ${Math.round(calm.delay)} ms late on a steady line, ${Math.round(rough.delay)} ms with 50 ms jitter; frames without fresh data ${rough.stalls} of ${rough.frames}`);
    expect(calm.delay).toBeLessThan(45);
    expect(rough.delay).toBeLessThan(110);
    expect(rough.stalls / rough.frames).toBeLessThan(0.05);
  });

  it('own jumps are heard once: at the key press, not again when the server confirms', () => {
    const r = playRemote({ oneWay: 60, jitter: 0, ms: 9000, mode: 'training', keys: walk });
    const mine = r.events.filter((e) => e.type === 'JUMP' && e.fighter === r.view.meId).length;
    expect(r.serverJumps).toBeGreaterThan(3);
    expect(Math.abs(mine - r.serverJumps)).toBeLessThanOrEqual(1); // the last one may still be on its way
  });
});

describe('input queue', () => {
  const make = () => new MatchRunner(defaultConfig('duel'), 1, () => {}, () => {});
  it('works off the delay a hiccup left behind, without losing a press', () => {
    const r = make();
    for (let t = 0; t < 240; t++) r.tick(); // countdown
    let seq = 0;
    for (let i = 0; i < 5; i++) r.pushInput(0, encodeInput({ ...EMPTY_INPUT, jumpPressed: i === 3 }), seq++);
    for (let t = 0; t < 400; t++) { r.pushInput(0, 0, seq++); r.tick(); }
    expect(seq - 1 - r.own(0).v[0]).toBeLessThanOrEqual(1);
  });
  it('lets go of held keys when a player goes silent', () => {
    const r = make();
    for (let t = 0; t < 240; t++) r.tick();
    r.pushInput(0, encodeInput({ ...EMPTY_INPUT, right: true }), 0);
    for (let t = 0; t < 60; t++) r.tick();
    const x = bossForPlayer(r.state, 0).pos.x;
    for (let t = 0; t < 30; t++) r.tick();
    expect(Math.abs(bossForPlayer(r.state, 0).pos.x - x)).toBeLessThan(0.3);
  });
  it('ignores repeated and old inputs', () => {
    const r = make();
    r.pushInput(0, 0, 5); r.pushInput(0, 0, 5); r.pushInput(0, 0, 2);
    r.tick(); r.tick();
    expect(r.own(0).v[0]).toBe(5);
  });
});

describe('room list', () => {
  const conn = (id: string, level = 1): Conn & { got: ServerMsg[] } => {
    const got: ServerMsg[] = [];
    return { got, identity: { userId: id, name: id, guest: false, level }, send: (m) => { got.push(m); } };
  };
  const q = { mode: 'siege' as const, slotsPerTeam: 4, limit: 20 };

  it('shows every open room up to 100, best fit first; private, quick, full and running rooms stay out', () => {
    const m = new RoomManager(memoryMatchStore());
    for (let i = 0; i < 100; i++) m.create(conn(`h${i}`), i % 2 ? 'ctf' : 'siege', { slotsPerTeam: i % 4 === 0 ? 4 : 2 }, false, { open: true, name: `Room ${i}` });
    m.create(conn('secret'), 'siege', { slotsPerTeam: 4 }, false, { name: 'hidden' });
    const list = m.list(q, 1);
    expect([list.total, list.rooms.length]).toEqual([100, 100]);
    expect(list.rooms.map((r) => r.match)).toEqual([...list.rooms.map((r) => r.match)].sort((a, b) => b - a));
    expect(list.rooms[0]).toMatchObject({ mode: 'siege', slotsPerTeam: 4, seats: 8, players: 1, match: 3 });
    const code = m.create(conn('duelist'), 'duel', {}, false, { open: true });
    if (typeof code === 'string') throw new Error(code);
    m.join(conn('second'), code.code);
    expect(m.list(q, 1).total).toBe(100); // the duel is full
  });

  it('past 100 rooms only similar ones are shown until the player asks for more', () => {
    const m = new RoomManager(memoryMatchStore());
    for (let i = 0; i < 150; i++) m.create(conn(`h${i}`, 1 + (i % 30)), i < 12 ? 'siege' : 'duel', i < 12 ? { slotsPerTeam: 4 } : {}, false, { open: true });
    const first = m.list(q, 7);
    expect(first.total).toBe(150);
    expect(first.rooms).toHaveLength(12);
    expect(first.rooms.every((r) => r.match === 3)).toBe(true);
    const gaps = first.rooms.map((r) => Math.abs(r.level - 7));
    expect(gaps).toEqual([...gaps].sort((a, b) => a - b));
    expect(m.list({ ...q, limit: 40 }, 7).rooms).toHaveLength(40);
    expect(m.list({ ...q, limit: 1000 }, 7).rooms).toHaveLength(150);
    // Nothing similar at all: still a few rooms to pick from.
    expect(m.list({ mode: 'ctf', slotsPerTeam: 3, limit: 20 }, 1).rooms).toHaveLength(8);
  });

  it('the host can remove a player, who cannot come back', () => {
    const m = new RoomManager(memoryMatchStore());
    const guest = conn('pest');
    const room = m.create(conn('host'), 'siege', { slotsPerTeam: 4 }, false, { open: true });
    if (typeof room === 'string') throw new Error(room);
    m.join(guest, room.code);
    expect(m.kick('pest', room.seatOf('host'))).toMatchObject({ code: 'not_host' });
    expect(m.kick('host', room.seatOf('pest'))).toBeNull();
    expect(guest.got.at(-1)).toMatchObject({ t: 'room.closed', reason: 'kicked' });
    expect(m.join(guest, room.code)).toBe('room_not_found');
    expect(room.humans()).toBe(1);
  });

  it('validates the new messages', () => {
    const parse = (m: unknown) => parseClientMsg(JSON.stringify(m));
    expect(parse({ t: 'rooms.list', mode: 'siege', slotsPerTeam: 4, limit: 20 })).toEqual({ t: 'rooms.list', ...q });
    expect(parse({ t: 'rooms.list', mode: 'siege', slotsPerTeam: 17, limit: 20 })).toBeNull();
    expect(parse({ t: 'room.create', mode: 'siege', open: true, name: '  My\n room\u202e ', settings: { slotsPerTeam: 4 } })).toEqual({ t: 'room.create', mode: 'siege', open: true, name: 'My room', settings: { slotsPerTeam: 4 } });
    expect(parse({ t: 'room.update', character: 'nobody' })).toBeNull();
    expect(parse({ t: 'room.update', squad: ['basic'] })).toBeNull();
    expect(parse({ t: 'room.kick', seat: -1 })).toBeNull();
  });
});

describe('4 v 4 building siege', () => {
  it('eight bosses, one bot each; defenders spread over the building; attackers can win or lose', () => {
    const s = createMatch(cpuConfig('siege', 4), 42);
    expect(s.config.players).toHaveLength(8);
    expect(s.fighters).toHaveLength(16);
    // The bosses land on the roof together; the bots hold the floors.
    const homes = (boss: boolean) => new Set(s.fighters.filter((f) => f.team === 'DEFENDER' && f.isBoss === boss).map((f) => f.floor));
    expect(homes(true).size).toBe(1);
    expect(homes(false).size).toBe(4);
    for (let t = 0; t < 60 * 60 * 9 && s.phase !== 'ENDED'; t++) stepMatch(s, [], []);
    expect(s.phase).toBe('ENDED');
    expect(s.doors[0].state).toBe('BROKEN');
  });
});

describe('addresses and guests', () => {
  it('home-network pages use the computer that serves them; the internet site needs a server address', () => {
    for (const h of ['192.168.1.20', '10.0.0.4', '172.20.3.1', 'localhost', 'johns-pc', 'pc.local']) expect(isLanHost(h)).toBe(true);
    for (const h of ['example.com', '172.40.0.1', '8.8.8.8', '10.evil.com']) expect(isLanHost(h)).toBe(false);
    expect(gameServerUrl('192.168.1.20', 'wss://game.example/ws')).toBe('ws://192.168.1.20:3001/ws');
    expect(gameServerUrl('play.example.com', 'wss://game.example/ws')).toBe('wss://game.example/ws');
    expect(gameServerUrl('play.example.com', undefined)).toBeNull();
  });
  it('a guest keeps the same identity after a dropped connection, without revealing the secret id', async () => {
    const auth = supabaseAuthenticator({ allowGuests: true, db: () => null });
    const a = await auth.verify(null, { id: 'a-very-secret-tab-id', name: 'Mia' });
    const b = await auth.verify(null, { id: 'a-very-secret-tab-id', name: 'Mia' });
    expect(a).toEqual(b);
    expect(a).toMatchObject({ name: 'Mia', guest: true });
    expect(JSON.stringify(a)).not.toContain('secret');
  });
});

describe('eight players over real sockets', () => {
  let server: GameServer;
  beforeAll(async () => { server = await startGameServer({ port: 0, auth: tokenIsIdentity(), store: memoryMatchStore(), timerSeconds: 3, speed: 8, log: () => {} }); });
  afterAll(async () => { await server.close(); });

  it('fill a public 4 v 4 siege from the room list, fight, and rematch with swapped sides', async () => {
    const { Client } = await import('./netClient');
    const all = Array.from({ length: 8 }, (_, i) => new Client(server.port, `p${i}:Player${i}`));
    await Promise.all(all.map((c) => c.hello()));
    all[0].send({ t: 'room.create', mode: 'siege', open: true, name: 'Big fight', settings: { slotsPerTeam: 4 } });
    await all[0].wait('room');
    all[1].send({ t: 'rooms.list', ...{ mode: 'siege', slotsPerTeam: 4, limit: 20 } });
    const { rooms } = await all[1].wait('rooms');
    expect(rooms).toMatchObject([{ name: 'Big fight', host: 'Player0', players: 1, seats: 8, match: 3 }]);
    for (const c of all.slice(1)) c.send({ t: 'room.join', code: rooms[0].code });
    await all[0].wait('room', (m) => m.room.seats.every((s) => s));
    all[3].send({ t: 'room.update', character: 'tank', weapon: 'SNIPER' });
    for (const c of all) c.send({ t: 'room.update', ready: true });
    const starts = await Promise.all(all.map((c) => c.wait('start')));
    expect(new Set(starts.map((s) => s.you)).size).toBe(8);
    expect(starts[0].config.players[starts[3].you]).toMatchObject({ character: 'tank', weapon: 'SNIPER' });
    const snap = await all[7].wait('snap');
    expect(snap.s.f).toHaveLength(16);
    const ends = await Promise.all(all.map((c) => c.wait('end', () => true, 20000)));
    expect(ends[0].rewards.filter((r) => r)).toHaveLength(8);
    for (const c of all) c.send({ t: 'rematch' });
    const again = await all[0].wait('start', (m) => m !== starts[0]);
    expect(again.config.players[again.you].team).not.toBe(starts[0].config.players[starts[0].you].team);
    all.forEach((c) => c.close());
  });
});
