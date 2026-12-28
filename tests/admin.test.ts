import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { adminTokenMatches } from '../server/admin';
import { tokenIsIdentity } from '../server/auth';
import { startGameServer, type GameServer } from '../server/gameServer';
import { memoryMatchStore } from '../server/persistence';
import { MAX_POINT_ADJUST, paymentActions } from '@/lib/admin/rules';
import { PROTOCOL_VERSION, type ServerMsg } from '@/game/net/protocol';
import { FEATURES, featuresByGroup } from '@/features/registry';
import { isAdminUser, parseAdminEmails } from '@/lib/server/admin/access';
import { toCsv } from '@/lib/server/admin/csv';
import { ROOM_TYPE_IDS } from '@/game/config/rooms';
import { cleanHighlights } from '@/lib/highlights';
import { HIGHLIGHT_GROUPS, HIGHLIGHT_KEYS } from '@/lib/highlightTargets';
import { parseGameSettings, parseHighlights, parsePaymentAction, parsePlayerAction, parseServerAction } from '@/lib/server/admin/actions';
import { callGameServer, gameServerAdminBase } from '@/lib/server/admin/gameServer';
import { pageOf, usernameFragment } from '@/lib/server/admin/query';

/** INKDOM_Admin_Plan.md §10: tests A-01 … A-14. */

describe('admin access (A-01)', () => {
  const allow = parseAdminEmails(' Boss@Example.com, ops@example.com ,not-an-email,');
  it('parses a comma list, lower-cased, ignoring junk', () => {
    expect([...allow].sort()).toEqual(['boss@example.com', 'ops@example.com']);
  });
  it('requires a listed AND confirmed email', () => {
    expect(isAdminUser({ email: 'BOSS@example.com', emailConfirmed: true }, allow)).toBe(true);
    expect(isAdminUser({ email: 'boss@example.com', emailConfirmed: false }, allow)).toBe(false);
    expect(isAdminUser({ email: 'player@example.com', emailConfirmed: true }, allow)).toBe(false);
    expect(isAdminUser(null, allow)).toBe(false);
    expect(isAdminUser({ email: 'boss@example.com', emailConfirmed: true }, new Set())).toBe(false);
  });
});

describe('admin registry entries (A-02)', () => {
  it('admin screens are hidden from the default navigation', () => {
    const ids = featuresByGroup().flatMap((g) => g.features.map((f) => f.id));
    expect(ids).not.toContain('admin');
    const adminIds = featuresByGroup({ includeAdmin: true }).flatMap((g) => g.features.map((f) => f.id));
    expect(adminIds).toContain('admin');
    expect(adminIds).not.toContain('admin-player'); // sub-screen
    expect(FEATURES.filter((f) => f.adminOnly).map((f) => f.id)).toEqual(['admin', 'admin-player']);
  });
});

