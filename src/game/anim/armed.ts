import type { Pose } from '../render/rig';
import { strike, type Clip, type StrikeOpts } from './clips';

/**
 * Clips of the armed moves (combat/armedMoves.ts), the dirty tricks with bare hands, and second
 * versions of the common strikes. Weapon direction = aF + eF + wpn (0 = down, π/2 = level).
 */
const clip = (id: string, wind: Partial<Pose>, contact: Partial<Pose>, opts: StrikeOpts = {}): [string, Clip] => [id, strike(id, wind, contact, { source: 'authored', ...opts })];

/** Legs shared by many strikes. */
const LUNGE: Partial<Pose> = { hF: 0.75, kF: 0.8, hB: -0.65, kB: 0.1, drop: 0.2 };
const WIDE: Partial<Pose> = { hF: 0.5, kF: 0.5, hB: -0.48, kB: 0.2, drop: 0.1 };
const LOW: Partial<Pose> = { hF: 0.95, kF: 1.6, hB: -0.35, kB: 1.35, drop: 0.38 };
const JUMP: Partial<Pose> = { hF: 0.9, kF: 1.7, hB: 0.1, kB: 1.5 };
const KNEEL: Partial<Pose> = { hF: 1.25, kF: 1.35, hB: -0.1, kB: 1.75, drop: 0.45 };

/** Gun poses: `level` keeps the barrel straight ahead. */
const SHOULDER: Partial<Pose> = { aF: 1.57, eF: 0, aB: 1.5, eB: 0.15, wpn: 0 };
const HIP: Partial<Pose> = { aF: -0.15, eF: 1.7, aB: 0.55, eB: 0.85, wpn: 0.02 };
const gun = (id: string, hold: Partial<Pose>, legs: Partial<Pose>, kick: Partial<Pose>, opts: StrikeOpts = {}) =>
  clip(id, { ...hold, ...legs, shift: 0 }, { ...hold, ...legs, shift: 0 }, { follow: { ...hold, ...legs, ...kick }, ...opts });

