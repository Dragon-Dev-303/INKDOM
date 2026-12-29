import type { CharacterId } from './characters';

/**
 * Boss attributes (GDD §6): every fighter type has fixed base points, the player spends more. Each
 * point is worth less than the one before. They count in local games only; online everybody fights
 * with the normal values, so neither playtime nor money decides a match against people.
 */
export type AttributeId = 'strength' | 'agility' | 'magic' | 'stamina' | 'defense' | 'precision';
export const ATTRIBUTE_IDS: readonly AttributeId[] = ['strength', 'agility', 'magic', 'stamina', 'defense', 'precision'];
export type Allocation = Record<AttributeId, number>;
export const NO_POINTS: Readonly<Allocation> = Object.freeze({ strength: 0, agility: 0, magic: 0, stamina: 0, defense: 0, precision: 0 });

/** `scale` = how much of the bonus reaches the value (speed is far more powerful than stamina). */
export const ATTRIBUTES: Record<AttributeId, { label: string; icon: string; effect: string; scale: number }> = {
  strength: { label: 'Strength', icon: '💪', effect: 'damage', scale: 1 },
  agility: { label: 'Agility', icon: '🤸', effect: 'running speed', scale: 0.5 },
  magic: { label: 'Magic', icon: '✨', effect: 'energy gained from hits', scale: 3 },
  stamina: { label: 'Stamina', icon: '🫁', effect: 'stamina recovery', scale: 3 },
  defense: { label: 'Defense', icon: '🛡', effect: 'health', scale: 1.5 },
  precision: { label: 'Precision', icon: '🎯', effect: 'damage of counter-hits', scale: 2 },
};

export const ATTRIBUTE_RULES = {
  maxBudget: 24,
  maxPerAttribute: 12,
  baseTotal: 12,
  /** Bonus % per point: points 1–4, 5–8, 9 and up (base + own). */
  tiers: [{ upTo: 4, perPoint: 1.5 }, { upTo: 8, perPoint: 1 }, { upTo: Infinity, perPoint: 0.5 }],
} as const;

const A = (strength: number, agility: number, magic: number, stamina: number, defense: number, precision: number): Allocation => ({ strength, agility, magic, stamina, defense, precision });
export const BASE_ATTRIBUTES: Record<CharacterId, Allocation> = {
  commander: A(2, 2, 1, 3, 2, 2), warrior: A(4, 2, 0, 3, 3, 0), assassin: A(2, 5, 1, 2, 0, 2), mage: A(0, 2, 5, 2, 1, 2), engineer: A(2, 2, 1, 3, 2, 2),
  medic: A(1, 2, 3, 3, 2, 1), sniper: A(1, 2, 0, 2, 1, 6), tank: A(3, 0, 0, 3, 6, 0), pilot: A(1, 3, 1, 2, 1, 4), strategist: A(1, 2, 2, 2, 1, 4),
};

/** Points to spend at a career level: 6 at the start, one more per level. */
export const attributeBudget = (level: number): number => Math.min(ATTRIBUTE_RULES.maxBudget, 5 + Math.max(1, Math.floor(level)));
export const allocationTotal = (a: Allocation) => ATTRIBUTE_IDS.reduce((s, k) => s + a[k], 0);

/** Bonus in % for a number of points, before `scale`. */
export function attributeEffect(points: number): number {
  let total = 0;
  let from = 0;
  for (const t of ATTRIBUTE_RULES.tiers) {
    total += Math.max(0, Math.min(points, t.upTo) - from) * t.perPoint;
    from = t.upTo;
    if (points <= t.upTo) break;
  }
  return Math.round(total * 10) / 10;
}
/** What the player reads: bonus on the value itself. */
export const attributeBonus = (id: AttributeId, points: number) => Math.round(attributeEffect(points) * ATTRIBUTES[id].scale * 10) / 10;

export const isAllocation = (v: unknown): v is Allocation =>
  !!v && typeof v === 'object' && Object.keys(v).length === ATTRIBUTE_IDS.length
  && ATTRIBUTE_IDS.every((k) => { const n = (v as Record<string, unknown>)[k]; return Number.isInteger(n) && (n as number) >= 0 && (n as number) <= ATTRIBUTE_RULES.maxPerAttribute; })
  && allocationTotal(v as Allocation) <= ATTRIBUTE_RULES.maxBudget;

/** Takes points away, last attribute first, until the allocation fits the budget. */
export function fitAllocation(a: Allocation, budget: number): Allocation {
  const out = { ...a };
  for (const k of [...ATTRIBUTE_IDS].reverse()) out[k] -= Math.min(out[k], Math.max(0, allocationTotal(out) - budget));
  return out;
}

/** Multipliers for one boss (1 = normal). */
export interface Traits { hp: number; damage: number; speed: number; stamina: number; energy: number; counter: number }
/**
 * Only the player's own points count: what a type is good at from birth is already in its kit. The
 * base points decide how much each further point still brings.
 */
export function traitsOf(character: CharacterId | null | undefined, own: Allocation): Traits {
  const base = character ? BASE_ATTRIBUTES[character] : NO_POINTS;
  const x = (id: AttributeId) => 1 + (attributeBonus(id, base[id] + own[id]) - attributeBonus(id, base[id])) / 100;
  return { hp: x('defense'), damage: x('strength'), speed: x('agility'), stamina: x('stamina'), energy: x('magic'), counter: x('precision') };
}
