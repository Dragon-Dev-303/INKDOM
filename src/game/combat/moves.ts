/**
 * The move database (INKDOM_v2_Plan.md §2.2). Frame data at 60 Hz follows common fighting-game
 * conventions (jabs 4f, heavies 12f+, lows/overheads slower, launch/knockdown finishers).
 * Motion sources point at the CMU Motion Capture Database clips (see docs/MOCAP.md) or
 * hand-authored clips. Add a move by adding an entry here (and optional chain edges).
 */
import { SHOP } from '../config/tools';
import { BLADE_MOVES } from './bladeMoves';
import { MAGIC_MOVES } from './magicMoves';
import { SIGNATURE_MOVES } from './signatureMoves';
import { ARMED_MOVES } from './armedMoves';
import { STUNT_MOVES } from './stuntMoves';
import type { WeaponId } from '../sim/types';
import type { MoveDef } from './types';

const GUNS: readonly WeaponId[] = ['PISTOL', 'SMG', 'SHOTGUN', 'SNIPER', 'ROCKET'];
const SWORD: readonly WeaponId[] = ['SHORT_SWORD'];
const BAR: readonly WeaponId[] = ['IRON_BAR'];
const FISTS: readonly WeaponId[] = ['FISTS'];

const HIGH: [number, number] = [1.2, 1.7];
const MID: [number, number] = [0.65, 1.3];
const LOW: [number, number] = [0.0, 0.55];
const OVER: [number, number] = [0.9, 1.9];

/** Authored for a clean 2D stick line; the CMU take named is the timing and form reference. */
const CMU = (s: string) => `Authored (reference: CMU ${s})`;
const AUTHORED = 'Authored (martial-arts reference)';

/** Weapon follow-ups shared by every move that chains into the weapon button. */
const WEAPON_OR_ELBOW = [
  'sword_slash', 'bar_smash', 'bat_swing', 'hammer_slam', 'spear_thrust', 'pan_slap',
  'pistol_shot', 'smg_burst', 'shotgun_blast', 'sniper_shot', 'rocket_shot', 'gun_butt', 'elbow',
] as const;

