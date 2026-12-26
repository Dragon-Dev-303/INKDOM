import type { Pose } from '../render/rig';

/**
 * Animation clip format (INKDOM_v2_Plan.md §3). A clip is a list of keyed (partial) poses on a
 * normalised 0..1 timeline. `contact` is where the strike lands; `release` where the active
 * phase ends. Moves map their frame data onto these marks, so gameplay timing can be tuned
 * without distorting the motion's shape. Mocap clips and authored clips share this format.
 *
 * Strike feel (the classic fighting-game recipe: anticipation → snap → impact hold → recovery):
 *  - every key carries the easing of the segment that ENDS on it, so the limb accelerates into
 *    contact ('in') instead of slowing down right before the hit (old per-segment smoothstep);
 *  - `anchor` clips (mocap) get an additive offset so they start and end exactly on the
 *    fighter's current stance, no matter where the actor's hands were in the source take;
 *  - `snap` locks the striking limb to full extension around contact (2D projection of 3D
 *    mocap often leaves a straight punch/kick visibly bent at the moment it lands).
 */
export type Ease = 'smooth' | 'linear' | 'in' | 'out';
export interface ClipKey { t: number; pose: Partial<Pose>; ease?: Ease }

/** Striking limb: upper-arm / thigh track. Its flex track is the elbow/knee on the same side. */
export type StrikeLimb = 'aF' | 'aB' | 'hF' | 'hB';

export interface Clip {
  id: string;
  keys: ClipKey[];
  contact: number;
  release: number;
  /** Where the motion comes from (shown in the move list / docs). */
  source: string;
  loop?: boolean;
  /** Blend the clip's first/last frame onto the base stance (dense mocap takes). */
  anchor?: boolean;
  /** Fully extend this limb around contact (straight punches and extended kicks). */
  snap?: StrikeLimb;
  /** Full turns about the vertical axis, done by contact. */
  spin?: number;
  /** Somersaults, done by `rollBy` (default: the end of the clip). + = forwards. */
  roll?: number;
  rollBy?: number;
  /** Acrobatics: the clip turns and rolls the body itself, also in the air. */
  tumble?: boolean;
}

const EASE: Record<Ease, (t: number) => number> = {
  smooth: (t) => t * t * (3 - 2 * t),
  linear: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - (1 - t) * (1 - t) * (1 - t),
};
const smooth = EASE.smooth;
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

export const POSE_KEYS: readonly (keyof Pose)[] = ['torso', 'neck', 'aF', 'eF', 'aB', 'eB', 'hF', 'kF', 'hB', 'kB', 'wpn', 'lie', 'drop', 'shift', 'hop', 'turn', 'roll'];

export const FLEX: Record<StrikeLimb, 'eF' | 'eB' | 'kF' | 'kB'> = { aF: 'eF', aB: 'eB', hF: 'kF', hB: 'kB' };
/** Flex at full extension (tiny bend reads better than a locked joint). */
const SNAP_FLEX = 0.04;
/** Half-width of the snap window in clip time, outside [contact, release]. */
const SNAP_RAMP = 0.1;

/**
 * A blow starts in the feet: legs and hips go first, then the spine, the arms last. Joints that all
 * arrive together are what makes a figure look like a machine. Clip time each joint is ahead (+)
 * or behind (−) on the way into the hit, and on the way back.
 */
const INTO: Partial<Record<keyof Pose, number>> = { hF: 0.05, kF: 0.05, hB: 0.06, kB: 0.06, drop: 0.06, shift: 0.05, torso: 0.025, neck: -0.02, aF: -0.03, aB: -0.03, eF: -0.045, eB: -0.045, wpn: -0.055 };
const BACK: Partial<Record<keyof Pose, number>> = { neck: -0.05, aF: -0.05, aB: -0.05, eF: -0.08, eB: -0.08, wpn: -0.09 };

/**
 * Cartoon timing: on the way into a blow and out of it the body goes further than a real one would.
 * The contact itself is not touched, so hits still land where the hitbox is.
 */
const BIG: readonly (keyof Pose)[] = ['torso', 'neck', 'shift', 'drop', 'hF', 'hB'];
const MORE = 0.3;

/** 0 at both ends of a phase, 1 in the middle: contact stays exactly on its frame. */
const bell = (u: number) => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 2);

function sampleKey(keys: ClipKey[], k: keyof Pose, tt: number, base: Pose): number {
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1].t <= tt) i++;
  const a = keys[i];
  const b = keys[Math.min(i + 1, keys.length - 1)];
  const span = b.t - a.t;
  const u = span > 0 ? EASE[b.ease ?? 'smooth'](clamp01((tt - a.t) / span)) : 0;
  const va = a.pose[k] ?? base[k];
  return va + ((b.pose[k] ?? base[k]) - va) * u;
}

function rawSample(clip: Clip, tt: number, base: Pose, out: Pose): Pose {
  // Motion capture has its own timing between the joints.
  const own = clip.anchor || clip.loop || clip.contact <= 0;
  const into = own ? 0 : bell(tt / clip.contact);
  const back = own ? 0 : bell((tt - clip.release) / (1 - clip.release));
  for (const k of POSE_KEYS) out[k] = sampleKey(clip.keys, k, clamp01(tt + (INTO[k] ?? 0) * into + (BACK[k] ?? 0) * back), base);
  if (!own && !clip.tumble) for (const k of BIG) out[k] = base[k] + (out[k] - base[k]) * (1 + MORE * Math.max(into, back));
  return out;
}

