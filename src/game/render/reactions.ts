import type { React } from '../combat/types';
import type { Pose } from './rig';

/**
 * Comic reactions to certain blows, laid over the normal hit pose. They go on for a moment after
 * the fighter is back in control, until they move or strike. Drawing only.
 */
export const REACT_TICKS: Record<React, number> = { flat: 34, spin: 30, toe: 64, butt: 54, shake: 26, wobble: 60 };

export interface Reacted { pose: Pose; /** Height of the figure, 1 = normal; it gets wider as it gets flatter. */ tall: number }

export function react(kind: React, p: Pose, t: number): Reacted {
  const end = REACT_TICKS[kind];
  const w = Math.max(0, Math.min(1, t / 3, (end - t) / 10));
  const to = (q: Partial<Pose>): Pose => {
    const out = { ...p };
    for (const k of Object.keys(q) as (keyof Pose)[]) out[k] = p[k] + (q[k]! - p[k]) * w;
    return out;
  };
  switch (kind) {
    // Hammered into the floor like a concertina.
    case 'flat':
      return { pose: to({ aF: 1.2, eF: 0.5, aB: -1.2, eB: 0.4, neck: 0, torso: 0, hF: 0.5, kF: 0.6, hB: -0.5, kB: 0.6 }), tall: 1 - 0.58 * Math.exp(-t / 10) * Math.cos(t * 0.42) };
    case 'spin': {
      const u = Math.min(1, t / (end - 4));
      return { pose: { ...to({ aF: 1.3, eF: 0.2, aB: -1.3, eB: 0.2, torso: 0.12 * Math.sin(t / 3), neck: 0.2 }), turn: p.turn + Math.PI * 4 * (1 - (1 - u) ** 2) }, tall: 1 };
    }
    // Holds the foot and hops on the other leg.
    case 'toe': {
      const h = Math.abs(Math.sin(t / 5));
      return { pose: to({ hF: 1.35, kF: 2.2, hB: -0.05, kB: 0.5 - 0.4 * h, torso: 0.38, neck: -0.65, aF: 0.75, eF: 0.55, aB: 0.65, eB: 0.6, hop: 0.2 * h, drop: 0 }), tall: 1 };
    }
    // Both hands on the backside, straight up in the air.
    case 'butt': {
      const h = Math.abs(Math.sin(t / 4.5));
      return { pose: to({ aF: -0.75, eF: 0.75, aB: -0.6, eB: 0.8, torso: 0.3 - 0.4 * h, neck: -0.4, hF: 0.35 + 0.3 * h, kF: 0.5 + 0.5 * h, hB: -0.15 - 0.2 * h, kB: 0.4 + 0.6 * h, hop: 0.3 * h, shift: 0.1 }), tall: 1 };
    }
    // Rings like a bell.
    case 'shake': {
      const a = (t % 2 ? 1 : -1) * Math.exp(-t / 12);
      return { pose: to({ aF: 0.15 + 0.25 * a, eF: 0.1, aB: -0.15 + 0.25 * a, eB: 0.1, torso: 0.12 * a, neck: -0.3 * a, shift: 0.07 * a, hF: 0.12, kF: 0.1, hB: -0.12, kB: 0.1 }), tall: 1 };
    }
    // Knees of rubber.
    case 'wobble': {
      const a = Math.sin(t / 5.5);
      return { pose: to({ torso: 0.3 * a, neck: -0.45 * Math.sin(t / 5.5 - 0.7), aF: 0.15 + 0.3 * a, eF: 0.3, aB: -0.1 + 0.3 * a, eB: 0.3, hF: 0.3 + 0.2 * a, kF: 0.75 + 0.35 * a, hB: -0.25 + 0.2 * a, kB: 0.75 - 0.35 * a, drop: 0.12, shift: 0.09 * a }), tall: 1 };
    }
  }
}
