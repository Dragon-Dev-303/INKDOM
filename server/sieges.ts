import { defenceAi, findBuilding } from '../src/meta/world';
import type { SiegeInfo } from '../src/game/net/protocol';
import type { AiLevel, MapId } from '../src/game/sim/types';
import { cleanEconomy } from '../src/meta/economy';
import { getAdmin } from './auth';

/**
 * Sieges of the territory war. The web app declares them; this server seats both teams, plays the
 * battle and reports the result. Only that report changes the owner of a building.
 */
export interface SiegeTicket {
  id: string;
  side: 'ATTACKER' | 'DEFENDER';
  info: SiegeInfo;
  map: MapId;
  /** Computer defenders: how good, and how many bots each defending boss leads. */
  ai: AiLevel;
  garrison: number;
}
export interface SiegeOutcome { winner: 'attacker' | 'defender'; seconds: number; attackerBoss: string; defenderBoss: string }

export interface SiegeStore {
  /** The player's place in the siege, or why there is none. */
  ticket(siege: string, userId: string): Promise<SiegeTicket | string>;
  /** False = the siege was called off in the meantime. */
  start(siege: string): Promise<boolean>;
  finish(siege: string, r: SiegeOutcome): Promise<boolean>;
}

const REFUSED: Record<string, string> = {
  siege_over: 'This siege is over.',
  not_your_siege: 'Only the two teams and their allies can take part in this siege.',
};
/** A battle takes at most 5 minutes plus trap time; after this the siege counts as called off. */
const MAX_MINUTES = 20;

interface TicketRow {
  id: string; building_id: string; building: string; side: 'ATTACKER' | 'DEFENDER'; attacker: string; defender: string | null; owned: boolean;
  defence: number; repair: number; garrison: number; muster_until: string; tower: boolean;
}

export function ticketFrom(r: TicketRow): SiegeTicket | string {
  const def = findBuilding(r.building_id);
  if (!def) return 'This building does not exist any more.';
  return {
    id: r.id, side: r.side, map: def.map, ai: defenceAi(r, r.tower), garrison: r.garrison,
    info: { building: r.building, buildingId: r.building_id, attacker: r.attacker, defender: r.defender, musterUntil: r.owned ? Date.parse(r.muster_until) : 0 },
  };
}

type Db = { rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }> };

export function supabaseSiegeStore(db: () => Db | null = getAdmin): SiegeStore {
  return {
    async ticket(siege, userId) {
      const c = db();
      if (!c) return 'This server has no database, so sieges are not possible here.';
      const { data, error } = await c.rpc('siege_ticket', { p_siege: siege, p_user: userId });
      if (!error) return ticketFrom(data as TicketRow);
      if (!REFUSED[error.message]) console.warn('siege_ticket:', error.message);
      return REFUSED[error.message] ?? 'The siege could not be loaded. Please try again.';
    },
    async start(siege) {
      const r = await db()?.rpc('siege_start', { p_siege: siege, p_minutes: MAX_MINUTES });
      if (r?.error) console.warn('siege_start:', r.error.message);
      return r?.data === true;
    },
    async finish(siege, r) {
      const c = db();
      if (!c) return false;
      const settings = await c.rpc('meta_setting', { p_key: 'economy' });
      const e = cleanEconomy(settings.data);
      const args = { p_siege: siege, p_winner: r.winner, p_seconds: Math.round(r.seconds), p_attacker_boss: r.attackerBoss, p_defender_boss: r.defenderBoss, p_capture: e.captureReward, p_defend: e.defendReward, p_shield_hours: e.shieldHours };
      // The result counts once in the database, so asking again after a hiccup is safe.
      for (let attempt = 0; attempt < 4; attempt++) {
        const { data, error } = await c.rpc('siege_finish', args);
        if (!error) return data === true;
        console.warn(`siege_finish (attempt ${attempt + 1}):`, error.message);
        await new Promise((ok) => setTimeout(ok, 1000 * 2 ** attempt));
      }
      return false;
    },
  };
}