describe('player action validation (A-03)', () => {
  it('adjust_points: non-zero integer within limits, note required', () => {
    expect(parsePlayerAction({ action: 'adjust_points', delta: 500, note: 'compensation' })).toEqual({ action: 'adjust_points', delta: 500, note: 'compensation' });
    expect(parsePlayerAction({ action: 'adjust_points', delta: -MAX_POINT_ADJUST, note: 'abuse' }).action).toBe('adjust_points');
    for (const delta of [0, 1.5, MAX_POINT_ADJUST + 1, '100', null]) {
      expect(() => parsePlayerAction({ action: 'adjust_points', delta, note: 'x'.repeat(10) })).toThrow();
    }
    expect(() => parsePlayerAction({ action: 'adjust_points', delta: 5 })).toThrow(/note/);
    expect(() => parsePlayerAction({ action: 'adjust_points', delta: 5, note: 'ab' })).toThrow();
  });
  it('items must exist in the catalog', () => {
    expect(parsePlayerAction({ action: 'grant_item', itemId: 'hat_crown' })).toEqual({ action: 'grant_item', itemId: 'hat_crown' });
    expect(() => parsePlayerAction({ action: 'grant_item', itemId: 'hat_free_money' })).toThrow(/Unknown item/);
    expect(parsePlayerAction({ action: 'revoke_item', itemId: 'wpn_neon', refund: 'yes' })).toEqual({ action: 'revoke_item', itemId: 'wpn_neon', refund: false });
  });
  it('ban needs a reason; rename follows the username rules', () => {
    expect(() => parsePlayerAction({ action: 'ban' })).toThrow(/reason/);
    expect(parsePlayerAction({ action: 'ban', reason: 'cheating' })).toEqual({ action: 'ban', reason: 'cheating' });
    expect(parsePlayerAction({ action: 'rename', username: ' New_Name ', displayName: '' })).toEqual({ action: 'rename', username: 'new_name', displayName: 'new_name' });
    expect(() => parsePlayerAction({ action: 'rename', username: 'admin' })).toThrow(/reserved/);
    expect(() => parsePlayerAction({ action: 'rename', username: 'bad name!' })).toThrow();
    expect(() => parsePlayerAction({ action: 'delete_everything' })).toThrow();
  });
});

describe('payment actions (A-04)', () => {
  const base = { provider: 'stripe' as const, provider_payment_intent: 'pi_1' };
  const ids = (status: Parameters<typeof paymentActions>[0]['status'], extra = {}, stripeApi = true) =>
    paymentActions({ ...base, status, ...extra }, { stripeApi }).map((a) => a.id);

  it('allows only the transitions the SQL functions support', () => {
    expect(ids('paid')).toEqual(['refund']);
    expect(ids('pending')).toEqual(['credit', 'mark_failed', 'mark_expired']);
    expect(ids('failed')).toEqual(['credit']);
    expect(ids('expired')).toEqual(['credit']);
    expect(ids('refunded')).toEqual([]);
  });
  it('labels a Stripe API refund only when it can actually happen', () => {
    expect(paymentActions({ ...base, status: 'paid' }, { stripeApi: true })[0].label).toBe('Refund via Stripe');
    expect(paymentActions({ ...base, status: 'paid' }, { stripeApi: false })[0].label).toBe('Record refund');
    expect(paymentActions({ ...base, status: 'paid', provider_payment_intent: null }, { stripeApi: true })[0].label).toBe('Record refund');
    expect(paymentActions({ provider: 'nowpayments', status: 'paid' }, { stripeApi: true })[0].label).toBe('Record refund');
  });
  it('refund and credit need a note', () => {
    expect(() => parsePaymentAction({ action: 'refund' })).toThrow();
    expect(() => parsePaymentAction({ action: 'credit', note: '' })).toThrow();
    expect(parsePaymentAction({ action: 'mark_expired' })).toEqual({ action: 'mark_expired', note: '' });
    expect(() => parsePaymentAction({ action: 'chargeback' })).toThrow();
  });
});

describe('server action validation (A-05)', () => {
  it('validates codes, messages and flags', () => {
    expect(parseServerAction({ action: 'close_room', code: 'abcdef' })).toEqual({ action: 'close_room', code: 'ABCDEF' });
    expect(() => parseServerAction({ action: 'close_room', code: 'ABC10O' })).toThrow();
    expect(() => parseServerAction({ action: 'broadcast', message: '' })).toThrow();
    expect(() => parseServerAction({ action: 'broadcast', message: 'x'.repeat(281) })).toThrow();
    expect(parseServerAction({ action: 'broadcast', message: 'Restart in 5 min', level: 'warn' })).toEqual({ action: 'broadcast', message: 'Restart in 5 min', level: 'warn' });
    expect(() => parseServerAction({ action: 'maintenance', enabled: 'yes' })).toThrow();
    expect(parseServerAction({ action: 'maintenance', enabled: false })).toEqual({ action: 'maintenance', enabled: false, message: '' });
  });
});

