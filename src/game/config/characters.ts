import type { MoveDef } from '../combat/types';

/**
 * Playable fighter types. Same ids as the boss classes in the hub (services/boss.ts).
 * A type is data: multipliers on TUNING plus one passive, read by the simulation through
 * `kitOf`. A boss without a type uses NEUTRAL_KIT, which is exactly the untyped boss.
 */
export type CharacterId =
  | 'commander' | 'warrior' | 'assassin' | 'mage' | 'engineer' | 'medic' | 'sniper' | 'tank' | 'pilot' | 'strategist';

export interface CharacterKit {
  /** Multipliers on the boss baseline (1 = unchanged). */
  hp: number;
  speed: number;
  damage: number;
  jump: number;
  reach: number;
  staminaRegen: number;
  energyGain: number;
  /** Body size multiplier: hurtbox height, reach and drawing. */
  size: number;
  /** Knockback received. */
  knockbackTaken: number;
  /** Extra stagger points before a knockdown. */
  staggerBonus: number;
  /** Damage multiplier when the victim faces away. */
  backstab: number;
  /** Counter-hit multiplier on top of TUNING.combat.counterDamage. */
  counter: number;
  /** Damage multiplier per move category. */
  category: Partial<Record<MoveDef['category'], number>>;
  /** Damage and stamina lost through a block. */
  chipTaken: number;
  blockCost: number;
  /** HP per second after `regenDelaySeconds` without being hit. */
  regenPerSecond: number;
  regenDelaySeconds: number;
  /** Dodge stamina cost and cooldown. */
  dodgeCost: number;
  /** Effects on this boss's squad bots. */
  squadDamage: number;
  squadRespawn: number;
  /** Speed of repairing the building in a siege. */
  repair: number;
}

export const NEUTRAL_KIT: Readonly<CharacterKit> = {
  hp: 1, speed: 1, damage: 1, jump: 1, reach: 1, staminaRegen: 1, energyGain: 1, size: 1,
  knockbackTaken: 1, staggerBonus: 0, backstab: 1, counter: 1, category: {}, chipTaken: 1, blockCost: 1,
  regenPerSecond: 0, regenDelaySeconds: 0, dodgeCost: 1, squadDamage: 1, squadRespawn: 1, repair: 1,
};

export interface CharacterDef {
  id: CharacterId;
  name: string;
  icon: string;
  role: string;
  tagline: string;
  passive: { name: string; text: string };
  /** 1 easy … 3 hard. */
  difficulty: 1 | 2 | 3;
  /** Accent colour (sash and headgear); the team colour stays on the body. */
  color: string;
  /** Move the preview performs. */
  showMove: string;
  kit: CharacterKit;
}

const kit = (k: Partial<CharacterKit>): CharacterKit => ({ ...NEUTRAL_KIT, ...k });

