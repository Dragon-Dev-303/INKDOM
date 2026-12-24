import { ARMED_IDLE, BLOCK_HIGH, BLOCK_LOW, CROUCH, DODGE, GUARD, GUARDBREAK, GUN_IDLE, HIT_HIGH, HIT_LOW, HIT_MID, LAUNCHED, LYING } from '../anim/authored';
import { FLEX, moveClipTime, sampleClip, strikeWeight, type Clip } from '../anim/clips';
import { allClipIds, getClip } from '../anim/library';
import { getMove } from '../combat/moves';
import type { MoveDef } from '../combat/types';
import { TUNING } from '../config/tuning';
import { getWeapon, WEAPONS } from '../config/weapons';
import type { Fighter, WeaponId } from '../sim/types';

/**
 * Forward-kinematics stickman rig (plan §4.10.1, §4.11).
 * Limb positions are derived from joint angles, so limbs can never detach.
 * Angles: limbs measured from straight down, positive = forward (+x, facing right).
 * Poses are computed from simulation state only (`action`, `actionTick`, `stride`).
 */

/**
 * Bone lengths (game units, scale 1). Long-limbed stick-fighter proportions: legs ≈ 52 % and
 * arms ≈ 38 % of the figure's height, so punches and kicks read clearly at a distance and the
 * hand/foot at full extension sits close to the gameplay hitbox (combat.ts `hitbox`).
 * The overall standing height (≈ 1.8 in guard) still matches TUNING.movement.bodyHeight.
 */
export const BONES = {
  thigh: 0.5,
  shin: 0.5,
  torso: 0.46,
  neck: 0.05,
  headR: 0.2,
  upperArm: 0.38,
  forearm: 0.36,
} as const;

export const JOINT_LIMITS = { elbow: [0, 2.62], knee: [0, 2.62] } as const; // 0–150°

export interface Pose {
  torso: number; neck: number;
  aF: number; eF: number; aB: number; eB: number;
  hF: number; kF: number; hB: number; kB: number;
  wpn: number; lie: number; drop: number;
  /** Render-only horizontal body offset (+ = forward): the step into a strike. Never feeds the sim. */
  shift: number;
}

export interface Vec { x: number; y: number }
export interface Joints {
  hip: Vec; shoulder: Vec; neckTop: Vec; head: Vec;
  elbowF: Vec; handF: Vec; elbowB: Vec; handB: Vec;
  kneeF: Vec; footF: Vec; kneeB: Vec; footB: Vec;
  weaponTip: Vec; weaponAngle: number;
}

const ease = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function mixPose(a: Pose, b: Pose, t: number): Pose {
  const o = {} as Pose;
  for (const k of Object.keys(a) as (keyof Pose)[]) o[k] = lerp(a[k], b[k], t);
  return o;
}

/** Base stance: boxing guard when unarmed, weapon stance when armed. */
export const baseStance = (f: Pick<Fighter, 'weapon'>): Pose => {
  const kind = getWeapon(f.weapon).kind;
  return kind === 'unarmed' ? GUARD : kind === 'gun' ? GUN_IDLE : ARMED_IDLE;
};
const over = (base: Pose, p: Partial<Pose>): Pose => ({ ...base, ...p });

function runPose(base: Pose, stride: number, cycleLen: number, lean: number, unarmed: boolean, gun = false): Pose {
  const p = (stride / cycleLen) * Math.PI * 2;
  const s = Math.sin(p);
  return over(base, {
    torso: lean + 0.04 * Math.abs(s),
    // Knee drive forward, heel folds up behind on the recovery, slight bend on landing.
    hF: 0.12 + 0.68 * s, kF: 0.22 + 1.35 * Math.max(0, Math.cos(p)) ** 1.3,
    hB: 0.12 - 0.68 * s, kB: 0.22 + 1.35 * Math.max(0, -Math.cos(p)) ** 1.3,
    drop: -0.05 * Math.abs(Math.cos(p)),
    ...(gun ? { aF: base.aF - 0.08 * s, aB: base.aB - 0.08 * s } : unarmed
      ? { aF: base.aF - 0.4 * s, aB: base.aB + 0.4 * s, eF: base.eF - 0.25 * s, eB: base.eB + 0.25 * s }
      : { aF: -0.6 * s + 0.2, eF: 1.2 - 0.35 * s, aB: 0.75 * s - 0.1, eB: 1.2 + 0.35 * s }),
  });
}

