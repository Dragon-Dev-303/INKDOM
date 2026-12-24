/**
 * Online protocol v3: v2 plus floor doors, bot reserves and the two add-bot inputs (INKDOM_v2_Plan.md §4.2, INKDOM_Game_Modes_Plan.md §8). JSON messages over
 * one WebSocket, shared by the browser client and the Node game server. Pure types + validators:
 * no browser or Node APIs. Clients send intentions only (inputs, lobby choices); the server owns
 * the simulation, validates every setting against the mode registry and computes rewards.
 */
import { isModeId } from '../modes/registry';
import type { ModeChoices, ModeId, Reward } from '../modes/types';
import type { MatchResults } from '../sim/match';
import type { GameEvent, MatchConfig, Team, WeaponId } from '../sim/types';
import { AI_LEVELS, DUMMY_BEHAVIORS, MAP_IDS, OBJECTIVES, WEAPON_IDS } from '../sim/types';

export const PROTOCOL_VERSION = 5;
/** Server simulation rate and snapshot rate. */
export const SIM_HZ = 60;
export const SNAPSHOT_EVERY_TICKS = 2; // 30 Hz
export const MAX_MESSAGE_BYTES = 4096;

export type RoomPhase = 'LOBBY' | 'PLAYING' | 'ENDED';

/** Room settings = mode choices without the per-slot list (seats decide who plays). */
export type RoomSettings = Omit<ModeChoices, 'slots'>;

export interface SeatView {
  userId: string;
  name: string;
  /** Team of this seat (= seatTeams[index]). */
  side: Team;
  weapon: WeaponId;
  ready: boolean;
  connected: boolean;
  wantsRematch: boolean;
}

export interface RoomView {
  code: string;
  phase: RoomPhase;
  hostId: string;
  quick: boolean;
  mode: ModeId;
  settings: RoomSettings;
  /** Index = player slot. Empty seats are played by the CPU. */
  seats: (SeatView | null)[];
  /** Team of every seat (same length as seats). */
  seatTeams: Team[];
}

// ---------------- client → server ----------------
export type ClientMsg =
  | { t: 'hello'; v: number; token: string | null }
  | { t: 'room.create'; mode: ModeId; settings?: Partial<RoomSettings> }
  | { t: 'room.join'; code: string }
  | { t: 'queue.join'; mode: ModeId }
  | { t: 'queue.leave' }
  /** `seat` = move to that empty seat (changes team). */
  | { t: 'room.update'; weapon?: WeaponId; ready?: boolean; seat?: number }
  /** Host only, lobby only. */
  | { t: 'room.settings'; settings: Partial<RoomSettings> }
  /** Host only: start now; empty seats are played by the CPU. */
  | { t: 'room.start' }
  | { t: 'room.leave' }
  | { t: 'input'; seq: number; bits: number }
  | { t: 'rematch' }
  | { t: 'ping'; c: number };

// ---------------- server → client ----------------
export type ServerErrorCode =
  | 'bad_version' | 'unauthorized' | 'bad_message' | 'room_not_found' | 'room_full' | 'not_in_room'
  | 'already_in_room' | 'rate_limited' | 'server_full' | 'replaced' | 'maintenance' | 'banned' | 'kicked'
  | 'bad_settings' | 'not_host' | 'not_ready';

export type ServerMsg =
  | { t: 'welcome'; userId: string; name: string; guest: boolean }
  | { t: 'error'; code: ServerErrorCode; message: string }
  | { t: 'room'; room: RoomView }
  | { t: 'room.closed'; reason: string }
  /** Quick-match queue status: `waiting` players for `mode`, a room opens at `needed`. */
  | { t: 'queue'; waiting: number; mode: ModeId; needed: number; fillInMs: number | null }
  | { t: 'start'; seed: number; config: MatchConfig; you: number; names: string[]; timeLeftTicks: number }
  | { t: 'snap'; tick: number; s: EncodedState; ev: GameEvent[] }
  /** `rewards[seat]` = XP for each human seat (server-computed), null for CPU seats. */
  | { t: 'end'; results: MatchResults; rewards: (Reward | null)[] }
  | { t: 'pong'; c: number; s: number }
  /** Operator message from the admin panel (shown as a banner). */
  | { t: 'notice'; message: string; level: 'info' | 'warn' };