export const CHARACTERS: readonly CharacterDef[] = [
  {
    id: 'commander', name: 'Commander', icon: '👑', role: 'Squad leader', difficulty: 1, color: '#f4d35e', showMove: 'lunge_punch',
    tagline: 'All-rounder whose bots hit harder.',
    passive: { name: 'Rally', text: 'Squad bots deal 25% more damage. Stamina recovers 25% faster.' },
    kit: kit({ squadDamage: 1.25, staminaRegen: 1.25 }),
  },
  {
    id: 'warrior', name: 'Warrior', icon: '⚔', role: 'Melee pressure', difficulty: 1, color: '#dc2626', showMove: 'overhand',
    tagline: 'Walks in and swings the biggest hits.',
    passive: { name: 'Heavy hands', text: 'Heavy and weapon attacks deal 15% more damage.' },
    kit: kit({ speed: 0.96, category: { heavy: 1.15, weapon: 1.15 } }),
  },
  {
    id: 'assassin', name: 'Assassin', icon: '🗡', role: 'Speed and ambush', difficulty: 3, color: '#a855f7', showMove: 'spin_backfist',
    tagline: 'Fastest on the field, but folds quickly.',
    passive: { name: 'Backstab', text: 'Hits on an enemy facing away deal 50% more damage.' },
    kit: kit({ hp: 0.92, speed: 1.2, size: 0.95, backstab: 1.5, damage: 1.15 }),
  },
  {
    id: 'mage', name: 'Mage', icon: '🔮', role: 'Special attacks', difficulty: 2, color: '#6366f1', showMove: 'tornado_kick',
    tagline: 'Builds energy fast and spends it on specials.',
    passive: { name: 'Overflow', text: 'Gains energy 2.5× faster. Special attacks deal 30% more damage.' },
    kit: kit({ damage: 1.06, energyGain: 2.5, category: { special: 1.3 } }),
  },
  {
    id: 'engineer', name: 'Engineer', icon: '🔧', role: 'Solid guard', difficulty: 2, color: '#f97316', showMove: 'front_kick',
    tagline: 'Blocks everything and waits for the opening.',
    passive: { name: 'Reinforced guard', text: 'Takes no damage through a block, and blocking costs half the stamina. Repairs the building twice as fast.' },
    kit: kit({ chipTaken: 0, blockCost: 0.5, repair: 2 }),
  },
  {
    id: 'medic', name: 'Medic', icon: '⛑', role: 'Self-healing', difficulty: 1, color: '#f8fafc', showMove: 'knee',
    tagline: 'Back off for a moment and come back fresh.',
    passive: { name: 'Field dressing', text: 'Recovers 5 HP per second after 3 seconds without being hit.' },
    kit: kit({ hp: 0.92, regenPerSecond: 5, regenDelaySeconds: 3 }),
  },
  {
    id: 'sniper', name: 'Sniper', icon: '🎯', role: 'Range and timing', difficulty: 3, color: '#84cc16', showMove: 'side_kick',
    tagline: 'Hits from further out and punishes mistakes.',
    passive: { name: 'Precision', text: 'All attacks reach 15% further. Counter-hits deal 30% more damage.' },
    kit: kit({ hp: 0.95, reach: 1.15, counter: 1.3 }),
  },
  {
    id: 'tank', name: 'Tank', icon: '🛡', role: 'Holds the line', difficulty: 1, color: '#94a3b8', showMove: 'power_straight',
    tagline: 'Slow, huge and very hard to move.',
    passive: { name: 'Unshakable', text: 'Takes 40% less knockback and needs more hits to be knocked down.' },
    kit: kit({ hp: 1.2, speed: 0.84, damage: 0.9, size: 1.1, knockbackTaken: 0.6, staggerBonus: 2 }),
  },
  {
    id: 'pilot', name: 'Pilot', icon: '🚁', role: 'Air attacks', difficulty: 2, color: '#38bdf8', showMove: 'flying_kick',
    tagline: 'Owns the space above everyone else.',
    passive: { name: 'Airborne', text: 'Jumps higher. Air attacks deal 40% more damage.' },
    kit: kit({ damage: 1.05, speed: 1.06, jump: 1.15, category: { air: 1.4 } }),
  },
  {
    id: 'strategist', name: 'Strategist', icon: '♟', role: 'Evasion and reserves', difficulty: 3, color: '#14b8a6', showMove: 'sweep',
    tagline: 'Never where you swing, and always has backup.',
    passive: { name: 'Two steps ahead', text: 'Dodges cost half the stamina and recharge twice as fast. Squad bots return 40% sooner.' },
    kit: kit({ damage: 1.03, speed: 1.04, dodgeCost: 0.5, squadRespawn: 0.6 }),
  },
];

export const CHARACTER_IDS: readonly CharacterId[] = CHARACTERS.map((c) => c.id);
const BY_ID = new Map<string, CharacterDef>(CHARACTERS.map((c) => [c.id, c]));

export const isCharacterId = (v: unknown): v is CharacterId => typeof v === 'string' && BY_ID.has(v);
export const getCharacter = (id: string | null | undefined): CharacterDef | null => (id ? BY_ID.get(id) ?? null : null);
export const kitOf = (id: string | null | undefined): Readonly<CharacterKit> => getCharacter(id)?.kit ?? NEUTRAL_KIT;
