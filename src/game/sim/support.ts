import { TUNING } from '../config/tuning';
import { getLevel } from '../level/maps';
import type { BotTypeId } from '../config/botTypes';
import { isAlive, killFighter } from './combat';
import { callBot, respawnFighter } from './match';
import { magOf } from '../config/weapons';
import { isComing } from './rides';
import type { GameEvent, MatchState, Team } from './types';

/**
 * Support calls of the commander screen (GDD §8). Local battles only: the screen owns the charges
 * and cooldowns, this module does what happens on the battlefield.
 */
export type SupportId = 'insertion' | 'medevac' | 'supply' | 'recon' | 'strike';
export interface SupportDef { id: SupportId; name: string; icon: string; effect: string; limit: string; cooldown: number; charges: number }
export const SUPPORT: readonly SupportDef[] = [
  { id: 'insertion', name: 'Troop insertion', icon: '🚁', effect: 'One more bot of your choice, by truck or helicopter', limit: 'Uses the reinforcements of the squad', cooldown: 20, charges: 6 },
  { id: 'medevac', name: 'Medical evacuation', icon: '🚑', effect: 'Fallen bots of the squad come back right away', limit: 'Only when somebody is down', cooldown: 60, charges: 2 },
  { id: 'supply', name: 'Supply drop', icon: '📦', effect: 'Heals the squad and its boss by 40% and fills every magazine', limit: 'Only the living', cooldown: 45, charges: 3 },
  { id: 'recon', name: 'Reconnaissance', icon: '🛰', effect: 'Shows every enemy on the map for 10 seconds', limit: 'Shows, does not hurt', cooldown: 30, charges: 4 },
  { id: 'strike', name: 'Air strike', icon: '💥', effect: 'Hits enemies on the roof and in the street after a 3 second warning', limit: 'Never reaches inside the building', cooldown: 90, charges: 1 },
];

const mates = (state: MatchState, player: number) => state.fighters.filter((f) => f.owner === player);

/** True = it happened. `recon` and `strike` are timed by the caller (see `airStrike`). */
export function callSupport(state: MatchState, player: number, id: SupportId, events: GameEvent[], bot: BotTypeId = 'basic'): boolean {
  if (state.phase !== 'PLAYING') return false;
  const level = getLevel(state.config.map);
  switch (id) {
    case 'insertion': return callBot(state, player, bot, events);
    case 'medevac': {
      const down = mates(state, player).filter((f) => !f.isBoss && !isAlive(f) && !isComing(f)); // not those on the truck
      for (const f of down) respawnFighter(state, f, level, events);
      return down.length > 0;
    }
    case 'supply': {
      const up = mates(state, player).filter(isAlive);
      for (const f of up) {
        const gain = Math.min(f.maxHp - f.hp, f.maxHp * 0.4);
        f.hp += gain;
        f.ammo = magOf(f.weapon);
        events.push({ type: 'HEAL', fighter: f.id, by: Math.round(gain) });
      }
      return up.length > 0;
    }
    default: return true;
  }
}

/** Everybody of the other side out in the open: on the roof, or in the street in front of the house. */
export function strikeTargets(state: MatchState, team: Team) {
  const level = getLevel(state.config.map);
  const roof = level.floors.length - 1;
  return state.fighters.filter((f) => f.team !== team && isAlive(f) && (f.floor === roof || (f.floor === 0 && (f.pos.x < level.building.x0 || f.pos.x > level.building.x1))));
}

/** The bombs land. Protected fighters who have just arrived are spared. */
export function airStrike(state: MatchState, player: number, events: GameEvent[]): number {
  if (state.phase !== 'PLAYING') return 0;
  const boss = state.fighters.find((f) => f.isBoss && f.playerIndex === player)!;
  const hit = strikeTargets(state, boss.team).filter((f) => f.invulnUntil <= state.tick);
  for (const f of hit) {
    events.push({ type: 'EXPLODE', x: f.pos.x, y: f.pos.y + 0.6, r: 2.5 });
    f.hp = Math.max(0, f.hp - TUNING.fighters.botHp);
    f.lastHitTick = state.tick;
    f.lastHitterId = boss.id;
    f.flashUntil = state.tick + TUNING.fx.hitFlashTicks;
    if (f.hp <= 0) killFighter(state, f, boss.id, events);
  }
  return hit.length;
}