/** Push a pose further along its offset from `base` (k > 1 exaggerates). */
function exaggerate(base: Pose, p: Pose, k: number): Pose {
  const o = {} as Pose;
  for (const key of Object.keys(base) as (keyof Pose)[]) o[key] = key === 'lie' ? p[key] : base[key] + (p[key] - base[key]) * k;
  return o;
}

/** Impact recoil: the hit pose snaps past its mark for a few ticks, then settles (follow-through). */
const RECOIL_TICKS = 7;
const RECOIL_AMOUNT = 0.45;

function reactionPose(f: Fighter): Partial<Pose> {
  switch (f.reaction) {
    case 'mid': return HIT_MID;
    case 'low': return HIT_LOW;
    case 'launch': return LAUNCHED;
    default: return HIT_HIGH;
  }
}

/** Ticks per hammer blow while repairing. */
export const REPAIR_SWING = 24;

/** Pose for a fighter at the current simulation tick (render-only; never feeds back into the sim). */
export function poseFor(f: Fighter, tick: number): Pose {
  const t = f.actionTick;
  const base = baseStance(f);
  const unarmed = f.weapon === 'FISTS';
  const gun = getWeapon(f.weapon).kind === 'gun';
  switch (f.action) {
    case 'DEAD': return mixPose(over(base, HIT_HIGH), over(base, LYING), ease(t / 20));
    case 'KNOCKDOWN': return mixPose(over(base, reactionPose(f)), over(base, LYING), ease(t / 10));
    case 'GETUP': return mixPose(over(base, LYING), base, ease(t / Math.max(1, f.actionDuration)));
    case 'HITSTUN': {
      if (f.reaction === 'launch' && f.mode === 'AIR') return over(base, LAUNCHED);
      const hit = over(base, reactionPose(f));
      const kick = t < RECOIL_TICKS ? Math.sin((Math.PI * t) / RECOIL_TICKS) * RECOIL_AMOUNT : 0;
      const peak = kick > 0 ? exaggerate(base, hit, 1 + kick) : hit;
      return mixPose(peak, base, ease((t - f.actionDuration * 0.5) / (f.actionDuration * 0.5)));
    }
    case 'BLOCKSTUN': {
      // Guard absorbs the blow: knocked back hard on the first frames, then recovers to the guard.
      const blk = over(base, f.crouching ? BLOCK_LOW : BLOCK_HIGH);
      const push = t < RECOIL_TICKS ? Math.sin((Math.PI * Math.min(t + 2, RECOIL_TICKS)) / (RECOIL_TICKS + 2)) : 0;
      const w = 0.35 + 0.65 * push;
      return mixPose(blk, { ...blk, torso: blk.torso - 0.28, neck: blk.neck - 0.15, drop: blk.drop + 0.04 }, w);
    }
    case 'GUARDBREAK': return over(base, GUARDBREAK);
    case 'BLOCK': return mixPose(base, over(base, f.crouching ? BLOCK_LOW : BLOCK_HIGH), ease(t / 3));
    case 'DODGE': return mixPose(over(base, DODGE), base, ease((t - 8) / 6));
    case 'ATTACK': {
      const m = getMove(f.moveId);
      const clip = m ? getClip(m.clip) : null;
      if (!m || !clip) break;
      const ct = moveClipTime(m.frames, t, clip);
      let pose = sampleClip(clip, ct, base);
      if (f.mode !== 'AIR') pose = aimStrike(pose, m, clip, strikeWeight(clip, ct));
      if (m.shot) pose = { ...pose, aF: pose.aF + (f.aim || 0), aB: pose.aB + (f.aim || 0) };
      if (f.mode === 'AIR' && m.trigger?.air !== 'air' && m.category !== 'kick') pose = { ...pose, hF: 0.7, kF: 1.2, hB: -0.1, kB: 0.6 };
      return pose;
    }
    default: break;
  }
  if (f.repairing) {
    // Hammering: wind up slowly, strike fast.
    const p = (tick % REPAIR_SWING) / REPAIR_SWING;
    const up = p < 0.65 ? ease(p / 0.65) : 1 - ease((p - 0.65) / 0.2);
    return over(GUARD, { torso: 0.22 - 0.16 * up, drop: 0.08, aF: 1.35 + 1.25 * up, eF: 0.35 + 1.0 * up, aB: 1.2, eB: 0.5, hF: 0.35, kF: 0.4, hB: -0.25, kB: 0.35 });
  }
  if (f.mode === 'LADDER') {
    const p = (f.stride / 0.8) * Math.PI * 2;
    const s = Math.sin(p);
    return over(base, { torso: 0, drop: 0, aF: 2.7 + 0.25 * s, eF: 0.6, aB: 2.7 - 0.25 * s, eB: 0.6, hF: 0.9 + 0.3 * s, kF: 1.4, hB: 0.9 - 0.3 * s, kB: 1.4, wpn: 0.8 });
  }
  if (f.mode === 'AIR') {
    if (gun) return over(base, f.vel.y > 0 ? { drop: 0, hF: 1.0, kF: 1.7, hB: 0.3, kB: 1.5 } : { drop: 0, hF: 0.5, kF: 0.6, hB: -0.3, kB: 0.4 });
    return f.vel.y > 0
      ? over(base, { drop: 0, torso: 0.1, hF: 1.15, kF: 1.9, hB: 0.35, kB: 1.7, aF: 2.2, eF: 0.5, aB: 2.0, eB: 0.6 })
      : over(base, { drop: 0, hF: 0.3, kF: 0.3, hB: -0.2, kB: 0.2, aF: 2.4, eF: 0.3, aB: 2.2, eB: 0.3 });
  }
  if (f.crouching) return over(base, CROUCH);
  if (f.mode === 'STAIR') {
    if (Math.abs(f.vel.x) > 0.1) return runPose(base, f.stride, 1.2, 0.15, unarmed, gun);
    return base;
  }
  if (Math.abs(f.vel.x) > 0.3) return runPose(base, f.stride, 1.6, f.vel.x * f.facing < 0 ? -0.12 : 0.24, unarmed, gun);
  if (unarmed) {
    const idle = getClip('guard_idle');
    if (idle) return sampleClip(idle, tick / 80, base);
  }
  // Idle breathing.
  const b = Math.sin((tick / 72) * Math.PI * 2) * 0.03;
  return over(base, { torso: base.torso + b, neck: base.neck - b, aF: base.aF + b, eF: base.eF + b * 2, aB: base.aB - b, eB: base.eB + b * 2, kF: base.kF + 0.05 + b, kB: base.kB + 0.05 + b });
}

