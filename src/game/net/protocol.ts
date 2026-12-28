/**
 * Online protocol (docs/ONLINE.md): one WebSocket shared by the browser client and the Node game
 * server. Lobby messages are JSON; inputs and snapshots are binary (binary.ts). Pure types + validators:
 * no browser or Node APIs. Clients send intentions only (inputs, lobby choices); the server owns
 * the simulation, validates every setting against the mode registry and computes rewards.
 */
import { MAX_PLAYERS, MAX_TEAM } from '../modes/size';
import { isStyleId, type StyleId } from '../config/styles';
import { isRoomTypeId, type RoomTypeId } from '../config/rooms';
import { CHARACTER_IDS, type CharacterId } from '../config/characters';
import { isSquad, type BotTypeId } from '../config/botTypes';
import { isLoadout, type ToolId } from '../config/tools';
import { EMOTES } from '../config/emotes';
import { isModeId } from '../modes/registry';
import type { ModeChoices, ModeId, Reward } from '../modes/types';
import type { MatchResults } from '../sim/match';
import type { GameEvent, MatchConfig, PlayerSlot, Team, WeaponId } from '../sim/types';
import { ARMS_RULES, AI_LEVELS, DUMMY_BEHAVIORS, MAP_IDS, OBJECTIVES, WEAPON_IDS } from '../sim/types';

export const PROTOCOL_VERSION = 16;
/** Server simulation rate and snapshot rate. */
export const SIM_HZ = 60;
export const SNAPSHOT_EVERY_TICKS = 2; // 30 Hz
export const MAX_MESSAGE_BYTES = 4096;
/** Room list: rooms per page, and how many open rooms it takes before only similar ones are shown. */
export const ROOM_PAGE = 20;
export const ROOM_LIST_ALL = 100;

export type RoomPhase = 'LOBBY' | 'PLAYING' | 'ENDED';

/** Room settings = mode choices without the per-slot list (seats decide who plays). */
export type RoomSettings = Omit<ModeChoices, 'slots'>;

export interface SeatView {
  userId: string;
  name: string;
  /** Team of this seat (= seatTeams[index]). */
  side: Team;
  weapon: WeaponId;
  /** Fighter type; null = drawn at random when the match starts. */
  character: CharacterId | null;
  style: StyleId;
  level: number;
  ready: boolean;
  connected: boolean;
  wantsRematch: boolean;
}

export interface RoomView {
  code: string;
  name: string;
  /** Shown in the room list; otherwise only the code or link gets in. */
  open: boolean;
  phase: RoomPhase;
  hostId: string;
  quick: boolean;
  mode: ModeId;
  settings: RoomSettings;
  /** Index = player slot. Empty seats are played by the CPU. */
  seats: (SeatView | null)[];
  /** Team of every seat (same length as seats). */
  seatTeams: Team[];
  /** Set when this room decides about a building of the world map. */
  siege?: SiegeInfo;
}

/** A siege of the territory war (server/sieges.ts). */
export interface SiegeInfo { building: string; buildingId: string; attacker: string; defender: string | null; /** The attackers may start before that only if a defender is here (epoch ms). */ musterUntil: number }

/** One line of the room list. */
export interface RoomSummary {
  code: string;
  name: string;
  host: string;
  mode: ModeId;
  map: RoomSettings['map'];
  room: RoomTypeId;
  teamCount: number;
  slotsPerTeam: number;
  noBots: boolean;
  players: number;
  seats: number;
  /** Average level of the seated players. */
  level: number;
  /** How well it fits the request: 3 = same size and mode, 2 = same size, 1 = same mode, 0 = other. */
  match: 0 | 1 | 2 | 3;
  /** Only for matches going on right now. */
  live?: LiveStatus;
}

/** How a running match stands. */
export interface LiveStatus {
  score: { team: Team; points: number }[];
  /** Siege: how far the flag is taken, 0..1. */
  capture: number | null;
  /** Seconds on the clock; null = no time limit. */
  left: number | null;
  round: number | null;
  /** Places a new player can take right now. */
  open: number;
  watching: number;
}

/** What the player is looking for; the list is sorted by how well each room fits. */
export interface RoomQuery { mode: ModeId; slotsPerTeam: number; limit: number }

