/**
 * Combo routines for AI fighters (INKDOM_v2_Plan.md §2, T-C14). A routine is a button
 * sequence fed one press per chain window, so bots use exactly the same combo engine as
 * humans. Add personalities by adding weighted routine tables.
 */
import { baseOf, GUN_IDS, gunOf, MELEE_IDS } from '../config/weapons';
import { reachOf } from '../sim/arms';
import { chordMove, neutralStarter, canUse, starterMove } from '../combat/resolver';
import { getMove } from '../combat/moves';
import type { Button } from '../combat/types';
import type { Fighter, WeaponId } from '../sim/types';

/** `open` = how the first button is pressed: with a direction (F forward, D crouching) or in the air. */
export interface Routine { buttons: readonly Button[]; weight: number; weapons?: readonly WeaponId[]; energy?: number; /** Only for fighters with a style. */ styled?: boolean; open?: 'F' | 'D' | 'AIR'; /** Pressed together with the first button: acrobatics. */ chord?: readonly Button[] }

const COMBO2: readonly WeaponId[] = MELEE_IDS;

export const ROUTINES: readonly Routine[] = [
  { buttons: ['P'], weight: 2.5 },
  { buttons: ['P', 'P'], weight: 3 },
  { buttons: ['P', 'P', 'P', 'P'], weight: 1.4 },
  { buttons: ['P', 'K'], weight: 2 },
  { buttons: ['P', 'P', 'K'], weight: 1.5 },
  { buttons: ['P', 'H'], weight: 0.8 },
  { buttons: ['K'], weight: 1.6 },
  { buttons: ['K', 'K'], weight: 1.4 },
  { buttons: ['K', 'K', 'K'], weight: 0.9 },
  { buttons: ['H'], weight: 0.6 },
  { buttons: ['W'], weight: 3, weapons: COMBO2 },
  { buttons: ['W', 'W'], weight: 4, weapons: COMBO2 },
  { buttons: ['W', 'W', 'W'], weight: 1.6, weapons: COMBO2 },
  { buttons: ['W'], weight: 1.8, weapons: COMBO2, open: 'F' },
  { buttons: ['W'], weight: 1.5, weapons: COMBO2, open: 'D' },
  { buttons: ['H'], weight: 1.4, weapons: COMBO2 },
  { buttons: ['W', 'W', 'W'], weight: 0.9, weapons: ['FISTS'] },
  { buttons: ['W'], weight: 0.9, weapons: ['FISTS'], open: 'F' },
  { buttons: ['W'], weight: 0.8, weapons: ['FISTS'], open: 'D' },
  { buttons: ['W'], weight: 4, weapons: GUN_IDS },
  { buttons: ['W', 'W'], weight: 1.5, weapons: GUN_IDS },
  { buttons: ['H'], weight: 1.5, weapons: GUN_IDS },
  // Openers with a direction.
  { buttons: ['P', 'K'], weight: 1.4, open: 'F' },
  { buttons: ['K'], weight: 1, open: 'F' },
  { buttons: ['H'], weight: 1.6, styled: true },
  { buttons: ['H'], weight: 1.2, open: 'F', styled: true },
  { buttons: ['K'], weight: 1.4, open: 'F', styled: true },
  { buttons: ['K'], weight: 1.1, open: 'D' },
  { buttons: ['P'], weight: 0.9, open: 'D' },
  { buttons: ['P', 'W'], weight: 0.8 },
  { buttons: ['P', 'S'], weight: 0.8, energy: 25 },
  { buttons: ['S'], weight: 0.5, energy: 50 },
  // Acrobatics.
  { buttons: ['P', 'P', 'P'], weight: 0.7, chord: ['K'] },
  { buttons: ['P', 'K'], weight: 0.5, chord: ['K'], open: 'D' },
  { buttons: ['P'], weight: 0.4, chord: ['H'] },
  { buttons: ['P'], weight: 0.4, chord: ['W'] },
  { buttons: ['K'], weight: 0.5, chord: ['W'] },
  { buttons: ['H'], weight: 0.35, chord: ['W'] },
  { buttons: ['P'], weight: 0.5, chord: ['H'], open: 'F' },
  { buttons: ['K'], weight: 0.4, chord: ['W'], open: 'F' },
  { buttons: ['P'], weight: 0.25, chord: ['K', 'H'] },
  { buttons: ['P'], weight: 0.25, chord: ['K', 'W'] },
  { buttons: ['K'], weight: 0.25, chord: ['H', 'W'] },
  // Spinning kicks.
  { buttons: ['K', 'K', 'K', 'K'], weight: 1.1, weapons: ['FISTS'] },
  { buttons: ['K'], weight: 0.6, chord: ['H'] },
  { buttons: ['K', 'K'], weight: 0.4, chord: ['H'], open: 'F' },
  { buttons: ['K'], weight: 0.4, chord: ['H'], open: 'D' },
  { buttons: ['K'], weight: 0.4, chord: ['S'] },
  { buttons: ['H'], weight: 0.3, chord: ['S'] },
  { buttons: ['K'], weight: 0.25, chord: ['H', 'S'] },
  // What only this type of fighter can do.
  { buttons: ['S'], weight: 3, open: 'D', energy: 35 },
];

const firstMove = (f: Fighter, r: Routine) => (r.chord ? chordMove(f, [r.buttons[0], ...r.chord], r.open) : starterMove(f, r.buttons[0], r.open));

/** Distance (centre to centre) at which the routine's first move connects. */
export function routineRange(f: Fighter, r: Routine): number {
  const m = firstMove(f, r);
  if (!m) return 0;
  if (m.stunt?.land !== undefined) return (m.stunt.range ?? 3) - 0.3;
  if (m.shot) return m.hit.reach;
  if (m.heal && !m.hit.damage) return f.hp < f.maxHp * 0.65 ? 9 : 0;
  return 0.3 + m.hit.reach * reachOf(f.weapon, m) * f.scale + 0.3 + (m.dash ?? 0) * 0.8;
}

export function usableRoutines(f: Fighter, dist: number): Routine[] {
  return ROUTINES.filter((r) => {
    if (r.weapons && !r.weapons.includes(baseOf(f.weapon))) return false;
    if (r.styled && (!f.style || f.style === 'street')) return false;
    if (r.energy && f.energy < r.energy) return false;
    const first = firstMove(f, r);
    if (!first || !canUse(f, first)) return false;
    return routineRange(f, r) - 0.1 >= dist;
  });
}

/** Typical engage distance for positioning: the fighter's main starter. */
export function preferredRange(f: Fighter): number {
  const gun = gunOf(f.weapon);
  if (gun && f.ammo > 0) return gun.idealRange;
  const main = neutralStarter(f, f.weapon === 'FISTS' || gun ? 'P' : 'W') ?? getMove('jab');
  return 0.3 + 0.7 * (main ? main.hit.reach * reachOf(f.weapon, main) : 0.75) * f.scale;
}
