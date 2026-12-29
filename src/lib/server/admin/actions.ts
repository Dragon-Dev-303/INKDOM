import { ROOM_TYPE_IDS } from '@/game/config/rooms';
import { findItem } from '@/game/config/shop';
import { MODES } from '@/game/modes/registry';
import type { ServerRules } from '@/game/net/protocol';
import {
  MAX_POINT_ADJUST, NOTE_MAX, NOTE_MIN, NOTICE_MAX, PLAYER_ACTIONS, SERVER_ACTIONS, type PaymentActionId, type PlayerActionId, type ServerActionId,
} from '@/lib/admin/rules';
import { cleanPower, isPowerValue, POWER_KEYS, POWER_RANGE, POWER_STATS, type PowerKey, type PowerStat, type PowerTable } from '@/game/config/power';
import { isHighlightLabel, type Highlights } from '@/lib/highlights';
import { HIGHLIGHT_KEYS } from '@/lib/highlightTargets';
import { normalizeUsername, usernameProblem } from '@/lib/usernames';
import { oneOf, str, ValidationError } from '../validate';

/** Validated admin requests (INKDOM_Admin_Plan.md §6). Each parser throws ValidationError → 400. */

export type PlayerAction =
  | { action: 'adjust_points'; delta: number; note: string }
  | { action: 'grant_item'; itemId: string }
  | { action: 'revoke_item'; itemId: string; refund: boolean }
  | { action: 'ban'; reason: string }
  | { action: 'unban' }
  | { action: 'rename'; username: string; displayName: string }
  | { action: 'kick' };

const note = (v: unknown, name = 'note') => str(v, name, NOTE_MAX, { required: true, min: NOTE_MIN });

function item(v: unknown): string {
  const it = findItem(v);
  if (!it) throw new ValidationError('Unknown item');
  return it.id;
}

export function parsePlayerAction(b: Record<string, unknown>): PlayerAction {
  const action = oneOf(b.action, 'action', PLAYER_ACTIONS) as PlayerActionId;
  switch (action) {
    case 'adjust_points': {
      const d = b.delta;
      if (typeof d !== 'number' || !Number.isInteger(d) || d === 0 || Math.abs(d) > MAX_POINT_ADJUST) {
        throw new ValidationError(`delta must be a non-zero whole number between -${MAX_POINT_ADJUST} and ${MAX_POINT_ADJUST}`);
      }
      return { action, delta: d, note: note(b.note) };
    }
    case 'grant_item':
      return { action, itemId: item(b.itemId) };
    case 'revoke_item':
      return { action, itemId: item(b.itemId), refund: b.refund === true };
    case 'ban':
      return { action, reason: note(b.reason, 'reason') };
    case 'rename': {
      const username = normalizeUsername(str(b.username, 'username', 40, { required: true }));
      const problem = usernameProblem(username);
      if (problem) throw new ValidationError(`username: ${problem}`);
      const displayName = str(b.displayName, 'displayName', 32) || username;
      return { action, username, displayName };
    }
    case 'unban':
    case 'kick':
      return { action };
  }
}

export interface PaymentActionRequest { action: PaymentActionId; note: string }

export function parsePaymentAction(b: Record<string, unknown>): PaymentActionRequest {
  const action = oneOf(b.action, 'action', ['refund', 'credit', 'mark_failed', 'mark_expired'] as const) as PaymentActionId;
  const needsNote = action === 'refund' || action === 'credit';
  return { action, note: needsNote ? note(b.note) : str(b.note, 'note', NOTE_MAX) };
}

export type ServerAction =
  | { action: 'close_room'; code: string }
  | { action: 'end_match'; code: string }
  | { action: 'message'; code: string; userId: string; message: string; level: 'info' | 'warn' }
  | { action: 'kick'; userId: string }
  | { action: 'broadcast'; message: string; level: 'info' | 'warn' }
  | { action: 'maintenance'; enabled: boolean; message: string };