/** Clips whose fist/foot is steered onto the move's hitbox around contact (straight-line strikes). */
const AIMED = new Set(['jab', 'cross', 'overhand', 'lunge_punch', 'spin_backfist', 'front_kick', 'roundhouse', 'side_kick', 'low_kick', 'back_kick']);
/** Where along the hitbox the strike lands (0 = body front, 1 = max reach). */
const AIM_DEPTH = 0.7;
/** Most the body may step in to land a strike (the mocap actors travel 0.1–0.5). */
const MAX_STEP = 0.3;

/**
 * Contact aiming (2-bone IK, blended by the impact window): the fully extended striking limb
 * points at the spot the gameplay hitbox covers, at the move's target height. If the limb is too
 * short, the body steps in (`shift`) instead of the limb stretching. Without this, mocap
 * strikes land at the actor's target (a head-high front kick, a short jab) rather than where
 * the opponent is, and the hit looks like it connects with air.
 */
export function aimStrike(pose: Pose, m: MoveDef, clip: Clip, w: number): Pose {
  if (w <= 0 || !clip.snap || !AIMED.has(clip.id)) return pose;
  const arm = clip.snap[0] === 'a';
  const L1 = arm ? BONES.upperArm : BONES.thigh;
  const L2 = arm ? BONES.forearm : BONES.shin;
  const j = solveRig(pose, 1, true, 0);
  const root = arm ? j.shoulder : j.hip;
  const tx = TUNING.movement.bodyHalfWidth + m.hit.reach * AIM_DEPTH;
  const ty = (m.hit.yBand[0] + m.hit.yBand[1]) / 2;
  const reach = (L1 + L2) * 0.985;
  const dy = ty - root.y;
  const need = tx - root.x - Math.sqrt(Math.max(0, reach * reach - dy * dy));
  const shift = clamp(need, 0, MAX_STEP);
  const vx = tx - (root.x + shift);
  // Straight strikes drive THROUGH the target at full extension (never land with a bent limb).
  const d = reach;
  const toTarget = Math.atan2(vx, -dy); // limb-angle convention: from straight down, + forward
  const alpha = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
  const bend = Math.PI - Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
  // Elbows bend the forearm up (+), knees bend the shin back (−): the upper bone opens the other way.
  const upper = arm ? toTarget - alpha : toTarget + alpha;
  const out = { ...pose };
  const limbKey = clip.snap;
  const flexKey = FLEX[limbKey];
  out[limbKey] = lerp(pose[limbKey], unwrapNear(upper, pose[limbKey]), w);
  out[flexKey] = lerp(pose[flexKey], bend, w);
  out.shift = lerp(pose.shift, Math.max(pose.shift, shift), w);
  return out;
}