export const MOVES: readonly MoveDef[] = [
  // ---------------- Punch strings (boxing) ----------------
  {
    id: 'jab', name: 'Jab', category: 'punch', clip: 'jab', alts: ['jab_flick'], source: CMU('144 Punch_Sequence / 143_23 Punching'),
    description: 'Fast lead-hand straight. Starts most combos.',
    trigger: { button: 'P', air: 'ground' },
    frames: { startup: 4, active: 2, recovery: 8 },
    hit: { damage: 4, height: 'high', reach: 0.75, yBand: HIGH, knockback: 0.8, hitstun: 12, hitstop: 2, stagger: 0.5 },
    chains: { P: ['cross'], K: ['roundhouse'], H: ['power_straight'], W: WEAPON_OR_ELBOW, S: ['spin_backfist'] },
  },
  {
    id: 'cross', name: 'Cross', category: 'punch', clip: 'cross', alts: ['cross_deep'], source: CMU('144 Punch_Sequence / 14 boxing'),
    description: 'Rear-hand straight with hip rotation (J → J).',
    trigger: null,
    frames: { startup: 5, active: 3, recovery: 10 },
    dash: 0.15,
    hit: { damage: 6, height: 'high', reach: 0.85, yBand: HIGH, knockback: 1, hitstun: 14, hitstop: 3, stagger: 0.75 },
    chains: { P: ['lead_hook'], K: ['low_kick'] },
  },
  {
    id: 'lead_hook', name: 'Lead hook', category: 'punch', clip: 'lead_hook', source: CMU('13 boxing'),
    description: 'Short arcing lead hook (J → J → J).',
    trigger: null,
    frames: { startup: 6, active: 3, recovery: 12 },
    dash: 0.25,
    hit: { damage: 7, height: 'high', reach: 0.75, yBand: HIGH, knockback: 1, hitstun: 15, react: 'spin', hitstop: 3, stagger: 0.75 },
    chains: { P: ['rear_uppercut'] },
  },
  {
    id: 'rear_uppercut', name: 'Rear uppercut', category: 'punch', clip: 'rear_uppercut', source: CMU('14 boxing'),
    description: 'Finisher: rising uppercut that launches (J → J → J → J).',
    trigger: null,
    frames: { startup: 7, active: 4, recovery: 18 },
    dash: 0.2,
    hit: { damage: 10, height: 'mid', reach: 0.75, yBand: [0.9, 1.7], knockback: 2.5, launch: 8, hitstun: 24, hitstop: 5, stagger: 1.5, knockdown: true },
  },
  {
    id: 'power_straight', name: 'Power straight', category: 'heavy', clip: 'overhand', source: CMU('14 boxing'),
    description: 'Jab into a full-weight rear straight (J → U). Crushes guard.',
    trigger: null,
    cost: { stamina: 12 },
    frames: { startup: 9, active: 3, recovery: 16 },
    dash: 0.3,
    hit: { damage: 12, height: 'high', reach: 0.95, yBand: HIGH, knockback: 5, hitstun: 18, react: 'wobble', hitstop: 5, stagger: 1.5, guardCrush: 20 },
  },
  {
    id: 'overhand', name: 'Overhand', category: 'heavy', clip: 'overhand', source: CMU('14 boxing'),
    description: 'Slow looping power punch (U). Crushes guard.',
    trigger: { button: 'H', air: 'ground' },
    cost: { stamina: 12 },
    frames: { startup: 12, active: 3, recovery: 18 },
    dash: 0.25,
    hit: { damage: 12, height: 'high', reach: 0.95, yBand: HIGH, knockback: 5, hitstun: 18, hitstop: 5, stagger: 1.5, guardCrush: 20 },
    chains: { K: ['roundhouse'] },
  },
  {
    id: 'elbow', name: 'Elbow strike', category: 'weapon', clip: 'elbow', source: AUTHORED + ' (Muay Thai sok)',
    description: 'Unarmed weapon button: short elbow that crushes guard (I, or J → I).',
    trigger: { button: 'W', air: 'ground' },
    requires: { weapons: FISTS },
    frames: { startup: 6, active: 3, recovery: 12 },
    hit: { damage: 8, height: 'high', reach: 0.55, yBand: HIGH, knockback: 2.5, hitstun: 15, hitstop: 4, stagger: 1, guardCrush: 15 },
    chains: { K: ['knee'], W: ['slap'] },
  },
  {
    id: 'spin_backfist', name: 'Spinning backfist', category: 'special', clip: 'spin_backfist', source: AUTHORED,
    description: 'Jab into a spinning backfist (J → O). Costs 25 energy.',
    trigger: null,
    requires: { energy: 25 }, cost: { energy: 25 },
    frames: { startup: 8, active: 3, recovery: 16 },
    hit: { damage: 11, height: 'high', reach: 0.85, yBand: HIGH, knockback: 4.5, hitstun: 20, react: 'spin', hitstop: 5, stagger: 1.5, knockdown: 'counter' },
  },
  // ---------------- Kicks (karate / kickboxing) ----------------
  {
    id: 'front_kick', name: 'Front kick', category: 'kick', clip: 'front_kick', alts: ['teep'], source: CMU('135_04 Mae-geri'),
    description: 'Straight push kick that drives the opponent back (K).',
    trigger: { button: 'K', air: 'ground' },
    frames: { startup: 8, active: 3, recovery: 13 },
    hit: { damage: 7, height: 'mid', reach: 1.1, yBand: MID, knockback: 5, hitstun: 16, hitstop: 3, stagger: 1 },
    chains: { K: ['roundhouse'] },
  },
  {
    id: 'roundhouse', name: 'Roundhouse kick', category: 'kick', clip: 'roundhouse', alts: ['round_spin'], source: CMU('135_07 Mawashi-geri'),
    description: 'Turning kick to the body (K → K, or J → K).',
    trigger: null,
    frames: { startup: 9, active: 4, recovery: 16 },
    hit: { damage: 9, height: 'mid', reach: 1.15, yBand: [0.7, 1.45], knockback: 4, hitstun: 18, hitstop: 4, stagger: 1 },
    chains: { K: ['side_kick'], H: ['kick_360'] },
  },
  {
    id: 'side_kick', name: 'Side kick', category: 'kick', clip: 'side_kick', source: CMU('135_11 Yoko-geri'),
    description: 'Piercing side kick (K → K → K). One more K and you spin.',
    trigger: null,
    frames: { startup: 10, active: 4, recovery: 18 },
    hit: { damage: 10, height: 'mid', reach: 1.25, yBand: MID, knockback: 6, hitstun: 22, hitstop: 5, stagger: 1.5 },
    chains: { K: ['kick_360'], S: ['kick_540'] },
  },
  {
    id: 'low_kick', name: 'Low kick', category: 'kick', clip: 'low_kick', source: AUTHORED + ' (Dutch kickboxing 1-2-low)',
    description: 'Rear-leg kick to the thigh (J → J → K). Must be blocked low.',
    trigger: null,
    frames: { startup: 8, active: 3, recovery: 14 },
    hit: { damage: 8, height: 'low', reach: 1.0, yBand: LOW, knockback: 2, hitstun: 16, react: 'toe', hitstop: 4, stagger: 1, knockdown: 'counter' },
  },
  // ---------------- Directional moves ----------------
  {
    id: 'lunge_punch', name: 'Lunge punch', category: 'directional', clip: 'lunge_punch', source: CMU('135_09 Oi-zuki'),
    description: 'Stepping punch that covers distance (Forward + J).',
    trigger: { button: 'P', dir: 'F', air: 'ground' },
    frames: { startup: 10, active: 3, recovery: 16 },
    dash: 1.2,
    hit: { damage: 10, height: 'high', reach: 0.9, yBand: HIGH, knockback: 4, hitstun: 17, hitstop: 4, stagger: 1.25 },
    chains: { K: ['roundhouse'] },
  },
  {
    id: 'knee', name: 'Knee strike', category: 'directional', clip: 'knee', source: CMU('86_06 knee kicking'),
    description: 'Rising knee at close range (Forward + K). Small launch.',
    trigger: { button: 'K', dir: 'F', air: 'ground' },
    frames: { startup: 7, active: 3, recovery: 14 },
    dash: 0.3,
    hit: { damage: 9, height: 'mid', reach: 0.6, yBand: [0.7, 1.5], knockback: 2, launch: 5, hitstun: 18, hitstop: 4, stagger: 1.25 },
  },
  {
    id: 'back_kick', name: 'Back kick', category: 'directional', clip: 'back_kick', source: AUTHORED + ' (karate ushiro-geri)',
    description: 'Turn and kick an enemy behind you (tap Back + K). Knocks down.',
    trigger: { button: 'K', dir: 'B', air: 'ground' },
    frames: { startup: 11, active: 4, recovery: 18 },
    hit: { damage: 12, height: 'mid', reach: 1.2, yBand: MID, knockback: 6, hitstun: 22, hitstop: 5, stagger: 2, knockdown: true },
  },
  {
    id: 'crouch_uppercut', name: 'Crouching uppercut', category: 'crouch', clip: 'crouch_uppercut', source: AUTHORED,
    description: 'Anti-air launcher from a crouch (Down + J).',
    trigger: { button: 'P', dir: 'D', air: 'ground' },
    frames: { startup: 6, active: 4, recovery: 16 },
    hit: { damage: 8, height: 'mid', reach: 0.65, yBand: [0.6, 2.2], knockback: 1.5, launch: 9, hitstun: 22, hitstop: 4, stagger: 1 },
  },
  {
    id: 'sweep', name: 'Leg sweep', category: 'crouch', clip: 'sweep', source: AUTHORED,
    description: 'Low spinning sweep that knocks down (Down + K).',
    trigger: { button: 'K', dir: 'D', air: 'ground' },
    frames: { startup: 8, active: 4, recovery: 18 },
    hit: { damage: 6, height: 'low', reach: 1.15, yBand: LOW, knockback: 1.5, hitstun: 20, hitstop: 4, stagger: 1.5, knockdown: true },
  },
  // ---------------- Chord and special ----------------
  {
    id: 'axe_kick', name: 'Axe kick', category: 'chord', clip: 'axe_kick', source: AUTHORED + ' (kakato-otoshi)',
    description: 'Heel drops from above: an overhead (I + O together). Beats crouch block.',
    trigger: { button: 'W', chord: ['S'], air: 'ground' },
    cost: { stamina: 15 },
    frames: { startup: 13, active: 4, recovery: 18 },
    hit: { damage: 13, height: 'overhead', reach: 1.0, yBand: OVER, knockback: 3, hitstun: 20, react: 'flat', hitstop: 5, stagger: 1.5, knockdown: 'counter' },
  },
  {
    id: 'tornado_kick', name: 'Tornado kick', category: 'special', clip: 'tornado_kick', source: AUTHORED,
    description: 'Jumping spin kick (O). Costs 50 energy, knocks down.',
    trigger: { button: 'S', air: 'ground' },
    requires: { energy: 50 }, cost: { energy: 50 },
    frames: { startup: 11, active: 4, recovery: 20 },
    dash: 0.6,
    hit: { damage: 14, height: 'mid', reach: 1.2, yBand: [0.6, 1.6], knockback: 6, hitstun: 22, react: 'spin', hitstop: 6, stagger: 2, knockdown: true },
  },
  // ---------------- Air ----------------
  {
    id: 'dive_punch', name: 'Diving punch', category: 'air', clip: 'dive_punch', source: AUTHORED,
    description: 'Punch while jumping (J in the air). Overhead.',
    trigger: { button: 'P', air: 'air' },
    frames: { startup: 6, active: 4, recovery: 10 },
    hit: { damage: 7, height: 'overhead', reach: 0.8, yBand: [0.6, 1.6], knockback: 2.5, hitstun: 15, hitstop: 3, stagger: 1 },
  },
  {
    id: 'flying_kick', name: 'Flying kick', category: 'air', clip: 'flying_kick', source: CMU('75_16 jump kick'),
    description: 'Jumping kick (K in the air). Overhead.',
    trigger: { button: 'K', air: 'air' },
    frames: { startup: 7, active: 6, recovery: 10 },
    hit: { damage: 10, height: 'overhead', reach: 1.1, yBand: [0.3, 1.4], knockback: 4.5, hitstun: 17, hitstop: 4, stagger: 1.25 },
  },
  // ---------------- Weapons ----------------
  {
    id: 'sword_slash', name: 'Sword slash', category: 'weapon', clip: 'sword_slash', alts: ['swing_high', 'swing_back'], source: AUTHORED,
    description: 'Forward slash (I). Chains into backslash and thrust.',
    trigger: { button: 'W', air: 'ground' },
    requires: { weapons: SWORD },
    frames: { startup: 10, active: 4, recovery: 14 },
    hit: { damage: 12, height: 'mid', reach: 1.6, yBand: [0.8, 1.6], knockback: 4, hitstun: 18, hitstop: 4, stagger: 1 },
    chains: { W: ['sword_backslash'] },
  },
  {
    id: 'sword_backslash', name: 'Backslash', category: 'weapon', clip: 'sword_backslash', source: AUTHORED,
    description: 'Return cut (I → I).',
    trigger: null,
    requires: { weapons: SWORD },
    frames: { startup: 8, active: 4, recovery: 14 },
    hit: { damage: 10, height: 'mid', reach: 1.5, yBand: [0.7, 1.7], knockback: 3.5, hitstun: 17, hitstop: 4, stagger: 1 },
    chains: { W: ['sword_thrust'] },
  },
  {
    id: 'sword_thrust', name: 'Thrust', category: 'weapon', clip: 'sword_thrust', source: AUTHORED,
    description: 'Lunging thrust finisher (I → I → I).',
    trigger: null,
    requires: { weapons: SWORD },
    frames: { startup: 12, active: 4, recovery: 18 },
    dash: 0.5,
    hit: { damage: 14, height: 'mid', reach: 1.8, yBand: [0.9, 1.5], knockback: 6, hitstun: 20, hitstop: 5, stagger: 1.5 },
  },
  {
    id: 'bar_smash', name: 'Bar smash', category: 'weapon', clip: 'bar_smash', alts: ['swing_high'], source: AUTHORED,
    description: 'Overhead smash that breaks any block (I).',
    trigger: { button: 'W', air: 'ground' },
    requires: { weapons: BAR },
    frames: { startup: 14, active: 5, recovery: 18 },
    hit: { damage: 16, height: 'overhead', reach: 1.5, yBand: [0.6, 1.9], knockback: 7, hitstun: 22, hitstop: 5, stagger: 2, guardBreak: true },
    chains: { W: ['bar_sweep'] },
  },
  {
    id: 'bar_sweep', name: 'Bar sweep', category: 'weapon', clip: 'bar_sweep', source: AUTHORED,
    description: 'Low sweep at the ankles that knocks down (I → I).',
    trigger: null,
    requires: { weapons: BAR },
    frames: { startup: 12, active: 5, recovery: 20 },
    hit: { damage: 12, height: 'low', reach: 1.5, yBand: LOW, knockback: 3, hitstun: 20, hitstop: 5, stagger: 1.5, knockdown: true },
    chains: { W: ['bar_rise'] },
  },
  {
    id: 'bat_swing', name: 'Bat swing', category: 'weapon', clip: 'bat_swing', alts: ['swing_back'], source: AUTHORED,
    description: 'Full swing at chest height (I).',
    trigger: { button: 'W', air: 'ground' },
    requires: { weapons: ['BASEBALL_BAT'] },
    frames: { startup: 9, active: 4, recovery: 14 },
    hit: { damage: 11, height: 'mid', reach: 1.5, yBand: [0.7, 1.6], knockback: 6, hitstun: 19, hitstop: 5, stagger: 1.25 },
    chains: { W: ['bat_homer'] },
  },
  {
    id: 'bat_homer', name: 'Home run', category: 'weapon', clip: 'bat_homer', source: AUTHORED,
    description: 'Big wind-up, bigger flight (I → I). Launches.',
    trigger: null,
    requires: { weapons: ['BASEBALL_BAT'] },
    frames: { startup: 13, active: 4, recovery: 20 },
    hit: { damage: 14, height: 'mid', reach: 1.5, yBand: [0.6, 1.9], knockback: 11, launch: 8, hitstun: 26, hitstop: 8, stagger: 2, knockdown: true },
    chains: { W: ['bat_twirl'] },
  },
  {
    id: 'hammer_slam', name: 'Hammer slam', category: 'weapon', clip: 'bar_smash', alts: ['swing_high'], source: AUTHORED,
    description: 'Slow overhead slam that breaks any block (I). Launches.',
    trigger: { button: 'W', air: 'ground' },
    requires: { weapons: ['HAMMER'] },
    frames: { startup: 18, active: 5, recovery: 22 },
    hit: { damage: 20, height: 'overhead', reach: 1.6, yBand: [0.0, 1.9], knockback: 5, launch: 10, hitstun: 28, react: 'flat', hitstop: 9, stagger: 3, guardBreak: true, knockdown: true },
    chains: { W: ['hammer_spin'] },
  },
  {
    id: 'hammer_spin', name: 'Hammer spin', category: 'weapon', clip: 'bat_swing', alts: ['swing_spin'], source: AUTHORED,
    description: 'Let the weight carry it round (I → I).',
    trigger: null,
    requires: { weapons: ['HAMMER'] },
    frames: { startup: 14, active: 7, recovery: 24 },
    hit: { damage: 14, height: 'mid', reach: 1.6, yBand: [0.6, 1.7], knockback: 10, hitstun: 22, react: 'spin', hitstop: 7, stagger: 2, knockdown: true },
    chains: { W: ['hammer_rise'] },
  },
  {
    id: 'spear_thrust', name: 'Spear thrust', category: 'weapon', clip: 'sword_thrust', source: AUTHORED,
    description: 'Long straight thrust (I).',
    trigger: { button: 'W', air: 'ground' },
    requires: { weapons: ['SPEAR'] },
    frames: { startup: 10, active: 3, recovery: 15 },
    hit: { damage: 10, height: 'mid', reach: 2.3, yBand: [0.9, 1.5], knockback: 4.5, hitstun: 17, hitstop: 4, stagger: 1 },
    chains: { W: ['spear_sweep'] },
  },
  {
    id: 'spear_sweep', name: 'Spear sweep', category: 'weapon', clip: 'bar_sweep', source: AUTHORED,
    description: 'Shaft through the ankles (I → I). Knocks down.',
    trigger: null,
    requires: { weapons: ['SPEAR'] },
    frames: { startup: 11, active: 5, recovery: 19 },
    hit: { damage: 9, height: 'low', reach: 2.0, yBand: LOW, knockback: 3, hitstun: 20, hitstop: 5, stagger: 1.5, knockdown: true },
    chains: { W: ['spear_twirl'] },
  },
  {
    id: 'pan_slap', name: 'Pan slap', category: 'weapon', clip: 'bat_swing', alts: ['swing_back', 'slap'], source: AUTHORED,
    description: 'Quick slap across the face (I).',
    trigger: { button: 'W', air: 'ground' },
    requires: { weapons: ['FRYING_PAN'] },
    frames: { startup: 6, active: 3, recovery: 11 },
    hit: { damage: 8, height: 'high', reach: 1.15, yBand: HIGH, knockback: 3, hitstun: 16, react: 'shake', hitstop: 5, stagger: 1 },
    chains: { W: ['pan_bonk'] },
  },
  {
    id: 'pan_bonk', name: 'Bonk', category: 'weapon', clip: 'bar_smash', source: AUTHORED,
    description: 'Straight down on the head (I → I). Breaks guard.',
    trigger: null,
    requires: { weapons: ['FRYING_PAN'] },
    frames: { startup: 11, active: 4, recovery: 18 },
    hit: { damage: 12, height: 'overhead', reach: 1.15, yBand: OVER, knockback: 2, hitstun: 30, react: 'flat', hitstop: 9, stagger: 2, guardBreak: true },
    chains: { W: ['pan_flip'] },
  },
  // ---------------- Guns (hit = one bullet; reach = distance the AI opens fire from) ----------------
  {
    id: 'pistol_shot', name: 'Pistol shot', category: 'weapon', clip: 'gun_shot', alts: ['gun_easy'], source: AUTHORED,
    description: 'One aimed bullet (I). Duck under it.',
    trigger: { button: 'W', air: 'ground' },
    requires: { weapons: ['PISTOL'] },
    frames: { startup: 5, active: 2, recovery: 13 },
    hit: { damage: 7, height: 'high', reach: 9, yBand: HIGH, knockback: 1.5, hitstun: 9, hitstop: 1, stagger: 0.5 },
    shot: { pellets: 1, speed: 26, range: 13, spread: 0.02, recoil: 0.8 },
    chains: { W: ['pistol_double'] },
  },
  {
    id: 'smg_burst', name: 'SMG burst', category: 'weapon', clip: 'gun_shot', source: AUTHORED,
    description: 'Four quick bullets (I).',
    trigger: { button: 'W', air: 'ground' },
    requires: { weapons: ['SMG'] },
    frames: { startup: 5, active: 12, recovery: 13 },
    hit: { damage: 3, height: 'high', reach: 7, yBand: HIGH, knockback: 1, hitstun: 6, hitstop: 1, stagger: 0.25 },
    shot: { pellets: 1, every: 3, speed: 26, range: 10, spread: 0.07, recoil: 0.4 },
  },
  {
    id: 'shotgun_blast', name: 'Shotgun blast', category: 'weapon', clip: 'gun_shot', source: AUTHORED,
    description: 'A cone of six pellets (I). Knocks down up close.',
    trigger: { button: 'W', air: 'ground' },
    requires: { weapons: ['SHOTGUN'] },
    frames: { startup: 8, active: 2, recovery: 30 },
    hit: { damage: 5, height: 'high', reach: 3.5, yBand: HIGH, knockback: 8, hitstun: 16, hitstop: 2, stagger: 1 },
    shot: { pellets: 6, speed: 24, range: 5.5, spread: 0.16, recoil: 4 },
  },
  {
    id: 'sniper_shot', name: 'Sniper shot', category: 'weapon', clip: 'gun_shot', source: AUTHORED,
    description: 'Slow to aim, crosses the building (I).',
    trigger: { button: 'W', air: 'ground' },
    requires: { weapons: ['SNIPER'] },
    frames: { startup: 24, active: 2, recovery: 34 },
    hit: { damage: 24, height: 'high', reach: 14, yBand: HIGH, knockback: 9, hitstun: 24, hitstop: 5, stagger: 2, knockdown: 'counter' },
    shot: { pellets: 1, speed: 48, range: 24, spread: 0, recoil: 3 },
  },
  {
    id: 'rocket_shot', name: 'Rocket', category: 'weapon', clip: 'gun_shot', source: AUTHORED,
    description: 'Explodes on contact and throws everyone nearby (I).',
    trigger: { button: 'W', air: 'ground' },
    requires: { weapons: ['ROCKET'] },
    frames: { startup: 16, active: 2, recovery: 34 },
    hit: { damage: 22, height: 'mid', reach: 8, yBand: MID, knockback: 9, launch: 10, hitstun: 28, hitstop: 5, stagger: 4, knockdown: true },
    shot: { pellets: 1, speed: 13, range: 18, spread: 0, recoil: 5, blast: 1.9 },
  },
  {
    id: 'gun_butt', name: 'Gun butt', category: 'weapon', clip: 'elbow', alts: ['gun_smash'], source: AUTHORED,
    description: 'Out of ammo? Hit them with it (I while reloading).',
    trigger: { button: 'W', air: 'any' },
    requires: { weapons: GUNS },
    frames: { startup: 6, active: 3, recovery: 12 },
    hit: { damage: 7, height: 'high', reach: 0.85, yBand: HIGH, knockback: 5, hitstun: 17, react: 'wobble', hitstop: 4, stagger: 1 },
    chains: { W: ['gun_boot'] },
  },
  {
    id: 'gun_boot', name: 'Boot to the rear', category: 'weapon', clip: 'boot', source: AUTHORED,
    description: 'Still reloading? Kick (I → I while reloading).',
    trigger: null,
    requires: { weapons: GUNS },
    frames: { startup: 7, active: 3, recovery: 15 },
    hit: { damage: 8, height: 'mid', reach: 1.05, yBand: MID, knockback: 8, hitstun: 20, hitstop: 5, stagger: 1.25, react: 'butt', word: 'BOOT!' },
  },
  ...ARMED_MOVES,
  ...STUNT_MOVES,
  ...SIGNATURE_MOVES,
  // ---------------- Fighting styles (config/styles.ts): used instead of the common move on the same buttons ----------------
  {
    id: 'judo_seoi', name: 'Shoulder throw', category: 'heavy', clip: 'throw_over', source: AUTHORED,
    description: 'Seoi-nage: over the shoulder and onto the floor behind you (U). Cannot be blocked.',
    trigger: { button: 'H', air: 'ground' }, requires: { style: 'judo' }, cost: { stamina: 14 },
    frames: { startup: 9, active: 3, recovery: 20 },
    hit: { damage: 15, height: 'mid', reach: 0.6, yBand: [0.4, 1.6], knockback: 5, launch: 8, hitstun: 26, hitstop: 7, stagger: 3, knockdown: true, grab: true, behind: true },
  },
  {
    id: 'judo_tomoe', name: 'Stomach throw', category: 'heavy', clip: 'throw_back', source: AUTHORED,
    description: 'Tomoe-nage: fall back and send them flying (Forward + U). Cannot be blocked.',
    trigger: { button: 'H', dir: 'F', air: 'ground' }, requires: { style: 'judo' }, dash: 0.5, cost: { stamina: 16 },
    frames: { startup: 12, active: 3, recovery: 28 },
    hit: { damage: 13, height: 'mid', reach: 0.65, yBand: [0.4, 1.6], knockback: 11, launch: 10, hitstun: 28, hitstop: 7, stagger: 3, knockdown: true, grab: true, behind: true },
  },
  {
    id: 'judo_osoto', name: 'Outer reap', category: 'kick', clip: 'reap', source: AUTHORED,
    description: 'Osoto-gari: hook the leg and push (Forward + K). Cannot be blocked.',
    trigger: { button: 'K', dir: 'F', air: 'ground' }, requires: { style: 'judo' }, dash: 0.5,
    frames: { startup: 8, active: 3, recovery: 18 },
    hit: { damage: 11, height: 'low', reach: 0.65, yBand: [0, 1.4], knockback: 3, hitstun: 24, hitstop: 5, stagger: 3, knockdown: true, grab: true },
  },
  {
    id: 'karate_gyaku', name: 'Reverse punch', category: 'punch', clip: 'lunge_punch', source: AUTHORED,
    description: 'Gyaku-zuki: the straight punch karate is known for (Forward + J).',
    trigger: { button: 'P', dir: 'F', air: 'ground' }, requires: { style: 'karate' }, dash: 1.3, chains: { K: ['roundhouse'], P: ['cross'] },
    frames: { startup: 8, active: 3, recovery: 14 },
    hit: { damage: 11, height: 'mid', reach: 1.0, yBand: [0.7, 1.6], knockback: 4, hitstun: 18, hitstop: 5, stagger: 1.25 },
  },
  {
    id: 'karate_shuto', name: 'Knife-hand chop', category: 'heavy', clip: 'chop', source: AUTHORED,
    description: 'Shuto: a chop from above that crushes the guard (U).',
    trigger: { button: 'H', air: 'ground' }, requires: { style: 'karate' }, cost: { stamina: 12 },
    frames: { startup: 10, active: 3, recovery: 16 },
    hit: { damage: 13, height: 'overhead', reach: 0.95, yBand: OVER, knockback: 3, hitstun: 20, react: 'flat', hitstop: 6, stagger: 1.75, guardCrush: 30 },
  },
  {
    id: 'karate_yoko', name: 'Flying side kick', category: 'kick', clip: 'fly_side_kick', source: AUTHORED,
    description: 'Tobi-yoko-geri: cross the room foot first (Forward + K).',
    trigger: { button: 'K', dir: 'F', air: 'ground' }, requires: { style: 'karate' }, dash: 1.9,
    frames: { startup: 11, active: 5, recovery: 18 },
    hit: { damage: 12, height: 'mid', reach: 1.2, yBand: [0.6, 1.7], knockback: 8, hitstun: 20, hitstop: 6, stagger: 2, knockdown: 'counter' },
  },
  {
    id: 'boxing_body', name: 'Body hook', category: 'punch', clip: 'lead_hook', source: AUTHORED,
    description: 'Hook to the ribs (K). Drains the guard.',
    trigger: { button: 'K', air: 'ground' }, requires: { style: 'boxing' }, chains: { P: ['rear_uppercut'], K: ['boxing_gazelle'] },
    frames: { startup: 6, active: 3, recovery: 11 },
    hit: { damage: 8, height: 'mid', reach: 0.8, yBand: MID, knockback: 1.5, hitstun: 17, hitstop: 4, stagger: 1, guardCrush: 12 },
  },
  {
    id: 'boxing_gazelle', name: 'Gazelle punch', category: 'punch', clip: 'lead_hook', source: AUTHORED,
    description: 'Spring in with a hook to the jaw (Forward + K, or K → K). Launches.',
    trigger: { button: 'K', dir: 'F', air: 'ground' }, requires: { style: 'boxing' }, dash: 1.2,
    frames: { startup: 9, active: 3, recovery: 17 },
    hit: { damage: 11, height: 'high', reach: 0.85, yBand: HIGH, knockback: 3, launch: 6, hitstun: 22, hitstop: 6, stagger: 2 },
  },
  {
    id: 'boxing_dempsey', name: 'Dempsey roll', category: 'special', clip: 'overhand', source: AUTHORED,
    description: 'Weave, weave, lights out (O). Costs 50 energy.',
    trigger: { button: 'S', air: 'ground' }, requires: { style: 'boxing', energy: 50 }, cost: { energy: 50 }, dash: 0.9,
    frames: { startup: 12, active: 4, recovery: 20 },
    hit: { damage: 19, height: 'high', reach: 0.95, yBand: [0.9, 1.8], knockback: 7, launch: 6, hitstun: 28, hitstop: 9, stagger: 3, knockdown: true },
  },
  {
    id: 'thai_elbow', name: 'Spinning elbow', category: 'heavy', clip: 'elbow', source: AUTHORED,
    description: 'Sok klap: turn and cut with the elbow (U). Crushes guard.',
    trigger: { button: 'H', air: 'ground' }, requires: { style: 'muaythai' }, dash: 0.4, cost: { stamina: 12 }, chains: { K: ['knee'] },
    frames: { startup: 9, active: 3, recovery: 15 },
    hit: { damage: 14, height: 'high', reach: 0.65, yBand: HIGH, knockback: 3, hitstun: 21, react: 'spin', hitstop: 6, stagger: 2, guardCrush: 25 },
  },
  {
    id: 'thai_clinch', name: 'Clinch knee', category: 'heavy', clip: 'knee', source: AUTHORED,
    description: 'Pull the head down onto the knee (Forward + U). Cannot be blocked.',
    trigger: { button: 'H', dir: 'F', air: 'ground' }, requires: { style: 'muaythai' }, dash: 0.4, cost: { stamina: 14 },
    frames: { startup: 9, active: 3, recovery: 16 },
    hit: { damage: 13, height: 'mid', reach: 0.6, yBand: [0.5, 1.6], knockback: 2, hitstun: 26, hitstop: 7, stagger: 2, grab: true },
  },
  {
    id: 'thai_flying_knee', name: 'Flying knee', category: 'kick', clip: 'fly_knee', source: AUTHORED,
    description: 'Khao loi: jump in knee first (Forward + K).',
    trigger: { button: 'K', dir: 'F', air: 'ground' }, requires: { style: 'muaythai' }, dash: 1.5,
    frames: { startup: 9, active: 4, recovery: 17 },
    hit: { damage: 12, height: 'mid', reach: 0.75, yBand: [0.7, 1.8], knockback: 5, launch: 6, hitstun: 22, hitstop: 6, stagger: 2 },
  },
  {
    id: 'tkd_dollyo', name: 'High roundhouse', category: 'kick', clip: 'roundhouse', source: AUTHORED,
    description: 'Dollyo chagi: a quick kick to the head (K).',
    trigger: { button: 'K', air: 'ground' }, requires: { style: 'taekwondo' }, chains: { K: ['tkd_twist'], P: ['cross'] },
    frames: { startup: 7, active: 3, recovery: 12 },
    hit: { damage: 8, height: 'high', reach: 1.3, yBand: [1.0, 1.8], knockback: 3.5, hitstun: 17, hitstop: 4, stagger: 1 },
  },
  {
    id: 'tkd_twist', name: 'Twist kick', category: 'kick', clip: 'tornado_kick', source: AUTHORED,
    description: 'Bituro chagi: a full turn in the air (Forward + K, or K → K).',
    trigger: { button: 'K', dir: 'F', air: 'ground' }, requires: { style: 'taekwondo' }, dash: 1.0,
    frames: { startup: 11, active: 4, recovery: 18 },
    hit: { damage: 13, height: 'mid', reach: 1.3, yBand: [0.6, 1.8], knockback: 7, hitstun: 22, react: 'spin', hitstop: 6, stagger: 2, knockdown: 'counter' },
  },
  {
    id: 'tkd_naeryeo', name: 'Falling axe kick', category: 'heavy', clip: 'axe_kick', source: AUTHORED,
    description: 'Naeryeo chagi: heel first onto the head (U).',
    trigger: { button: 'H', air: 'ground' }, requires: { style: 'taekwondo' }, cost: { stamina: 14 },
    frames: { startup: 12, active: 4, recovery: 16 },
    hit: { damage: 14, height: 'overhead', reach: 1.2, yBand: OVER, knockback: 3, hitstun: 22, hitstop: 7, stagger: 2, knockdown: 'counter' },
  },
  {
    id: 'wrestling_suplex', name: 'Suplex', category: 'heavy', clip: 'throw_back', source: AUTHORED,
    description: 'Lift them and fall backwards (U). Cannot be blocked.',
    trigger: { button: 'H', air: 'ground' }, requires: { style: 'wrestling' }, cost: { stamina: 16 },
    frames: { startup: 11, active: 3, recovery: 26 },
    hit: { damage: 17, height: 'mid', reach: 0.55, yBand: [0.4, 1.6], knockback: 3, launch: 9, hitstun: 28, hitstop: 9, stagger: 3, knockdown: true, grab: true, behind: true },
  },
  {
    id: 'wrestling_tackle', name: 'Double-leg tackle', category: 'kick', clip: 'tackle', source: AUTHORED,
    description: 'Dive at the legs (Forward + K). Cannot be blocked.',
    trigger: { button: 'K', dir: 'F', air: 'ground' }, requires: { style: 'wrestling' }, dash: 1.8,
    frames: { startup: 12, active: 4, recovery: 24 },
    hit: { damage: 11, height: 'low', reach: 0.6, yBand: [0, 1.2], knockback: 5, hitstun: 24, hitstop: 5, stagger: 3, knockdown: true, grab: true },
  },
  {
    id: 'wrestling_lariat', name: 'Clothesline', category: 'punch', clip: 'lariat', source: AUTHORED,
    description: 'Run at them with a straight arm (Forward + J).',
    trigger: { button: 'P', dir: 'F', air: 'ground' }, requires: { style: 'wrestling' }, dash: 1.5,
    frames: { startup: 10, active: 5, recovery: 18 },
    hit: { damage: 12, height: 'high', reach: 0.95, yBand: [1.0, 1.8], knockback: 5, launch: 4, hitstun: 22, hitstop: 7, stagger: 2, knockdown: 'counter' },
  },
];