/** Sample a clip at normalised time t over a base pose (fields a key omits come from `base`). */
export function sampleClip(clip: Clip, t: number, base: Pose): Pose {
  const keys = clip.keys;
  const tt = clip.loop ? t - Math.floor(t) : clamp01(t);
  const out = rawSample(clip, tt, base, { ...base });
  if (clip.spin) out.turn += Math.PI * 2 * clip.spin * smooth(clamp01(tt / clip.contact));
  if (clip.roll) out.roll += Math.PI * 2 * clip.roll * smooth(clamp01(tt / (clip.rollBy ?? 1)));

  if (clip.anchor && !clip.loop && keys.length > 1) {
    // Offset blend: fade the (stance − first frame) delta out by contact, and fade the
    // (stance − last frame) delta in during recovery. The strike itself stays pure mocap.
    const first = keys[0].pose;
    const last = keys[keys.length - 1].pose;
    const wIn = clip.contact > 0 ? 1 - smooth(clamp01(tt / clip.contact)) : 0;
    const wOut = clip.release < 1 ? smooth(clamp01((tt - clip.release) / (1 - clip.release))) : 0;
    for (const k of POSE_KEYS) {
      if (k === 'lie') continue;
      const d0 = first[k] === undefined ? 0 : base[k] - first[k]!;
      const d1 = last[k] === undefined ? 0 : base[k] - last[k]!;
      out[k] += d0 * wIn + d1 * wOut;
    }
  }

  const w = strikeWeight(clip, tt);
  if (clip.snap && w > 0) {
    const flex = FLEX[clip.snap];
    out[flex] += (Math.min(out[flex], SNAP_FLEX) - out[flex]) * w;
  }
  return out;
}

/**
 * 0..1 weight of the impact window at clip time tt: ramps in (accelerating) just before
 * contact, 1 through the active frames, eases out over the start of recovery.
 */
export function strikeWeight(clip: Clip, tt: number): number {
  if (!clip.snap || clip.loop) return 0;
  const c0 = clip.contact - SNAP_RAMP;
  const c1 = clip.release + SNAP_RAMP * 1.5;
  if (tt >= clip.contact && tt <= clip.release) return 1;
  if (tt > c0 && tt < clip.contact) return EASE.in(clamp01((tt - c0) / SNAP_RAMP));
  if (tt > clip.release && tt < c1) return 1 - smooth(clamp01((tt - clip.release) / (c1 - clip.release)));
  return 0;
}

/** Map a move's frame position onto clip time: startup → [0, contact), active → [contact, release), recovery → [release, 1]. */
export function moveClipTime(frames: { startup: number; active: number; recovery: number }, tick: number, clip: Clip): number {
  const { startup, active, recovery } = frames;
  if (tick < startup) return clip.contact * (tick / Math.max(1, startup));
  if (tick < startup + active) return clip.contact + (clip.release - clip.contact) * ((tick - startup) / Math.max(1, active));
  return clip.release + (1 - clip.release) * Math.min(1, (tick - startup - active) / Math.max(1, recovery));
}

export interface StrikeOpts {
  windT?: number; contactT?: number; releaseT?: number; source?: string; extra?: ClipKey[];
  /** Kicks: pull the leg back to the chamber before setting it down (real kicks never swing down straight). */
  rechamber?: boolean;
  /** Limb to lock straight at contact. */
  snap?: StrikeLimb;
  /** Where the swing carries the body after the hit. */
  follow?: Partial<Pose>;
  spin?: number; roll?: number; rollBy?: number;
}

/**
 * Helper for authored strikes:
 * rest → wind-up/chamber ('out': quick, settles) → contact ('in': accelerates into the hit)
 * → impact hold (linear) → [re-chamber] → rest ('smooth' recovery).
 */
export function strike(id: string, windPose: Partial<Pose>, contactPose: Partial<Pose>, opts: StrikeOpts = {}): Clip {
  // The whole body rocks back in the wind-up and lunges out and back with the blow.
  const wind = { shift: -0.1, ...windPose };
  const contact = { shift: 0.16, ...contactPose };
  const windT = opts.windT ?? 0.22;
  const contactT = opts.contactT ?? 0.45;
  const releaseT = opts.releaseT ?? 0.56;
  const keys: ClipKey[] = [
    { t: 0, pose: {} },
    { t: windT, pose: wind, ease: 'out' },
    ...(opts.extra ?? []),
    { t: contactT, pose: contact, ease: 'in' },
    { t: releaseT, pose: contact, ease: 'linear' },
  ];
  if (opts.rechamber) keys.push({ t: releaseT + (1 - releaseT) * 0.42, pose: { ...contact, ...wind }, ease: 'out' });
  else {
    // Follow-through: the weight goes on past the target before it comes back.
    const on: Partial<Pose> = { ...contact };
    for (const k of ['torso', 'neck', 'shift'] as const) if (contact[k] !== undefined && wind[k] !== undefined) on[k] = contact[k]! + (contact[k]! - wind[k]!) * 0.18;
    keys.push({ t: releaseT + (1 - releaseT) * (opts.follow ? 0.32 : 0.2), pose: { ...on, ...opts.follow }, ease: 'out' });
  }
  keys.push({ t: 1, pose: {}, ease: 'smooth' });
  keys.sort((x, y) => x.t - y.t);
  return { id, keys, contact: contactT, release: releaseT, source: opts.source ?? 'authored', snap: opts.snap, spin: opts.spin, roll: opts.roll, rollBy: opts.rollBy };
}
