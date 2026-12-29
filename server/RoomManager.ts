import type { PowerTable } from '../src/game/config/power';
import { defaultChoices, slotTeams } from '../src/game/modes/build';
import { getMode } from '../src/game/modes/registry';
import type { ModeId } from '../src/game/modes/types';
import type { Team } from '../src/game/sim/types';
import { ROOM_CODE_ALPHABET, ROOM_LIST_ALL, ROOM_PAGE, type RoomQuery, type RoomSettings, type RoomSummary, type ServerRules } from '../src/game/net/protocol';
import type { Identity } from './auth';
import { OPEN_RULES } from './settings';
import type { MatchStore } from './persistence';
import type { SiegeStore, SiegeTicket } from './sieges';
import { Room, SIEGE_SLOTS, type Conn, type RoomError, type RoomOptions } from './Room';

/** After this long with ≥ 2 players waiting, a quick match opens with CPU bosses in the empty seats. */
export const QUEUE_FILL_MS = 30_000;

/** Rooms of the wrong size and mode still fill the short list up to this many. */
const MIN_SHOWN = 8;

export const CLOSED_TEXT = 'This mode or room type is closed at the moment. Please choose another one.';

interface Waiting { conn: Conn; since: number }

/** Matches in progress shown above the room list. */
const MAX_PLAYING = 12;

/** Rooms by code, user → room index, and one quick-match FIFO queue per mode. */
export class RoomManager {
  rooms = new Map<string, Room>();
  /** Closed modes and room types (admin panel). Rooms that exist already may go on. */
  rules: ServerRules = OPEN_RULES;
  private byUser = new Map<string, string>();
  private watching = new Map<string, string>();
  private queues = new Map<ModeId, Waiting[]>();
  /** Siege id → room code. */
  private sieges = new Map<string, string>();

  constructor(private store: MatchStore, private opts: RoomOptions & { maxRooms?: number; queueFillMs?: number } = {}) {}

  private newCode(): string {
    for (;;) {
      let c = '';
      for (let i = 0; i < 6; i++) c += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
      if (!this.rooms.has(c)) return c;
    }
  }

  /** Admin: new strength of fighters and bots, from the next match of every room on. */
  setPower(power: PowerTable): void { this.opts.power = power; }

  roomOf(userId: string): Room | null {
    const code = this.byUser.get(userId);
    return code ? this.rooms.get(code) ?? null : null;
  }

  create(conn: Conn, modeId: ModeId, settings: Partial<RoomSettings> = {}, quick = false, listing: { open?: boolean; name?: string } = {}): Room | 'server_full' | 'bad_settings' | 'closed' {
    const mode = getMode(modeId);
    if (!mode?.online || (quick ? !mode.online.quick : !mode.online.private)) return 'bad_settings';
    if (this.rules.closedModes.includes(modeId) || (settings.room && this.rules.closedRooms.includes(settings.room))) return 'closed';
    if (this.rooms.size >= (this.opts.maxRooms ?? 500)) return 'server_full';
    const room = new Room(this.newCode(), conn.identity, quick, this.store, this.opts, mode, settings, listing);
    this.rooms.set(room.code, room);
    this.bind(conn, room);
    return room;
  }

  /**
   * Open rooms for the room list, best fit first: same size and mode, then same size, then same
   * mode; inside each group the closest player level, then the fullest room, then the newest.
   * With more than ROOM_LIST_ALL open rooms the first page only holds similar ones.
   */
  list(q: RoomQuery, level: number): { rooms: RoomSummary[]; total: number; similar: number; playing: RoomSummary[] } {
    const all: { sum: RoomSummary; at: number }[] = [];
    const playing: { sum: RoomSummary; at: number }[] = [];
    for (const r of this.rooms.values()) {
      const live = r.open && r.phase === 'PLAYING';
      if (!live && !r.joinable()) continue;
      const seated = r.seats.filter((s) => s);
      const size = r.settings.slotsPerTeam === q.slotsPerTeam;
      const mode = r.mode.id === q.mode;
      (live ? playing : all).push({
        at: r.createdAt,
        sum: {
          code: r.code, name: r.name, mode: r.mode.id, map: r.settings.map, room: r.settings.room, teamCount: r.settings.teamCount, slotsPerTeam: r.settings.slotsPerTeam, noBots: r.settings.noBots,
          host: r.seats[r.seatOf(r.hostId)]?.identity.name ?? '', players: live ? r.present() : seated.length, seats: r.seats.length,
          level: Math.round(seated.reduce((n, s) => n + (s!.identity.level ?? 1), 0) / Math.max(1, seated.length)),
          match: size ? (mode ? 3 : 2) : mode ? 1 : 0,
          ...(live ? { live: r.live() } : {}),
        },
      });
    }
    const gap = (s: RoomSummary) => Math.abs(s.level - level);
    all.sort((a, b) => b.sum.match - a.sum.match || gap(a.sum) - gap(b.sum) || (a.sum.seats - a.sum.players) - (b.sum.seats - b.sum.players) || b.at - a.at);
    const rooms = all.map((r) => r.sum);
    const similar = rooms.filter((r) => r.match > 0).length;
    let limit = Math.max(q.limit, ROOM_PAGE);
    if (rooms.length <= ROOM_LIST_ALL) limit = ROOM_LIST_ALL;
    else if (limit === ROOM_PAGE) limit = Math.min(limit, Math.max(MIN_SHOWN, similar));
    return { rooms: rooms.slice(0, limit), total: rooms.length, similar, playing: playing.sort((a, b) => b.at - a.at).slice(0, MAX_PLAYING).map((r) => r.sum) };
  }

