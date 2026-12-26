/** AI soldiers (GDD §5, §6): 10 bot types, personalities, weapons, skins, 4-slot squads. */
import { BOT_TYPE_DEFS, SQUAD_BUDGET, SQUAD_SLOTS, type BotTypeId } from '@/game/config/botTypes';
import { MOVES } from '@/game/combat/moves';
import { WEAPONS as GAME_WEAPONS } from '@/game/config/weapons';
import type { Rarity } from './boss';
import { resolve } from './mock';

export { SQUAD_SLOTS };
export type { BotTypeId };

export interface BotType {
  id: BotTypeId;
  name: string;
  icon: string;
  role: string;
  description: string;
  /** 1–5 bars for the stat card. */
  stats: { health: number; damage: number; speed: number; range: number };
  defaultWeaponId: string;
  defaultPersonalityId: string;
  unlocked: boolean;
  unlockCost: number;
  /** e.g. "Hold 1 laboratory" for territory-gated bots. */
  unlockRequirement: string | null;
  squadCost: number;
  isSample: boolean;
}

export interface Personality {
  id: string;
  name: string;
  icon: string;
  description: string;
  behaviours: string[];
  isSample: boolean;
}

export interface BotWeapon {
  id: string;
  name: string;
  kind: 'melee' | 'ranged' | 'utility';
  damage: number;
  range: 'short' | 'medium' | 'long';
  unlocked: boolean;
  unlockCost: number;
  isSample: boolean;
}

export interface BotSkin {
  id: string;
  name: string;
  rarity: Rarity;
  cost: number;
  owned: boolean;
  /** null = any bot type. */
  botTypeId: BotTypeId | null;
  color: string;
  isSample: boolean;
}

export interface SquadSlot {
  botTypeId: BotTypeId | null;
  personalityId: string;
  weaponId: string;
  skinId: string | null;
}

export interface Squad {
  name: string;
  slots: SquadSlot[];
  /** Squad cost cap per match (PROPOSED bot budget, GDD §5). */
  budget: number;
  isSample: boolean;
}

export interface BotService {
  listBotTypes(): Promise<BotType[]>;
  listPersonalities(): Promise<Personality[]>;
  listWeapons(): Promise<BotWeapon[]>;
  listSkins(): Promise<BotSkin[]>;
  getSquad(): Promise<Squad>;
}

/** 1–5 bars from the real kit values. */
const bars = (v: number, lo: number, hi: number) => Math.max(1, Math.min(5, Math.round(1 + (4 * (v - lo)) / (hi - lo))));

/** The playable types (game/config/botTypes.ts) in the hub's shape. */
export const BOT_TYPES: readonly BotType[] = BOT_TYPE_DEFS.map((b) => ({
  id: b.id, name: b.name, icon: b.icon, role: b.role, description: b.description,
  stats: { health: bars(b.kit.hp, 0.7, 1.6), damage: bars(b.kit.damage, 0.6, 1.35), speed: bars(b.kit.speed, 0.7, 1.35), range: bars(b.kit.reach, 0.9, 1.4) },
  defaultWeaponId: b.weapon ?? 'PISTOL', defaultPersonalityId: 'balanced',
  unlocked: true, unlockCost: 0, unlockRequirement: null, squadCost: b.cost, isSample: false,
}));

const PERSONALITIES: readonly Omit<Personality, 'isSample'>[] = [
  { id: 'balanced', name: 'Balanced', icon: '⚖', description: 'Follows orders, engages in range, retreats when low.', behaviours: ['Follow', 'Engage', 'Retreat at 25% HP'] },
  { id: 'guardian', name: 'Guardian', icon: '🛡', description: 'Stays near the boss or the flag and blocks.', behaviours: ['Defend', 'Block more', 'Never chase'] },
  { id: 'berserker', name: 'Berserker', icon: '🔥', description: 'Rushes the closest enemy and never retreats.', behaviours: ['Charge', 'Ignore retreat', 'Heavy attacks'] },
  { id: 'medic', name: 'Medic', icon: '💚', description: 'Prioritises healing over fighting.', behaviours: ['Heal lowest', 'Stay behind', 'Revive'] },
  { id: 'scout', name: 'Scout', icon: '👁', description: 'Moves ahead and reports enemies.', behaviours: ['Patrol', 'Report', 'Evade'] },
  { id: 'sentinel', name: 'Sentinel', icon: '🗼', description: 'Holds a position with line of sight.', behaviours: ['Hold', 'Ranged first', 'Reposition on hit'] },
];

/** The weapons in the game (config/weapons.ts) in the hub's shape; damage = the opening strike or bullet. */
const WEAPONS: readonly Omit<BotWeapon, 'isSample'>[] = GAME_WEAPONS.map((w) => {
  const m = MOVES.find((x) => x.trigger?.button === 'W' && x.requires?.weapons?.includes(w.base));
  const reach = m?.hit.reach ?? 0;
  return {
    id: w.id, name: w.name, kind: w.kind === 'gun' ? 'ranged' as const : 'melee' as const, damage: (m?.hit.damage ?? 0) * (m?.shot?.pellets ?? 1),
    range: reach > 5 ? 'long' as const : reach > 1.8 ? 'medium' as const : 'short' as const, unlocked: true, unlockCost: 0,
  };
});

const SKINS: readonly Omit<BotSkin, 'isSample'>[] = [
  { id: 'ink-black', name: 'Ink black', rarity: 'common', cost: 0, owned: true, botTypeId: null, color: '#e5e7eb' },
  { id: 'crimson', name: 'Crimson ranks', rarity: 'uncommon', cost: 150, owned: true, botTypeId: null, color: '#e4572e' },
  { id: 'camo', name: 'Pencil camo', rarity: 'uncommon', cost: 200, owned: false, botTypeId: null, color: '#84cc16' },
  { id: 'chrome', name: 'Chrome heavy', rarity: 'rare', cost: 450, owned: false, botTypeId: 'heavy', color: '#cbd5e1' },
  { id: 'ghost', name: 'Ghost scout', rarity: 'epic', cost: 900, owned: false, botTypeId: 'scout', color: '#a5f3fc' },
  { id: 'ember', name: 'Ember berserker', rarity: 'legendary', cost: 1600, owned: false, botTypeId: 'berserker', color: '#f97316' },
];

const SQUAD: Squad = {
  name: 'Alpha squad',
  budget: SQUAD_BUDGET,
  slots: [
    { botTypeId: 'basic', personalityId: 'balanced', weaponId: 'iron-bar', skinId: 'crimson' },
    { botTypeId: 'heavy', personalityId: 'guardian', weaponId: 'shield', skinId: null },
    { botTypeId: 'sniper', personalityId: 'sentinel', weaponId: 'bow', skinId: null },
    { botTypeId: null, personalityId: 'balanced', weaponId: 'fists', skinId: null },
  ],
  isSample: true,
};

export const mockBotService: BotService = {
  listBotTypes: () => resolve([...BOT_TYPES]),
  listPersonalities: () => resolve(PERSONALITIES.map((p) => ({ ...p, isSample: true }))),
  listWeapons: () => resolve(WEAPONS.map((w) => ({ ...w, isSample: false }))),
  listSkins: () => resolve(SKINS.map((s) => ({ ...s, isSample: true }))),
  getSquad: () => resolve(SQUAD),
};
