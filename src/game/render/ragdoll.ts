import { DT } from '../config/tuning';
import type { AABB } from '../sim/types';
import { BONES, type Joints, type Vec } from './rig';

/**
 * Loose body for knock-downs and KOs: joints become points held together by the bones, thrown
 * with the speed of the hit and bouncing off floors and walls. Drawing only; the simulation
 * never reads it.
 */
const KEYS = ['head', 'neckTop', 'shoulder', 'hip', 'elbowF', 'handF', 'elbowB', 'handB', 'kneeF', 'footF', 'kneeB', 'footB'] as const;
type Key = (typeof KEYS)[number];
const STICKS: readonly [Key, Key, number][] = [
  ['hip', 'shoulder', BONES.torso], ['shoulder', 'neckTop', BONES.neck], ['neckTop', 'head', BONES.headR],
  // Keeps the neck from folding.
  ['shoulder', 'head', BONES.neck + BONES.headR],
  ['shoulder', 'elbowF', BONES.upperArm], ['elbowF', 'handF', BONES.forearm],
  ['shoulder', 'elbowB', BONES.upperArm], ['elbowB', 'handB', BONES.forearm],
  ['hip', 'kneeF', BONES.thigh], ['kneeF', 'footF', BONES.shin],
  ['hip', 'kneeB', BONES.thigh], ['kneeB', 'footB', BONES.shin],
];
const GRAVITY = 26;
const BOUNCE = 0.35;
const MAX_STEP = 0.28;
const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));

export class Ragdoll {
  private p = {} as Record<Key, Vec>;
  private q = {} as Record<Key, Vec>;

  /** `at` = world joints when the body goes loose; `v` = its speed in units per second. */
  constructor(at: Joints, private scale: number, v: Vec) {
    const hip = at.hip;
    for (const k of KEYS) {
      const a = at[k];
      // The hit takes the upper body first, so the figure tumbles over its own legs.
      const h = (a.y - hip.y) / scale;
      const vx = v.x * (1 + 0.45 * h);
      const vy = v.y + v.x * 0.12 * (a.x - hip.x);
      this.p[k] = { x: a.x, y: a.y };
      this.q[k] = { x: a.x - clamp(vx * DT, MAX_STEP), y: a.y - clamp(vy * DT, MAX_STEP) };
    }
  }

  /** `tether` pulls the hips to where the simulation has the (living) fighter. */
  step(solids: readonly AABB[], tether: Vec | null): void {
    for (const k of KEYS) {
      const p = this.p[k];
      const q = this.q[k];
      const vx = clamp((p.x - q.x) * 0.995, MAX_STEP);
      const vy = clamp((p.y - q.y) * 0.995 - GRAVITY * DT * DT, MAX_STEP);
      this.q[k] = { x: p.x, y: p.y };
      this.p[k] = { x: p.x + vx, y: p.y + vy };
    }
    if (tether) {
      const dx = (tether.x - this.p.hip.x) * 0.2;
      const dy = Math.max(0, tether.y - this.p.hip.y) * 0.2;
      for (const k of KEYS) { this.p[k].x += dx; this.q[k].x += dx * 0.8; this.p[k].y += dy; this.q[k].y += dy; }
    }
    for (let n = 0; n < 6; n++) {
      for (const [a, b, len] of STICKS) {
        const A = this.p[a];
        const B = this.p[b];
        const dx = B.x - A.x;
        const dy = B.y - A.y;
        const d = Math.hypot(dx, dy) || 1e-4;
        const f = ((d - len * this.scale) / d) * 0.5;
        A.x += dx * f; A.y += dy * f;
        B.x -= dx * f; B.y -= dy * f;
      }
      for (const k of KEYS) this.collide(k, solids);
    }
  }

  private collide(k: Key, solids: readonly AABB[]): void {
    const p = this.p[k];
    const q = this.q[k];
    const r = (k === 'head' ? BONES.headR : 0.05) * this.scale;
    for (const s of solids) {
      if (p.x <= s.x0 - r || p.x >= s.x1 + r || p.y <= s.y0 - r || p.y >= s.y1 + r) continue;
      const up = s.y1 + r - p.y;
      const down = p.y - (s.y0 - r);
      const left = p.x - (s.x0 - r);
      const right = s.x1 + r - p.x;
      const m = Math.min(up, down, left, right);
      if (m === up || m === down) {
        const vy = p.y - q.y;
        p.y = m === up ? s.y1 + r : s.y0 - r;
        q.y = p.y + vy * BOUNCE;
        q.x += (p.x - q.x) * 0.12;
      } else {
        const vx = p.x - q.x;
        p.x = m === left ? s.x0 - r : s.x1 + r;
        q.x = p.x + vx * BOUNCE;
      }
    }
  }

  joints(weaponLen: number): Joints {
    const copy = {} as Record<Key, Vec>;
    for (const k of KEYS) copy[k] = { ...this.p[k] };
    const dx = copy.handF.x - copy.elbowF.x;
    const dy = copy.handF.y - copy.elbowF.y;
    const d = Math.hypot(dx, dy) || 1;
    const l = weaponLen * this.scale;
    return { ...copy, weaponTip: { x: copy.handF.x + (dx / d) * l, y: copy.handF.y + (dy / d) * l }, weaponAngle: 0 };
  }
}

/** Blend two sets of world joints (getting back up from a ragdoll). */
export function mixJoints(a: Joints, b: Joints, t: number): Joints {
  const m = (p: Vec, q: Vec): Vec => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
  const out = { weaponTip: m(a.weaponTip, b.weaponTip), weaponAngle: b.weaponAngle } as Joints;
  for (const k of KEYS) out[k] = m(a[k], b[k]);
  return out;
}