/** Moves with room objects (sim/objects.ts): started by the grab key, not by the combo buttons. */
export const OBJECT_MOVES: readonly MoveDef[] = [
  {
    id: 'object_throw', name: 'Throw object', category: 'weapon', clip: 'object_throw', source: AUTHORED,
    description: 'Throw what you carry.',
    trigger: null, prop: true,
    frames: { startup: 9, active: 2, recovery: 14 },
    hit: { damage: 12, height: 'mid', reach: 6, yBand: MID, knockback: 7, launch: 4, hitstun: 24, hitstop: 5, stagger: 2.5, knockdown: true },
    shot: { pellets: 1, speed: 13, range: 11, spread: 0.02, recoil: 0 },
  },
  {
    id: 'object_barrel', name: 'Throw barrel', category: 'weapon', clip: 'object_throw', source: AUTHORED,
    description: 'Throw a barrel. It explodes.',
    trigger: null, prop: true,
    frames: { startup: 11, active: 2, recovery: 16 },
    hit: { damage: 18, height: 'mid', reach: 6, yBand: MID, knockback: 8, launch: 9, hitstun: 26, hitstop: 5, stagger: 4, knockdown: true },
    shot: { pellets: 1, speed: 12, range: 11, spread: 0.02, recoil: 0, blast: 1.7 },
  },
  {
    id: 'object_push', name: 'Push over', category: 'heavy', clip: 'tackle', source: AUTHORED,
    description: 'Push a tall piece of furniture onto them.',
    trigger: null, prop: true,
    frames: { startup: 12, active: 3, recovery: 20 },
    hit: { damage: 20, height: 'overhead', reach: 0.05, yBand: [0, 0.05], knockback: 3, hitstun: 30, hitstop: 7, stagger: 4, knockdown: true, guardBreak: true },
  },
];

