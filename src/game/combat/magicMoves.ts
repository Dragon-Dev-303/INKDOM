import type { MoveDef, MoveHit, ShotDef, Stunt } from './types';

/**
 * The mage's two books of six spells, in the order J K L I U O. The first book is cast standing,
 * the second one crouching (hold down). Like the blade skills they are kept out of MOVES
 * (combat/blades.ts gives them out). Pictures: render/magicArt.ts, by the id.
 */
type Frames = [startup: number, active: number, recovery: number];
interface More { stamina?: number; energy?: number; stunt?: Stunt; shot?: ShotDef; heal?: number }

const make = (id: string, name: string, description: string, clip: string, [startup, active, recovery]: Frames, hit: MoveHit, { stamina, energy, ...rest }: More = {}): MoveDef => ({
  id, name, description, clip, category: 'special', source: 'Authored', trigger: null, skill: true,
  frames: { startup, active, recovery }, hit, cost: { ...(stamina ? { stamina } : {}), ...(energy ? { energy } : {}) }, ...rest,
});
const hit = (damage: number, height: MoveHit['height'], reach: number, yBand: [number, number], knockback: number, hitstun: number, hitstop: number, stagger: number, more: Partial<MoveHit> = {}): MoveHit =>
  ({ damage, height, reach, yBand, knockback, hitstun, hitstop, stagger, ...more });
const bolt = (speed: number, range: number, more: Partial<ShotDef> = {}): ShotDef => ({ pellets: 1, speed, range, spread: 0, recoil: 0, ...more });

const MID: [number, number] = [0.6, 1.5];
const TALL: [number, number] = [0, 2.1];

export const MAGIC_MOVES: readonly MoveDef[] = [
  // ---------------- Standing ----------------
  make('mg_spark', 'Magic spark', 'A quick star that bends towards the enemy. Costs nothing.', 'cast_point', [8, 2, 14], hit(5.5, 'mid', 8, MID, 1.5, 16, 3, 0.8), { shot: bolt(15, 9, { homing: 2.5 }) }),
  make('mg_fire', 'Fireball', 'A ball of fire that explodes.', 'cast_push', [15, 2, 20], hit(10, 'mid', 9, MID, 6, 22, 6, 1.5, { word: 'FWOOSH!' }), { stamina: 18, shot: bolt(12, 11, { blast: 1.3 }) }),
  make('mg_blink', 'Blink', 'Vanish, and appear behind them.', 'cast_rise', [20, 4, 14], hit(7, 'mid', 1.1, MID, 4, 22, 5, 1, { word: 'POOF!' }),
    { stamina: 24, stunt: { at: 5, ticks: 8, floor: true, by: 4, land: 1, range: 6, evade: [3, 18], about: 15 } }),
  make('mg_frost', 'Frost ring', 'Ice bursts out all round you and freezes everybody near.', 'cast_slam', [13, 6, 20], hit(7, 'mid', 1.7, TALL, 1, 42, 6, 1.5, { around: true, react: 'shake', word: 'FROZEN!' }), { stamina: 22 }),
  make('mg_thunder', 'Thunderbolt', 'Lightning from above, right on the nearest enemy.', 'cast_sky', [22, 2, 22], hit(13, 'overhead', 8, TALL, 3, 26, 8, 2, { react: 'shake', word: 'KRAKOOM!' }), { stamina: 28, shot: bolt(34, 5, { sky: 3 }) }),
  make('mg_meteor', 'Meteor', 'A burning rock falls out of the sky.', 'cast_sky', [28, 2, 26], hit(20, 'overhead', 8, TALL, 9, 30, 10, 4, { knockdown: true, launch: 7, word: 'METEOR!' }), { energy: 45, shot: bolt(15, 6, { sky: 3.4, blast: 2 }) }),
  // ---------------- Crouching ----------------
  make('mg_ice', 'Ice arrow', 'Skims along the floor and freezes their feet. Jump over it.', 'cast_low', [11, 2, 16], hit(7, 'low', 8, [0, 0.5], 1, 30, 4, 1, { react: 'shake' }), { stamina: 14, shot: bolt(15, 9, { height: 0.35 }) }),
  make('mg_rock', 'Stone spikes', 'Spikes shoot out of the ground in front of you.', 'cast_low', [16, 6, 22], hit(10, 'low', 2.6, [0, 1.3], 3, 28, 6, 2, { launch: 9, word: 'CRUNCH!' }), { stamina: 24 }),
  make('mg_heal', 'Healing light', 'Gives you and friends close to you 24 health.', 'cast_rise', [22, 6, 18], hit(0, 'mid', 0, [0, 0], 0, 0, 0, 0), { energy: 40, heal: 24 }),
  make('mg_wind', 'Whirlwind', 'A slow whirlwind that picks people up.', 'cast_push', [16, 2, 20], hit(9, 'mid', 7, TALL, 3, 30, 4, 1.5, { launch: 10, react: 'spin', word: 'WHEEE!' }), { stamina: 24, shot: bolt(6.5, 8, { height: 0.9 }) }),
  make('mg_stars', 'Star storm', 'Five stars at once. They find their own way.', 'cast_sky', [18, 2, 24], hit(3.6, 'mid', 8, MID, 1.5, 16, 2, 0.6), { stamina: 30, shot: bolt(11, 11, { pellets: 5, spread: 0.75, homing: 4 }) }),
  make('mg_hole', 'Black hole', 'Pulls everybody in, then bursts.', 'cast_push', [24, 2, 28], hit(24, 'mid', 6, TALL, 9, 32, 11, 4, { knockdown: true, launch: 8, word: 'GULP!' }), { energy: 60, shot: bolt(3.2, 4.2, { blast: 2.1, pull: 4.5, ghost: true }) }),
];
