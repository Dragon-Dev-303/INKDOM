import type { PowerTable } from '../src/game/config/power';
import { newSeed } from '../src/game/core/rng';
import type { Receiver, SnapshotEncoder } from '../src/game/net/binary';
import type { BotTypeId } from '../src/game/config/botTypes';
import type { ToolId } from '../src/game/config/tools';
import type { CharacterId } from '../src/game/config/characters';
import type { StyleId } from '../src/game/config/styles';
import { EMOTE_GAP_MS } from '../src/game/config/emotes';
import { buildConfig, cpuSlot, drawFighters, normalizeChoices, slotTeams, validateChoices } from '../src/game/modes/build';
import { computeRewards, lateReward } from '../src/game/modes/rewards';
import type { ModeChoices, ModeDef, Reward } from '../src/game/modes/types';
import type { ServerErrorCode as ErrorCode, LiveStatus, RoomSettings, RoomView, SeatView, ServerMsg } from '../src/game/net/protocol';
import type { MatchResults } from '../src/game/sim/match';
import type { PlayerSlot, Team, WeaponId } from '../src/game/sim/types';
import type { Identity } from './auth';
import { MatchRunner, type RunnerOptions } from './MatchRunner';
import type { MatchStore } from './persistence';
import type { SiegeStore, SiegeTicket } from './sieges';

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
  /** Play time of the match when this player came in (0 = from the start). */
  joinedAt: number;
  rx: Receiver;
}

/** `disconnectedAt` of somebody who left on purpose: the seat is free for others. */
const LEFT = 1;
/** People who may look on at one match. */
const MAX_WATCHERS = 40;

export interface RoomOptions extends RunnerOptions {
  forfeitAfterMs?: number;
  /** Test servers at home: every blade may be used in Blade Masters. The internet server leaves this off. */
  allBlades?: boolean;
  /** Strength of fighters and bots (admin panel); the admin can change it while the server runs. */
  power?: PowerTable;
}

/** Bosses per side in a siege of the world map: the attacker and a friend, against two defenders. */
export const SIEGE_SLOTS = 2;

export type RoomError = { code: ErrorCode; message: string };

const settingsOf = (c: ModeChoices): RoomSettings => ({
  arms: c.arms,
  map: c.map, room: c.room, objective: c.objective, teamCount: c.teamCount, slotsPerTeam: c.slotsPerTeam, bots: c.bots, noBots: c.noBots,
  timerSeconds: c.timerSeconds, scoreLimit: c.scoreLimit, ai: c.ai, dummy: c.dummy,
});

