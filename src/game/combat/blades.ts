import type { BladeRule, Fighter, MatchRules, WeaponId } from '../sim/types';
import { TUNING } from '../config/tuning';
import { inChainWindow } from './resolver';
import { BLADE_MOVES } from './bladeMoves';
import { MAGIC_MOVES } from './magicMoves';
import type { Button, MoveDef } from './types';

/**
 * Blade Masters: three blades with six skills each, one per key. The keys are the attack buttons
 * plus the block key: held it blocks, tapped it is the sixth skill.
 *   J = P · K = K · L = block key · I = W · U = H · O = S (standard keys)
 */
export type SkillKey = Button | 'L';
export const SKILL_KEYS: readonly SkillKey[] = ['P', 'K', 'L', 'W', 'H', 'S'];

/** First = the standard blade, the only one with the rule 'DEFAULT'. */
export const BLADES: readonly WeaponId[] = ['COMBAT_KNIFE', 'KATANA', 'LASER_KNIFE'];
export const allowedBlades = (rule: BladeRule): readonly WeaponId[] => (rule === 'ALL' ? BLADES : BLADES.slice(0, 1));
/** The blade somebody fights with: their own choice when the rule allows it. */
export const bladeFor = (rule: BladeRule, w: WeaponId): WeaponId => (allowedBlades(rule).includes(w) ? w : BLADES[0]);

/** A block key let go within this many ticks was a tap. */
export const TAP_TICKS = 10;

const SETS = new Map<WeaponId, Record<SkillKey, MoveDef>>(BLADES.map((w, i) => [
  w, Object.fromEntries(SKILL_KEYS.map((k, n) => [k, BLADE_MOVES[i * SKILL_KEYS.length + n]])) as Record<SkillKey, MoveDef>,
]));
export type Book = Readonly<Record<SkillKey, MoveDef>>;
export const skillsOf = (w: WeaponId): Book | null => SETS.get(w) ?? null;

/** The mage's spells: cast standing, and crouching. */
export const SPELLS: readonly [Book, Book] = [0, 1].map((b) => Object.fromEntries(SKILL_KEYS.map((k, n) => [k, MAGIC_MOVES[b * SKILL_KEYS.length + n]])) as Record<SkillKey, MoveDef>) as [Book, Book];
/** A mage with empty hands. Blade rooms and stories that hand out a weapon come first. */
export const castsSpells = (rules: Pick<MatchRules, 'blades'>, f: Pick<Fighter, 'character' | 'weapon'>): boolean => !rules.blades && f.character === 'mage' && f.weapon === 'FISTS';

/** The six skills on a fighter's keys right now, or null when the keys do what they always do. */
export function bookOf(rules: Pick<MatchRules, 'blades'>, f: Pick<Fighter, 'character' | 'weapon'>, low = false): Book | null {
  if (rules.blades) return skillsOf(f.weapon);
  return castsSpells(rules, f) ? SPELLS[low ? 1 : 0] : null;
}

/** Enough stamina and energy, and standing on the floor where the skill needs it? */
export function canSkill(f: Fighter, m: MoveDef): boolean {
  if (m.stunt && f.mode !== 'GROUND') return false;
  return f.energy >= (m.cost?.energy ?? 0) && f.stamina >= (m.cost?.stamina ?? 0);
}

/**
 * The skill to start this tick. During a skill any other one follows as soon as the chain window
 * opens, so strings are free to invent. `free` = nothing going on.
 */
export function resolveSkill(rules: Pick<MatchRules, 'blades'>, f: Fighter, tick: number, free: boolean): MoveDef | null {
  if (!bookOf(rules, f)) return null;
  const chaining = f.action === 'ATTACK';
  if (chaining ? !inChainWindow(f) : !free) return null;
  for (const p of f.inputLog) {
    if (p.used || tick - p.tick > TUNING.combat.pressBufferTicks) continue;
    const m = bookOf(rules, f, p.dir === 'D')![p.b];
    if (chaining && m.id === f.moveId) continue; // waits for the end
    p.used = true;
    if (canSkill(f, m)) return m;
  }
  return null;
}
