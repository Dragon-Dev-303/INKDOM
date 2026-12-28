import type { MoveDef, MoveHit, ShotDef, Stunt } from './types';

/**
 * The skills of Blade Masters, six per blade in the order J K L I U O (combat/blades.ts). They are
 * kept out of MOVES: only that mode uses them. Energy comes from hitting and being hit.
 */
type Frames = [startup: number, active: number, recovery: number];
interface More { stamina?: number; energy?: number; dash?: number; stunt?: Stunt; shot?: ShotDef }

const make = (id: string, name: string, description: string, clip: string, [startup, active, recovery]: Frames, hit: MoveHit, { stamina, energy, ...rest }: More = {}): MoveDef => ({
  id, name, description, clip, category: 'weapon', source: 'Authored', trigger: null, skill: true,
  frames: { startup, active, recovery }, hit, cost: { ...(stamina ? { stamina } : {}), ...(energy ? { energy } : {}) }, ...rest,
});
const hit = (damage: number, height: MoveHit['height'], reach: number, yBand: [number, number], knockback: number, hitstun: number, hitstop: number, stagger: number, more: Partial<MoveHit> = {}): MoveHit =>
  ({ damage, height, reach, yBand, knockback, hitstun, hitstop, stagger, ...more });
const beam = (speed: number, range: number, more: Partial<ShotDef> = {}): ShotDef => ({ pellets: 1, speed, range, spread: 0, recoil: 0, ...more });

const MID: [number, number] = [0.6, 1.5];
const LOW: [number, number] = [0, 0.55];
const TALL: [number, number] = [0.2, 2.1];

export const BLADE_MOVES: readonly MoveDef[] = [
  // ---------------- Combat knife: quick, close, always moving ----------------
  make('knife_stab', 'Quick stab', 'The fastest strike there is. Starts any string.', 'poke', [5, 3, 9], hit(8, 'mid', 0.95, MID, 1, 17, 4, 0.8), { dash: 0.35 }),
  make('knife_low', 'Ankle cut', 'A low cut. Must be blocked crouching.', 'swing_low', [8, 3, 13], hit(9, 'low', 1, LOW, 1.5, 19, 4, 1, { react: 'toe' }), { dash: 0.3 }),
  make('knife_shadow', 'Shadow step', 'Dash through them untouched and stab them in the back.', 'sword_dash', [26, 4, 13], hit(13, 'mid', 1.1, MID, 5, 22, 6, 1.5, { word: 'BEHIND YOU!' }),
    { stamina: 22, stunt: { at: 5, ticks: 16, floor: true, by: 2.8, land: 0.9, range: 4.2, evade: [5, 23], about: 23 } }),
  make('knife_throw', 'Knife throw', 'Throw a knife across the room. There is always another one.', 'object_throw', [12, 2, 17], hit(10, 'mid', 9, MID, 2.5, 18, 4, 1), { stamina: 14, shot: beam(20, 9) }),
  make('knife_rise', 'Rising fang', 'Rip upwards. Throws them into the air for more.', 'swing_rise', [10, 4, 20], hit(12, 'mid', 1, TALL, 1.5, 26, 6, 1.5, { launch: 8.5 }), { stamina: 16 }),
  make('knife_storm', 'Blade storm', 'Spin with the knife out: everybody near you goes flying.', 'swing_spin', [11, 9, 20], hit(26, 'mid', 1.45, TALL, 8, 28, 10, 4, { around: true, knockdown: true, react: 'spin', word: 'BLADE STORM!' }), { energy: 40 }),
  // ---------------- Katana: long, heavy, patient ----------------
  make('katana_cut', 'Drawing cut', 'A long level cut.', 'sword_slash', [8, 4, 13], hit(10, 'mid', 1.5, MID, 2.5, 19, 5, 1)),
  make('katana_moon', 'Half moon', 'A wide sweep at the legs. Knocks them down.', 'swing_low', [12, 4, 19], hit(11, 'low', 1.55, LOW, 3, 22, 6, 2, { knockdown: true }), { stamina: 12 }),
  make('katana_swallow', 'Swallow dive', 'Somersault over a low attack and come down blade first.', 'flip_heel', [24, 10, 15], hit(15, 'overhead', 1, [-0.2, 1.8], 5, 26, 8, 2, { knockdown: true, react: 'flat' }),
    { stamina: 20, stunt: { at: 5, ticks: 30, by: 2.8, land: -0.9, range: 4.4, evade: [6, 18] } }),
  make('katana_dragon', 'Dragon rush', 'Cross half the room behind the point.', 'sword_dash', [11, 5, 20], hit(14, 'mid', 1.6, [0.6, 1.4], 6, 22, 6, 1.5), { stamina: 18, dash: 3.2 }),
  make('katana_sky', 'Sky splitter', 'A two-handed cut from above. Breaks a block.', 'chop', [18, 4, 21], hit(18, 'overhead', 1.4, TALL, 5, 28, 9, 3, { guardBreak: true, react: 'flat', word: 'SPLIT!' }), { stamina: 24 }),
  make('katana_wave', 'Moon wave', 'Send the cut itself flying across the room.', 'sword_slash', [15, 3, 22], hit(26, 'mid', 12, TALL, 8, 28, 8, 4, { knockdown: true, word: 'MOON WAVE!' }), { energy: 40, shot: beam(15, 12) }),
  // ---------------- Electric knife: stuns, sparks and speed ----------------
  make('volt_jab', 'Spark jab', 'Light, but the shock holds them a moment longer.', 'poke', [6, 3, 10], hit(7, 'mid', 1, MID, 0.8, 21, 5, 0.8, { react: 'shake' }), { dash: 0.3 }),
  make('volt_ground', 'Ground current', 'A spark runs along the floor. Jump over it or block it low.', 'swing_low', [11, 3, 17], hit(9, 'low', 6, LOW, 1, 24, 4, 1, { react: 'shake', word: 'BZZT!' }), { stamina: 14, shot: beam(13, 6, { height: 0.3 }) }),
  make('volt_blink', 'Flash step', 'Gone in a flash, and behind them.', 'sword_dash', [18, 4, 14], hit(11, 'mid', 1.1, MID, 4, 24, 6, 1.5, { react: 'shake', word: 'ZAP!' }),
    { stamina: 26, stunt: { at: 5, ticks: 8, floor: true, by: 3.8, land: 0.9, range: 5.5, evade: [3, 16], about: 15 } }),
  make('volt_bolt', 'Lightning bolt', 'A bolt from the tip, straight and very fast.', 'sword_thrust', [14, 2, 19], hit(10, 'mid', 12, MID, 2, 22, 5, 1, { react: 'shake' }), { stamina: 20, shot: beam(30, 12) }),
  make('volt_rise', 'Thunder rise', 'Up with the current. Throws them into the air.', 'swing_rise', [10, 4, 21], hit(11, 'mid', 1.05, TALL, 1.5, 28, 6, 1.5, { launch: 9, react: 'shake' }), { stamina: 16 }),
  make('volt_over', 'Overload', 'Let it all out: a shock on both sides that breaks a block.', 'swing_spin', [15, 8, 22], hit(23, 'mid', 2.1, [0, 2.2], 7, 34, 11, 4, { around: true, knockdown: true, guardBreak: true, react: 'shake', word: 'OVERLOAD!' }), { energy: 40 }),
];