describe('admin helpers (A-06)', () => {
  it('derives the game server admin URL from the WebSocket URL', () => {
    expect(gameServerAdminBase({ NEXT_PUBLIC_GAME_SERVER_URL: 'wss://game.example.com/ws' })).toBe('https://game.example.com');
    expect(gameServerAdminBase({ NEXT_PUBLIC_GAME_SERVER_URL: 'ws://localhost:3001/ws' })).toBe('http://localhost:3001');
    expect(gameServerAdminBase({ GAME_SERVER_ADMIN_URL: 'http://10.0.0.5:3001/', NEXT_PUBLIC_GAME_SERVER_URL: 'wss://x/ws' })).toBe('http://10.0.0.5:3001');
    expect(gameServerAdminBase({ NEXT_PUBLIC_GAME_SERVER_URL: 'nonsense' })).toBeNull();
    expect(gameServerAdminBase({})).toBeNull();
  });
  it('pages and sanitises search input', () => {
    expect(pageOf(new URL('http://x/?page=2'))).toEqual({ page: 2, from: 50, to: 74 });
    expect(pageOf(new URL('http://x/?page=-4'))).toEqual({ page: 0, from: 0, to: 24 });
    expect(usernameFragment("Bob%' OR 1=1--")).toBe('bobor11');
    expect(usernameFragment('a_b')).toBe('a\\_b');
  });
  it('token comparison is exact', () => {
    const t = 'x'.repeat(32);
    expect(adminTokenMatches(`Bearer ${t}`, t)).toBe(true);
    expect(adminTokenMatches(`bearer ${t}`, t)).toBe(true);
    expect(adminTokenMatches(`Bearer ${t}y`, t)).toBe(false);
    expect(adminTokenMatches(t, t)).toBe(false);
    expect(adminTokenMatches(`Bearer ${t}`, undefined)).toBe(false);
    expect(adminTokenMatches(undefined, t)).toBe(false);
  });
});

describe('game settings, messages and export', () => {
  it('settings: known ids only, and something always stays open', () => {
    const ok = { closedModes: ['ffa'], closedRooms: ['moon', 'ice'], motd: ' Hi ' };
    expect(parseGameSettings(ok)).toEqual({ ...ok, motd: 'Hi' });
    expect(() => parseGameSettings({ ...ok, closedRooms: ['disco'] })).toThrow();
    expect(() => parseGameSettings({ ...ok, closedModes: undefined })).toThrow();
    expect(() => parseGameSettings({ ...ok, closedRooms: [...ROOM_TYPE_IDS] })).toThrow(/at least one/);
    expect(() => parseGameSettings({ ...ok, motd: 'x'.repeat(281) })).toThrow();
  });
  it('highlights: a known badge on a known tab, mode or story', () => {
    const items = { 'menu:play': 'NEW', 'mode:story': 'HOT', 'story:monday': 'NEW' };
    expect(parseHighlights({ items })).toEqual(items);
    expect(parseHighlights({ items: {} })).toEqual({});
    expect(() => parseHighlights({ items: { 'story:nope': 'NEW' } })).toThrow(/Unknown item/);
    expect(() => parseHighlights({ items: { 'menu:admin': 'NEW' } })).toThrow(/Unknown item/);
    expect(() => parseHighlights({ items: { 'mode:duel': '<b>' } })).toThrow(/Unknown badge/);
    expect(() => parseHighlights({ items: [] })).toThrow();
    expect(HIGHLIGHT_KEYS.size).toBe(HIGHLIGHT_GROUPS.reduce((n, g) => n + g.targets.length, 0));
    // A badge on everything still fits in the table.
    expect(JSON.stringify(Object.fromEntries([...HIGHLIGHT_KEYS].map((k) => [k, 'UPDATED']))).length).toBeLessThan(6000);
    expect(cleanHighlights({ items: { ...items, 'mode:duel': 'x', bad: 'NEW' } })).toEqual(items);
    expect(cleanHighlights(null)).toEqual({});
  });
  it('messages go to a room or a player', () => {
    expect(parseServerAction({ action: 'end_match', code: 'abcdef' })).toEqual({ action: 'end_match', code: 'ABCDEF' });
    expect(parseServerAction({ action: 'message', code: 'abcdef', message: 'Hi' })).toMatchObject({ code: 'ABCDEF', userId: '', level: 'info' });
    expect(parseServerAction({ action: 'message', userId: 'u1', message: 'Hi' })).toMatchObject({ code: '', userId: 'u1' });
    expect(() => parseServerAction({ action: 'message', message: 'Hi' })).toThrow();
  });
  it('CSV quotes text and defuses formulas', () => {
    expect(toCsv(['a', 'b'], [{ a: '=1+1', b: 'x,"y"' }, { a: -5, b: null }])).toBe('a,b\r\n\'=1+1,"x,""y"""\r\n-5,\r\n');
  });
});

