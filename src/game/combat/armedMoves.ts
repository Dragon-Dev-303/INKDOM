import type { WeaponId } from '../sim/types';
import type { MoveDef, MoveHit, React, ShotDef, Trigger } from './types';

/**
 * Every weapon and gun is more than one attack. On top of the plain weapon button (moves.ts):
 *   forward + weapon · down + weapon · weapon in the air · heavy · a third hit of the string.
 * Bare hands get dirty tricks on the same buttons.
 */
const HIGH: [number, number] = [1.2, 1.7];
const MID: [number, number] = [0.6, 1.5];
const LOW: [number, number] = [0, 0.55];
const DROP: [number, number] = [-0.2, 1.7];

const F: Trigger = { button: 'W', dir: 'F', air: 'ground' };
const D: Trigger = { button: 'W', dir: 'D', air: 'ground' };
const AIR: Trigger = { button: 'W', air: 'air' };
const HEAVY: Trigger = { button: 'H', air: 'ground' };

type Frames = [startup: number, active: number, recovery: number];
interface More { dash?: number; chains?: MoveDef['chains']; react?: React; word?: string }

const make = (weapon: WeaponId, id: string, name: string, description: string, clip: string, trigger: Trigger | null, [startup, active, recovery]: Frames, hit: MoveHit, more: More = {}): MoveDef => {
  const { react, word, ...rest } = more;
  return {
    id, name, description, clip, trigger, category: 'weapon', source: 'Authored', requires: { weapons: [weapon] }, frames: { startup, active, recovery },
    hit: { ...hit, ...(react ? { react } : {}), ...(word ? { word } : {}) }, ...(trigger === HEAVY ? { cost: { stamina: 12 } } : {}), ...rest,
  };
};
const hit = (damage: number, height: MoveHit['height'], reach: number, yBand: [number, number], knockback: number, hitstun: number, hitstop: number, stagger: number, more: Partial<MoveHit> = {}): MoveHit =>
  ({ damage, height, reach, yBand, knockback, hitstun, hitstop, stagger, ...more });
const shoot = (m: MoveDef, shot: ShotDef): MoveDef => ({ ...m, shot });
const KD = { knockdown: true } as const;

