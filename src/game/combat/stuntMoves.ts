import type { Button, MoveDef, MoveHit, Stunt, Trigger } from './types';

/**
 * Acrobatics: two or three keys pressed together, with any weapon in hand. Most of them end
 * somewhere else than they began, often behind the enemy. Motion: anim/stunts.ts.
 */
const on = (keys: readonly Button[], dir?: 'F' | 'D', air: Trigger['air'] = 'ground'): Trigger => ({ button: keys[0], chord: keys.slice(1), air, ...(dir ? { dir } : {}) });

const hit = (damage: number, height: MoveHit['height'], reach: number, yBand: [number, number], knockback: number, hitstun: number, hitstop: number, stagger: number, more: Partial<MoveHit> = {}): MoveHit =>
  ({ damage, height, reach, yBand, knockback, hitstun, hitstop, stagger, ...more });

const make = (id: string, name: string, description: string, trigger: Trigger, stamina: number, [startup, active, recovery]: [number, number, number], h: MoveHit, stunt?: Stunt, more: Partial<MoveDef> = {}): MoveDef =>
  ({ id, name, description, trigger, category: 'chord', source: 'Authored', clip: id, cost: { stamina }, frames: { startup, active, recovery }, hit: h, ...(stunt ? { stunt } : {}), ...more });

/** Straight on into a combo after landing behind somebody. */
const BEHIND: MoveDef['chains'] = {
  P: ['cross'], K: ['roundhouse'], H: ['overhand'], S: ['spin_backfist'],
  W: ['sword_slash', 'bar_smash', 'bat_swing', 'hammer_slam', 'spear_thrust', 'pan_slap', 'pistol_shot', 'smg_burst', 'shotgun_blast', 'sniper_shot', 'rocket_shot', 'elbow'],
};

