import type { WeaponId } from '../sim/types';
import { GUN_IDS, getWeapon, MELEE_IDS } from './weapons';

/**
 * Room types: the look and the house rules of a battle, on top of any game mode and battlefield.
 * Pure data. The simulation reads the numbers (sim/match.ts, sim/combat.ts, sim/physics.ts), the
 * renderer the `view` (render/roomArt.ts), the menus the texts. Add a type with one entry here.
 */
export type RoomTypeId = 'classic' | 'fightclub' | 'dojo' | 'western' | 'moon' | 'ice' | 'neon' | 'blackout' | 'inferno' | 'titans';

/** Which weapons may be carried; bare hands are always allowed. */
export type WeaponRule = 'all' | 'none' | 'melee' | 'gun';

export interface RoomView {
  /** Colours that replace the battlefield's own. */
  colors: Partial<Record<'skyTop' | 'skyBottom' | 'skyline' | 'interior' | 'wall' | 'slab' | 'street' | 'pocket' | 'pocketLine', string>>;
  /** Scenery behind the battlefield. */
  scene?: 'spotlights' | 'dojo' | 'desert' | 'space' | 'aurora' | 'grid' | 'volcano' | 'colossus';
  /** What drifts through the air. */
  air?: 'dust' | 'petals' | 'stars' | 'snow' | 'rain' | 'embers';
  /** Darkness: how far (game units) you see around your own fighters. */
  sight?: number;
  /** Tint of the screen edge. */
  edge?: string;
}

export interface RoomTypeDef {
  id: RoomTypeId;
  name: string;
  icon: string;
  tagline: string;
  /** House rules in plain words. */
  rules: string[];
  accent: string;
  weapons: WeaponRule;
  /** Factors on the normal game. */
  gravity: number;
  /** Hold on the ground: below 1 = sliding. */
  grip: number;
  speed: number;
  damage: number;
  hp: number;
  size: number;
  energy: number;
  /** Health lost per second (never below BURN_FLOOR of the maximum). */
  burn: number;
  /** Share of the damage dealt that heals the attacker. */
  lifesteal: number;
  view: RoomView;
}

export const BURN_FLOOR = 0.25;

const PLAIN = { weapons: 'all', gravity: 1, grip: 1, speed: 1, damage: 1, hp: 1, size: 1, energy: 1, burn: 0, lifesteal: 0 } as const;

