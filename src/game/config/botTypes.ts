import type { WeaponId } from '../sim/types';
import { kitOf, NEUTRAL_KIT, type CharacterKit } from './characters';

/**
 * Squad bot types. Like the boss types (characters.ts) a type is data the simulation reads:
 * multipliers on the bot baseline plus a few squad effects. A bot without a type is 'basic'.
 */
export type BotTypeId =
  | 'basic' | 'heavy' | 'sniper' | 'medic' | 'engineer' | 'scout' | 'guardian' | 'berserker' | 'special' | 'transport'
  | 'commando' | 'riot' | 'grenadier' | 'ninja';

export interface BotKit extends CharacterKit {
  /** Damage multiplier against doors. */
  doorDamage: number;
  /** Damage multiplier on this side's doors while this bot is alive and defending (< 1 = tougher). */
  fortify: number;
  /** HP per second given to the most wounded ally nearby. */
  healAlly: number;
  /** Squad respawn-time multiplier while this bot is alive. */
  supply: number;
  /** AI: multiplier on the chance to block; never retreats. */
  blockBias: number;
  /** AI: how often it leaps in or over gunfire. */
  jumpy: number;
  fearless: boolean;
  /** Climbs the ropes and ladders between floors, following the boss. */
  climbs: boolean;
  /** Damage taken from bullets that come from the front. */
  shotTaken: number;
  /** Damage multiplier while the boss of the squad is close. */
  loyal: number;
  /** Move used now and then against enemies at a distance (sim/tools.ts). */
  throws: 'grenade_throw' | 'flash_throw' | null;
}

export interface BotTypeDef {
  id: BotTypeId;
  name: string;
  icon: string;
  role: string;
  description: string;
  /** What the type does beyond its stats. */
  ability: string;
  color: string;
  /** null = the squad's normal weapon rotation. */
  weapon: WeaponId | null;
  /** Share of SQUAD_BUDGET. */
  cost: number;
  kit: Readonly<BotKit>;
}

const NEUTRAL_BOT: Readonly<BotKit> = { ...NEUTRAL_KIT, doorDamage: 1, fortify: 1, healAlly: 0, supply: 1, blockBias: 1, jumpy: 1, fearless: false, climbs: false, shotTaken: 1, loyal: 1, throws: null };
const kit = (over: Partial<BotKit>): Readonly<BotKit> => ({ ...NEUTRAL_BOT, ...over });

