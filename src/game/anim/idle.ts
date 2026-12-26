import type { StyleId } from '../config/styles';
import { getWeapon } from '../config/weapons';
import type { Pose } from '../render/rig';
import type { Fighter } from '../sim/types';

/**
 * Standing still is never still: every fighting method has its own rhythm, and someone left
 * alone for a few seconds starts to fidget. Drawing only.
 */
interface Rhythm {
  /** Ticks per beat. */
  beat: number;
  /** Weight moving from foot to foot, dipping, and leaving the floor. */
  sway: number; dip: number; hop: number;
  /** Hands circling. */
  hands: number;
}
const RHYTHM: Record<StyleId | 'melee' | 'gun', Rhythm> = {
  street: { beat: 58, sway: 0.045, dip: 0.035, hop: 0, hands: 0.09 },
  boxing: { beat: 34, sway: 0.07, dip: 0.03, hop: 0.045, hands: 0.12 },
  karate: { beat: 104, sway: 0.02, dip: 0.02, hop: 0, hands: 0.03 },
  taekwondo: { beat: 27, sway: 0.03, dip: 0.03, hop: 0.08, hands: 0.08 },
  muaythai: { beat: 46, sway: 0.04, dip: 0.02, hop: 0, hands: 0.08 },
  judo: { beat: 82, sway: 0.06, dip: 0.03, hop: 0, hands: 0.16 },
  wrestling: { beat: 66, sway: 0.08, dip: 0.05, hop: 0, hands: 0.2 },
  melee: { beat: 70, sway: 0.045, dip: 0.035, hop: 0, hands: 0.07 },
  gun: { beat: 76, sway: 0.02, dip: 0.02, hop: 0, hands: 0.02 },
};

export function idleMotion(base: Pose, f: Fighter, at: number): Pose {
  const kind = getWeapon(f.weapon).kind;
  const r = RHYTHM[kind === 'unarmed' ? f.style ?? 'street' : kind];
  const p = (at / r.beat) * Math.PI * 2;
  const s = Math.sin(p);
  const slow = Math.sin(p / 3);
  const out: Pose = {
    ...base,
    shift: base.shift + r.sway * slow,
    drop: base.drop + r.dip * (0.5 + 0.5 * Math.cos(p)),
    hop: r.hop * Math.max(0, s),
    torso: base.torso + r.sway * 0.7 * Math.sin(p / 3 + 0.6),
    neck: base.neck - r.sway * 0.7 * Math.sin(p / 3 + 0.2),
    aF: base.aF + r.hands * Math.sin(p - 0.5), eF: base.eF + r.hands * 0.8 * Math.cos(p - 0.5),
    aB: base.aB + r.hands * Math.sin(p + 1.1), eB: base.eB + r.hands * 0.8 * Math.cos(p + 1.1),
  };
  if (kind === 'unarmed' && f.style === 'muaythai') {
    // The front foot tests the floor in time with the music.
    const lift = Math.max(0, s) ** 2;
    out.hF += 0.4 * lift;
    out.kF += 0.7 * lift;
  }
  return out;
}

const WAIT = 170;
const CYCLE = 380;
const LENGTH = 92;

/** `t` = ticks since the fidget began. */
const BARE: readonly ((p: Pose, t: number) => Pose)[] = [
  // "Come on!"
  (p, t) => ({ ...p, aB: 1.5, eB: 0.75 + 0.6 * Math.sin(t / 4.5), aF: 0.2, eF: 1.1, torso: -0.08, neck: 0.05 }),
  // Cracks the neck, one side and the other.
  (p, t) => ({ ...p, neck: 0.5 * Math.sin(t / 11), aF: 0.35, eF: 1.7, aB: 0.6, eB: 1.65 }),
  // Shakes the arms loose.
  (p, t) => ({ ...p, aF: 0.15 + 0.12 * Math.sin(t / 1.7), eF: 0.25, aB: 0.05 - 0.12 * Math.sin(t / 1.7), eB: 0.25, hop: 0.06 * Math.abs(Math.sin(t / 6)) }),
  // Shows the muscles.
  (p, t) => ({ ...p, aF: 1.75, eF: 1.7 + 0.15 * Math.sin(t / 5), aB: 1.45, eB: 1.9 + 0.15 * Math.sin(t / 5), torso: -0.1, neck: -0.1 }),
  // Scratches the head.
  (p, t) => ({ ...p, aF: 2.35, eF: 2.05 + 0.18 * Math.sin(t / 2.2), aB: 0.1, eB: 0.3, neck: 0.15 }),
];
const ARMED: readonly ((p: Pose, t: number) => Pose)[] = [
  // Twirls it twice.
  (p, t) => ({ ...p, aF: 0.75, eF: 1.05, wpn: p.wpn + Math.PI * 4 * Math.min(1, t / LENGTH) }),
  // Taps it on the shoulder.
  (p, t) => ({ ...p, aF: 0.55, eF: 2.05, wpn: 0.7 + 0.22 * Math.abs(Math.sin(t / 8)), aB: -0.2, eB: 1.1 }),
  // Points it: "You!"
  (p, t) => ({ ...p, aF: 1.45, eF: 0.1, wpn: 0.05 + 0.08 * Math.sin(t / 5), torso: 0.08, aB: -0.35, eB: 0.9 }),
];
const GUN: readonly ((p: Pose, t: number) => Pose)[] = [
  (p, t) => ({ ...p, neck: 0.35 * Math.sin(t / 13), torso: p.torso - 0.06 }),
];

export function fidget(p: Pose, f: Fighter, idle: number): Pose {
  if (idle < WAIT) return p;
  const n = idle - WAIT;
  const t = n % CYCLE;
  if (t >= LENGTH) return p;
  const kind = getWeapon(f.weapon).kind;
  const all = kind === 'unarmed' ? BARE : kind === 'gun' ? GUN : ARMED;
  const q = all[((f.id ?? 0) + Math.floor(n / CYCLE)) % all.length](p, t);
  const u = Math.min(1, t / 12, (LENGTH - t) / 12);
  const w = u * u * (3 - 2 * u);
  const out = {} as Pose;
  for (const k of Object.keys(p) as (keyof Pose)[]) out[k] = p[k] + (q[k] - p[k]) * w;
  // Whole turns of the weapon: no unwinding at the end.
  if (all === ARMED && q.wpn - p.wpn > 3) out.wpn = q.wpn;
  return out;
}
