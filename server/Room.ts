import { newSeed } from '../src/game/core/rng';
import type { Receiver, SnapshotEncoder } from '../src/game/net/binary';
import type { BotTypeId } from '../src/game/config/botTypes';
import type { ToolId } from '../src/game/config/tools';
import type { CharacterId } from '../src/game/config/characters';
import type { StyleId } from '../src/game/config/styles';
import { EMOTE_GAP_MS } from '../src/game/config/emotes';
import { buildConfig, cpuSlot, drawFighters, normalizeChoices, slotTeams, validateChoices } from '../src/game/modes/build';
import { computeRewards } from '../src/game/modes/rewards';
import type { ModeChoices, ModeDef, Reward } from '../src/game/modes/types';
import type { ServerErrorCode as ErrorCode, RoomSettings, RoomView, SeatView, ServerMsg } from '../src/game/net/protocol';
import type { MatchResults } from '../src/game/sim/match';
import type { Team, WeaponId } from '../src/game/sim/types';
import type { Identity } from './auth';
import { MatchRunner, type RunnerOptions } from './MatchRunner';
import type { MatchStore } from './persistence';

export interface Conn {
  send(m: ServerMsg): void;
  /** Send a binary packet; false when the line is too congested to take it. */
  raw?(b: Uint8Array): boolean;
  identity: Identity;
}

interface Seat {
  identity: Identity;
  conn: Conn | null;
  weapon: WeaponId;
  character: CharacterId | null;
  style: StyleId;
  squad?: BotTypeId[];
  tools?: ToolId[];
  ready: boolean;
  wantsRematch: boolean;
  disconnectedAt: number;
  rx: Receiver;
}

export interface RoomOptions extends RunnerOptions { forfeitAfterMs?: number }

export type RoomError = { code: ErrorCode; message: string };

const settingsOf = (c: ModeChoices): RoomSettings => ({
  map: c.map, objective: c.objective, teamCount: c.teamCount, slotsPerTeam: c.slotsPerTeam, bots: c.bots,
  timerSeconds: c.timerSeconds, scoreLimit: c.scoreLimit, ai: c.ai, dummy: c.dummy,
});

/**
 * One private or quick-match room for one game mode (INKDOM_Game_Modes_Plan.md §5, §8):
 * lobby (seats, weapons, ready, host settings) → match → results → rematch.
 * Seat index = player slot of the MatchConfig; empty seats are played by the CPU.
 */
export class Room {
  phase: RoomView['phase'] = 'LOBBY';
  seats: (Seat | null)[];
  settings: RoomSettings;
  hostId: string;
  runner: MatchRunner | null = null;
  lastActive = Date.now();
  readonly createdAt = Date.now();
  private disconnects = 0;
  /** Players the host removed: they cannot come back. */
  private barred = new Set<string>();
  /** Player slot of each seat in the running match (-1 = not in it): players-only matches leave empty seats out. */
  private slots: number[] = [];
  readonly name: string;
  readonly open: boolean;

  constructor(
    readonly code: string,
    host: Identity,
    readonly quick: boolean,
    private store: MatchStore,
    private opts: RoomOptions = {},
    readonly mode: ModeDef,
    settings: Partial<RoomSettings> = {},
    listing: { open?: boolean; name?: string } = {},
  ) {
    this.open = !quick && listing.open === true;
    this.name = listing.name || `${host.name}'s room`;
    this.hostId = host.userId;
    this.settings = settingsOf(normalizeChoices(mode, settings, 0));
    this.seats = Array.from({ length: this.seatTeams().length }, () => null);
  }

  seatTeams(): Team[] {
    return slotTeams(this.settings.teamCount, this.settings.slotsPerTeam);
  }

  isEmpty(): boolean {
    return this.seats.every((s) => !s || !s.conn);
  }

  isFull(): boolean {
    return this.seats.every((s) => s);
  }

  humans(): number {
    return this.seats.filter((s) => s).length;
  }

  seatOf(userId: string): number {
    return this.seats.findIndex((s) => s?.identity.userId === userId);
  }

  /** Empty seat on the team with the fewest humans (keeps teams balanced as players arrive). */
  private freeSeat(): number {
    const teams = this.seatTeams();
    let best = -1;
    let bestCount = Infinity;
    this.seats.forEach((s, i) => {
      if (s) return;
      const count = this.seats.filter((o, j) => o && teams[j] === teams[i]).length;
      if (count < bestCount) { best = i; bestCount = count; }
    });
    return best;
  }