export const BOT_TYPE_DEFS: readonly BotTypeDef[] = [
  { id: 'basic', name: 'Soldier', icon: '🪖', role: 'Balanced frontline', color: '#cbd5e1', weapon: null, cost: 1,
    description: 'A reliable all-rounder who fights for the boss.', ability: 'Hits 15% harder while fighting close to the boss.', kit: kit({ loyal: 1.15 }) },
  { id: 'heavy', name: 'Heavy', icon: '🦏', role: 'Holds chokepoints', color: '#94a3b8', weapon: 'HAMMER', cost: 2,
    description: 'Slow and hard to bring down on stairs and in doorways.', ability: 'Takes half knockback and is hard to knock down.',
    kit: kit({ hp: 1.6, speed: 0.78, size: 1.12, knockbackTaken: 0.5, staggerBonus: 3, doorDamage: 1.3, jumpy: 0.2 }) },
  { id: 'sniper', name: 'Sniper', icon: '🎯', role: 'Long range', color: '#38bdf8', weapon: 'SNIPER', cost: 2,
    description: 'Fragile, but hits from the other end of the floor.', ability: 'Shots deal 15% more damage. Keeps its distance.',
    kit: kit({ hp: 0.8, damage: 1.15, jumpy: 0.6 }) },
  { id: 'medic', name: 'Medic', icon: '⛑', role: 'Heals the squad', color: '#4ade80', weapon: 'FRYING_PAN', cost: 2,
    description: 'Weak in a fight, keeps everyone else in it.', ability: 'Walks to wounded friends and heals them for 4 HP per second.',
    kit: kit({ hp: 0.9, damage: 0.6, healAlly: 4 }) },
  { id: 'engineer', name: 'Engineer', icon: '🔧', role: 'Door specialist', color: '#fbbf24', weapon: 'ROCKET', cost: 2,
    description: 'Decides how long a door lasts.', ability: 'Attacking: double damage to doors. Defending: doors take 40% less damage and repairs go 2.5 times as fast.',
    kit: kit({ damage: 0.85, doorDamage: 2, fortify: 0.6, repair: 2.5 }) },
  { id: 'scout', name: 'Scout', icon: '🦊', role: 'Fast flanker', color: '#fb923c', weapon: 'SMG', cost: 1,
    description: 'First to every fight.', ability: 'Runs 35% faster and deals 40% more from behind.',
    kit: kit({ hp: 0.75, speed: 1.35, jump: 1.05, backstab: 1.4, damage: 0.9, jumpy: 2.2 }) },
  { id: 'guardian', name: 'Guardian', icon: '🗿', role: 'Blocks and protects', color: '#818cf8', weapon: 'SPEAR', cost: 2,
    description: 'Stands its ground behind a strong guard.', ability: 'Blocks twice as often and loses half as much through a block.',
    kit: kit({ hp: 1.25, speed: 0.9, chipTaken: 0.5, blockCost: 0.5, blockBias: 2, jumpy: 0.4 }) },
  { id: 'berserker', name: 'Berserker', icon: '🐗', role: 'All-out attack', color: '#f87171', weapon: 'BASEBALL_BAT', cost: 2,
    description: 'Charges in and never looks back.', ability: '35% more damage. Never retreats and rarely blocks.',
    kit: kit({ hp: 0.95, speed: 1.12, damage: 1.35, blockBias: 0.2, jumpy: 2, fearless: true }) },
  { id: 'special', name: 'Mystic', icon: '🧙', role: 'Special attacks', color: '#c084fc', weapon: 'FISTS', cost: 3,
    description: 'Lives for the big move.', ability: 'Charges energy three times faster; specials hit 60% harder.',
    kit: kit({ hp: 0.85, energyGain: 3, reach: 1.1, category: { special: 1.6 } }) },
  { id: 'transport', name: 'Supplier', icon: '📦', role: 'Faster reinforcements', color: '#a3a380', weapon: 'SHOTGUN', cost: 2,
    description: 'Keeps bodies coming.', ability: 'The whole squad returns 30% sooner while this bot is alive.',
    kit: kit({ hp: 1.1, damage: 0.8, supply: 0.7 }) },
  { id: 'commando', name: 'Special Forces', icon: '🥷', role: 'Climbs with you', color: '#22c55e', weapon: 'SMG', cost: 3,
    description: 'Elite unit. The only bot that goes up the ropes and ladders with its boss.', ability: 'Climbs to the next floor behind you, throws flashbangs and rolls out of trouble.',
    kit: kit({ hp: 1.2, speed: 1.15, damage: 1.1, climbs: true, blockBias: 1.3, throws: 'flash_throw' }) },
  { id: 'riot', name: 'Riot Police', icon: '🛡', role: 'Stops bullets', color: '#2563eb', weapon: 'IRON_BAR', cost: 2,
    description: 'Walks into gunfire behind a big shield.', ability: 'Takes 65% less damage from bullets that hit the shield.',
    kit: kit({ hp: 1.2, speed: 0.88, shotTaken: 0.35, chipTaken: 0.6, blockBias: 1.6, knockbackTaken: 0.7, jumpy: 0.2 }) },
  { id: 'grenadier', name: 'Grenadier', icon: '💣', role: 'Clears rooms', color: '#ea580c', weapon: 'PISTOL', cost: 3,
    description: 'Never enters a room before a grenade does.', ability: 'Throws a grenade about every 9 seconds.',
    kit: kit({ hp: 0.95, speed: 0.95, throws: 'grenade_throw' }) },
  { id: 'ninja', name: 'Ninja', icon: '🗡', role: 'Fast sword fighter', color: '#6b7280', weapon: 'SHORT_SWORD', cost: 2,
    description: 'Jumps in, cuts, and is gone.', ability: 'Runs 25% faster, jumps higher, and deals 60% more from behind.',
    kit: kit({ hp: 0.8, speed: 1.25, jump: 1.15, backstab: 1.6, jumpy: 3 }) },
];

export const BOT_TYPE_IDS: readonly BotTypeId[] = BOT_TYPE_DEFS.map((b) => b.id);
const BY_ID = new Map(BOT_TYPE_DEFS.map((b) => [b.id as string, b]));

/** Hangar squad: three bots that start the battle and the first reinforcement. The budget lets one 3-point bot replace any default bot. */
export const SQUAD_SLOTS = 4;
export const SQUAD_BUDGET = 9;
export const DEFAULT_SQUAD: readonly BotTypeId[] = ['basic', 'heavy', 'engineer', 'medic'];

export const isBotType = (v: unknown): v is BotTypeId => typeof v === 'string' && BY_ID.has(v);
export const getBotType = (id: string | null | undefined): BotTypeDef => BY_ID.get(id ?? 'basic') ?? BOT_TYPE_DEFS[0];
export const botKit = (id: string | null | undefined): Readonly<BotKit> => getBotType(id).kit;
export const squadCost = (squad: readonly BotTypeId[]): number => squad.reduce((n, id) => n + getBotType(id).cost, 0);

/** A valid squad: known types, exactly SQUAD_SLOTS of them, within budget. */
export function isSquad(v: unknown): v is BotTypeId[] {
  return Array.isArray(v) && v.length === SQUAD_SLOTS && v.every(isBotType) && squadCost(v) <= SQUAD_BUDGET;
}

/** A random squad that uses its budget. */
export function drawSquad(random: () => number): BotTypeId[] {
  const out: BotTypeId[] = [];
  while (out.length < SQUAD_SLOTS) {
    const left = SQUAD_BUDGET - squadCost(out) - (SQUAD_SLOTS - out.length - 1);
    const pool = BOT_TYPE_DEFS.filter((b) => b.cost <= left);
    out.push(pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))].id);
  }
  return out;
}

/** Stats of any fighter: bosses by fighter type, bots by bot type. */
export const fighterKit = (f: { isBoss: boolean; character: string | null; botType: string | null }): Readonly<CharacterKit> =>
  (f.isBoss ? kitOf(f.character) : botKit(f.botType));
