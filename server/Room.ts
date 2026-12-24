import { newSeed } from '../src/game/core/rng';
import { buildConfig, normalizeChoices, slotTeams, validateChoices } from '../src/game/modes/build';
import { computeRewards } from '../src/game/modes/rewards';
import type { ModeChoices, ModeDef, Reward } from '../src/game/modes/types';
import type { ServerErrorCode as ErrorCode, RoomSettings, RoomView, SeatView, ServerMsg } from '../src/game/net/protocol';
import type { MatchResults } from '../src/game/sim/match';
import type { Team, WeaponId } from '../src/game/sim/types';
import type { Identity } from './auth';
import { MatchRunner } from './MatchRunner';
import type { MatchStore } from './persistence';

export interface Conn { send(m: ServerMsg): void; identity: Identity }

interface Seat {
  identity: Identity;
  conn: Conn | null;
  weapon: WeaponId;
  ready: boolean;
  wantsRematch: boolean;
  disconnectedAt: number;
}

export interface RoomOptions { timerSeconds?: number; speed?: number; forfeitAfterMs?: number }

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

  constructor(
    readonly code: string,
    host: Identity,
    readonly quick: boolean,
    private store: MatchStore,
    private opts: RoomOptions = {},
    readonly mode: ModeDef,
    settings: Partial<RoomSettings> = {},
  ) {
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
      if (this.runner) this.runner.setControlled(i, true);
    } else {
      if (this.phase !== 'LOBBY') return false;
      i = seatIndex !== undefined && seatIndex < this.seats.length && !this.seats[seatIndex] ? seatIndex : this.freeSeat();
      if (i < 0) return false;
      this.seats[i] = { identity: conn.identity, conn, weapon: 'PISTOL', ready: false, wantsRematch: false, disconnectedAt: 0 };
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
    if (this.hostId === userId) this.hostId = this.seats.find((s) => s)?.identity.userId ?? this.hostId;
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
      this.runner.setControlled(i, false);
    } else if (this.phase === 'LOBBY') {
      this.seats[i] = null; // a lobby seat is not held
      if (this.hostId === userId) this.hostId = this.seats.find((s) => s)?.identity.userId ?? this.hostId;
    }
    this.broadcastRoom();
  }

  update(userId: string, u: { weapon?: WeaponId; ready?: boolean; seat?: number }): RoomError | null {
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
      if (this.settings.objective === 'SIEGE' && this.seats.length === 2) this.seats.reverse();
      for (const s of seated) s.wantsRematch = false;
      this.startMatch();
    }
  }

  input(userId: string, bits: number): void {
    const i = this.seatOf(userId);
    if (i < 0 || !this.runner || this.phase !== 'PLAYING') return;
    this.runner.pushInput(i, bits);
  }

  names(): string[] {
    return this.seats.map((s) => s?.identity.name ?? 'CPU');
  }

  choices(): ModeChoices {
    return { ...this.settings, slots: this.seats.map((s) => (s ? { controller: 'HUMAN', weapon: s.weapon } : { controller: 'CPU', weapon: 'SHOTGUN' })) };
  }

  private startMatch(): void {
    const choices = this.choices();
    const errors = validateChoices(this.mode, choices, { online: true });
    if (errors.length) {
      this.broadcast({ t: 'error', code: 'bad_settings', message: `Cannot start: ${errors.join(', ')}` });
      return;
    }
    const config = buildConfig(this.mode, choices);
    this.runner?.stop();
    this.phase = 'PLAYING';
    this.disconnects = 0;
    this.runner = new MatchRunner(config, newSeed(), (m) => this.broadcast(m), (r) => this.finish(r), this.opts);
    for (const s of this.seats) if (s) s.ready = false;
    this.seats.forEach((s, i) => { if (s && !s.conn) this.runner!.setControlled(i, false); });
    this.broadcastRoom();
    this.seats.forEach((s, i) => { if (s?.conn) this.sendStart(s.conn, i); });
    this.runner.start();
  }

  private sendStart(conn: Conn, you: number) {
    const r = this.runner!;
    const config = structuredClone(r.state.config);
    conn.send({ t: 'start', seed: r.state.seed, config, you, names: this.names(), timeLeftTicks: r.state.timeLeftTicks });
  }

  private finish(results: MatchResults): void {
    this.phase = 'ENDED';
    const rewards: (Reward | null)[] = this.seats.map((s, i) => (s ? computeRewards(results, this.mode, i, { online: true, ai: this.settings.ai }) : null));
    this.broadcast({ t: 'end', results, rewards });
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
        this.broadcastRoom();
      }
    });
  }

  view(): RoomView {
    const teams = this.seatTeams();
    const seat = (s: Seat | null, i: number): SeatView | null => s && {
      userId: s.identity.userId, name: s.identity.name, side: teams[i], weapon: s.weapon, ready: s.ready, connected: !!s.conn, wantsRematch: s.wantsRematch,
    };
    return {
      code: this.code, phase: this.phase, hostId: this.hostId, quick: this.quick,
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