// ---------------------------------------------------------------- live game server

class Client {
  ws: WebSocket;
  msgs: ServerMsg[] = [];
  closed: Promise<number>;
  private opened: Promise<void>;
  private waiters: { pred: (m: ServerMsg) => boolean; done: (m: ServerMsg) => void }[] = [];
  constructor(port: number, readonly token: string) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    this.opened = new Promise<void>((r) => this.ws.once('open', () => r()));
    this.closed = new Promise<number>((r) => this.ws.once('close', (code) => r(code)));
    this.ws.on('message', (d, isBinary) => {
      if (isBinary) return; // match snapshots
      const m = JSON.parse(d.toString()) as ServerMsg;
      this.msgs.push(m);
      this.waiters = this.waiters.filter((w) => (w.pred(m) ? (w.done(m), false) : true));
    });
  }
  send(m: unknown) { this.ws.send(JSON.stringify(m)); }
  wait<T extends ServerMsg['t']>(t: T, pred: (m: Extract<ServerMsg, { t: T }>) => boolean = () => true, ms = 5000): Promise<Extract<ServerMsg, { t: T }>> {
    const found = this.msgs.find((m) => m.t === t && pred(m as Extract<ServerMsg, { t: T }>));
    if (found) return Promise.resolve(found as Extract<ServerMsg, { t: T }>);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout waiting for ${t}`)), ms);
      this.waiters.push({ pred: (m) => m.t === t && pred(m as Extract<ServerMsg, { t: T }>), done: (m) => { clearTimeout(timer); resolve(m as Extract<ServerMsg, { t: T }>); } });
    });
  }
  async hello() {
    await this.opened;
    this.send({ t: 'hello', v: PROTOCOL_VERSION, token: this.token });
  }
  close() { this.ws.close(); }
}

const TOKEN = 'test-admin-token-0123456789abcdef';

describe('game server admin API (A-07 … A-14)', () => {
  let server: GameServer;
  const store = memoryMatchStore();
  let base: string;
  const clients: Client[] = [];
  const client = (token: string) => { const c = new Client(server.port, token); clients.push(c); return c; };
  const api = async (path: string, body?: unknown, token = TOKEN) => {
    const res = await fetch(`${base}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, data: (await res.json().catch(() => ({}))) as Record<string, unknown> };
  };

  beforeAll(async () => {
    server = await startGameServer({ port: 0, auth: tokenIsIdentity(new Set(['villain'])), store, adminToken: TOKEN, log: () => {} });
    base = `http://127.0.0.1:${server.port}`;
  });
  it('ends a match with a result, messages its room, and closes modes and room types', async () => {
    const [a, b] = [new Client(server.port, 'end-a:Ann'), new Client(server.port, 'end-b:Ben')];
    await a.hello(); await b.hello();
    await a.wait('server'); await b.wait('welcome');
    a.send({ t: 'room.create', mode: 'duel', settings: { room: 'moon' } });
    const { room } = await a.wait('room');
    expect(room.settings.room).toBe('moon');
    expect((await api('/admin/rooms/end', { code: room.code })).status).toBe(409);
    b.send({ t: 'room.join', code: room.code });
    await b.wait('room');
    expect((await api('/admin/message', { code: room.code, message: 'Hello room' })).data).toMatchObject({ delivered: 2 });
    await a.wait('notice', (m) => m.message === 'Hello room');
    expect((await api('/admin/message', { userId: 'end-b', message: 'Hello Ben' })).data).toMatchObject({ delivered: 1 });
    await b.wait('notice', (m) => m.message === 'Hello Ben');
    a.send({ t: 'room.update', ready: true });
    b.send({ t: 'room.update', ready: true });
    const start = await a.wait('start');
    expect(start.config.rules.room).toBe('moon');
    expect((await api('/admin/rooms/end', { code: room.code })).status).toBe(200);
    await a.wait('end', () => true, 15000);
    expect(store.records.at(-1)).toMatchObject({ roomCode: room.code, room: 'moon' });

    expect((await api('/admin/settings', { closedModes: ['ffa'], closedRooms: ['ice'], motd: 'Welcome' })).status).toBe(200);
    await b.wait('server', (m) => m.motd === 'Welcome' && m.closedRooms[0] === 'ice');
    b.send({ t: 'room.leave' });
    await b.wait('room.closed');
    b.send({ t: 'room.create', mode: 'duel', settings: { room: 'ice' } });
    await b.wait('error', (m) => m.code === 'closed');
    b.msgs.length = 0;
    b.send({ t: 'queue.join', mode: 'ffa' });
    await b.wait('error', (m) => m.code === 'closed');
    b.msgs.length = 0;
    b.send({ t: 'room.create', mode: 'duel', settings: { room: 'neon' } });
    const power = (await b.wait('room')).room.code;
    b.msgs.length = 0;
    b.send({ t: 'room.settings', settings: { room: 'ice' } });
    await b.wait('error', (m) => m.code === 'closed');
    await api('/admin/settings', { closedModes: [], closedRooms: [], motd: '' });
    // Power: the next match carries the admin's numbers to everybody.
    expect((await api('/admin/power', { items: { 'fighter:mage': { hp: 80 }, junk: { hp: 1 } } })).status).toBe(200);
    b.msgs.length = 0;
    a.send({ t: 'room.leave' });
    a.send({ t: 'room.join', code: power });
    await a.wait('room', (m) => m.room.code === power);
    a.send({ t: 'room.update', ready: true });
    b.send({ t: 'room.update', ready: true });
    expect((await b.wait('start')).config.power).toEqual({ 'fighter:mage': { hp: 80 } });
    await api('/admin/power', { items: {} });
    a.close(); b.close();
  }, 30000);

  afterAll(async () => {
    for (const c of clients) c.close();
    await server.close();
  });

  it('A-07 rejects missing or wrong tokens; disabled without a token', async () => {
    expect((await api('/admin/state', undefined, 'wrong')).status).toBe(401);
    expect((await fetch(`${base}/admin/state`)).status).toBe(401);
    const off = await startGameServer({ port: 0, auth: tokenIsIdentity(), store: memoryMatchStore(), log: () => {} });
    expect((await fetch(`http://127.0.0.1:${off.port}/admin/state`, { headers: { Authorization: `Bearer ${TOKEN}` } })).status).toBe(404);
    await off.close();
    expect((await fetch(`${base}/healthz`)).status).toBe(200);
  });

  it('A-08 lists connections and rooms', async () => {
    const a = client('alice:Alice');
    await a.hello();
    await a.wait('welcome');
    a.send({ t: 'room.create', mode: 'siege' });
    const room = await a.wait('room');
    const { status, data } = await api('/admin/state');
    expect(status).toBe(200);
    const conns = data.connections as { userId: string; room: string | null }[];
    expect(conns.find((c) => c.userId === 'alice')?.room).toBe(room.room.code);
    const rooms = data.rooms as { code: string; phase: string }[];
    expect(rooms.map((r) => r.code)).toContain(room.room.code);
    expect((data.maintenance as { enabled: boolean }).enabled).toBe(false);
  });

  it('A-09 broadcast reaches every connected player', async () => {
    const b = client('bob:Bob');
    await b.hello();
    await b.wait('welcome');
    const { data } = await api('/admin/broadcast', { message: 'Server restart in 5 minutes', level: 'warn' });
    expect(data.delivered).toBeGreaterThanOrEqual(2);
    const n = await b.wait('notice');
    expect(n).toMatchObject({ message: 'Server restart in 5 minutes', level: 'warn' });
    expect((await api('/admin/broadcast', { message: '   ' })).status).toBe(400);
  });

  it('A-10 maintenance blocks new rooms and queueing, then lifts', async () => {
    const c = client('carol:Carol');
    await c.hello();
    await c.wait('welcome');
    expect((await api('/admin/maintenance', { enabled: true, message: 'Deploying' })).status).toBe(200);
    c.send({ t: 'room.create', mode: 'siege' });
    expect(await c.wait('error', (m) => m.code === 'maintenance')).toMatchObject({ message: 'Deploying' });
    c.msgs = [];
    c.send({ t: 'queue.join', mode: 'siege' });
    await c.wait('error', (m) => m.code === 'maintenance');
    const late = client('dave:Dave');
    await late.hello();
    await late.wait('notice', (m) => m.message === 'Deploying');
    expect((await api('/admin/maintenance', { enabled: false })).status).toBe(200);
    c.send({ t: 'room.create', mode: 'siege' });
    await c.wait('room');
  });

  it('A-11 closing a room notifies its players and frees it', async () => {
    const a = clients[0];
    const code = (await a.wait('room')).room.code;
    a.msgs = [];
    const r = await api('/admin/rooms/close', { code });
    expect(r.status).toBe(200);
    expect(await a.wait('room.closed')).toMatchObject({ reason: 'closed_by_admin' });
    const state = await api('/admin/state');
    expect((state.data.rooms as { code: string }[]).map((x) => x.code)).not.toContain(code);
    expect((await api('/admin/rooms/close', { code })).status).toBe(404);
    expect((await api('/admin/rooms/close', { code: 'bad' })).status).toBe(400);
  });

  it('A-12 kick disconnects the player with a reason', async () => {
    const b = clients[1];
    const r = await api('/admin/kick', { userId: 'bob' });
    expect(r.data.kicked).toBe(true);
    expect(await b.wait('error', (m) => m.code === 'kicked')).toBeTruthy();
    expect(await b.closed).toBe(4006);
    expect((await api('/admin/kick', { userId: 'nobody' })).data.kicked).toBe(false);
  });

  it('A-13 banned accounts cannot connect', async () => {
    const v = client('villain:Villain');
    await v.hello();
    expect(await v.wait('error', (m) => m.code === 'banned')).toBeTruthy();
    expect(await v.closed).toBe(4005);
  });

  it('A-14 unknown routes, wrong methods and bad bodies', async () => {
    expect((await api('/admin/nope', {})).status).toBe(404);
    expect((await api('/admin/kick')).status).toBe(405);
    const bad = await fetch(`${base}/admin/kick`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: '{not json' });
    expect(bad.status).toBe(400);
  });

  it('web → game server client reports configuration problems', async () => {
    const saved = { ...process.env };
    delete process.env.ADMIN_API_TOKEN;
    expect(await callGameServer('/admin/state')).toMatchObject({ ok: false, status: 503 });
    process.env.ADMIN_API_TOKEN = TOKEN;
    process.env.GAME_SERVER_ADMIN_URL = base;
    const r = await callGameServer<{ ok: boolean }>('/admin/state');
    expect(r.ok && r.data.ok).toBe(true);
    process.env = saved;
  });
});