/** Throwables from the battle shop (sim/tools.ts). */
export const TOOL_MOVES: readonly MoveDef[] = [
  {
    id: 'grenade_throw', name: 'Grenade', category: 'weapon', clip: 'object_throw', source: AUTHORED,
    description: 'Throw a grenade.',
    trigger: null, prop: true, tool: true,
    frames: { startup: 10, active: 2, recovery: 14 },
    hit: { damage: 24, height: 'mid', reach: 6, yBand: MID, knockback: 8, launch: 9, hitstun: 26, hitstop: 5, stagger: 4, knockdown: true },
    shot: { pellets: 1, speed: 13, range: 13, spread: 0.02, recoil: 0, blast: 2.2 },
  },
  {
    id: 'flash_throw', name: 'Flashbang', category: 'weapon', clip: 'object_throw', source: AUTHORED,
    description: 'Throw a flashbang.',
    trigger: null, prop: true, tool: true,
    frames: { startup: 9, active: 2, recovery: 12 },
    hit: { damage: 1, height: 'mid', reach: 6, yBand: MID, knockback: 0, hitstun: 0, hitstop: 2, stagger: 0 },
    shot: { pellets: 1, speed: 13, range: 13, spread: 0.02, recoil: 0, blast: 3.2, flash: SHOP.flashTicks },
  },
  // Traps (sim/traps.ts): `grab` = cannot be blocked.
  {
    id: 'trap_banana', name: 'Banana peel', category: 'heavy', clip: 'object_throw', source: AUTHORED, description: 'Slips on a banana peel.',
    trigger: null, prop: true, tool: true, frames: { startup: 1, active: 1, recovery: 1 },
    hit: { damage: 8, height: 'low', reach: 0.1, yBand: LOW, knockback: 5, launch: 5, hitstun: 24, hitstop: 4, stagger: 4, knockdown: true, grab: true },
  },
  {
    id: 'trap_spring', name: 'Spring floor', category: 'heavy', clip: 'object_throw', source: AUTHORED, description: 'Thrown by a spring floor.',
    trigger: null, prop: true, tool: true, frames: { startup: 1, active: 1, recovery: 1 },
    hit: { damage: 5, height: 'low', reach: 0.1, yBand: LOW, knockback: 10, launch: 11, hitstun: 30, hitstop: 2, stagger: 0, grab: true },
  },
  {
    id: 'trap_shock', name: 'Electric door', category: 'heavy', clip: 'object_throw', source: AUTHORED, description: 'Shocked by an electric door.',
    trigger: null, prop: true, tool: true, frames: { startup: 1, active: 1, recovery: 1 },
    hit: { damage: 14, height: 'mid', reach: 0.1, yBand: MID, knockback: 2, hitstun: 50, hitstop: 8, stagger: 1, grab: true },
  },
  {
    id: 'trap_turret', name: 'Automatic gun', category: 'weapon', clip: 'object_throw', source: AUTHORED, description: 'Shot by an automatic gun.',
    trigger: null, frames: { startup: 1, active: 1, recovery: 1 },
    hit: { damage: 4, height: 'mid', reach: 8, yBand: MID, knockback: 0.8, hitstun: 8, hitstop: 1, stagger: 0.3 },
    shot: { pellets: 1, speed: 24, range: 9, spread: 0, recoil: 0 },
  },
  // Mounted guns (sim/mounts.ts).
  {
    id: 'mount_gun', name: 'Mounted gun', category: 'weapon', clip: 'object_throw', source: AUTHORED, description: 'Shot by a mounted gun.',
    trigger: null, frames: { startup: 1, active: 1, recovery: 1 },
    hit: { damage: 4.5, height: 'mid', reach: 20, yBand: MID, knockback: 2.4, hitstun: 8, hitstop: 1, stagger: 0.3 },
    shot: { pellets: 1, speed: 30, range: 24, spread: 0.02, recoil: 0 },
  },
];

export const MOVE_BY_ID: Readonly<Record<string, MoveDef>> = Object.fromEntries([...MOVES, ...OBJECT_MOVES, ...TOOL_MOVES, ...BLADE_MOVES, ...MAGIC_MOVES].map((m) => [m.id, m]));

export function getMove(id: string | null | undefined): MoveDef | null {
  return id ? MOVE_BY_ID[id] ?? null : null;
}

export const moveTotal = (m: MoveDef) => m.frames.startup + m.frames.active + m.frames.recovery;