  /** Join or re-join (same user takes back their seat). Returns false when full. */
  join(conn: Conn, seatIndex?: number): boolean {
    const id = conn.identity.userId;
    let i = this.seatOf(id);
    if (i >= 0) {
      const seat = this.seats[i]!;
      seat.conn = conn;
      seat.disconnectedAt = 0;
      seat.rx = { own: null };
      if (this.runner) this.runner.setControlled(this.slots[i], true);
    } else {
      if (this.phase !== 'LOBBY' || this.barred.has(id)) return false;
      i = seatIndex !== undefined && seatIndex < this.seats.length && !this.seats[seatIndex] ? seatIndex : this.freeSeat();
      if (i < 0) return false;
      this.seats[i] = { identity: conn.identity, conn, weapon: 'PISTOL', character: null, style: 'street', ready: false, wantsRematch: false, disconnectedAt: 0, rx: { own: null } };
    }
    this.lastActive = Date.now();
    this.broadcastRoom();
    if (this.runner) this.sendStart(conn, i);
    return true;
  }

  /** Explicit leave: frees the seat in the lobby, hands the boss to the AI during a match. */
  leave(userId: string): void {
    const i = this.seatOf(userId);
    if (i < 0) return;
    if (this.phase === 'PLAYING') {
      this.disconnect(userId);
      this.seats[i]!.disconnectedAt = 1; // leaving = immediate forfeit to the AI
      return;
    }
    this.seats[i] = null;
    this.keepHost();
    for (const s of this.seats) if (s) { s.ready = false; s.wantsRematch = false; }
    if (this.phase === 'ENDED') this.phase = 'LOBBY';
    this.broadcastRoom();
  }

  /** Socket closed without leaving: keep the seat for reconnection, AI takes over meanwhile. */
  disconnect(userId: string): void {
    const i = this.seatOf(userId);
    if (i < 0) return;
    const seat = this.seats[i]!;
    seat.conn = null;
    seat.disconnectedAt = Date.now();
    if (this.runner) {
      this.disconnects++;
      this.runner.setControlled(this.slots[i], false);
    } else if (this.phase === 'LOBBY') {
      this.seats[i] = null; // a lobby seat is not held
      this.keepHost();
    }
    this.broadcastRoom();
  }

  /** The host left: the next seated player takes over. */
  private keepHost(): void {
    if (this.seatOf(this.hostId) < 0) this.hostId = this.seats.find((s) => s?.conn)?.identity.userId ?? this.hostId;
  }

  isBarred(userId: string): boolean {
    return this.barred.has(userId);
  }

  /** Host only: remove a player from the lobby. Returns their user id. */
  kick(userId: string, seat: number): string | RoomError {
    if (userId !== this.hostId) return { code: 'not_host', message: 'Only the host can remove players.' };
    const target = this.seats[seat];
    if (this.phase !== 'LOBBY' || !target || target.identity.userId === userId) return { code: 'bad_message', message: 'That player cannot be removed now.' };
    const id = target.identity.userId;
    this.barred.add(id);
    target.conn?.send({ t: 'room.closed', reason: 'kicked' });
    this.leave(id);
    return id;
  }

  /** Can someone from the room list still take a seat? */
  joinable(): boolean {
    return this.open && this.phase === 'LOBBY' && !this.isFull() && !this.isEmpty();
  }

  update(userId: string, u: { weapon?: WeaponId; character?: CharacterId | null; style?: StyleId; squad?: BotTypeId[]; tools?: ToolId[]; ready?: boolean; seat?: number }): RoomError | null {
    const i = this.seatOf(userId);
    if (i < 0 || this.phase !== 'LOBBY') return null;
    const seat = this.seats[i]!;
    if (u.seat !== undefined && u.seat !== i) {
      if (u.seat >= this.seats.length) return { code: 'bad_message', message: 'No such seat.' };
      const other = this.seats[u.seat];
      // Two-seat rooms swap (choosing a side in a duel or siege); bigger rooms move to empty seats.
      if (other && this.seats.length !== 2) return { code: 'room_full', message: 'That seat is taken.' };
      this.seats[u.seat] = seat;
      this.seats[i] = other;
      for (const s of this.seats) if (s) s.ready = false;
    }
    if (u.weapon) seat.weapon = u.weapon;
    if (u.character !== undefined) seat.character = u.character;
    if (u.style) seat.style = u.style;
    if (u.squad) seat.squad = u.squad;
    if (u.tools) seat.tools = u.tools;
    if (u.ready !== undefined) seat.ready = u.ready;
    this.lastActive = Date.now();
    this.broadcastRoom();
    if (this.autoStartReady()) this.startMatch();
    return null;
  }