export const STUNT_MOVES: readonly MoveDef[] = [
  // ---------------- Two keys ----------------
  make('flip_over', 'Flip over', 'Somersault over the enemy and land behind them, facing their back. Nothing can hit you up there. Attack as you land.', on(['P', 'K']), 10,
    [41, 1, 12], hit(0, 'mid', 0, [0, 0], 0, 0, 0, 0), { at: 5, ticks: 36, by: 2.6, land: 0.85, range: 3.4, evade: [5, 38], about: 36 }, { chains: BEHIND }),
  make('rising_fist', 'Rising fist', 'Spin up into the air behind your fist. Launches.', on(['P', 'H']), 15,
    [6, 12, 25], hit(13, 'mid', 0.6, [0.5, 2.1], 2, 26, 7, 2, { launch: 9, knockdown: true, word: 'GOING UP!' }), { at: 5, ticks: 34, by: 0.7, land: -0.6, range: 1.6, evade: [2, 9] }),
  make('suplex', 'Suplex', 'Grab them round the belly and throw them over your head. Cannot be blocked.', on(['P', 'W']), 18,
    [9, 3, 32], hit(14, 'mid', 0.65, [0.5, 1.5], 5, 30, 8, 3, { grab: true, behind: true, launch: 8, knockdown: true, word: 'AIR MAIL!' })),
  make('cartwheel', 'Cartwheel kick', 'Wheel into them, heels first.', on(['K', 'W']), 12,
    [14, 12, 14], hit(11, 'overhead', 0.75, [0.3, 1.9], 6, 21, 6, 1.5, { react: 'spin', word: 'WHEEE!' }), { at: 5, ticks: 26, floor: true, by: 2.2, land: -0.65, range: 3.2 }),
  make('back_flip', 'Backflip kick', 'Kick them under the chin on the way over, and land out of reach.', on(['H', 'W']), 15,
    [8, 8, 26], hit(10, 'mid', 0.85, [0.4, 2], 3, 24, 6, 1.5, { launch: 8, word: 'CHIN UP!' }), { at: 5, ticks: 32, by: -1.9, evade: [3, 16] }),
  make('head_bounce', 'Head bounce', 'In a jump: land on their head and bounce off. Again and again, if you can.', on(['P', 'K'], undefined, 'air'), 5,
    [3, 24, 5], hit(8, 'overhead', 0.25, [-0.4, 0.7], 0.5, 24, 5, 1, { around: true, bounce: 10, react: 'flat', word: 'BOING!' })),
  // ---------------- Three keys ----------------
  make('flip_heel', 'Falling heel', 'Fly at them in a somersault, heel out.', on(['P', 'H'], 'F'), 18,
    [24, 10, 15], hit(14, 'overhead', 0.8, [-0.2, 1.8], 5, 26, 8, 2, { knockdown: true, react: 'flat', word: 'HEELS DOWN!' }), { at: 5, ticks: 30, by: 2.8, land: -0.75, range: 4.2, evade: [6, 18] }),
  make('slide_through', 'Slide through', 'Slide between their legs, take them along, and get up behind them.', on(['P', 'K'], 'D'), 12,
    [6, 20, 14], hit(7, 'low', 0.35, [0, 0.55], 1.5, 24, 5, 2, { knockdown: true, word: 'MIND THE GAP!' }), { at: 5, ticks: 22, floor: true, by: 3, land: 0.95, range: 3.6, evade: [5, 27], about: 30 }, { chains: BEHIND }),
  make('leapfrog', 'Leapfrog kick', 'Over their shoulders, then both feet in the back.', on(['K', 'W'], 'F'), 20,
    [39, 5, 17], hit(14, 'mid', 1.0, [0.5, 1.5], 11, 26, 8, 2, { knockdown: 'counter', react: 'butt', word: 'COMING THROUGH!' }), { at: 5, ticks: 30, by: 2.4, land: 0.8, range: 3.5, evade: [5, 34], about: 33 }),
  make('meteor', 'Meteor', 'Two somersaults, one landing: on them.', on(['P', 'K', 'H']), 30,
    [43, 9, 18], hit(21, 'overhead', 0.55, [-0.3, 1.5], 7, 30, 11, 3, { around: true, knockdown: true, guardCrush: 40, react: 'flat', word: 'METEOR!' }), { at: 6, ticks: 44, by: 3, land: -0.45, range: 4.5, evade: [7, 24] }),
  make('flip_throw', 'Flip and throw', 'Flip over, take hold from behind and send them back over your head. Cannot be blocked.', on(['P', 'K', 'W']), 28,
    [44, 5, 27], hit(18, 'mid', 0.9, [0.4, 1.5], 7, 32, 9, 3, { grab: true, behind: true, launch: 10, knockdown: true, word: 'SEE YOU!' }), { at: 6, ticks: 34, by: 2.6, land: 0.7, range: 3.3, evade: [6, 42], about: 38 }),
  make('helicopter', 'Helicopter', 'Upside down on your hands, legs going round. Hits everybody next to you.', on(['K', 'H', 'W']), 25,
    [11, 26, 18], hit(15, 'mid', 0.8, [0.3, 1.7], 8, 26, 7, 2.5, { around: true, knockdown: true, react: 'spin', word: 'HELICOPTER!' }), { at: 5, ticks: 32, floor: true, by: 0.9, land: -0.6, range: 1.6 }),
  // ---------------- Spinning kicks: once round, once and a half, twice, three times ----------------
  make('kick_hook', 'Spinning hook kick', 'Turn your back on them, and the heel comes round behind it.', on(['K', 'H'], 'F'), 14,
    [14, 4, 16], hit(12, 'high', 1.2, [1.1, 1.9], 5, 22, 6, 2, { react: 'spin', knockdown: 'counter', word: 'HOOKED!' }), undefined, { dash: 0.7, chains: { K: ['kick_540'], P: ['cross'] } }),
  make('kick_wheel', 'Spinning sweep', 'All the way round, close to the floor. Takes the legs away on both sides.', on(['K', 'H'], 'D'), 14,
    [12, 8, 17], hit(10, 'low', 1.2, [0, 0.5], 3, 24, 6, 2, { around: true, react: 'toe', knockdown: true, word: 'TIMBER!' })),
  make('kick_360', '360 kick', 'Jump, one full turn, and kick. Comes after three kicks, too.', on(['K', 'H']), 14,
    [16, 5, 17], hit(13, 'mid', 1.15, [0.4, 1.9], 6, 24, 7, 2, { react: 'spin', word: '360!' }), { at: 5, ticks: 24, by: 1.5, land: -0.95, range: 2.9 }, { chains: { K: ['kick_720'], H: ['kick_540'], P: ['cross'] } }),
  make('kick_540', '540 kick', 'One and a half turns, high in the air.', on(['K', 'S']), 20,
    [23, 6, 17], hit(17, 'mid', 1.2, [0.2, 1.9], 8, 26, 8, 2.5, { react: 'spin', knockdown: true, word: '540!!' }), { at: 5, ticks: 32, by: 2, land: -1, range: 3.4 }),
  make('kick_720', '720 kick', 'Two full turns before they know what is coming. Crushes a block.', on(['H', 'S']), 28,
    [31, 7, 19], hit(22, 'mid', 1.2, [0, 1.9], 10, 30, 11, 3, { react: 'spin', knockdown: true, launch: 6, guardCrush: 35, word: '720!!!' }), { at: 5, ticks: 42, by: 2.4, land: -1, range: 3.8 }),
  make('kick_hurricane', 'Hurricane kick', 'Fly along with one leg out, turning and turning. Hits on both sides.', on(['K', 'H', 'S']), 32,
    [12, 32, 18], hit(18, 'mid', 1.05, [0.2, 1.8], 8, 28, 8, 3, { around: true, react: 'spin', knockdown: true, word: 'HURRICANE!' }), { at: 5, ticks: 42, by: 3.8 }),
];