/** Compact snapshot (see codec.ts). */
export interface EncodedState {
  /** [tick, phaseCode, phaseTick, playTicks, timeLeftTicks, capProgress, capStateCode, capPeak, winnerTeamIdx, reasonIdx, cpuBits] */
  m: number[];
  /** One numeric array per fighter, see FIGHTER_FIELDS in codec.ts. */
  f: number[][];
  /** Objective state: team scores, squad orders per slot, CTF flags, territory zones, siege doors, reserves, added bots [owner, type]. */
  o?: { sc: number[]; sq: number[]; fl?: number[][]; zn?: number[][]; dr?: number[][]; sh?: number[][]; rs?: number[][]; ad?: number[][] };
}

// ---------------- validation (server side) ----------------
const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

/** Parse and validate an incoming client message; null if malformed. */
export function parseClientMsg(raw: string): ClientMsg | null {
  if (raw.length > MAX_MESSAGE_BYTES) return null;
  let d: unknown;
  try {
    d = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!d || typeof d !== 'object') return null;
  const m = d as Record<string, unknown>;
  switch (m.t) {
    case 'hello':
      return typeof m.v === 'number' && (m.token === null || (typeof m.token === 'string' && m.token.length < 4000)) ? { t: 'hello', v: m.v, token: m.token as string | null } : null;
    case 'queue.leave': case 'room.leave': case 'rematch': case 'room.start':
      return { t: m.t };
    case 'queue.join':
      return typeof m.mode === 'string' && isModeId(m.mode) ? { t: 'queue.join', mode: m.mode } : null;
    case 'room.create': {
      if (typeof m.mode !== 'string' || !isModeId(m.mode)) return null;
      if (m.settings === undefined) return { t: 'room.create', mode: m.mode };
      const settings = parseSettings(m.settings);
      return settings ? { t: 'room.create', mode: m.mode, settings } : null;
    }
    case 'room.settings': {
      const settings = parseSettings(m.settings);
      return settings ? { t: 'room.settings', settings } : null;
    }
    case 'room.join':
      return typeof m.code === 'string' && CODE_RE.test(m.code.toUpperCase()) ? { t: 'room.join', code: m.code.toUpperCase() } : null;
    case 'room.update': {
      const out: Extract<ClientMsg, { t: 'room.update' }> = { t: 'room.update' };
      if (m.seat !== undefined) { if (!Number.isInteger(m.seat) || (m.seat as number) < 0 || (m.seat as number) > 15) return null; out.seat = m.seat as number; }
      if (m.weapon !== undefined) { if (!WEAPON_IDS.includes(m.weapon as WeaponId)) return null; out.weapon = m.weapon as WeaponId; }
      if (m.ready !== undefined) { if (typeof m.ready !== 'boolean') return null; out.ready = m.ready; }
      return out;
    }
    case 'input':
      return Number.isInteger(m.seq) && Number.isInteger(m.bits) && (m.bits as number) >= 0 && (m.bits as number) < 1 << 15
        ? { t: 'input', seq: m.seq as number, bits: m.bits as number } : null;
    case 'ping':
      return typeof m.c === 'number' && Number.isFinite(m.c) ? { t: 'ping', c: m.c } : null;
    default:
      return null;
  }
}

/** Structural check of a settings patch (values are checked against the mode by the server). */
function parseSettings(v: unknown): Partial<RoomSettings> | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const d = v as Record<string, unknown>;
  const out: Partial<RoomSettings> = {};
  const int = (x: unknown, lo: number, hi: number) => Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi;
  for (const k of Object.keys(d)) {
    const x = d[k];
    switch (k) {
      case 'map': if (!MAP_IDS.includes(x as never)) return null; out.map = x as RoomSettings['map']; break;
      case 'objective': if (!OBJECTIVES.includes(x as never)) return null; out.objective = x as RoomSettings['objective']; break;
      case 'teamCount': if (x !== 2 && x !== 4) return null; out.teamCount = x; break;
      case 'slotsPerTeam': if (!int(x, 1, 3)) return null; out.slotsPerTeam = x as number; break;
      case 'bots': if (!int(x, 0, 3)) return null; out.bots = x as number; break;
      case 'timerSeconds': if (!int(x, 0, 3600)) return null; out.timerSeconds = x as number; break;
      case 'scoreLimit': if (!int(x, 0, 1000)) return null; out.scoreLimit = x as number; break;
      case 'ai': if (!AI_LEVELS.includes(x as never)) return null; out.ai = x as RoomSettings['ai']; break;
      case 'dummy': if (!DUMMY_BEHAVIORS.includes(x as never)) return null; out.dummy = x as RoomSettings['dummy']; break;
      default: return null;
    }
  }
  return out;
}

/** Room codes: 6 characters without look-alikes (no I, O, 0, 1). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const isRoomCode = (c: string) => CODE_RE.test(c);