  /** Host only: change the mode settings. Seated players keep their seat index where it still exists. */
  changeSettings(userId: string, patch: Partial<RoomSettings>): RoomError | null {
    if (userId !== this.hostId) return { code: 'not_host', message: 'Only the host can change the settings.' };
    if (this.phase !== 'LOBBY') return null;
    if (this.quick) return { code: 'bad_settings', message: 'Quick-match rooms use the standard settings.' };
    const next = normalizeChoices(this.mode, { ...this.settings, ...patch }, 0);
    for (const [k, v] of Object.entries(patch)) {
      if ((next as unknown as Record<string, unknown>)[k] !== v) return { code: 'bad_settings', message: `${k} = ${String(v)} is not available for ${this.mode.title}.` };
    }
    const teams = slotTeams(next.teamCount, next.slotsPerTeam);
    const seated = this.seats.map((s, i) => ({ s, i })).filter((x) => x.s) as { s: Seat; i: number }[];
    if (seated.length > teams.length) return { code: 'bad_settings', message: `${seated.length} players are seated; that layout has ${teams.length} seats.` };
    const seats: (Seat | null)[] = Array.from({ length: teams.length }, () => null);
    const moved: Seat[] = [];
    for (const { s, i } of seated) {
      if (i < seats.length) seats[i] = s;
      else moved.push(s);
    }
    for (const s of moved) seats[seats.indexOf(null)] = s;
    for (const s of seats) if (s) s.ready = false;
    this.seats = seats;
    this.settings = settingsOf(next);
    this.lastActive = Date.now();
    this.broadcastRoom();
    return null;
  }

  /** Host only: start with the CPU in every empty seat. */
  hostStart(userId: string): RoomError | null {
    if (userId !== this.hostId) return { code: 'not_host', message: 'Only the host can start the match.' };
    if (this.phase !== 'LOBBY') return null;
    if (this.humans() < 2) return { code: 'not_ready', message: 'At least two players are needed to start an online match.' };
    if (this.seats.some((s) => s && (!s.ready || !s.conn))) return { code: 'not_ready', message: 'Every seated player must be ready.' };
    this.startMatch();
    return null;
  }

  /** Full rooms start when everyone is ready; quick rooms (CPU-filled) start when all humans are. */
  private autoStartReady(): boolean {
    const seated = this.seats.filter((s): s is Seat => !!s);
    if (seated.length < 2 || !seated.every((s) => s.ready && s.conn)) return false;
    return this.quick || this.isFull();
  }

  rematch(userId: string): void {
    const i = this.seatOf(userId);
    if (i < 0 || this.phase !== 'ENDED') return;
    this.seats[i]!.wantsRematch = true;
    this.broadcastRoom();
    const seated = this.seats.filter((s): s is Seat => !!s);
    if (seated.length >= 2 && seated.every((s) => s.wantsRematch && s.conn)) {
      // Siege swaps sides for fairness; symmetric modes keep the seats.
      if (this.settings.objective === 'SIEGE') this.seats = [...this.seats.slice(this.seats.length / 2), ...this.seats.slice(0, this.seats.length / 2)];
      for (const s of seated) s.wantsRematch = false;
      this.startMatch();
    }
  }

  /** Show an emotion to everybody in the room. */
  emote(userId: string, e: number): void {
    const i = this.seatOf(userId);
    const now = Date.now();
    if (i < 0 || now - (this.emotedAt.get(userId) ?? 0) < EMOTE_GAP_MS) return;
    this.emotedAt.set(userId, now);
    this.broadcast({ t: 'emote', seat: i, slot: this.phase === 'PLAYING' ? this.slots[i] ?? -1 : -1, e });
  }
  private emotedAt = new Map<string, number>();

  input(userId: string, bits: number, seq: number): void {
    const i = this.seatOf(userId);
    if (i < 0 || !this.runner || this.phase !== 'PLAYING') return;
    this.runner.pushInput(this.slots[i], bits, seq);
  }

  /** Names by player slot. */
  names(): string[] {
    return this.seats.filter((_, i) => this.slots[i] >= 0).map((s) => s?.identity.name ?? 'CPU');
  }

  choices(): ModeChoices {
    return { ...this.settings, slots: this.seats.map((s, i) => (s
      ? { controller: 'HUMAN', weapon: s.weapon, style: s.style, ...(s.character ? { character: s.character } : {}), ...(s.squad ? { squad: s.squad } : {}), ...(s.tools ? { tools: s.tools } : {}) }
      : cpuSlot(i))) };
  }