/**
 * One private or quick-match room for one game mode (INKDOM_Game_Modes_Plan.md §5, §8):
 * lobby (seats, weapons, ready, host settings) → match → results → rematch.
 * Seat index = player slot of the MatchConfig; empty seats are played by the CPU, or stay empty
 * in rooms without bots.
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
  /** Player slot of each seat in the running match (-1 = not in it): matches without bots leave empty seats out. */
  private slots: number[] = [];
  private watchers = new Map<string, { conn: Conn; rx: Receiver }>();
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
    /** This room decides about a building (sieges.ts). */
    readonly siege: { ticket: SiegeTicket; store: SiegeStore } | null = null,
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

  /** A free seat of one side, also in the running battle. -1 = none. */
  private sideSeat(side: Team): number {
    const teams = this.seatTeams();
    const free = this.phase === 'PLAYING' ? this.openSeats() : this.seats.flatMap((s, i) => (s ? [] : [i]));
    return free.find((i) => teams[i] === side) ?? -1;
  }

  /** Is there a place for this side (sieges)? */
  hasPlace(side: Team): boolean {
    return this.sideSeat(side) >= 0;
  }

  /** Join or re-join (same user takes back their seat). `side` = only a seat of that team. Returns false when full. */
  join(conn: Conn, seatIndex?: number, side?: Team): boolean {
    const id = conn.identity.userId;
    let i = this.seatOf(id);
    if (i >= 0) {
      const seat = this.seats[i]!;
      seat.conn = conn;
      seat.disconnectedAt = 0;
      seat.rx = { own: null };
      if (this.runner) this.runner.setControlled(this.slots[i], true);
    } else {
      if (this.barred.has(id)) return false;
      if (side) seatIndex = this.sideSeat(side);
      if (seatIndex === -1) return false;
      if (this.phase === 'PLAYING') return this.joinMatch(conn, side);
      if (this.phase !== 'LOBBY') return false;
      i = seatIndex !== undefined && seatIndex < this.seats.length && !this.seats[seatIndex] ? seatIndex : this.freeSeat();
      if (i < 0) return false;
      this.seats[i] = { identity: conn.identity, conn, weapon: 'PISTOL', character: null, style: 'street', ready: false, wantsRematch: false, disconnectedAt: 0, joinedAt: 0, rx: { own: null } };
    }
    this.lastActive = Date.now();
    this.broadcastRoom();
    if (this.runner) this.sendStart(conn, i);
    return true;
  }

  /** Seats of the running match a new player can take: played by the CPU, given up, or (no bots) empty. */
  private openSeats(): number[] {
    const r = this.runner;
    if (this.phase !== 'PLAYING' || !r || r.state.phase === 'ENDED' || this.quick) return [];
    const teams = this.seatTeams();
    return this.seats.flatMap((s, i) => ((!s || (!s.conn && s.disconnectedAt === LEFT)) && (this.slots[i] >= 0 || (this.settings.noBots && r.state.teams.includes(teams[i]))) ? [i] : []));
  }

  /** Can somebody new come in now, before or during the match? */
  canEnter(): boolean {
    return this.phase === 'LOBBY' ? !this.isFull() : this.openSeats().length > 0;
  }

  /** Enter the running match on the side with the fewest people. */
  private joinMatch(conn: Conn, side?: Team): boolean {
    const teams = this.seatTeams();
    const people = (i: number) => this.seats.filter((s, j) => s?.conn && teams[j] === teams[i]).length;
    // An existing fighter before a new one.
    const i = this.openSeats().filter((x) => !side || teams[x] === side).sort((a, b) => people(a) - people(b) || (this.slots[b] >= 0 ? 1 : 0) - (this.slots[a] >= 0 ? 1 : 0) || a - b)[0];
    if (i === undefined) return false;
    const r = this.runner!;
    let slot = this.slots[i];
    if (slot < 0) {
      slot = r.addPlayer({ team: teams[i], weapon: 'PISTOL', controller: 'HUMAN', bots: 0 });
      this.slots[i] = slot;
    } else r.setControlled(slot, true);
    const p: PlayerSlot = r.state.config.players[slot];
    this.seats[i] = {
      identity: conn.identity, conn, weapon: p.weapon, character: p.character ?? null, style: p.style ?? 'street',
      ready: false, wantsRematch: false, disconnectedAt: 0, joinedAt: Math.max(1, r.state.playTicks), rx: { own: null },
    };
    this.keepHost();
    this.lastActive = Date.now();
    const joined: ServerMsg = { t: 'joined', slot, name: conn.identity.name, player: structuredClone(p) };
    for (const s of this.seats) if (s?.conn && s.conn !== conn) s.conn.send(joined);
    for (const w of this.watchers.values()) w.conn.send(joined);
    this.broadcastRoom();
    this.sendStart(conn, i);
    return true;
  }

  /** Look on at a public match. */
  watch(conn: Conn): boolean {
    const r = this.runner;
    if (!this.open || this.phase !== 'PLAYING' || !r || r.state.phase === 'ENDED' || this.watchers.size >= MAX_WATCHERS || this.barred.has(conn.identity.userId)) return false;
    this.watchers.set(conn.identity.userId, { conn, rx: { own: null } });
    this.sendStart(conn, -1);
    return true;
  }

  unwatch(userId: string): void {
    this.watchers.delete(userId);
  }

  /** How the running match stands, for the room list. */
  live(): LiveStatus | undefined {
    const s = this.runner?.state;
    if (this.phase !== 'PLAYING' || !s) return undefined;
    return {
      score: s.teams.map((team) => ({ team, points: Math.floor(s.score[team]) })),
      capture: this.settings.objective === 'SIEGE' ? s.capture.progress : null,
      left: s.config.rules.timerSeconds > 0 ? Math.ceil(s.timeLeftTicks / 60) : null,
      round: s.rounds?.n ?? null,
      open: this.openSeats().length,
      watching: this.watchers.size,
    };
  }

  /** People connected right now. */
  present(): number {
    return this.seats.filter((s) => s?.conn).length;
  }

  /** Explicit leave: frees the seat in the lobby, hands the boss to the AI during a match. */
  leave(userId: string): void {
    const i = this.seatOf(userId);
    if (i < 0) return;
    if (this.phase === 'PLAYING') {
      this.disconnect(userId);
      this.seats[i]!.disconnectedAt = LEFT; // leaving = immediate forfeit to the AI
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
    if (this.siege) this.attackerHosts();
  }

  /** Sieges: an attacker starts the battle, even if a defender was here first. */
  attackerHosts(): void {
    const teams = this.seatTeams();
    if (this.phase !== 'LOBBY' || teams[this.seatOf(this.hostId)] === 'ATTACKER') return;
    const i = this.seats.findIndex((s, x) => s?.conn && teams[x] === 'ATTACKER');
    if (i < 0) return;
    this.hostId = this.seats[i]!.identity.userId;
    this.broadcastRoom();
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
      const teams = this.seatTeams();
      if (this.siege && teams[u.seat] !== teams[i]) return { code: 'siege', message: 'In a siege everybody fights for their own team.' };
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
    if (this.siege) return { code: 'siege', message: 'The building decides the settings of a siege.' };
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

  /** Host only: start with the CPU in every empty seat (without bots: with those who are here). */
  hostStart(userId: string): RoomError | null {
    if (userId !== this.hostId) return { code: 'not_host', message: 'Only the host can start the match.' };
    if (this.phase !== 'LOBBY') return null;
    if (this.siege) {
      const teams = this.seatTeams();
      const here = (t: Team) => this.seats.some((s, i) => s && teams[i] === t);
      if (!here('ATTACKER')) return { code: 'siege', message: 'The attackers are not here yet.' };
      const wait = Math.ceil((this.siege.ticket.info.musterUntil - Date.now()) / 1000);
      if (wait > 0 && !here('DEFENDER')) return { code: 'siege', message: `The defenders still have ${wait} seconds to arrive.` };
    } else if (this.humans() < 2) return { code: 'not_ready', message: 'At least two players are needed to start an online match.' };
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
    if (this.siege) return; // the building has its owner now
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

  /** One value per player slot; seats and slots differ in rooms without bots. */
  private bySlot<T>(of: (s: Seat | null, seat: number) => T): T[] {
    const out: T[] = [];
    this.slots.forEach((slot, i) => { if (slot >= 0) out[slot] = of(this.seats[i], i); });
    return out;
  }

  /** Names by player slot. */
  names(): string[] {
    return this.bySlot((s) => s?.identity.name ?? 'CPU');
  }

  choices(): ModeChoices {
    return { ...this.settings, slots: this.seats.map((s, i) => (s
      ? { controller: 'HUMAN', weapon: s.weapon, style: s.style, ...(s.character ? { character: s.character } : {}), ...(s.squad ? { squad: s.squad } : {}), ...(s.tools ? { tools: s.tools } : {}) }
      : cpuSlot(i))) };
  }

  private startMatch(): void {
    if (this.siege) { void this.startSiege(); return; }
    this.launch();
  }

  private launching = false;
  /** The database has the last word: a siege that was called off is not played. */
  private async startSiege(): Promise<void> {
    if (this.launching) return;
    this.launching = true;
    const { ticket, store } = this.siege!;
    const ok = await store.start(ticket.id).catch(() => false);
    if (ok && this.phase === 'LOBBY') this.launch();
    else if (!ok) this.broadcast({ t: 'error', code: 'siege', message: 'This siege was called off.' });
    this.launching = false;
  }

  private launch(): void {
    const choices = this.choices();
    const errors = validateChoices(this.mode, choices, { online: true });
    if (errors.length) {
      this.broadcast({ t: 'error', code: 'bad_settings', message: `Cannot start: ${errors.join(', ')}` });
      return;
    }
    const config = drawFighters(buildConfig(this.mode, choices, this.opts.allBlades ? 'ALL' : 'DEFAULT'));
    config.power = this.opts.power;
    if (this.siege) for (const p of config.players) if (p.team === 'DEFENDER') p.bots = Math.min(p.bots, this.siege.ticket.garrison);
    this.runner?.stop();
    let n = 0;
    this.slots = this.seats.map((s) => (this.settings.noBots && !s ? -1 : n++));
    this.phase = 'PLAYING';
    this.disconnects = 0;
    this.runner = new MatchRunner(config, newSeed(), (enc) => this.sendSnapshot(enc), (r) => this.finish(r), this.opts);
    for (const s of this.seats) if (s) { s.ready = false; s.joinedAt = 0; s.rx = { own: null }; }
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
    for (const w of this.watchers.values()) if (w.conn.raw && !w.conn.raw(enc.packet(w.rx, { v: [], log: [] }))) w.rx.own = null;
  }

  private sendStart(conn: Conn, you: number) {
    const r = this.runner!;
    const config = structuredClone(r.state.config);
    conn.send({ t: 'start', seed: r.state.seed, config, you: this.slots[you] ?? -1, names: this.names(), timeLeftTicks: r.state.timeLeftTicks });
  }

  private finish(results: MatchResults): void {
    this.phase = 'ENDED';
    const rewards: (Reward | null)[] = this.seats.map((s, i) => (s
      ? lateReward(computeRewards(results, this.mode, this.slots[i], { online: true, ai: this.settings.ai }), s.joinedAt ? 1 - s.joinedAt / Math.max(1, results.durationSeconds * 60) : 1)
      : null));
    // The clients look their reward up by player slot.
    this.broadcast({ t: 'end', results, rewards: this.bySlot((_, i) => rewards[i]) });
    this.watchers.clear();
    const teams = this.seatTeams();
    if (this.siege) this.decide(results.winner === 'ATTACKER' ? 'attacker' : 'defender', results.durationSeconds);
    void this.store.save({
      roomCode: this.code,
      mode: this.mode.id,
      room: this.settings.room,
      players: this.bySlot((s, i) => (s ? { userId: s.identity.userId, name: s.identity.name, guest: s.identity.guest, team: teams[i], xp: rewards[i]?.xp ?? 0 } : null)),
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

  /** The result of a siege, for the world map. */
  private decide(winner: 'attacker' | 'defender', seconds: number): void {
    const { ticket, store } = this.siege!;
    const teams = this.seatTeams();
    const boss = (t: Team) => this.seats.find((s, i) => s && teams[i] === t)?.identity.name ?? 'Computer';
    void store.finish(ticket.id, { winner, seconds, attackerBoss: boss('ATTACKER'), defenderBoss: boss('DEFENDER') }).catch(() => false)
      .then((saved) => { if (!saved) this.broadcast({ t: 'notice', level: 'warn', message: 'The result of this siege could not be saved. The building keeps its owner.' }); });
  }

  /** Everybody walked out of a running siege: the building was held. */
  giveUpSiege(): void {
    if (this.siege && this.phase === 'PLAYING' && this.runner) this.decide('defender', this.runner.state.playTicks / 60);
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

  /** Admin: stop the match now; whoever leads wins (level = draw). The result is saved as usual. */
  endMatch(): boolean {
    if (this.phase !== 'PLAYING' || !this.runner) return false;
    this.runner.endNow();
    return true;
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
      mode: this.mode.id, settings: { ...this.settings }, seats: this.seats.map(seat), seatTeams: teams, ...(this.siege ? { siege: this.siege.ticket.info } : {}),
    };
  }

  broadcastRoom(): void {
    const m: ServerMsg = { t: 'room', room: this.view() };
    for (const s of this.seats) s?.conn?.send(m);
  }

  broadcast(m: ServerMsg): void {
    for (const s of this.seats) s?.conn?.send(m);
    for (const w of this.watchers.values()) w.conn.send(m);
  }

  close(reason: string): void {
    this.runner?.stop();
    this.broadcast({ t: 'room.closed', reason });
  }
}