  join(conn: Conn, code: string): Room | 'room_not_found' | 'room_full' {
    const room = this.rooms.get(code);
    if (!room || room.isBarred(conn.identity.userId)) return 'room_not_found';
    // Sieges check the team first (joinSiege).
    if (room.siege && room.seatOf(conn.identity.userId) < 0) return 'room_not_found';
    if (room.seatOf(conn.identity.userId) < 0 && !room.canEnter()) return 'room_full';
    this.bind(conn, room);
    return room;
  }

  /** A seat in a siege of the world map; the first one to come opens the room. */
  joinSiege(conn: Conn, ticket: SiegeTicket, store: SiegeStore): Room | 'server_full' | 'room_full' {
    const id = conn.identity.userId;
    let room = this.rooms.get(this.sieges.get(ticket.id) ?? '');
    if (!room) {
      if (this.rooms.size >= (this.opts.maxRooms ?? 500)) return 'server_full';
      room = new Room(this.newCode(), conn.identity, false, this.store, this.opts, getMode('siege')!, { map: ticket.map, slotsPerTeam: SIEGE_SLOTS, ai: ticket.ai }, { name: `Siege: ${ticket.info.building}` }, { ticket, store });
      this.rooms.set(room.code, room);
      this.sieges.set(ticket.id, room.code);
    }
    if (room.seatOf(id) < 0 && !room.hasPlace(ticket.side)) return 'room_full';
    this.bind(conn, room, undefined, ticket.side);
    // The attackers decide when it starts, whoever came first.
    room.attackerHosts();
    return room;
  }

  /** Look on at a public match; whoever is in another room leaves it first. */
  watch(conn: Conn, code: string): boolean {
    const id = conn.identity.userId;
    const room = this.rooms.get(code);
    if (!room || this.roomOf(id) === room) return false;
    this.leave(id);
    if (!room.watch(conn)) return false;
    this.watching.set(id, code);
    return true;
  }

  private unwatch(userId: string): void {
    const code = this.watching.get(userId);
    if (!code) return;
    this.rooms.get(code)?.unwatch(userId);
    this.watching.delete(userId);
  }

  private bind(conn: Conn, room: Room, seat?: number, side?: Team) {
    this.unwatch(conn.identity.userId);
    const prev = this.roomOf(conn.identity.userId);
    if (prev && prev !== room) this.leave(conn.identity.userId);
    this.byUser.set(conn.identity.userId, room.code);
    room.join(conn, seat, side);
  }

  /** Reconnect: put a returning socket back into its room (if the seat still exists). */
  resume(conn: Conn): Room | null {
    const room = this.roomOf(conn.identity.userId);
    if (!room || room.seatOf(conn.identity.userId) < 0) return null;
    room.join(conn);
    return room;
  }

  /** Host removes a player from their lobby. */
  kick(userId: string, seat: number): RoomError | null {
    const room = this.roomOf(userId);
    const out = room?.kick(userId, seat);
    if (!room || !out) return null;
    if (typeof out !== 'string') return out;
    this.byUser.delete(out);
    return null;
  }

  leave(userId: string): void {
    this.dequeue(userId);
    this.unwatch(userId);
    const room = this.roomOf(userId);
    if (!room) return;
    room.leave(userId);
    this.byUser.delete(userId); // leaving a match is final; only a lost connection is resumed
    this.cleanup(room);
  }

  disconnect(userId: string): void {
    this.dequeue(userId);
    this.unwatch(userId);
    const room = this.roomOf(userId);
    if (!room) return;
    room.disconnect(userId);
    if (room.seatOf(userId) < 0) this.byUser.delete(userId);
    this.cleanup(room);
  }

  // ---------------- quick match ----------------
  /** Seats a quick match of this mode needs (its standard layout). */
  needed(modeId: ModeId): number {
    const mode = getMode(modeId)!;
    const c = defaultChoices(mode);
    return slotTeams(c.teamCount, c.slotsPerTeam).length;
  }