// ---------------- client → server ----------------
export type ClientMsg =
  /** `guest` = this tab's own random id, so a guest who reconnects gets their seat back. */
  | { t: 'hello'; v: number; token: string | null; guest?: string; name?: string; level?: number }
  | { t: 'room.create'; mode: ModeId; settings?: Partial<RoomSettings>; open?: boolean; name?: string }
  | ({ t: 'rooms.list' } & RoomQuery)
  /** Host only, lobby only: free that seat; the player cannot come back to this room. */
  | { t: 'room.kick'; seat: number }
  /** Also enters a running match when a place is open. */
  | { t: 'room.join'; code: string }
  /** Look on at a public match. */
  | { t: 'room.watch'; code: string }
  /** Take part in a siege of the world map; the server knows the side. */
  | { t: 'siege.join'; id: string }
  | { t: 'queue.join'; mode: ModeId }
  | { t: 'queue.leave' }
  /** `seat` = move to that empty seat (changes team). */
  | { t: 'room.update'; weapon?: WeaponId; character?: CharacterId | null; style?: StyleId; squad?: BotTypeId[]; tools?: ToolId[]; ready?: boolean; seat?: number }
  /** Host only, lobby only. */
  | { t: 'room.settings'; settings: Partial<RoomSettings> }
  /** Host only: start now; empty seats are played by the CPU. */
  | { t: 'room.start' }
  | { t: 'room.leave' }
  | { t: 'rematch' }
  | { t: 'ping'; c: number }
  /** Show an animated emotion over the avatar (config/emotes.ts), in the room and in the match. */
  | { t: 'emote'; e: number };

// ---------------- server → client ----------------
export type ServerErrorCode =
  | 'bad_version' | 'unauthorized' | 'bad_message' | 'room_not_found' | 'room_full' | 'not_in_room'
  | 'already_in_room' | 'rate_limited' | 'server_full' | 'replaced' | 'maintenance' | 'banned' | 'kicked'
  | 'bad_settings' | 'closed' | 'not_host' | 'not_ready' | 'siege';

export type ServerMsg =
  | { t: 'welcome'; userId: string; name: string; guest: boolean; lan?: string }
  /** Open rooms to join; `playing` = public matches going on right now. */
  | { t: 'rooms'; rooms: RoomSummary[]; total: number; similar: number; playing: RoomSummary[] }
  | { t: 'error'; code: ServerErrorCode; message: string }
  | { t: 'room'; room: RoomView }
  | { t: 'room.closed'; reason: string }
  /** Quick-match queue status: `waiting` players for `mode`, a room opens at `needed`. */
  | { t: 'queue'; waiting: number; mode: ModeId; needed: number; fillInMs: number | null }
  /** `you` = own player slot, -1 for somebody who only watches. */
  | { t: 'start'; seed: number; config: MatchConfig; you: number; names: string[]; timeLeftTicks: number }
  /** Somebody entered the running match: at an existing player slot, or as one more player. */
  | { t: 'joined'; slot: number; name: string; player: PlayerSlot }
  /** Travels as a binary packet; the client decodes it into this. */
  | { t: 'snap'; tick: number; s: EncodedState; ev: GameEvent[]; own: OwnState }
  /** `rewards[player slot]` = XP for each human seat (server-computed), null for CPU seats. */
  | { t: 'end'; results: MatchResults; rewards: (Reward | null)[] }
  | { t: 'pong'; c: number; s: number }
  /** `seat` = seat in the room, `slot` = player slot in the running match (-1 = none). */
  | { t: 'emote'; seat: number; slot: number; e: number }
  /** What the operator has closed for now, and the message of the day. Sent after `welcome` and on every change. */
  | ({ t: 'server' } & ServerRules)
  /** Operator message from the admin panel (shown as a banner). */
  | { t: 'notice'; message: string; level: 'info' | 'warn' };

/** Set in the admin panel. */
export interface ServerRules { closedModes: ModeId[]; closedRooms: RoomTypeId[]; motd: string }

/** Private part of a snapshot: the receiver's own fighter (codec.ts `encodeOwn`). `v[0]` = last input used. */
export interface OwnState { v: number[]; log: number[][] }

/** Compact snapshot (see codec.ts). */
export interface EncodedState {
  /** [tick, phaseCode, phaseTick, playTicks, timeLeftTicks, capProgress, capStateCode, capPeak, winnerTeamIdx, reasonIdx, cpuBits of players 1–16, of 17–32] */
  m: number[];
  /** One numeric array per fighter, see FIGHTER_FIELDS in codec.ts. */
  f: number[][];
  /** Objective state: team scores, squad orders per slot, CTF flags, territory zones, siege doors, reserves, added bots [owner, type], building damage, wallets, trap time, trap points and choice per player, traps, drones, gear of the bosses [fighter, weapon, method], round [number, phase, ticks left, winner], weapons per player in round matches, mounted guns. */
  o?: { sc: number[]; sq: number[]; fl?: number[][]; zn?: number[][]; dr?: number[][]; sh?: number[][]; rs?: number[][]; ad?: number[][]; pt?: number[][]; wl?: number[][]; pp?: number[]; pq?: number[][]; tr?: number[][]; dn?: number[][]; gr?: number[][]; rd?: number[]; rw?: number[][]; mg?: number[][] };
}