export const ARMED_MOVES: readonly MoveDef[] = [
  // ---------------- Bare hands ----------------
  make('FISTS', 'headbutt', 'Headbutt', 'Forehead first (Forward + I). Hurts them more than you.', 'headbutt', F, [8, 3, 16], hit(10, 'high', 0.6, HIGH, 4, 21, 7, 1.5), { dash: 0.5, react: 'wobble', word: 'CONK!' }),
  make('FISTS', 'toe_stomp', 'Toe stomp', 'Stamp on the foot (Down + I). They hop about for a while.', 'toe_stomp', D, [7, 3, 15], hit(6, 'low', 0.6, LOW, 0.5, 30, 5, 1), { react: 'toe', word: 'MY TOE!' }),
  make('FISTS', 'slap', 'Slap', 'After the elbow (I → I): how rude.', 'slap', null, [5, 2, 10], hit(4, 'high', 0.75, HIGH, 0.6, 16, 4, 0.5), { react: 'shake', word: 'SLAP!', chains: { W: ['slap_back'] } }),
  make('FISTS', 'slap_back', 'Backhand', 'And the other cheek (I → I → I).', 'slap_back', null, [5, 3, 16], hit(7, 'high', 0.8, HIGH, 3.5, 22, 6, 1.25), { react: 'spin', word: 'SLAP!' }),
  make('FISTS', 'elbow_drop', 'Elbow drop', 'From the top rope (I in the air).', 'elbow_drop', AIR, [8, 9, 13], hit(10, 'overhead', 0.65, DROP, 2, 20, 6, 1.5), { react: 'flat', word: 'ELBOW DROP!' }),
  // ---------------- Sword ----------------
  make('SHORT_SWORD', 'sword_dash', 'Dashing lunge', 'Fly in behind the point (Forward + I).', 'sword_dash', F, [11, 4, 19], hit(12, 'mid', 1.6, [0.7, 1.4], 5, 20, 5, 1.25), { dash: 1.5 }),
  make('SHORT_SWORD', 'sword_low', 'Shin cut', 'Low cut (Down + I). Block it low.', 'swing_low', D, [9, 4, 15], hit(8, 'low', 1.4, LOW, 2, 18, 4, 1), { react: 'toe', word: 'HOT FEET!' }),
  make('SHORT_SWORD', 'sword_drop', 'Falling cut', 'Down from above (I in the air).', 'swing_drop', AIR, [9, 9, 14], hit(12, 'overhead', 1.2, DROP, 3, 20, 5, 1.5)),
  make('SHORT_SWORD', 'sword_whirl', 'Whirlwind', 'Two full turns, blade out (U).', 'swing_spin', HEAVY, [14, 6, 21], hit(15, 'mid', 1.55, MID, 7, 23, 6, 2, { knockdown: 'counter' }), { react: 'spin' }),
  // ---------------- Iron bar ----------------
  make('IRON_BAR', 'bar_poke', 'Bar shove', 'The blunt end in the belly (Forward + I).', 'poke', F, [9, 3, 14], hit(9, 'mid', 1.4, MID, 6, 18, 5, 1), { dash: 0.9, word: 'OOF!' }),
  make('IRON_BAR', 'bar_toe', 'Toe crusher', 'Drop it on their foot (Down + I).', 'toe_drop', D, [10, 3, 17], hit(8, 'low', 0.9, LOW, 0.5, 32, 6, 1.5), { react: 'toe', word: 'MY TOE!' }),
  make('IRON_BAR', 'bar_rise', 'Rising bar', 'Third hit (I → I → I). Launches.', 'swing_rise', null, [12, 5, 21], hit(12, 'mid', 1.35, [0.2, 2], 3, 24, 6, 2, { launch: 9 })),
  make('IRON_BAR', 'bar_drop', 'Falling smash', 'Jump, then bring it down (I in the air).', 'swing_drop', AIR, [10, 9, 16], hit(14, 'overhead', 1.15, DROP, 3, 22, 6, 2), { react: 'flat', word: 'CLONK!' }),
  make('IRON_BAR', 'bar_whirl', 'Bar whirl', 'Spin with it (U). Sends them round too.', 'swing_spin', HEAVY, [15, 7, 23], hit(16, 'mid', 1.4, MID, 7, 24, 7, 2, { knockdown: 'counter' }), { react: 'spin', word: 'ROUND YOU GO!' }),
  // ---------------- Baseball bat ----------------
  make('BASEBALL_BAT', 'bat_bunt', 'Bunt', 'Push the end into them on the run (Forward + I).', 'poke', F, [8, 3, 14], hit(8, 'mid', 1.3, MID, 7, 17, 5, 1), { dash: 1, word: 'BUNT!' }),
  make('BASEBALL_BAT', 'bat_golf', 'Tee off', 'Wrong sport (Down + I). Launches.', 'golf', D, [12, 4, 19], hit(11, 'low', 1.35, [0, 0.9], 5, 24, 7, 1.5, { launch: 9 }), { react: 'butt', word: 'FORE!' }),
  make('BASEBALL_BAT', 'bat_twirl', 'Dizzy swing', 'Missed? Keep turning (I → I → I).', 'swing_spin', null, [13, 6, 26], hit(13, 'mid', 1.45, MID, 8, 24, 6, 2), { react: 'spin', word: 'STRIKE THREE!' }),
  make('BASEBALL_BAT', 'bat_drop', 'Piñata', 'Hit it until the sweets come out (I in the air).', 'swing_drop', AIR, [9, 9, 15], hit(12, 'overhead', 1.15, DROP, 3, 21, 6, 1.5), { react: 'flat', word: 'PIÑATA!' }),
  make('BASEBALL_BAT', 'bat_call', 'Called shot', 'Point at the stands, then hit them there (U).', 'bat_call', HEAVY, [23, 4, 22], hit(20, 'mid', 1.45, [0.6, 1.8], 13, 28, 10, 3, { launch: 9, ...KD }), { word: 'OUT OF THE PARK!' }),
  // ---------------- Sledgehammer ----------------
  make('HAMMER', 'hammer_ram', 'Hammer ram', 'Head first, like a battering ram (Forward + I).', 'hammer_ram', F, [13, 4, 19], hit(12, 'mid', 1.0, MID, 9, 21, 7, 2), { dash: 1.1, word: 'DING DONG!' }),
  make('HAMMER', 'hammer_toe', 'Toe flattener', 'Exactly what it sounds like (Down + I).', 'toe_drop', D, [14, 4, 21], hit(12, 'low', 1.0, LOW, 0.5, 38, 9, 2), { react: 'toe', word: 'MY TOE!!' }),
  make('HAMMER', 'hammer_rise', 'Ceiling shot', 'Third hit (I → I → I). Check the ceiling after.', 'swing_rise', null, [15, 5, 25], hit(15, 'mid', 1.45, [0.2, 2], 3, 28, 9, 3, { launch: 11, ...KD }), { word: 'UP YOU GO!' }),
  make('HAMMER', 'hammer_drop', 'Pancake', 'Fall on them with the hammer (I in the air).', 'swing_drop', AIR, [12, 10, 22], hit(18, 'overhead', 1.2, DROP, 1, 32, 10, 2.5, { guardBreak: true }), { react: 'flat', word: 'PANCAKE!' }),
  make('HAMMER', 'hammer_tornado', 'Hammer throw', 'Three turns, no brakes (U).', 'hammer_tornado', HEAVY, [22, 9, 30], hit(20, 'mid', 1.6, MID, 12, 28, 9, 3, KD), { dash: 0.8, react: 'spin', word: 'HAMMER TIME!' }),
  // ---------------- Spear ----------------
  make('SPEAR', 'spear_vault', 'Pole vault', 'Plant the spear and arrive with both feet (Forward + I).', 'spear_vault', F, [15, 5, 21], hit(12, 'mid', 1.15, [0.6, 1.8], 9, 22, 7, 2, { knockdown: 'counter' }), { dash: 1.9, word: 'SPECIAL DELIVERY!' }),
  make('SPEAR', 'spear_low', 'Ankle poke', 'Low and long (Down + I).', 'swing_low', D, [9, 3, 15], hit(7, 'low', 1.9, LOW, 2, 18, 4, 0.75), { react: 'butt', word: 'POKE!' }),
  make('SPEAR', 'spear_twirl', 'Propeller', 'Spin the shaft (I → I → I).', 'spear_twirl', null, [9, 7, 18], hit(10, 'mid', 1.4, MID, 5, 20, 5, 1.5), { react: 'spin' }),
  make('SPEAR', 'spear_drop', 'Falling spear', 'Point down (I in the air).', 'swing_drop', AIR, [9, 9, 15], hit(11, 'overhead', 1.5, DROP, 3, 20, 5, 1.25)),
  make('SPEAR', 'spear_long', 'Javelin lunge', 'Everything into one thrust (U).', 'spear_long', HEAVY, [17, 4, 23], hit(16, 'mid', 2.5, [0.8, 1.5], 8, 24, 7, 2, { guardCrush: 20 }), { dash: 0.6, word: 'SKEWERED!' }),
  // ---------------- Frying pan ----------------
  make('FRYING_PAN', 'pan_serve', 'Tennis serve', 'Up on the toes and through (Forward + I).', 'pan_serve', F, [11, 3, 15], hit(10, 'high', 1.05, HIGH, 8, 20, 7, 1.5), { dash: 0.9, react: 'spin', word: 'ACE!' }),
  make('FRYING_PAN', 'pan_shin', 'Shin clang', 'Low blow (Down + I).', 'swing_low', D, [7, 3, 13], hit(7, 'low', 1.05, LOW, 1, 24, 5, 1), { react: 'toe', word: 'DING!' }),
  make('FRYING_PAN', 'pan_flip', 'Pancake flip', 'Third hit (I → I → I). Toss them and catch.', 'pan_flip', null, [9, 4, 19], hit(9, 'mid', 0.95, [0.3, 1.7], 1.5, 26, 6, 2, { launch: 10 }), { word: 'FLIP!' }),
  make('FRYING_PAN', 'pan_drop', 'Dinner bell', 'On the head from above (I in the air).', 'swing_drop', AIR, [8, 9, 13], hit(10, 'overhead', 0.95, DROP, 1.5, 24, 8, 1.5), { react: 'flat', word: 'BONG!' }),
  make('FRYING_PAN', 'pan_gong', 'Gong', 'Two hands, full face (U). Everybody shakes.', 'pan_gong', HEAVY, [14, 4, 22], hit(14, 'high', 1.1, [1.0, 1.8], 2, 36, 12, 2), { react: 'shake', word: 'GONNNG!' }),
  // ---------------- Pistol ----------------
  shoot(make('PISTOL', 'pistol_double', 'Double tap', 'Second bullet right after the first (I → I).', 'gun_easy', null, [3, 2, 14], hit(6, 'high', 9, HIGH, 1.5, 9, 1, 0.5), { chains: { W: ['pistol_fan'] } }), { pellets: 1, speed: 26, range: 13, spread: 0.04, recoil: 0.8 }),
  shoot(make('PISTOL', 'pistol_fan', 'Fan the hammer', 'Three from the hip (I → I → I). Uses three rounds.', 'gun_fan', null, [7, 13, 20], hit(5, 'mid', 6, MID, 2, 10, 1, 0.75)), { pellets: 1, every: 5, speed: 26, range: 9, spread: 0.09, recoil: 0.6, height: 1.05, hip: true, rounds: 3 }),
  shoot(make('PISTOL', 'pistol_side', 'Movie shot', 'Sideways and on the move (Forward + I). Looks better than it aims.', 'gun_side', F, [5, 2, 13], hit(6, 'high', 7, HIGH, 1.5, 9, 1, 0.5), { dash: 0.7 }), { pellets: 1, speed: 26, range: 11, spread: 0.06, recoil: 0.2, hip: true }),
  shoot(make('PISTOL', 'pistol_kneel', 'Knee shot', 'Kneel and shoot low (Down + I). Hits people who duck.', 'gun_kneel', D, [8, 2, 15], hit(6, 'low', 8, LOW, 1, 20, 2, 0.5), { react: 'toe', word: 'DANCE!' }), { pellets: 1, speed: 26, range: 12, spread: 0.02, recoil: 0.4, height: 0.72 }),
  shoot(make('PISTOL', 'pistol_flip', 'Backflip shot', 'Because you can (I in the air).', 'gun_flip', AIR, [5, 2, 24], hit(7, 'high', 8, HIGH, 2, 10, 1, 0.75)), { pellets: 1, speed: 26, range: 12, spread: 0.03, recoil: 2.5, lift: 3.5, hip: true }),
  make('PISTOL', 'pistol_whip', 'Pistol whip', 'The other end (U).', 'swing_back', HEAVY, [8, 3, 15], hit(9, 'high', 0.8, HIGH, 3, 21, 6, 1.5), { react: 'wobble', word: 'THWACK!' }),
  // ---------------- SMG ----------------
  shoot(make('SMG', 'smg_spray', 'Run and spray', 'From the hip, roughly that way (Forward + I). Uses two rounds.', 'gun_hip', F, [5, 21, 16], hit(2.5, 'mid', 5, MID, 1, 6, 1, 0.25), { dash: 0.8 }), { pellets: 1, every: 3, speed: 26, range: 8, spread: 0.17, recoil: 0.1, height: 1.05, hip: true, rounds: 2 }),
  shoot(make('SMG', 'smg_kneel', 'Tap dance', 'Kneel and shoot at the feet (Down + I).', 'gun_kneel', D, [8, 12, 15], hit(2.5, 'low', 6, LOW, 0.5, 14, 1, 0.25), { react: 'toe', word: 'DANCE!' }), { pellets: 1, every: 3, speed: 26, range: 10, spread: 0.03, recoil: 0.2, height: 0.72 }),
  shoot(make('SMG', 'smg_whirl', 'Bullet ballet', 'A pirouette with the trigger held (I in the air).', 'gun_whirl', AIR, [6, 15, 14], hit(3, 'mid', 6, MID, 1, 7, 1, 0.25)), { pellets: 1, every: 3, speed: 26, range: 9, spread: 0.12, recoil: 0.3, lift: 1.2, height: 1.05, hip: true }),
  make('SMG', 'smg_jab', 'Barrel jab', 'Poke them with the hot end (U).', 'poke', HEAVY, [8, 3, 15], hit(9, 'mid', 1.05, MID, 5, 19, 5, 1.25), { dash: 0.4, react: 'butt', word: 'HOT! HOT!' }),
  // ---------------- Shotgun ----------------
  shoot(make('SHOTGUN', 'shotgun_hip', 'Hip blast', 'No time to aim (Forward + I). Wide.', 'gun_hip', F, [6, 2, 28], hit(4, 'mid', 2.8, MID, 7, 16, 2, 1), { dash: 0.6 }), { pellets: 6, speed: 24, range: 4.5, spread: 0.24, recoil: 3, height: 1.05, hip: true }),
  shoot(make('SHOTGUN', 'shotgun_jump', 'Shotgun jump', 'Shoot the floor (Down + I). Up you go.', 'gun_down', D, [8, 2, 22], hit(4, 'low', 1.4, LOW, 5, 18, 2, 1), { react: 'butt', word: 'YIKES!' }), { pellets: 6, speed: 24, range: 2.6, spread: 0.3, recoil: 1.5, lift: 11, height: 1, down: 0.95, hip: true }),
  shoot(make('SHOTGUN', 'shotgun_air', 'Air blast', 'Flying backwards is part of it (I in the air).', 'gun_air', AIR, [7, 2, 24], hit(5, 'high', 3.2, HIGH, 8, 16, 2, 1)), { pellets: 6, speed: 24, range: 5.5, spread: 0.16, recoil: 7, lift: 3 }),
  make('SHOTGUN', 'shotgun_golf', 'Stock golf', 'Hold it by the barrel and swing (U). Launches.', 'golf', HEAVY, [13, 4, 20], hit(12, 'low', 1.2, [0, 0.9], 5, 24, 7, 1.75, { launch: 9 }), { react: 'butt', word: 'FORE!' }),
  // ---------------- Sniper rifle ----------------
  shoot(make('SNIPER', 'sniper_kneel', 'Kneeling shot', 'Low and steady (Down + I). Hits people who duck.', 'gun_kneel', D, [26, 2, 32], hit(24, 'mid', 14, MID, 8, 24, 5, 2, { knockdown: 'counter' })), { pellets: 1, speed: 48, range: 24, spread: 0, recoil: 1.5, height: 0.85 }),
  shoot(make('SNIPER', 'sniper_noscope', '360 no-scope', 'Spin and hope (Forward + I).', 'gun_noscope', F, [16, 2, 30], hit(16, 'mid', 8, MID, 8, 22, 5, 2), { react: 'spin', word: '360!' }), { pellets: 1, speed: 48, range: 14, spread: 0.07, recoil: 3, height: 1.05, hip: true }),
  shoot(make('SNIPER', 'sniper_air', 'Jump shot', 'Quick and high (I in the air).', 'gun_air', AIR, [13, 2, 26], hit(17, 'high', 9, HIGH, 8, 22, 5, 2)), { pellets: 1, speed: 48, range: 18, spread: 0.03, recoil: 6 }),
  make('SNIPER', 'sniper_lance', 'Lance', 'A very expensive spear (U).', 'poke', HEAVY, [12, 3, 19], hit(11, 'mid', 1.5, MID, 6, 20, 6, 1.5), { dash: 0.8, word: 'POKE!' }),
  // ---------------- Rocket launcher ----------------
  shoot(make('ROCKET', 'rocket_hip', 'Hip rocket', 'Quick, low and careless (Forward + I).', 'gun_hip', F, [12, 2, 34], hit(18, 'mid', 6, MID, 9, 26, 5, 4, { launch: 9, ...KD })), { pellets: 1, speed: 12, range: 12, spread: 0.08, recoil: 6, blast: 1.7, height: 1.05, hip: true }),
  shoot(make('ROCKET', 'rocket_jump', 'Rocket jump', 'At your own feet (Down + I). Do not try this at home.', 'gun_down', D, [13, 2, 28], hit(16, 'low', 1.6, LOW, 8, 26, 5, 4, { launch: 9, ...KD })), { pellets: 1, speed: 13, range: 3, spread: 0, recoil: 0, lift: 12, blast: 1.8, height: 1, down: 1.1, hip: true }),
  shoot(make('ROCKET', 'rocket_air', 'Air strike', 'Fired in flight (I in the air).', 'gun_air', AIR, [12, 2, 30], hit(20, 'mid', 7, MID, 9, 28, 5, 4, { launch: 10, ...KD })), { pellets: 1, speed: 13, range: 16, spread: 0, recoil: 8, lift: 2, blast: 1.9 }),
  make('ROCKET', 'rocket_swing', 'Tube bonk', 'It is also a big pipe (U).', 'swing_back', HEAVY, [15, 5, 23], hit(13, 'high', 1.2, HIGH, 10, 24, 8, 2.5), { react: 'spin', word: 'TUBE BONK!' }),
];