  enqueue(conn: Conn, modeId: ModeId, now = Date.now()): 'bad_settings' | 'closed' | null {
    const mode = getMode(modeId);
    if (!mode?.online?.quick) return 'bad_settings';
    if (this.rules.closedModes.includes(modeId)) return 'closed';
    this.dequeue(conn.identity.userId);
    const q = this.queues.get(modeId) ?? [];
    q.push({ conn, since: now });
    this.queues.set(modeId, q);
    if (q.length >= this.needed(modeId)) this.openQuick(modeId, q.length);
    else this.broadcastQueue(modeId, now);
    return null;
  }

  /** Open a quick room for the first `count` players of a queue; seats are shuffled (random teams). */
  private openQuick(modeId: ModeId, count: number) {
    const q = this.queues.get(modeId) ?? [];
    const group = q.splice(0, Math.min(count, this.needed(modeId)));
    if (group.length === 0) return;
    const room = this.create(group[0].conn, modeId, {}, true);
    if (typeof room === 'string') {
      const closed = room === 'closed';
      for (const w of group) w.conn.send({ t: 'error', code: closed ? 'closed' : 'server_full', message: closed ? CLOSED_TEXT : 'Server is full, try again soon.' });
      return;
    }
    // Shuffle seat order so teams are random; the first player was seated by create().
    const order = room.seats.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    room.update(group[0].conn.identity.userId, { seat: order[0] });
    // Every other seat is empty now, so order[1..] are free.
    group.slice(1).forEach((w, k) => this.bind(w.conn, room, order[k + 1]));
    this.broadcastQueue(modeId);
  }

  dequeue(userId: string): void {
    for (const [modeId, q] of this.queues) {
      const i = q.findIndex((w) => w.conn.identity.userId === userId);
      if (i >= 0) {
        q.splice(i, 1);
        this.broadcastQueue(modeId);
      }
    }
  }

  private broadcastQueue(modeId: ModeId, now = Date.now()) {
    const q = this.queues.get(modeId) ?? [];
    const fill = this.opts.queueFillMs ?? QUEUE_FILL_MS;
    const fillInMs = q.length >= 2 ? Math.max(0, q[0].since + fill - now) : null;
    for (const w of q) w.conn.send({ t: 'queue', waiting: q.length, mode: modeId, needed: this.needed(modeId), fillInMs });
  }

  /** CPU fill: queues where ≥ 2 players have waited long enough open with the players present. */
  private fillQueues(now: number) {
    const fill = this.opts.queueFillMs ?? QUEUE_FILL_MS;
    for (const [modeId, q] of this.queues) {
      if (q.length >= 2 && now - q[0].since >= fill) this.openQuick(modeId, q.length);
    }
  }

  private cleanup(room: Room) {
    if (room.seats.every((s) => s === null)) {
      room.close('empty');
      this.forget(room);
    }
  }

  private forget(room: Room) {
    this.rooms.delete(room.code);
    if (room.siege) this.sieges.delete(room.siege.ticket.id);
  }

  /** Periodic housekeeping: forfeits, idle rooms (2 min with nobody connected). */
  sweep(now = Date.now()): void {
    this.fillQueues(now);
    for (const room of this.rooms.values()) {
      room.sweep(now);
      if (room.abandoned(now)) room.giveUpSiege();
      if (room.abandoned(now) || (room.isEmpty() && now - room.lastActive > 120_000 && room.phase !== 'PLAYING')) this.closeRoom(room.code, 'idle');
    }
  }

  /** Admin: close a room and free its seats. Players get `room.closed` with the reason. */
  closeRoom(code: string, reason: string): boolean {
    const room = this.rooms.get(code);
    if (!room) return false;
    for (const s of room.seats) if (s && this.byUser.get(s.identity.userId) === code) this.byUser.delete(s.identity.userId);
    room.close(reason);
    this.forget(room);
    return true;
  }

  /** Host changes the lobby settings: a closed room type cannot be switched on. */
  changeSettings(userId: string, patch: Partial<RoomSettings>): RoomError | null {
    const room = this.roomOf(userId);
    if (!room) return null;
    if (patch.room && patch.room !== room.settings.room && this.rules.closedRooms.includes(patch.room)) return { code: 'closed', message: CLOSED_TEXT };
    return room.changeSettings(userId, patch);
  }

  /** Admin: everyone waiting in the quick-match queue. */
  queued(): Identity[] {
    return [...this.queues.values()].flatMap((q) => q.map((w) => w.conn.identity));
  }

  /** Admin: code of the room a user is seated in. */
  roomCodeOf(userId: string): string | null {
    return this.byUser.get(userId) ?? null;
  }

  stats() {
    return { rooms: this.rooms.size, playing: [...this.rooms.values()].filter((r) => r.phase === 'PLAYING').length, queued: this.queued().length };
  }

  shutdown(): void {
    for (const room of this.rooms.values()) room.close('server_restart');
    this.rooms.clear();
  }
}

export type { Identity };