/** The angle equal to `a` (mod 2π) nearest to `ref`, so blends never spin the long way round. */
function unwrapNear(a: number, ref: number): number {
  const k = Math.round((ref - a) / (Math.PI * 2));
  return a + k * Math.PI * 2;
}

const limb = (from: Vec, len: number, ang: number): Vec => ({ x: from.x + len * Math.sin(ang), y: from.y - len * Math.cos(ang) });
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Solve joint positions in local space (facing +x, feet near y=0).
 * `grounded` shifts the figure so the lowest foot touches the ground.
 */
export function solveRig(pose: Pose, scale: number, grounded: boolean, weaponLen: number): Joints {
  const s = scale;
  const eF = clamp(pose.eF, JOINT_LIMITS.elbow[0], JOINT_LIMITS.elbow[1]);
  const eB = clamp(pose.eB, JOINT_LIMITS.elbow[0], JOINT_LIMITS.elbow[1]);
  const kF = clamp(pose.kF, JOINT_LIMITS.knee[0], JOINT_LIMITS.knee[1]);
  const kB = clamp(pose.kB, JOINT_LIMITS.knee[0], JOINT_LIMITS.knee[1]);

  const hip: Vec = { x: (pose.shift ?? 0) * s, y: (BONES.thigh + BONES.shin - pose.drop) * s };
  const shoulder: Vec = { x: hip.x + BONES.torso * s * Math.sin(pose.torso), y: hip.y + BONES.torso * s * Math.cos(pose.torso) };
  const na = pose.torso + pose.neck;
  const neckTop: Vec = { x: shoulder.x + BONES.neck * s * Math.sin(na), y: shoulder.y + BONES.neck * s * Math.cos(na) };
  const head: Vec = { x: neckTop.x + BONES.headR * s * Math.sin(na), y: neckTop.y + BONES.headR * s * Math.cos(na) };

  const elbowF = limb(shoulder, BONES.upperArm * s, pose.aF);
  const handF = limb(elbowF, BONES.forearm * s, pose.aF + eF);
  const elbowB = limb(shoulder, BONES.upperArm * s, pose.aB);
  const handB = limb(elbowB, BONES.forearm * s, pose.aB + eB);
  const kneeF = limb(hip, BONES.thigh * s, pose.hF);
  const footF = limb(kneeF, BONES.shin * s, pose.hF - kF);
  const kneeB = limb(hip, BONES.thigh * s, pose.hB);
  const footB = limb(kneeB, BONES.shin * s, pose.hB - kB);
  const weaponAngle = pose.aF + eF + pose.wpn;
  const weaponTip = limb(handF, weaponLen * s, weaponAngle);

  let j: Joints = { hip, shoulder, neckTop, head, elbowF, handF, elbowB, handB, kneeF, footF, kneeB, footB, weaponTip, weaponAngle };

  if (pose.lie > 0) {
    // Fall backwards: rotate around the feet (counter-clockwise in local space).
    const th = (pose.lie * Math.PI) / 2;
    const c = Math.cos(th);
    const sn = Math.sin(th);
    const rot = (p: Vec): Vec => ({ x: p.x * c - p.y * sn, y: p.x * sn + p.y * c });
    j = mapJoints(j, rot);
    j.weaponAngle += th;
  }
  if (grounded || pose.lie > 0) {
    const pts = pose.lie > 0 ? allPoints(j) : [j.footF, j.footB];
    let minY = Math.min(...pts.map((p) => p.y));
    if (pose.lie > 0) minY -= 0.05 * s;
    j = mapJoints(j, (p) => ({ x: p.x, y: p.y - minY }));
  }
  return j;
}

