import { createServer, type IncomingMessage, type Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { BUILD_VERSION } from '../src/game/config/tuning';
import { MAX_MESSAGE_BYTES, parseClientMsg, PROTOCOL_VERSION, type ClientMsg, type ServerMsg, type ServerRules } from '../src/game/net/protocol';
import { decodeInputPacket } from '../src/game/net/binary';
import { handleAdminRequest, type AdminContext, type Maintenance } from './admin';
import type { Authenticator, Identity } from './auth';
import type { MatchStore } from './persistence';
import type { SiegeStore } from './sieges';
import { maintenanceRuns, type MaintenancePlan } from '../src/meta/notices';
import { CLOSED_TEXT, RoomManager } from './RoomManager';
import type { Conn, RoomError, RoomOptions } from './Room';
import { OPEN_RULES } from './settings';

export interface GameServerOptions extends RoomOptions {
  port: number;
  auth: Authenticator;
  store: MatchStore;
  /** Allowed browser origins (empty = allow all, development). */
  origins?: string[];
  maxConnections?: number;
  log?: (msg: string) => void;
  /** Bearer token for the /admin HTTP API (ADMIN_API_TOKEN). Unset = admin API disabled. */
  adminToken?: string;
  /** Quick-match CPU fill delay (default QUEUE_FILL_MS = 30 s). */
  queueFillMs?: number;
  /** Home-network games: the address other players open (sent to clients for invites). */
  lanUrl?: string;
  /** Sieges of the world map; without it nobody can join one. */
  sieges?: SiegeStore;
  /** Planned maintenance at start (admin panel). */
  plan?: MaintenancePlan | null;
  /** Closed modes, closed room types and message of the day at start (server/settings.ts). */
  rules?: ServerRules;
}

export interface GameServer { http: Server; wss: WebSocketServer; rooms: RoomManager; port: number; maintenance: Maintenance; close(): Promise<void> }

const RATE_WINDOW_MS = 1000;
const RATE_LIMIT = 120;
/** Inputs come 60 times a second, and in a burst after a hiccup. Extra ones are dropped silently. */
const INPUT_LIMIT = 300;
/** Unsent bytes that mean a player's line is backed up (more than a second of snapshots). */
const BACKED_UP_BYTES = 8192;

/**
 * Node game server (INKDOM_v2_Plan.md §4): HTTP health endpoint + WebSocket endpoint `/ws`.
 * Each socket must `hello` (protocol version + Supabase token) before anything else.
 */
export function startGameServer(opts: GameServerOptions): Promise<GameServer> {
  const log = opts.log ?? ((m: string) => console.log(`[game] ${m}`));
  const rooms = new RoomManager(opts.store, opts);
  const sockets = new Map<string, { ws: WebSocket; conn: Conn; connectedAt: number }>();
  rooms.rules = opts.rules ?? OPEN_RULES;
  const maintenance: Maintenance = { enabled: false, message: '', since: null };
  let plan = opts.plan ?? null;
  /** The plan switched maintenance on, so its end switches it off again. */
  let planned = false;
  const followPlan = (now = Date.now()) => {
    const runs = maintenanceRuns(plan, now);
    if (runs && !maintenance.enabled && !planned) {
      Object.assign(maintenance, { enabled: true, message: plan!.message, since: now });
      planned = true;
      for (const { conn } of sockets.values()) conn.send({ t: 'notice', message: maintenanceText(), level: 'warn' });
      log('planned maintenance ON');
    } else if (!runs && planned) {
      planned = false;
      if (maintenance.enabled) Object.assign(maintenance, { enabled: false, message: '', since: null });
      log('planned maintenance OFF');
    }
  };

  const admin: AdminContext = {
    rooms,
    startedAt: Date.now(),
    maintenance,
    log,
    connections: () => [...sockets.values()].map(({ conn, connectedAt }) => ({
      userId: conn.identity.userId, name: conn.identity.name, guest: conn.identity.guest, connectedAt,
    })),
    kick(userId, reason) {
      const live = sockets.get(userId);
      const seated = rooms.roomCodeOf(userId) !== null;
      rooms.leave(userId);
      if (live) {
        live.conn.send({ t: 'error', code: 'kicked', message: reason });
        sockets.delete(userId);
        live.ws.close(4006, 'kicked');
      }
      return Boolean(live) || seated;
    },
    broadcast(message, level) {
      for (const { conn } of sockets.values()) conn.send({ t: 'notice', message, level });
      return sockets.size;
    },
    message(target, message, level) {
      const users = 'code' in target ? (rooms.rooms.get(target.code)?.seats ?? []).flatMap((s) => (s ? [s.identity.userId] : [])) : [target.userId];
      const live = users.flatMap((u) => sockets.get(u) ?? []);
      for (const { conn } of live) conn.send({ t: 'notice', message, level });
      return live.length;
    },
    setPlan(next) {
      plan = next;
      followPlan();
    },
    setRules(rules) {
      rooms.rules = rules;
      for (const { conn } of sockets.values()) conn.send({ t: 'server', ...rules });
    },
  };

  const http = createServer((req, res) => {
    void handleAdminRequest(req, res, admin, opts.adminToken).then((handled) => {
      if (handled) return;
      if (req.url === '/healthz' || req.url === '/') {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ ok: true, version: BUILD_VERSION, protocol: PROTOCOL_VERSION, ...rooms.stats(), connections: sockets.size, maintenance: maintenance.enabled }));
        return;
      }
      res.writeHead(404).end();
    }).catch(() => { if (!res.headersSent) res.writeHead(500).end(); });
  });

  const originOk = (req: IncomingMessage) => {
    const list = opts.origins ?? [];
    return list.length === 0 || list.includes(req.headers.origin ?? '');
  };

  const wss = new WebSocketServer({
    server: http, path: '/ws', maxPayload: MAX_MESSAGE_BYTES,
    verifyClient: (info, cb) => cb(originOk(info.req) && sockets.size < (opts.maxConnections ?? 2000), 403),
  });

  wss.on('connection', (ws) => {
    let identity: Identity | null = null;
    let conn: Conn | null = null;
    let window = 0;
    let hits = 0;
    let inputs = 0;
    let alive = true;
    const send = (m: ServerMsg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); };
    const raw = (b: Uint8Array) => {
      if (ws.readyState !== ws.OPEN || ws.bufferedAmount > BACKED_UP_BYTES) return false;
      ws.send(b, { binary: true });
      return true;
    };
    const fail = (code: Extract<ServerMsg, { t: 'error' }>['code'], message: string) => send({ t: 'error', code, message });
    const helloTimer = setTimeout(() => { if (!identity) ws.close(4001, 'hello timeout'); }, 10_000);

    ws.on('pong', () => { alive = true; });
    const ping = setInterval(() => {
      if (!alive) { ws.terminate(); return; }
      alive = false;
      ws.ping();
    }, 15_000);

    ws.on('message', async (data, isBinary) => {
      const now = Date.now();
      if (now - window >= RATE_WINDOW_MS) { window = now; hits = 0; inputs = 0; }
      if (isBinary) {
        if (!identity || ++inputs > INPUT_LIMIT) return;
        const input = decodeInputPacket(data as Buffer);
        if (input) rooms.roomOf(identity.userId)?.input(identity.userId, input.bits, input.seq);
        return;
      }
      if (++hits > RATE_LIMIT) { fail('rate_limited', 'Too many messages'); return; }
      const msg = parseClientMsg(data.toString());
      if (!msg) { fail('bad_message', 'Malformed message'); return; }

      if (!identity) {
        if (msg.t !== 'hello') { fail('unauthorized', 'Send hello first'); return; }
        if (msg.v !== PROTOCOL_VERSION) { fail('bad_version', `Server speaks protocol ${PROTOCOL_VERSION}. Please reload the page.`); ws.close(4002); return; }
        const id = await opts.auth.verify(msg.token, { id: msg.guest, name: msg.name });
        if (ws.readyState !== ws.OPEN) return; // gone while the sign-in was checked
        if (id === 'banned') { fail('banned', 'This account is suspended. Contact support if you think this is a mistake.'); ws.close(4005); return; }
        if (!id) { fail('unauthorized', msg.token ? 'Your sign-in could not be verified. Sign out, sign in again, then retry.' : 'Please sign in to play online.'); ws.close(4003); return; }
        identity = { ...id, level: msg.level };
        clearTimeout(helloTimer);
        // One live socket per user: the newest wins.
        const old = sockets.get(id.userId);
        if (old) { old.conn.send({ t: 'error', code: 'replaced', message: 'Connected from another tab.' }); old.ws.close(4004); }
        conn = { identity, send, raw };
        sockets.set(id.userId, { ws, conn, connectedAt: Date.now() });
        send({ t: 'welcome', userId: id.userId, name: id.name, guest: id.guest, ...(opts.lanUrl ? { lan: opts.lanUrl } : {}) });
        send({ t: 'server', ...rooms.rules });
        if (maintenance.enabled) send({ t: 'notice', message: maintenanceText(), level: 'warn' });
        rooms.resume(conn);
        return;
      }
      handle(conn!, msg);
    });

    ws.on('close', () => {
      clearTimeout(helloTimer);
      clearInterval(ping);
      if (identity && sockets.get(identity.userId)?.ws === ws) {
        sockets.delete(identity.userId);
        rooms.disconnect(identity.userId);
      }
    });
    ws.on('error', () => ws.terminate());
  });

  function maintenanceText() {
    return maintenance.message || 'The server is in maintenance: new matches are paused. Matches in progress continue.';
  }

  function reply(conn: Conn, err: RoomError | null | undefined) {
    if (err) conn.send({ t: 'error', ...err });
  }

  async function joinSiege(conn: Conn, id: string) {
    const no = (message: string) => conn.send({ t: 'error', code: 'siege', message });
    if (conn.identity.guest) { no('Sign in to take part in a siege.'); return; }
    if (!opts.sieges) { no('This server does not run sieges.'); return; }
    const ticket = await opts.sieges.ticket(id, conn.identity.userId).catch(() => 'The siege could not be loaded. Please try again.');
    if (sockets.get(conn.identity.userId)?.conn !== conn) return; // gone in the meantime
    if (typeof ticket === 'string') { no(ticket); return; }
    const r = rooms.joinSiege(conn, ticket, opts.sieges);
    if (r === 'room_full') no('All places of your team are taken.');
    else if (r === 'server_full') conn.send({ t: 'error', code: 'server_full', message: 'Server is full, try again soon.' });
  }

  function handle(conn: Conn, msg: ClientMsg) {
    const uid = conn.identity.userId;
    // Maintenance: no new rooms, joins or queueing. Seated players (and reconnects) are unaffected.
    if (maintenance.enabled && (msg.t === 'room.create' || msg.t === 'siege.join' || msg.t === 'queue.join' || (msg.t === 'room.join' && rooms.roomOf(uid)?.code !== msg.code))) {
      conn.send({ t: 'error', code: 'maintenance', message: maintenanceText() });
      return;
    }
    switch (msg.t) {
      case 'ping': conn.send({ t: 'pong', c: msg.c, s: Date.now() }); return;
      case 'room.create': {
        const r = rooms.create(conn, msg.mode, msg.settings, false, msg);
        if (r === 'server_full') conn.send({ t: 'error', code: 'server_full', message: 'Server is full, try again soon.' });
        else if (r === 'closed') conn.send({ t: 'error', code: 'closed', message: CLOSED_TEXT });
        else if (r === 'bad_settings') conn.send({ t: 'error', code: 'bad_settings', message: 'That mode cannot be played in an online room.' });
        return;
      }
      case 'room.join': {
        const r = rooms.join(conn, msg.code);
        if (r === 'room_not_found') conn.send({ t: 'error', code: 'room_not_found', message: `No room with code ${msg.code}.` });
        else if (r === 'room_full') conn.send({ t: 'error', code: 'room_full', message: 'That room is full.' });
        return;
      }
      case 'siege.join': void joinSiege(conn, msg.id); return;
      case 'room.watch':
        if (!rooms.watch(conn, msg.code)) conn.send({ t: 'error', code: 'room_not_found', message: 'That match is over or cannot be watched.' });
        return;
      case 'queue.join': {
        const bad = rooms.enqueue(conn, msg.mode);
        if (bad) conn.send({ t: 'error', code: bad, message: bad === 'closed' ? CLOSED_TEXT : 'That mode has no quick match.' });
        return;
      }
      case 'queue.leave': rooms.dequeue(uid); return;
      case 'room.leave': rooms.leave(uid); conn.send({ t: 'room.closed', reason: 'left' }); return;
      case 'room.update': reply(conn, rooms.roomOf(uid)?.update(uid, msg)); return;
      case 'room.settings': reply(conn, rooms.changeSettings(uid, msg.settings)); return;
      case 'room.start': reply(conn, rooms.roomOf(uid)?.hostStart(uid)); return;
      case 'emote': rooms.roomOf(uid)?.emote(uid, msg.e); return;
      case 'rematch': rooms.roomOf(uid)?.rematch(uid); return;
      case 'rooms.list': conn.send({ t: 'rooms', ...rooms.list(msg, conn.identity.level ?? 1) }); return;
      case 'room.kick': reply(conn, rooms.kick(uid, msg.seat)); return;
      case 'hello': return;
    }
  }

  const sweeper = setInterval(() => { rooms.sweep(); followPlan(); }, 5_000);
  followPlan();

  return new Promise((resolve) => {
    http.listen(opts.port, () => {
      const addr = http.address();
      const port = typeof addr === 'object' && addr ? addr.port : opts.port;
      log(`listening on :${port} (protocol v${PROTOCOL_VERSION}, build ${BUILD_VERSION})`);
      resolve({
        http, wss, rooms, port, maintenance,
        close: () => new Promise<void>((done) => {
          clearInterval(sweeper);
          rooms.shutdown();
          for (const { ws } of sockets.values()) ws.close(1001, 'server shutdown');
          wss.close(() => http.close(() => done()));
        }),
      });
    });
  });
}