export const ROOM_TYPES: readonly RoomTypeDef[] = [
  {
    ...PLAIN, id: 'classic', name: 'Classic', icon: '🏙', tagline: 'The city at night. Nothing up our sleeves.',
    rules: ['Standard rules, every weapon.'], accent: '#f4d35e', view: { colors: {} },
  },
  {
    ...PLAIN, id: 'fightclub', name: 'Fight Club', icon: '🥊', tagline: 'Leave the weapons at the door.',
    rules: ['Bare hands only: no weapons, no guns.', 'Energy fills twice as fast: more special moves.'],
    accent: '#ef4444', weapons: 'none', energy: 2,
    view: { colors: { skyTop: '#160a0d', skyBottom: '#35141a', skyline: '#24090e', interior: '#3a2226', wall: '#7f3b3b', slab: '#5b2a2e', street: '#241317' }, scene: 'spotlights', air: 'dust', edge: 'rgba(60,0,8,0.55)' },
  },
  {
    ...PLAIN, id: 'dojo', name: 'Blossom Dojo', icon: '🌸', tagline: 'Steel, silence and falling petals.',
    rules: ['Swords, spears and other blades or clubs. No guns.', 'Weapons hit 20% harder.'],
    accent: '#f9a8d4', weapons: 'melee', damage: 1.2,
    view: { colors: { skyTop: '#4a2545', skyBottom: '#d9829b', skyline: '#5d3155', interior: '#5a4238', wall: '#8b3a3a', slab: '#6b4a34', street: '#3a2a35', pocket: '#6e5344', pocketLine: '#8f6d57' }, scene: 'dojo', air: 'petals' },
  },
  {
    ...PLAIN, id: 'western', name: 'High Noon', icon: '🤠', tagline: 'This town is too small for both of you.',
    rules: ['Guns only.', 'Bullets hurt 30% more. Draw first.'],
    accent: '#fb923c', weapons: 'gun', damage: 1.3,
    view: { colors: { skyTop: '#8c4a2b', skyBottom: '#f2b56b', skyline: '#a4552f', interior: '#6b4a30', wall: '#8a5a35', slab: '#5e3d24', street: '#8f6238', pocket: '#7a5638', pocketLine: '#9c7350' }, scene: 'desert', air: 'dust' },
  },
  {
    ...PLAIN, id: 'moon', name: 'Moon Base', icon: '🌙', tagline: 'One small step, one very long uppercut.',
    rules: ['Low gravity: jump high, fall slowly.', 'Anyone who is hit flies far.'],
    accent: '#93c5fd', gravity: 0.4,
    view: { colors: { skyTop: '#02030a', skyBottom: '#0b1026', skyline: '#1b2136', interior: '#2b3247', wall: '#8b95ad', slab: '#6b7590', street: '#6d7384', pocket: '#3a4460', pocketLine: '#55618a' }, scene: 'space', air: 'stars' },
  },
  {
    ...PLAIN, id: 'ice', name: 'Ice Palace', icon: '❄', tagline: 'Brakes are for summer.',
    rules: ['Slippery floor: slow to start, slower to stop.', 'Hits send people sliding.'],
    accent: '#67e8f9', grip: 0.32,
    view: { colors: { skyTop: '#071a33', skyBottom: '#1f5a7a', skyline: '#123a5a', interior: '#27506b', wall: '#a5dff0', slab: '#7cc3dc', street: '#cfeef7', pocket: '#3a6d8a', pocketLine: '#6fb0cc' }, scene: 'aurora', air: 'snow', edge: 'rgba(165,223,240,0.22)' },
  },
  {
    ...PLAIN, id: 'neon', name: 'Neon Overdrive', icon: '⚡', tagline: 'Everything at 130%.',
    rules: ['Everybody runs 30% faster.', 'Energy fills twice as fast.'],
    accent: '#e879f9', speed: 1.3, energy: 2,
    view: { colors: { skyTop: '#0d0221', skyBottom: '#3b0b5e', skyline: '#1d0b45', interior: '#1c1240', wall: '#c026d3', slab: '#0891b2', street: '#12082e', pocket: '#2a1a5e', pocketLine: '#5b3fc4' }, scene: 'grid', air: 'rain' },
  },
  {
    ...PLAIN, id: 'blackout', name: 'Blackout', icon: '🔦', tagline: 'You hear them before you see them.',
    rules: ['The lights are out: you only see around your own team.', 'Muzzle flashes and shots give people away.'],
    accent: '#a3a3a3',
    view: { colors: { skyTop: '#050608', skyBottom: '#0b0e14', skyline: '#090b10' }, sight: 5 },
  },
  {
    ...PLAIN, id: 'inferno', name: 'Inferno', icon: '🔥', tagline: 'Hit somebody, or burn.',
    rules: ['The heat takes 2 health a second, down to a quarter.', 'A third of the damage you deal heals you.', 'All hits are 25% stronger.'],
    accent: '#f97316', damage: 1.25, burn: 2, lifesteal: 0.33,
    view: { colors: { skyTop: '#1a0503', skyBottom: '#7a1f0a', skyline: '#2b0a05', interior: '#3d1a14', wall: '#6b2a1c', slab: '#4a1c12', street: '#c2410c', pocket: '#532218', pocketLine: '#7c3524' }, scene: 'volcano', air: 'embers', edge: 'rgba(194,65,12,0.4)' },
  },
  {
    ...PLAIN, id: 'titans', name: 'Titans', icon: '🗿', tagline: 'Same building. Bigger tenants.',
    rules: ['Everybody is a giant: 35% taller with 60% more health.', 'Giants run a little slower.'],
    accent: '#a3e635', size: 1.35, hp: 1.6, speed: 0.9,
    view: { colors: { skyTop: '#16251b', skyBottom: '#4d6b3c', skyline: '#24382a', interior: '#3b4636', wall: '#7d8a6a', slab: '#5c664c', street: '#33402c', pocket: '#4a5643', pocketLine: '#66745b' }, scene: 'colossus', air: 'dust' },
  },
];

export const ROOM_TYPE_IDS: readonly RoomTypeId[] = ROOM_TYPES.map((r) => r.id);
export const isRoomTypeId = (v: unknown): v is RoomTypeId => typeof v === 'string' && (ROOM_TYPE_IDS as readonly string[]).includes(v);
const BY_ID = new Map<string, RoomTypeDef>(ROOM_TYPES.map((r) => [r.id, r]));
export const getRoomType = (id: string | null | undefined): RoomTypeDef => BY_ID.get(id ?? '') ?? ROOM_TYPES[0];

export function weaponAllowed(room: RoomTypeDef, w: WeaponId): boolean {
  const kind = getWeapon(w).kind;
  return kind === 'unarmed' || room.weapons === 'all' || room.weapons === kind;
}

/** The weapon somebody brings into this room: their own when it is allowed, otherwise a fixed stand-in. */
export function roomWeapon(room: RoomTypeDef, w: WeaponId): WeaponId {
  if (weaponAllowed(room, w)) return w;
  if (room.weapons === 'none') return 'FISTS';
  const pool = room.weapons === 'melee' ? MELEE_IDS : GUN_IDS;
  const from = room.weapons === 'melee' ? GUN_IDS : MELEE_IDS;
  return pool[Math.max(0, from.indexOf(w)) % pool.length];
}