function allPoints(j: Joints): Vec[] {
  return [j.hip, j.shoulder, j.neckTop, { x: j.head.x, y: j.head.y - BONES.headR }, j.elbowF, j.handF, j.elbowB, j.handB, j.kneeF, j.footF, j.kneeB, j.footB];
}

function mapJoints(j: Joints, fn: (p: Vec) => Vec): Joints {
  return {
    hip: fn(j.hip), shoulder: fn(j.shoulder), neckTop: fn(j.neckTop), head: fn(j.head),
    elbowF: fn(j.elbowF), handF: fn(j.handF), elbowB: fn(j.elbowB), handB: fn(j.handB),
    kneeF: fn(j.kneeF), footF: fn(j.footF), kneeB: fn(j.kneeB), footB: fn(j.footB),
    weaponTip: fn(j.weaponTip), weaponAngle: j.weaponAngle,
  };
}

export const WEAPON_LENGTH = Object.fromEntries(WEAPONS.map((w) => [w.id, w.length])) as Record<WeaponId, number>;

/** Showing off after a KO: arms pumping in the air, bouncing on the knees. */
export function cheerPose(base: Pose, tick: number): Pose {
  const s = Math.sin(tick / 4);
  return over(base, { torso: -0.08, neck: -0.1, aF: 2.8 + 0.25 * s, eF: 0.35, aB: 2.8 - 0.25 * s, eB: 0.35, drop: 0.08 + 0.07 * s, hF: 0.25, kF: 0.5 + 0.3 * s, hB: -0.25, kB: 0.4 + 0.3 * s, wpn: 0 });
}

/** Hurt and running for it: arms windmill overhead. */
export function panicArms(p: Pose, tick: number): Pose {
  const a = tick / 3.2;
  return { ...p, torso: 0.02, neck: -0.2, aF: 2.6 + 0.8 * Math.sin(a), eF: 0.5, aB: 2.6 - 0.8 * Math.sin(a), eB: 0.5 };
}

/** Every pose the game can show (stances, reactions and every clip's keys) — exercised by the rig sanity test. */
export function allStaticPoses(): Record<string, Pose> {
  const out: Record<string, Pose> = { GUARD, ARMED_IDLE, GUN_IDLE, CHEER: cheerPose(ARMED_IDLE, 7), PANIC: panicArms(GUARD, 9) };
  const partials: Record<string, Partial<Pose>> = { CROUCH, BLOCK_HIGH, BLOCK_LOW, DODGE, HIT_HIGH, HIT_MID, HIT_LOW, LAUNCHED, GUARDBREAK, LYING };
  for (const [k, p] of Object.entries(partials)) { out[k] = over(GUARD, p); out[k + '_ARMED'] = over(ARMED_IDLE, p); }
  for (const id of allClipIds()) {
    const clip = getClip(id);
    if (!clip) continue;
    for (let i = 0; i <= 20; i++) out[id + '@' + i] = sampleClip(clip, i / 20, GUARD);
  }
  return out;
}