export const ARMED_CLIPS: Record<string, Clip> = Object.fromEntries([
  // ---------------- Second versions of the common strikes ----------------
  clip('jab_flick', { aB: 0.5, eB: 1.9, torso: -0.05 }, { aB: 1.7, eB: 0.05, torso: 0.3, neck: 0.1, hF: 0.45, kF: 0.5, hB: -0.3, drop: 0.12, aF: 0.35, eF: 2.4 }, { windT: 0.18, contactT: 0.4, releaseT: 0.5, snap: 'aB', follow: { torso: -0.12, neck: -0.05 } }),
  clip('cross_deep', { aF: 0.2, eF: 2.4, torso: -0.1, drop: 0.12 }, { aF: 1.7, eF: 0.05, torso: 0.55, neck: -0.3, aB: 0.35, eB: 2.3, ...LUNGE }, { snap: 'aF' }),
  clip('teep', { hF: 1.5, kF: 2.3, torso: 0.1, aF: 1.0, aB: 1.2, hop: 0.05 }, { hF: 1.5, kF: 0.05, torso: -0.5, neck: 0.3, hB: -0.12, kB: 0.1, aF: -0.4, eF: 0.7, aB: 1.3, eB: 0.9 }, { snap: 'hF', rechamber: true }),
  clip('round_spin', { hF: 0.8, kF: 1.9, torso: -0.1, drop: 0.12 }, { hF: 1.78, kF: 0.12, torso: -0.62, neck: 0.25, hB: -0.05, kB: 0.1, aF: -0.6, eF: 0.8, aB: 1.2, eB: 1.2 }, { snap: 'hF', spin: 1, rechamber: true }),
  // ---------------- Bare-handed tricks ----------------
  clip('headbutt', { torso: -0.4, neck: -0.45, aF: -0.4, eF: 0.8, aB: -0.5, eB: 0.8 }, { torso: 0.7, neck: 0.35, aF: -0.7, eF: 0.5, aB: -0.8, eB: 0.5, ...WIDE, shift: 0.3 }, { windT: 0.28, follow: { torso: 0.3, neck: -0.3 } }),
  clip('toe_stomp', { hF: 1.5, kF: 1.6, torso: -0.1, aF: 1.8, eF: 0.8, aB: 1.9, eB: 0.8 }, { hF: 0.62, kF: 0.25, torso: 0.3, neck: 0.25, aF: -0.3, eF: 0.8, aB: -0.4, eB: 0.8, hB: -0.2, kB: 0.35, drop: 0.08 }, { windT: 0.3 }),
  clip('slap', { aF: 0.9, eF: 1.4, torso: -0.2, aB: -0.2, eB: 1.0 }, { aF: 1.75, eF: 0.15, torso: 0.3, neck: -0.05, aB: -0.4, eB: 1.2, ...WIDE }, { snap: 'aF', follow: { aF: 0.7, eF: 0.4, torso: 0.4 } }),
  clip('slap_back', { aF: 1.0, eF: 2.3, torso: 0.35 }, { aF: 1.8, eF: 0.1, torso: 0.0, neck: 0.1, aB: -0.5, eB: 1.0, ...WIDE }, { follow: { aF: 2.4, eF: 0.5, torso: -0.25 } }),
  clip('elbow_drop', { aF: 2.8, eF: 2.2, aB: 1.5, eB: 0.6, ...JUMP }, { aF: 0.9, eF: 2.4, torso: 0.75, neck: -0.4, aB: 2.2, eB: 0.3, hF: -0.4, kF: 0.9, hB: -0.7, kB: 1.2 }),
  clip('boot', { hF: 1.0, kF: 2.3, torso: 0.15, aF: 0.4, aB: -0.4 }, { hF: 1.35, kF: 0.1, torso: -0.45, neck: 0.35, hB: -0.1, kB: 0.1, aF: 0.9, eF: 0.5, aB: -0.9, eB: 0.6 }, { rechamber: true }),
  // ---------------- Swings used by several weapons ----------------
  /** Low cut with a deep knee. */
  clip('swing_low', { aF: -0.6, eF: 0.6, aB: 0.2, eB: 0.6, wpn: 0.2, torso: 0.1, drop: 0.2 }, { aF: 0.85, eF: 0.1, wpn: 0.1, torso: 0.7, neck: -0.35, aB: -0.3, eB: 0.6, ...LOW }, { follow: { aF: 1.5, eF: 0.3, torso: 0.5 } }),
  /** From the floor to the ceiling. */
  clip('swing_rise', { aF: -0.7, eF: 0.2, wpn: -0.2, torso: 0.45, ...LOW }, { aF: 2.1, eF: 0.05, wpn: 0.05, torso: -0.05, neck: -0.2, ...WIDE, drop: 0, hop: 0.12 }, { windT: 0.28, follow: { aF: 3.2, eF: 0.4, torso: -0.35, hop: 0.18 } }),
  /** Round and round, weapon level. */
  clip('swing_spin', { aF: 0.6, eF: 1.0, wpn: 0.3, torso: 0.05, drop: 0.14 }, { aF: 1.5, eF: 0.05, wpn: 0.02, torso: 0.12, neck: -0.05, aB: -1.1, eB: 0.4, ...WIDE }, { windT: 0.2, spin: 2, follow: { aF: 0.5, eF: 0.2, torso: 0.45, neck: 0.2, shift: 0.3 } }),
  /** Drop out of the air with the weapon first. */
  clip('swing_drop', { aF: 3.6, eF: 0.4, aB: 3.4, eB: 0.6, wpn: 0.3, torso: -0.4, ...JUMP }, { aF: 0.9, eF: 0.05, aB: 0.8, eB: 0.2, wpn: 0, torso: 0.7, neck: -0.4, hF: 0.5, kF: 1.5, hB: 0.1, kB: 1.7 }, { windT: 0.26 }),
  /** Short straight shove with the end of it. */
  clip('poke', { aF: -0.3, eF: 1.9, wpn: 0, aB: 0.6, eB: 1.0, torso: -0.05 }, { aF: 1.35, eF: 0.15, wpn: 0.05, aB: 1.2, eB: 0.3, torso: 0.45, neck: -0.25, ...LUNGE }, { snap: 'aF' }),
  /** Straight down on a foot. */
  clip('toe_drop', { aF: 1.7, eF: 1.5, wpn: -3.0, aB: 1.6, eB: 1.5, torso: -0.1, hop: 0.06 }, { aF: 0.9, eF: 0.5, wpn: -1.25, aB: 0.8, eB: 0.6, torso: 0.35, neck: 0.3, ...WIDE }, { windT: 0.3 }),
  /** Golf. Look where it went. */
  clip('golf', { aF: -1.6, eF: 0.3, wpn: -0.7, aB: -1.3, eB: 0.5, torso: 0.15, neck: 0.25, hF: 0.3, kF: 0.5, hB: -0.3, kB: 0.4, drop: 0.08 }, { aF: 0.65, eF: 0.05, wpn: 0.05, aB: 0.6, eB: 0.15, torso: 0.4, neck: 0.3, ...WIDE }, { windT: 0.32, contactT: 0.48, follow: { aF: 3.0, eF: 0.9, wpn: 0.7, aB: 2.8, eB: 1.0, torso: -0.3, neck: -0.35, hB: -0.6, kB: 0.6 } }),
  clip('swing_back', { aF: 2.3, eF: 1.6, wpn: 0.3, torso: 0.4, aB: 0.2, eB: 1.0 }, { aF: 1.5, eF: 0.05, wpn: 0.05, torso: -0.05, neck: 0.05, aB: -0.6, eB: 0.8, ...WIDE }, { follow: { aF: 2.2, eF: 0.4, wpn: 0.5, torso: -0.3 } }),
  /** One hand, showing off. */
  clip('swing_high', { aF: 3.7, eF: 0.7, wpn: 0.6, torso: -0.3, neck: 0.1, aB: 0.9, eB: 0.8, hF: 0.7, kF: 1.2 }, { aF: 1.75, eF: 0.05, wpn: 0, torso: 0.4, neck: -0.15, aB: -0.9, eB: 0.5, ...LUNGE }, { windT: 0.3, follow: { aF: 0.5, eF: 0.1, wpn: -0.4, torso: 0.65 } }),
  // ---------------- One weapon only ----------------
  clip('sword_dash', { aF: -0.5, eF: 1.9, wpn: 0.1, aB: 1.5, eB: 0.1, torso: 0.15, hF: 0.9, kF: 1.4, hB: -0.3, kB: 0.6, drop: 0.2 }, { aF: 1.57, eF: 0, wpn: 0, aB: -1.3, eB: 0.1, torso: 0.7, neck: -0.45, hF: 1.05, kF: 1.05, hB: -0.95, kB: 0.05, drop: 0.36 }, { windT: 0.26, snap: 'aF' }),
  clip('bat_call', { aF: -1.1, eF: 0.6, wpn: -0.6, aB: -0.8, eB: 0.9, torso: -0.45, neck: 0.35, hF: 1.2, kF: 1.7, hB: -0.1, kB: 0.4, drop: 0.08 }, { aF: 1.95, eF: 0.05, wpn: 0.05, aB: 1.8, eB: 0.2, torso: 0.15, neck: -0.2, hF: 0.7, kF: 0.4, hB: -0.75, kB: 0.1, drop: 0.12 }, {
    windT: 0.36, contactT: 0.55, releaseT: 0.63, follow: { aF: 3.6, eF: 1.0, wpn: 0.8, torso: -0.4, neck: -0.4 },
    // Points at the stands first.
    extra: [{ t: 0.16, pose: { aF: 2.2, eF: 0, wpn: 0, aB: 0.2, eB: 1.4, torso: -0.15, neck: -0.15, shift: 0 }, ease: 'out' }, { t: 0.24, pose: { aF: 2.2, eF: 0, wpn: 0, aB: 0.2, eB: 1.4, torso: -0.15, neck: -0.15, shift: 0 }, ease: 'linear' }],
  }),
  clip('hammer_tornado', { aF: -0.9, eF: 0.1, wpn: 0, aB: -0.7, eB: 0.2, torso: -0.1, drop: 0.16 }, { aF: 1.5, eF: 0, wpn: 0, aB: 1.45, eB: 0.1, torso: -0.35, neck: 0.1, ...WIDE }, { windT: 0.22, contactT: 0.5, releaseT: 0.66, spin: 3, follow: { aF: 1.2, torso: 0.6, neck: 0.3, shift: 0.42, hB: -0.9, kB: 0.5 } }),
  clip('hammer_ram', { aF: 0.2, eF: 1.5, wpn: -1.6, aB: 0.6, eB: 1.0, torso: 0.1 }, { aF: 1.3, eF: 0.4, wpn: -1.7, aB: 1.3, eB: 0.4, torso: 0.6, neck: -0.35, ...LUNGE }),
  clip('spear_vault', { aF: 1.0, eF: 0.4, wpn: -1.2, aB: 0.9, eB: 0.5, torso: 0.35, ...LOW }, { aF: -0.35, eF: 0.4, wpn: 0.1, aB: -0.2, eB: 0.4, torso: -0.75, neck: 0.4, hF: 1.7, kF: 0.02, hB: 1.55, kB: 0.25, hop: 0.62 }, { windT: 0.26, contactT: 0.48, extra: [{ t: 0.36, pose: { aF: 0.3, eF: 0.3, wpn: -0.4, aB: 0.35, eB: 0.4, torso: -0.2, hF: 1.4, kF: 2.0, hB: 1.1, kB: 2.0, hop: 0.6 }, ease: 'out' }] }),
  clip('spear_twirl', { aF: 1.2, eF: 0.9, wpn: 0.2, torso: 0 }, { aF: 1.45, eF: 0.3, wpn: Math.PI * 2 - 0.2, aB: 1.3, eB: 0.5, torso: 0.15, ...WIDE }, { windT: 0.12, follow: { wpn: Math.PI * 4 - 1.1, aF: 1.2, eF: 0.9 } }),
  clip('spear_long', { aF: -1.2, eF: 1.2, wpn: 1.55, aB: 1.5, eB: 0.05, torso: -0.4, neck: 0.3, hF: 1.0, kF: 1.5, hB: -0.3, kB: 0.5 }, { aF: 1.6, eF: 0, wpn: 0, aB: -1.0, eB: 0.2, torso: 0.6, neck: -0.4, ...LUNGE }, { windT: 0.34, snap: 'aF' }),
  clip('pan_flip', { aF: 0.5, eF: 0.8, wpn: 0, torso: 0.3, drop: 0.25, hF: 0.7, kF: 1.2, hB: -0.2, kB: 1.0 }, { aF: 1.5, eF: 0.5, wpn: 0.1, torso: -0.05, neck: -0.35, aB: -0.5, eB: 1.3, hop: 0.05 }, { follow: { aF: 2.0, eF: 0.7, neck: -0.5 } }),
  clip('pan_serve', { aF: 3.9, eF: 1.0, wpn: 0.5, aB: 2.9, eB: 0.05, torso: -0.45, neck: -0.2, hF: 0.5, kF: 0.9, hop: 0.08 }, { aF: 1.95, eF: 0.05, wpn: 0, aB: 0.2, eB: 1.6, torso: 0.4, neck: -0.2, ...LUNGE, hop: 0.12 }, { windT: 0.3, follow: { aF: 0.2, eF: 0.2, torso: 0.7, hB: 0.2, kB: 1.4 } }),
  clip('pan_gong', { aF: -1.0, eF: 0.4, wpn: 0, aB: -0.8, eB: 0.6, torso: -0.35, neck: 0.3, drop: 0.12 }, { aF: 1.7, eF: 0.05, wpn: 0, aB: 1.6, eB: 0.1, torso: 0.35, ...WIDE }, {
    // The pan rings on in the hands.
    windT: 0.32, extra: [0, 1, 2, 3, 4, 5].map((i) => ({ t: 0.6 + i * 0.035, pose: { aF: 1.7 + (i % 2 ? 0.16 : -0.16), eF: 0.1, aB: 1.6 + (i % 2 ? 0.16 : -0.16), eB: 0.15, torso: 0.2 + (i % 2 ? 0.1 : -0.1), neck: i % 2 ? 0.2 : -0.2 }, ease: 'linear' as const })),
  }),
  // ---------------- Guns ----------------
  gun('gun_easy', { ...SHOULDER, aB: 0.1, eB: 1.9 }, { hF: 0.25, kF: 0.2, hB: -0.3, kB: 0.1, torso: -0.08 }, { aF: 2.0, eF: 0.3, torso: -0.2 }),
  gun('gun_hip', HIP, { hF: 0.6, kF: 0.6, hB: -0.5, kB: 0.25, torso: 0.18, neck: -0.1 }, { torso: -0.05, shift: -0.08 }),
  gun('gun_side', { aF: 1.75, eF: 0, wpn: -0.12, aB: -0.5, eB: 1.1 }, { hF: 0.6, kF: 0.4, hB: -0.35, kB: 0.4, torso: -0.22, neck: 0.25 }, { aF: 2.1, eF: 0.3 }),
  gun('gun_kneel', SHOULDER, { ...KNEEL, torso: 0.1 }, { torso: -0.12, shift: -0.08 }),
  gun('gun_air', SHOULDER, { hF: 1.35, kF: 0.5, hB: -0.9, kB: 0.9, torso: -0.15 }, { torso: -0.4 }),
  gun('gun_flip', { aF: 1.4, eF: 0.1, wpn: 0.05, aB: 0.4, eB: 1.5 }, { hF: 1.6, kF: 2.2, hB: 1.4, kB: 2.2, torso: 0.3 }, {}, { roll: -1, rollBy: 0.95, contactT: 0.12, releaseT: 0.2, windT: 0.05 }),
  gun('gun_noscope', HIP, { hF: 0.4, kF: 0.4, hB: -0.45, kB: 0.15, torso: -0.05 }, { torso: -0.3, shift: -0.12 }, { spin: 1 }),
  gun('gun_whirl', HIP, { hF: 0.9, kF: 1.7, hB: 0.3, kB: 1.7, torso: 0 }, {}, { spin: 1 }),
  gun('gun_fan', { ...HIP, aB: 0.75, eB: 1.35 }, { hF: 0.5, kF: 0.7, hB: -0.5, kB: 0.5, drop: 0.14, torso: -0.1, neck: 0.15 }, { aF: 0.4, eF: 2.0, wpn: 0.5 }, { releaseT: 0.74, extra: [0, 1, 2, 3, 4].map((i) => ({ t: 0.48 + i * 0.05, pose: { ...HIP, aB: i % 2 ? 0.3 : 0.75, eB: i % 2 ? 1.0 : 1.35, torso: i % 2 ? -0.16 : -0.08, drop: 0.14, hF: 0.5, kF: 0.7, hB: -0.5, kB: 0.5, shift: 0 }, ease: 'linear' as const })) }),
  gun('gun_down', { aF: 1.1, eF: 0.45, aB: 1.3, eB: 0.2, wpn: 0.02 }, { hF: 0.9, kF: 1.5, hB: -0.1, kB: 1.4, torso: 0.4, drop: 0.3 }, { torso: -0.3, hF: 1.1, kF: 1.9, hB: 0.3, kB: 1.7 }),
  clip('gun_smash', { aF: 2.6, eF: 1.3, wpn: -2.4, aB: 2.2, eB: 1.2, torso: -0.25 }, { aF: 1.7, eF: 0.4, wpn: -2.2, aB: 1.6, eB: 0.4, torso: 0.4, neck: -0.2, ...LUNGE }, { follow: { aF: 0.9, eF: 0.4, torso: 0.6 } }),
]);
