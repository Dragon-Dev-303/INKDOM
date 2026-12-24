import type { WeaponId } from '../sim/types';

/**
 * Every weapon a fighter or bot can carry. The strikes and shots themselves are moves
 * (combat/moves.ts, `requires.weapons`); this table holds what belongs to the item.
 */
export interface GunDef {
  /** Trigger pulls before reloading. */
  mag: number;
  reloadTicks: number;
  /** Distance the AI likes to shoot from. */
  idealRange: number;
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  icon: string;
  kind: 'unarmed' | 'melee' | 'gun';
  /** Drawn length from the hand, game units at scale 1. */
  length: number;
  /** One line for the menus. */
  blurb: string;
  gun?: GunDef;
}

export const WEAPONS: readonly WeaponDef[] = [
  { id: 'FISTS', name: 'Fists', icon: '👊', kind: 'unarmed', length: 0, blurb: 'Fast punches, kicks and elbows.' },
  { id: 'SHORT_SWORD', name: 'Sword', icon: '🗡', kind: 'melee', length: 0.85, blurb: 'Slash, backslash and a lunging thrust.' },
  { id: 'IRON_BAR', name: 'Iron bar', icon: '🔩', kind: 'melee', length: 0.9, blurb: 'The smash breaks any block.' },
  { id: 'BASEBALL_BAT', name: 'Baseball bat', icon: '⚾', kind: 'melee', length: 0.9, blurb: 'The second swing is a home run.' },
  { id: 'HAMMER', name: 'Sledgehammer', icon: '🔨', kind: 'melee', length: 1.05, blurb: 'Slow. Sends people to the ceiling.' },
  { id: 'SPEAR', name: 'Spear', icon: '🔱', kind: 'melee', length: 1.45, blurb: 'Longest reach without a trigger.' },
  { id: 'FRYING_PAN', name: 'Frying pan', icon: '🍳', kind: 'melee', length: 0.7, blurb: 'Quick, loud and embarrassing. BONK.' },
  { id: 'PISTOL', name: 'Pistol', icon: '🔫', kind: 'gun', length: 0.42, blurb: 'Accurate single shots.', gun: { mag: 8, reloadTicks: 80, idealRange: 5 } },
  { id: 'SMG', name: 'SMG', icon: '💨', kind: 'gun', length: 0.62, blurb: 'Bursts of four. Sprays a little.', gun: { mag: 6, reloadTicks: 100, idealRange: 4 } },
  { id: 'SHOTGUN', name: 'Shotgun', icon: '💥', kind: 'gun', length: 0.95, blurb: 'Knocks people over up close.', gun: { mag: 4, reloadTicks: 120, idealRange: 2.2 } },
  { id: 'SNIPER', name: 'Sniper rifle', icon: '🎯', kind: 'gun', length: 1.25, blurb: 'One slow, heavy shot across the room.', gun: { mag: 3, reloadTicks: 140, idealRange: 9 } },
  { id: 'ROCKET', name: 'Rocket launcher', icon: '🚀', kind: 'gun', length: 1.1, blurb: 'Everyone near the blast flies. You too.', gun: { mag: 1, reloadTicks: 170, idealRange: 6 } },
];

const BY_ID = new Map(WEAPONS.map((w) => [w.id, w]));
export const getWeapon = (id: WeaponId): WeaponDef => BY_ID.get(id) ?? WEAPONS[0];
export const gunOf = (id: WeaponId): GunDef | null => getWeapon(id).gun ?? null;
export const magOf = (id: WeaponId): number => gunOf(id)?.mag ?? 0;
export const MELEE_IDS: readonly WeaponId[] = WEAPONS.filter((w) => w.kind === 'melee').map((w) => w.id);
export const GUN_IDS: readonly WeaponId[] = WEAPONS.filter((w) => w.kind === 'gun').map((w) => w.id);