const roomCode = (v: unknown): string => {
  const code = str(v, 'code', 6, { required: true, min: 6 }).toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) throw new ValidationError('Invalid room code');
  return code;
};

/** Game settings: only known modes and room types, and at least one of each stays open. */
export function parseGameSettings(b: Record<string, unknown>): ServerRules {
  const ids = <T extends string>(v: unknown, name: string, all: readonly T[]): T[] => {
    if (!Array.isArray(v) || !v.every((x) => all.includes(x as T))) throw new ValidationError(`${name} must be a list of known ids`);
    const out = all.filter((x) => v.includes(x));
    if (out.length === all.length) throw new ValidationError(`${name}: at least one must stay open. Use maintenance mode to stop everything.`);
    return out;
  };
  return {
    closedModes: ids(b.closedModes, 'closedModes', MODES.filter((m) => m.online).map((m) => m.id)),
    closedRooms: ids(b.closedRooms, 'closedRooms', ROOM_TYPE_IDS),
    motd: str(b.motd, 'motd', NOTICE_MAX),
  };
}

/** Power: known fighter and bot types, whole percentages in range. */
export function parsePower(b: Record<string, unknown>): PowerTable {
  const { items } = b;
  if (!items || typeof items !== 'object' || Array.isArray(items)) throw new ValidationError('items must be an object');
  for (const [key, p] of Object.entries(items)) {
    if (!POWER_KEYS.includes(key as PowerKey)) throw new ValidationError(`Unknown type: ${key.slice(0, 60)}`);
    if (!p || typeof p !== 'object') throw new ValidationError(`${key} must be an object`);
    for (const [stat, v] of Object.entries(p)) {
      if (!POWER_STATS.includes(stat as PowerStat)) throw new ValidationError(`Unknown value for ${key}`);
      const [min, max] = POWER_RANGE[stat as PowerStat];
      if (!isPowerValue(stat as PowerStat, v)) throw new ValidationError(`${key} ${stat} must be a whole number from ${min} to ${max}`);
    }
  }
  return cleanPower(b);
}

/** Badges: known tabs, modes and stories with a known label. */
export function parseHighlights(b: Record<string, unknown>): Highlights {
  const { items } = b;
  if (!items || typeof items !== 'object' || Array.isArray(items)) throw new ValidationError('items must be an object');
  const out: Highlights = {};
  for (const [key, label] of Object.entries(items)) {
    if (!HIGHLIGHT_KEYS.has(key)) throw new ValidationError(`Unknown item: ${key.slice(0, 60)}`);
    if (!isHighlightLabel(label)) throw new ValidationError(`Unknown badge for ${key}`);
    out[key] = label;
  }
  return out;
}

export function parseServerAction(b: Record<string, unknown>): ServerAction {
  const action = oneOf(b.action, 'action', SERVER_ACTIONS) as ServerActionId;
  switch (action) {
    case 'close_room':
    case 'end_match':
      return { action, code: roomCode(b.code) };
    case 'message': {
      // To a room, or to one player.
      const code = b.code ? roomCode(b.code) : '';
      const userId = code ? '' : str(b.userId, 'userId', 80, { required: true });
      return { action, code, userId, message: str(b.message, 'message', NOTICE_MAX, { required: true, min: 1 }), level: b.level === 'warn' ? 'warn' : 'info' };
    }
    case 'kick':
      return { action, userId: str(b.userId, 'userId', 80, { required: true }) };
    case 'broadcast':
      return { action, message: str(b.message, 'message', NOTICE_MAX, { required: true, min: 1 }), level: b.level === 'warn' ? 'warn' : 'info' };
    case 'maintenance':
      if (typeof b.enabled !== 'boolean') throw new ValidationError('enabled must be true or false');
      return { action, enabled: b.enabled, message: str(b.message, 'message', NOTICE_MAX) };
  }
}
