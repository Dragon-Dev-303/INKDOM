import { cleanPower, type PowerTable } from '../src/game/config/power';
import { ROOM_TYPE_IDS } from '../src/game/config/rooms';
import { MODES } from '../src/game/modes/registry';
import type { ServerRules } from '../src/game/net/protocol';
import { cleanMaintenance, type MaintenancePlan } from '../src/meta/notices';
import { getAdmin } from './auth';

/**
 * Game settings made in the admin panel: closed modes and room types, message of the day. The web
 * app stores them in `game_settings` and pushes them here; a restarted server reads them back.
 */
export const MOTD_MAX = 280;
export const OPEN_RULES: ServerRules = { closedModes: [], closedRooms: [], motd: '' };

/** Keeps known ids only. Null = not a settings object. */
export function parseRules(v: unknown): ServerRules | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const known = <T extends string>(list: unknown, all: readonly T[]): T[] => (Array.isArray(list) ? all.filter((x) => list.includes(x)) : []);
  return {
    closedModes: known(o.closedModes, MODES.map((m) => m.id)),
    closedRooms: known(o.closedRooms, ROOM_TYPE_IDS),
    motd: typeof o.motd === 'string' ? o.motd.trim().slice(0, MOTD_MAX) : '',
  };
}

/** Planned maintenance saved in the admin panel. */
export async function loadPlan(): Promise<MaintenancePlan | null> {
  const { data } = (await getAdmin()?.from('game_settings').select('value').eq('key', 'maintenance').maybeSingle()) ?? {};
  return cleanMaintenance(data?.value);
}

/** The saved strength of fighters and bots. */
export async function loadPower(): Promise<PowerTable> {
  const db = getAdmin();
  if (!db) return {};
  const { data, error } = await db.from('game_settings').select('value').eq('key', 'power').maybeSingle();
  if (error) console.warn('[game] power settings not loaded:', error.message);
  return cleanPower(data?.value);
}

/** The saved settings, or null (no database, table not created yet, never saved). */
export async function loadRules(): Promise<ServerRules | null> {
  const db = getAdmin();
  if (!db) return null;
  const { data, error } = await db.from('game_settings').select('value').eq('key', 'online').maybeSingle();
  if (error) { console.warn('[game] game settings not loaded:', error.message); return null; }
  return parseRules(data?.value);
}