// ---------------- validation (server side) ----------------
/** Names people type: one line, no control characters, at most `max` long. */
export const cleanName = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max).trim() : '';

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
      if (typeof m.v !== 'number' || !(m.token === null || (typeof m.token === 'string' && m.token.length < 4000))) return null;
      return {
        t: 'hello', v: m.v, token: m.token as string | null,
        ...(typeof m.guest === 'string' && /^[\w-]{16,64}$/.test(m.guest) ? { guest: m.guest } : {}),
        ...(cleanName(m.name, 16) ? { name: cleanName(m.name, 16) } : {}),
        level: int(m.level, 1, 999) ? (m.level as number) : 1,
      };
    case 'rooms.list':
      if (typeof m.mode !== 'string' || !isModeId(m.mode) || !int(m.slotsPerTeam, 1, MAX_TEAM) || !int(m.limit, 1, 1000)) return null;
      return { t: 'rooms.list', mode: m.mode, slotsPerTeam: m.slotsPerTeam as number, limit: m.limit as number };
    case 'room.kick':
      return int(m.seat, 0, MAX_PLAYERS - 1) ? { t: 'room.kick', seat: m.seat as number } : null;
    case 'queue.leave': case 'room.leave': case 'rematch': case 'room.start':
      return { t: m.t };
    case 'queue.join':
      return typeof m.mode === 'string' && isModeId(m.mode) ? { t: 'queue.join', mode: m.mode } : null;
    case 'room.create': {
      if (typeof m.mode !== 'string' || !isModeId(m.mode)) return null;
      const out: Extract<ClientMsg, { t: 'room.create' }> = { t: 'room.create', mode: m.mode, ...(m.open === true ? { open: true } : {}) };
      const name = cleanName(m.name, 28);
      if (name) out.name = name;
      if (m.settings === undefined) return out;
      const settings = parseSettings(m.settings);
      return settings ? { ...out, settings } : null;
    }
    case 'room.settings': {
      const settings = parseSettings(m.settings);
      return settings ? { t: 'room.settings', settings } : null;
    }
    case 'siege.join':
      return typeof m.id === 'string' && /^[0-9a-f-]{36}$/.test(m.id) ? { t: 'siege.join', id: m.id } : null;
    case 'room.join': case 'room.watch':
      return typeof m.code === 'string' && CODE_RE.test(m.code.toUpperCase()) ? { t: m.t, code: m.code.toUpperCase() } : null;
    case 'room.update': {
      const out: Extract<ClientMsg, { t: 'room.update' }> = { t: 'room.update' };
      if (m.seat !== undefined) { if (!Number.isInteger(m.seat) || (m.seat as number) < 0 || (m.seat as number) >= MAX_PLAYERS) return null; out.seat = m.seat as number; }
      if (m.weapon !== undefined) { if (!WEAPON_IDS.includes(m.weapon as WeaponId)) return null; out.weapon = m.weapon as WeaponId; }
      if (m.character !== undefined) { if (m.character !== null && !CHARACTER_IDS.includes(m.character as CharacterId)) return null; out.character = m.character as CharacterId | null; }
      if (m.style !== undefined) { if (!isStyleId(m.style)) return null; out.style = m.style; }
      if (m.squad !== undefined) { if (!isSquad(m.squad)) return null; out.squad = [...m.squad]; }
      if (m.tools !== undefined) { if (!isLoadout(m.tools)) return null; out.tools = [...m.tools]; }
      if (m.ready !== undefined) { if (typeof m.ready !== 'boolean') return null; out.ready = m.ready; }
      return out;
    }
    case 'emote':
      return int(m.e, 0, EMOTES.length - 1) ? { t: 'emote', e: m.e as number } : null;
    case 'ping':
      return typeof m.c === 'number' && Number.isFinite(m.c) ? { t: 'ping', c: m.c } : null;
    default:
      return null;
  }
}

const int = (x: unknown, lo: number, hi: number) => Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi;

/** Structural check of a settings patch (values are checked against the mode by the server). */
function parseSettings(v: unknown): Partial<RoomSettings> | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const d = v as Record<string, unknown>;
  const out: Partial<RoomSettings> = {};
  for (const k of Object.keys(d)) {
    const x = d[k];
    switch (k) {
      case 'map': if (!MAP_IDS.includes(x as never)) return null; out.map = x as RoomSettings['map']; break;
      case 'room': if (!isRoomTypeId(x)) return null; out.room = x; break;
      case 'arms': if (!ARMS_RULES.includes(x as never)) return null; out.arms = x as RoomSettings['arms']; break;
      case 'objective': if (!OBJECTIVES.includes(x as never)) return null; out.objective = x as RoomSettings['objective']; break;
      case 'teamCount': if (x !== 2 && x !== 4) return null; out.teamCount = x; break;
      case 'slotsPerTeam': if (!int(x, 1, MAX_TEAM)) return null; out.slotsPerTeam = x as number; break;
      case 'bots': if (!int(x, 0, 3)) return null; out.bots = x as number; break;
      case 'noBots': if (typeof x !== 'boolean') return null; out.noBots = x; break;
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