  private startMatch(): void {
    const choices = this.choices();
    const errors = validateChoices(this.mode, choices, { online: true });
    if (errors.length) {
      this.broadcast({ t: 'error', code: 'bad_settings', message: `Cannot start: ${errors.join(', ')}` });
      return;
    }
    const config = drawFighters(buildConfig(this.mode, choices));
    this.runner?.stop();
    let n = 0;
    this.slots = this.seats.map((s) => (this.mode.playersOnly && !s ? -1 : n++));
    this.phase = 'PLAYING';
    this.disconnects = 0;
    this.runner = new MatchRunner(config, newSeed(), (enc) => this.sendSnapshot(enc), (r) => this.finish(r), this.opts);
    for (const s of this.seats) if (s) { s.ready = false; s.rx = { own: null }; }
    this.seats.forEach((s, i) => { if (s && !s.conn) this.runner!.setControlled(this.slots[i], false); });
    this.broadcastRoom();
    this.seats.forEach((s, i) => { if (s?.conn) this.sendStart(s.conn, i); });
    this.runner.start();
  }

  /** A line that is already backed up skips this one: late positions only add delay. */
  private sendSnapshot(enc: SnapshotEncoder): void {
    this.seats.forEach((s, i) => {
      if (!s?.conn?.raw || !this.runner) return;
      if (!s.conn.raw(enc.packet(s.rx, this.runner.own(this.slots[i])))) s.rx.own = null;
    });
  }

  private sendStart(conn: Conn, you: number) {
    const r = this.runner!;
    const config = structuredClone(r.state.config);
    conn.send({ t: 'start', seed: r.state.seed, config, you: this.slots[you], names: this.names(), timeLeftTicks: r.state.timeLeftTicks });
  }

  private finish(results: MatchResults): void {
    this.phase = 'ENDED';
    const rewards: (Reward | null)[] = this.seats.map((s, i) => (s ? computeRewards(results, this.mode, this.slots[i], { online: true, ai: this.settings.ai }) : null));
    // The clients look their reward up by player slot.
    this.broadcast({ t: 'end', results, rewards: this.slots.map((_, i) => i).filter((i) => this.slots[i] >= 0).map((i) => rewards[i]) });
    const teams = this.seatTeams();
    void this.store.save({
      roomCode: this.code,
      mode: this.mode.id,
      players: this.seats.map((s, i) => (s ? { userId: s.identity.userId, name: s.identity.name, guest: s.identity.guest, team: teams[i], xp: rewards[i]?.xp ?? 0 } : null)),
      results,
      disconnects: this.disconnects,
    });
    // Seats whose players never came back are released.
    this.seats = this.seats.map((s) => (s && !s.conn ? null : s));
    this.keepHost();
    this.runner = null;
    this.lastActive = Date.now();
    this.broadcastRoom();
  }

  /** Housekeeping: release long-disconnected seats outside a match. */
  sweep(now: number): void {
    const limit = this.opts.forfeitAfterMs ?? 180_000;
    this.seats.forEach((s, i) => {
      if (s && !s.conn && s.disconnectedAt && now - s.disconnectedAt > limit && this.phase !== 'PLAYING') {
        this.seats[i] = null;
        this.keepHost();
        this.broadcastRoom();
      }
    });
  }

  /** Everybody has been gone for a minute: no point in simulating the rest. */
  abandoned(now: number): boolean {
    return this.phase === 'PLAYING' && this.seats.every((s) => !s || (!s.conn && now - s.disconnectedAt > 60_000));
  }

  view(): RoomView {
    const teams = this.seatTeams();
    const seat = (s: Seat | null, i: number): SeatView | null => s && {
      userId: s.identity.userId, name: s.identity.name, side: teams[i], weapon: s.weapon, character: s.character, style: s.style, level: s.identity.level ?? 1, ready: s.ready, connected: !!s.conn, wantsRematch: s.wantsRematch,
    };
    return {
      code: this.code, name: this.name, open: this.open, phase: this.phase, hostId: this.hostId, quick: this.quick,
      mode: this.mode.id, settings: { ...this.settings }, seats: this.seats.map(seat), seatTeams: teams,
    };
  }

  broadcastRoom(): void {
    this.broadcast({ t: 'room', room: this.view() });
  }

  broadcast(m: ServerMsg): void {
    for (const s of this.seats) s?.conn?.send(m);
  }

  close(reason: string): void {
    this.runner?.stop();
    this.broadcast({ t: 'room.closed', reason });
  }
}
