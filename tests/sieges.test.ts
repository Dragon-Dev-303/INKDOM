import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tokenIsIdentity } from '../server/auth';
import { startGameServer, type GameServer } from '../server/gameServer';
import { memoryMatchStore } from '../server/persistence';
import { supabaseSiegeStore } from '../server/sieges';
import * as h from '@/lib/server/meta/handlers';
import { Client } from './netClient';
import { metaDb, type MetaDb } from './metaDb';

/** The whole way of a siege: declared on the website, played on the game server, decided in the database. */
let db: MetaDb;
let server: GameServer;
const clients: Client[] = [];
const LOOK = { emblem: '✒', color: '#e4572e', secondary: '#f4d35e', motto: '' };
const connect = async (id: string, name: string) => { const c = new Client(server.port, `${id}:${name}`); clients.push(c); await c.hello(); return c; };
async function team(name: string, tag: string) {
  const id = await db.user(name.toLowerCase(), 1000);
  await h.postTeam(db, id, { action: 'create', name: `The ${name}`, tag, ...LOOK });
  await db.pg.query(`update public.factions set created_at = now() - interval '9 days'`);
  return id;
}
const declare = async (user: string, building: string) => ((await h.postWorld(db, user, { action: 'siege', building })) as { siege: string }).siege;
const owner = async (b: string) => (await db.one<{ tag: string | null }>('select f.tag from public.buildings b left join public.factions f on f.id = b.owner where b.id = $1', [b]))?.tag ?? null;
const until = async (ok: () => Promise<boolean>) => { for (let i = 0; i < 100; i++) { if (await ok()) return; await new Promise((r) => setTimeout(r, 50)); } throw new Error('did not happen in 5 s'); };

beforeAll(async () => {
  db = await metaDb();
  await db.pg.query(`insert into public.game_settings (key, value) values ('economy', '{"attackWindows": 0, "musterSeconds": 60}')`);
  server = await startGameServer({ port: 0, auth: tokenIsIdentity(), store: memoryMatchStore(), sieges: supabaseSiegeStore(() => db), log: () => {}, speed: 25 });
});
afterAll(async () => { for (const c of clients) c.close(); await server.close(); });

describe('sieges on the game server', () => {
  it('one attacker can storm a free building; the result moves the flag on the map', async () => {
    const a = await team('Alphas', 'ALP');
    const siege = await declare(a, 'quillport-2');
    const c = await connect(a, 'Alpha');
    c.send({ t: 'siege.join', id: siege });
    const { room } = await c.wait('room');
    expect(room).toMatchObject({ mode: 'siege', hostId: a, siege: { buildingId: 'quillport-2', defender: null }, settings: { ai: 'EASY', slotsPerTeam: 2 } });
    expect(room.seatTeams[room.seats.findIndex((s) => s?.userId === a)]).toBe('ATTACKER');
    // Neither the settings nor the side can be changed.
    c.send({ t: 'room.settings', settings: { timerSeconds: 600 } });
    await c.wait('error', (m) => m.code === 'siege' && /settings/.test(m.message));
    c.send({ t: 'room.update', seat: room.seatTeams.indexOf('DEFENDER') });
    await c.wait('error', (m) => m.code === 'siege' && /own team/.test(m.message));
    c.send({ t: 'room.update', ready: true });
    c.send({ t: 'room.start' });
    const start = await c.wait('start');
    // Free buildings have one garrison bot per defending boss.
    expect(start.config.players.filter((p) => p.team === 'DEFENDER').map((p) => p.bots)).toEqual([1, 1]);
    expect((await h.getWorld(db, a, null)).sieges[0].status).toBe('playing');
    server.rooms.rooms.get(room.code)!.runner!.state.capture.progress = 1;
    const state = server.rooms.rooms.get(room.code)!.runner!.state;
    state.prep.left = 0;
    // A lone attacker on the roof with the bar full: the simulation itself declares the winner.
    const boss = state.fighters.find((f) => f.isBoss && f.team === 'ATTACKER')!;
    for (const f of state.fighters) if (f.team === 'DEFENDER') { f.hp = 0; f.action = 'DEAD'; f.respawnAt = 1e9; }
    const { getLevel } = await import('@/game/level/maps');
    const level = getLevel(state.config.map);
    const roof = level.floors[level.floors.length - 1];
    Object.assign(boss, { pos: { x: level.flagPoleX ?? 0, y: roof.y }, floor: roof.id, mode: 'GROUND', grounded: true });
    state.capture.progress = 0.99;
    const end = await c.wait('end', () => true, 20_000);
    expect(end.results.winner).toBe('ATTACKER');
    await until(async () => (await owner('quillport-2')) === 'ALP');
    // No rematch: the building has its owner.
    c.send({ t: 'rematch' });
    c.send({ t: 'siege.join', id: siege });
    await c.wait('error', (m) => /over/.test(m.message));
  });

  it('defenders get time to arrive; strangers and room codes do not get in', async () => {
    const [a, d, x] = [await team('Bravos', 'BRA'), await team('Deltas', 'DEL'), await team('Xrays', 'XRA')];
    await db.call('admin_building', { p_building: 'quillport-11', p_world: 'prime', p_city: 'quillport', p_owner: (await h.getTeam(db, d)).team!.faction.id, p_defence: 9, p_repair: 100, p_garrison: 3, p_shield_hours: 0 });
    const siege = await declare(a, 'quillport-11');
    const [ca, cd, cx] = [await connect(a, 'Bravo'), await connect(d, 'Delta'), await connect(x, 'Xray')];
    // The defender is first, but the attacker hosts.
    cd.send({ t: 'siege.join', id: siege });
    await cd.wait('room');
    ca.send({ t: 'siege.join', id: siege });
    const { room } = await ca.wait('room', (m) => m.room.hostId === a);
    expect(room.settings.ai).toBe('HARD');
    cx.send({ t: 'siege.join', id: siege });
    await cx.wait('error', (m) => /Only the two teams/.test(m.message));
    cx.send({ t: 'room.join', code: room.code });
    await cx.wait('error', (m) => m.code === 'room_not_found');
    cd.send({ t: 'room.leave' });
    await cd.wait('room.closed');
    ca.send({ t: 'room.update', ready: true });
    ca.send({ t: 'room.start' });
    await ca.wait('error', (m) => /seconds to arrive/.test(m.message));
    cd.msgs = [];
    cd.send({ t: 'siege.join', id: siege });
    await cd.wait('room', (m) => m.room.seats.filter((s) => s).length === 2);
    cd.send({ t: 'room.update', ready: true });
    await ca.wait('room', (m) => m.room.seats.every((s) => !s || s.ready) && m.room.seats.filter((s) => s).length === 2);
    ca.send({ t: 'room.start' });
    await ca.wait('start');
    // Walking out does not save the attackers from the defeat.
    ca.send({ t: 'room.leave' }); cd.send({ t: 'room.leave' });
    await ca.wait('room.closed');
    server.rooms.sweep(Date.now() + 120_000);
    await until(async () => (await h.getHistory(db, null, 'quillport-11'))!.length === 1);
    expect(await h.getHistory(db, null, 'quillport-11')).toMatchObject([{ winner: 'defender' }]);
    expect(await owner('quillport-11')).toBe('DEL');
  });

  it('a siege that was called off is not played', async () => {
    const a = await team('Golfs', 'GOL');
    const siege = await declare(a, 'quillport-12');
    const c = await connect(a, 'Golf');
    c.send({ t: 'siege.join', id: siege });
    await c.wait('room');
    await db.pg.query(`update public.sieges set status = 'expired' where id = $1`, [siege]);
    c.send({ t: 'room.update', ready: true });
    c.send({ t: 'room.start' });
    await c.wait('error', (m) => /called off/.test(m.message));
    expect(await owner('quillport-12')).toBeNull();
  });
});

describe('planned maintenance', () => {
  it('starts and ends by itself; switching it on by hand is left alone', async () => {
    const plan = { startsAt: new Date(Date.now() - 1000).toISOString(), endsAt: new Date(Date.now() + 60_000).toISOString(), message: 'Back at noon' };
    const s = await startGameServer({ port: 0, auth: tokenIsIdentity(), store: memoryMatchStore(), log: () => {}, plan, adminToken: 'x'.repeat(32) });
    const post = (path: string, body: unknown) => fetch(`http://127.0.0.1:${s.port}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${'x'.repeat(32)}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    expect(s.maintenance).toMatchObject({ enabled: true, message: 'Back at noon' });
    await post('/admin/schedule', { plan: null });
    expect(s.maintenance.enabled).toBe(false);
    await post('/admin/maintenance', { enabled: true });
    await post('/admin/schedule', { plan: null });
    expect(s.maintenance.enabled).toBe(true);
    await s.close();
  });
});
