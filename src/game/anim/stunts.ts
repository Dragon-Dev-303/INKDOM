import { moveTotal } from '../combat/moves';
import { STUNT_MOVES } from '../combat/stuntMoves';
import type { Pose } from '../render/rig';
import type { Clip, Ease } from './clips';

/**
 * Motion of the acrobatics (combat/stuntMoves.ts), keyed in ticks of the move so the body and the
 * flight belong together: sink → stretch out of the take-off → fold into the turn → open → land
 * deep → rise. `roll` = somersaults and `turn` = twists, in whole or part turns.
 *
 * Where the simulation turns the fighter round (stunt.about) the twist has just reached half a
 * turn: the same picture, seen from the other side, so the motion runs on without a jump.
 */
type Key = [tick: number, pose: Partial<Pose>, ease?: Ease];

const TAU = Math.PI * 2;

const SINK: Partial<Pose> = { drop: 0.36, torso: 0.62, neck: -0.35, hF: 1.05, kF: 1.75, hB: 0.45, kB: 1.65, aF: -1.15, eF: 0.25, aB: -1.35, eB: 0.2 };
/** Out of the take-off: one long line from toe to fingertip. */
const REACH: Partial<Pose> = { drop: 0, torso: 0.2, neck: 0.1, hF: -0.1, kF: 0.15, hB: -0.5, kB: 0.35, aF: 2.75, eF: 0.15, aB: 2.5, eB: 0.2 };
const TUCK: Partial<Pose> = { drop: 0.05, torso: 0.75, neck: 0.55, hF: 2.15, kF: 2.4, hB: 1.95, kB: 2.45, aF: 1.35, eF: 1.0, aB: 1.2, eB: 1.15 };
/** Upside down over their head, legs in a split. */
const VAULT: Partial<Pose> = { drop: 0, torso: 0.05, neck: -0.35, hF: 0.95, kF: 0.35, hB: -0.75, kB: 0.6, aF: 2.95, eF: 0.1, aB: 2.7, eB: 0.2 };
const OPEN: Partial<Pose> = { drop: 0, torso: 0.1, neck: -0.05, hF: 0.65, kF: 0.75, hB: 0.05, kB: 0.55, aF: 1.9, eF: 0.4, aB: -1.5, eB: 0.4 };
const LAND: Partial<Pose> = { drop: 0.42, torso: 0.6, neck: -0.4, hF: 1.2, kF: 1.85, hB: 0.1, kB: 1.5, aF: 0.95, eF: 0.5, aB: -1.4, eB: 0.35 };

/** Wound up like a spring; arms across to the other side. */
const COIL: Partial<Pose> = { ...SINK, torso: 0.4, neck: 0.1, aF: -0.9, eF: 0.7, aB: -0.5, eB: 1.2 };
/** Going round: arms in, one knee up. */
const WHIP: Partial<Pose> = { drop: 0, torso: 0.02, neck: 0.15, hF: 0.35, kF: 1.5, hB: 0.95, kB: 1.9, aF: 1.0, eF: 1.9, aB: 1.15, eB: 1.8 };
/** Leg straight out, the body leaning away from it. */
const KICK: Partial<Pose> = { drop: 0, torso: -0.6, neck: 0.25, hF: 1.72, kF: 0.02, hB: 0.3, kB: 1.65, aF: -0.7, eF: 0.7, aB: 1.35, eB: 0.8 };

/** Key at the moment the fighter is turned round: half a twist before, none after. */
const about = (tick: number, pose: Partial<Pose>, roll: number): Key[] => [[tick - 0.5, { ...pose, roll, turn: 0.5 }, 'linear'], [tick - 0.5, { ...pose, roll }]];

const KEYS: Record<string, Key[]> = {
  flip_over: [
    [4, SINK, 'out'], [9, { ...REACH, roll: 0.08 }, 'in'], [17, { ...VAULT, roll: 0.44 }, 'smooth'], [25, { ...TUCK, roll: 0.76 }, 'smooth'],
    [31, { ...OPEN, roll: 0.95, turn: 0.18 }, 'out'], ...about(36, OPEN, 1), [43, { ...LAND, roll: 1 }, 'out'], [47, { ...LAND, drop: 0.3, roll: 1 }],
  ],
  rising_fist: [
    [4, { ...SINK, aF: -0.5, eF: 1.9, torso: 0.7, turn: -0.12 }, 'out'],
    [6, { torso: -0.05, neck: 0.15, drop: 0, aF: 2.85, eF: 0.1, aB: -0.6, eB: 1.2, hF: 1.35, kF: 2.1, hB: -0.35, kB: 0.25, turn: 0 }, 'in'],
    [24, { torso: -0.22, neck: -0.2, drop: 0, aF: 3.05, eF: 0.04, aB: -0.9, eB: 0.6, hF: 0.9, kF: 1.9, hB: -0.5, kB: 0.6, turn: 2 }, 'out'],
    [34, { ...OPEN, aF: 2.3, aB: 1.7, turn: 2 }], [40, { ...LAND, turn: 2 }, 'out'],
  ],
  suplex: [
    [5, { torso: 0.5, neck: -0.2, drop: 0.26, aF: 1.5, eF: 0.1, aB: 1.35, eB: 0.2, hF: 0.9, kF: 1.2, hB: -0.6, kB: 0.4, shift: 0.15 }, 'out'],
    [9, { torso: 0.35, neck: -0.1, drop: 0.34, aF: 1.25, eF: 0.9, aB: 1.1, eB: 1.0, hF: 0.85, kF: 1.4, hB: -0.15, kB: 1.2, shift: 0.3 }, 'in'],
    // Bridge: over backwards until head and hands touch the floor.
    [14, { torso: -0.85, neck: -0.7, drop: 0.1, aF: 2.7, eF: 0.35, aB: 2.5, eB: 0.4, hF: 0.25, kF: 0.55, hB: -0.05, kB: 0.6, shift: 0.1 }, 'in'],
    [19, { torso: -1.75, neck: -0.75, drop: 0.34, aF: 3.5, eF: 0.25, aB: 3.3, eB: 0.3, hF: 0.75, kF: 1.45, hB: 0.5, kB: 1.4, shift: 0.05 }, 'in'],
    [29, { torso: -1.7, neck: -0.7, drop: 0.38, aF: 3.4, eF: 0.4, aB: 3.2, eB: 0.4, hF: 0.8, kF: 1.55, hB: 0.5, kB: 1.45, shift: 0.05 }, 'out'],
    [38, { torso: 0.35, neck: 0.2, drop: 0.3, aF: 0.9, eF: 0.8, aB: -0.6, eB: 0.6, hF: 0.9, kF: 1.5, hB: 0, kB: 1.1 }],
  ],
  cartwheel: [
    [4, { torso: -0.15, neck: 0, drop: 0.08, aF: 2.7, eF: 0.1, aB: 2.9, eB: 0.1, hF: 0.9, kF: 0.3, hB: -0.3, kB: 0.2 }, 'out'],
    [10, { torso: 0.35, neck: -0.2, drop: 0, aF: 2.9, eF: 0.05, aB: 2.5, eB: 0.05, hF: 0.6, kF: 0.25, hB: -0.8, kB: 0.05, roll: 0.22 }, 'smooth'],
    [16, { torso: 0.05, neck: -0.3, drop: 0, aF: 3.35, eF: 0.05, aB: 2.7, eB: 0.05, hF: 0.95, kF: 0.05, hB: -0.95, kB: 0.05, roll: 0.5 }, 'linear'],
    [22, { torso: 0.05, neck: -0.2, drop: 0, aF: 3.2, eF: 0.05, aB: 2.6, eB: 0.1, hF: 0.9, kF: 0.05, hB: -0.9, kB: 0.1, roll: 0.74 }, 'linear'],
    [29, { torso: -0.1, neck: 0, drop: 0.12, aF: 2.4, eF: 0.2, aB: 1.6, eB: 0.3, hF: 0.7, kF: 0.7, hB: -0.5, kB: 0.3, roll: 1 }, 'out'],
    [34, { ...LAND, drop: 0.2, torso: 0.15, neck: -0.1, roll: 1 }, 'out'],
  ],
  back_flip: [
    [4, { ...SINK, torso: 0.3, neck: 0 }, 'out'],
    [8, { torso: -0.5, neck: -0.5, drop: 0, aF: 2.8, eF: 0.1, aB: 3.0, eB: 0.1, hF: 0.7, kF: 0.6, hB: -0.3, kB: 0.4, roll: -0.12 }, 'in'],
    [13, { torso: -0.35, neck: -0.5, drop: 0, aF: 2.9, eF: 0.1, aB: 3.1, eB: 0.1, hF: 1.35, kF: 0.02, hB: 0.1, kB: 0.9, roll: -0.32 }, 'linear'],
    [21, { torso: 0.2, neck: 0.1, drop: 0, aF: 2.6, eF: 0.3, aB: 2.4, eB: 0.3, hF: 1.1, kF: 0.7, hB: 0.6, kB: 1.3, roll: -0.66 }, 'linear'],
    [30, { ...TUCK, hF: 1.5, kF: 1.6, hB: 1.1, kB: 1.5, torso: 0.4, neck: 0, roll: -0.94 }, 'out'],
    [35, { ...OPEN, aB: 1.6, roll: -1 }], [38, { ...LAND, roll: -1 }, 'out'],
  ],
  head_bounce: [
    [3, { drop: 0.1, torso: 0.2, neck: 0.4, hF: 1.35, kF: 1.9, hB: 1.15, kB: 1.85, aF: 2.3, eF: 0.3, aB: -2.2, eB: 0.3 }, 'out'],
    [6, { drop: 0, torso: -0.05, neck: 0.45, hF: 0.25, kF: 0.12, hB: 0.05, kB: 0.1, aF: 2.5, eF: 0.3, aB: -2.4, eB: 0.3 }, 'in'],
    [27, { drop: 0.12, torso: 0.1, neck: 0.4, hF: 0.7, kF: 0.95, hB: 0.5, kB: 0.95, aF: 2.0, eF: 0.4, aB: -1.9, eB: 0.4 }],
  ],
  flip_heel: [
    [4, SINK, 'out'], [8, { ...REACH, roll: 0.06 }, 'in'], [15, { ...TUCK, roll: 0.5 }, 'smooth'],
    [21, { ...TUCK, hF: 2.2, kF: 0.9, roll: 0.84 }, 'linear'],
    [24, { torso: -0.3, neck: 0.3, drop: 0, hF: 1.75, kF: 0.02, hB: 0.6, kB: 1.9, aF: 0.6, eF: 0.5, aB: -1.6, eB: 0.3, roll: 1 }, 'in'],
    [33, { torso: 0.35, neck: -0.1, drop: 0.1, hF: 0.95, kF: 0.1, hB: 0.1, kB: 1.5, aF: -0.5, eF: 0.4, aB: -1.9, eB: 0.3, roll: 1 }, 'out'], [38, { ...LAND, roll: 1 }, 'out'],
  ],
  slide_through: [
    [4, { torso: -0.15, neck: 0.1, drop: 0.3, hF: 1.1, kF: 1.2, hB: 0.1, kB: 1.6, aF: 0.9, eF: 0.9, aB: -0.9, eB: 0.6 }, 'out'],
    [7, { torso: -0.95, neck: 0.65, drop: 0.7, hF: 1.5, kF: 0.05, hB: 1.35, kB: 1.9, aF: 0.9, eF: 0.3, aB: -1.5, eB: 0.3 }, 'in'],
    [22, { torso: -1.15, neck: 0.85, drop: 0.74, hF: 1.55, kF: 0.02, hB: 1.4, kB: 2.1, aF: 2.3, eF: 0.2, aB: -1.35, eB: 0.2 }, 'linear'],
    [27, { torso: -0.1, neck: 0.1, drop: 0.5, hF: 1.35, kF: 1.6, hB: 0.4, kB: 2.0, aF: 1.2, eF: 0.5, aB: -1.0, eB: 0.3, turn: 0.2 }],
    ...about(30, { torso: 0.35, neck: -0.2, drop: 0.45, hF: 1.2, kF: 1.8, hB: 0.2, kB: 1.8, aF: 1.1, eF: 0.8, aB: -0.8, eB: 0.5 }, 0), [34, { ...LAND, drop: 0.28 }, 'out'],
  ],
  leapfrog: [
    [4, SINK, 'out'], [9, { ...REACH, torso: 0.55, aF: 2.1, aB: 1.9, roll: 0.04 }, 'in'],
    // Hands on the shoulders, legs wide either side.
    [18, { torso: 0.95, neck: -0.6, drop: 0, aF: 0.75, eF: 0.1, aB: 0.55, eB: 0.15, hF: 1.9, kF: 0.4, hB: -1.2, kB: 0.4, roll: 0.05 }, 'out'],
    [27, { ...OPEN, torso: 0.3, aF: 2.2, aB: 2.4, turn: 0.15 }], ...about(33, { ...LAND, drop: 0.2, torso: 0.3 }, 0),
    [36, { torso: -0.25, neck: 0.2, drop: 0.12, hF: 1.9, kF: 2.4, hB: 1.6, kB: 2.4, aF: 0.4, eF: 1.0, aB: -0.6, eB: 1.0, hop: 0.25 }, 'out'],
    [39, { torso: -1.25, neck: 0.75, drop: 0.05, hF: 1.62, kF: 0.02, hB: 1.45, kB: 0.05, aF: -0.9, eF: 0.4, aB: -1.4, eB: 0.4, hop: 0.6, shift: 0.15 }, 'in'],
    [45, { torso: -1.3, neck: 0.7, drop: 0.05, hF: 1.6, kF: 0.05, hB: 1.4, kB: 0.1, aF: -1.1, eF: 0.4, aB: -1.6, eB: 0.4, hop: 0.45, shift: 0.15 }, 'linear'],
    [52, { ...LAND, drop: 0.5, torso: 0.1, neck: 0 }],
  ],
  meteor: [
    [5, { ...SINK, drop: 0.44 }, 'out'], [10, { ...REACH, roll: 0.05 }, 'in'], [17, { ...TUCK, roll: 0.55 }, 'in'], [31, { ...TUCK, roll: 1.8 }, 'linear'],
    [37, { torso: 0.3, neck: 0.3, drop: 0, hF: 0.35, kF: 0.1, hB: 1.7, kB: 2.3, aF: 2.9, eF: 0.9, aB: -2.0, eB: 0.3, roll: 2 }, 'out'],
    [48, { torso: 0.4, neck: 0.25, drop: 0, hF: 0.2, kF: 0.05, hB: 1.6, kB: 2.2, aF: 2.6, eF: 1.1, aB: -2.1, eB: 0.2, roll: 2 }, 'linear'],
    [51.5, { torso: 0.95, neck: -0.6, drop: 0.58, hF: 1.65, kF: 2.2, hB: 0.1, kB: 1.9, aF: 0.55, eF: 0.05, aB: -2.1, eB: 0.1, roll: 2 }, 'in'],
    [59, { torso: 0.9, neck: -0.6, drop: 0.56, hF: 1.6, kF: 2.15, hB: 0.1, kB: 1.85, aF: 0.6, eF: 0.1, aB: -1.9, eB: 0.2, roll: 2 }, 'out'],
  ],
  flip_throw: [
    [5, SINK, 'out'], [10, { ...REACH, roll: 0.08 }, 'in'], [18, { ...VAULT, roll: 0.44 }], [26, { ...TUCK, roll: 0.76 }],
    [33, { ...OPEN, aF: 1.7, aB: 1.5, roll: 0.96, turn: 0.18 }, 'out'], ...about(38, { ...OPEN, aF: 1.7, aB: 1.5 }, 1),
    [44, { torso: 0.5, neck: -0.2, drop: 0.34, aF: 1.35, eF: 0.5, aB: 1.2, eB: 0.6, hF: 0.95, kF: 1.5, hB: -0.3, kB: 1.0, shift: 0.25, roll: 1 }, 'in'],
    [51, { torso: -0.6, neck: -0.5, drop: 0.12, aF: 2.8, eF: 0.15, aB: 2.6, eB: 0.2, hF: 0.4, kF: 0.6, hB: -0.3, kB: 0.4, roll: 1 }, 'in'],
    [57, { torso: -0.95, neck: -0.5, drop: 0.3, aF: 3.6, eF: 0.1, aB: 3.3, eB: 0.15, hF: 0.7, kF: 1.2, hB: 0.1, kB: 1.2, roll: 1 }, 'out'],
    [66, { torso: -0.1, neck: 0, drop: 0.16, aF: 1.2, eF: 0.9, aB: -0.5, eB: 0.7, hF: 0.5, kF: 0.8, hB: -0.2, kB: 0.6, roll: 1 }],
  ],
  helicopter: [
    [5, { torso: 0.9, neck: -0.3, drop: 0.3, aF: 1.9, eF: 0.2, aB: 1.7, eB: 0.2, hF: 0.9, kF: 1.3, hB: -0.4, kB: 0.8, roll: 0.05 }, 'out'],
    [11, { torso: 0, neck: -0.4, drop: 0, aF: 3.3, eF: 0.15, aB: 2.9, eB: 0.15, hF: 1.45, kF: 0.1, hB: -1.35, kB: 0.1, roll: 0.5 }, 'in'],
    [37, { torso: 0, neck: -0.4, drop: 0, aF: 3.3, eF: 0.15, aB: 2.9, eB: 0.15, hF: 1.35, kF: 0.15, hB: -1.45, kB: 0.1, roll: 0.5, turn: 4 }, 'linear'],
    [45, { ...TUCK, aF: 2.4, aB: 2.2, roll: 0.86, turn: 4 }, 'out'], [50, { ...LAND, roll: 1, turn: 4 }, 'out'],
  ],
  kick_hook: [
    [4, { ...COIL, turn: -0.12 }, 'out'], [9, { ...WHIP, drop: 0.1, turn: 0.45 }, 'in'], [12, { ...WHIP, hF: 1.5, kF: 1.7, torso: -0.45, turn: 0.8 }, 'linear'],
    [14, { ...KICK, hF: 2.05, torso: -0.72, drop: 0.04, turn: 1 }, 'out'], [18, { ...KICK, hF: 1.75, kF: 0.9, torso: -0.6, drop: 0.04, turn: 1.06 }, 'linear'], [26, { ...OPEN, drop: 0.16, turn: 1 }, 'out'],
  ],
  kick_wheel: [
    [4, { ...COIL, drop: 0.5, torso: 0.6, turn: -0.1 }, 'out'],
    [11, { drop: 0.56, torso: 0.7, neck: -0.4, hF: 1.5, kF: 0.08, hB: 0.7, kB: 2.45, aF: 0.9, eF: 0.15, aB: 1.2, eB: 0.2, turn: 0.45 }, 'in'],
    [20, { drop: 0.56, torso: 0.66, neck: -0.4, hF: 1.52, kF: 0.03, hB: 0.7, kB: 2.45, aF: 0.85, eF: 0.15, aB: 1.15, eB: 0.2, turn: 2 }, 'linear'],
    [28, { ...LAND, drop: 0.34, turn: 2 }, 'out'],
  ],
  kick_360: [
    [4, { ...COIL, turn: -0.15 }, 'out'], [8, { ...WHIP, turn: 0.28 }, 'in'], [13, { ...WHIP, hF: 1.35, kF: 2.2, torso: -0.2, turn: 0.78 }, 'linear'],
    [16, { ...KICK, turn: 1 }, 'out'], [21, { ...KICK, hF: 1.62, turn: 1.04 }, 'linear'], [26, { ...OPEN, turn: 1 }, 'out'], [30, { ...LAND, turn: 1 }, 'out'],
  ],
  // One and a half: they start from half a turn back.
  kick_540: [
    [4, { ...COIL, turn: -0.3 }, 'out'], [6, { ...COIL, drop: 0.1, turn: -0.5 }, 'linear'], [11, { ...WHIP, turn: -0.05 }, 'in'], [19, { ...WHIP, hF: 1.5, kF: 2.3, torso: -0.3, turn: 0.75 }, 'linear'],
    [23, { ...KICK, hF: 1.9, torso: -0.75, turn: 1 }, 'out'], [29, { ...KICK, hF: 1.6, turn: 1.05 }, 'linear'], [34, { ...OPEN, turn: 1 }, 'out'], [38, { ...LAND, turn: 1 }, 'out'],
  ],
  kick_720: [
    [4, { ...COIL, drop: 0.42, turn: -0.2 }, 'out'], [9, { ...WHIP, aF: 2.6, eF: 0.3, aB: 2.5, eB: 0.3, turn: 0.2 }, 'in'], [18, { ...WHIP, turn: 1.05 }, 'linear'], [27, { ...WHIP, hF: 1.6, kF: 2.35, torso: -0.3, turn: 1.8 }, 'linear'],
    [31, { ...KICK, hF: 1.8, torso: -0.82, turn: 2 }, 'out'], [38, { ...KICK, hF: 1.35, torso: -0.45, turn: 2.05 }, 'linear'], [44, { ...OPEN, turn: 2 }, 'out'], [48, { ...LAND, drop: 0.5, turn: 2 }, 'out'],
  ],
  kick_hurricane: [
    [4, { ...COIL, turn: -0.15 }, 'out'], [9, { ...WHIP, turn: 0.2 }, 'in'],
    [12, { ...KICK, torso: -0.12, hB: 0.25, kB: 1.95, aF: 1.5, eF: 0.3, aB: -1.5, eB: 0.3, turn: 0.5 }, 'out'], [44, { ...KICK, torso: -0.12, hB: 0.25, kB: 1.95, aF: 1.5, eF: 0.3, aB: -1.5, eB: 0.3, turn: 4 }, 'linear'],
    [48, { ...OPEN, turn: 4 }, 'out'], [51, { ...LAND, turn: 4 }, 'out'],
  ],
};

function build(id: string, keys: Key[]): Clip {
  const m = STUNT_MOVES.find((x) => x.id === id)!;
  const total = moveTotal(m);
  const last = keys[keys.length - 1][1];
  const pose = (p: Partial<Pose>): Partial<Pose> => ({ ...p, roll: (p.roll ?? 0) * TAU, turn: (p.turn ?? 0) * TAU });
  return {
    id, source: 'authored', contact: m.frames.startup / total, release: (m.frames.startup + m.frames.active) / total, tumble: true,
    keys: [{ t: 0, pose: { roll: 0, turn: 0 } }, ...keys.map(([t, p, ease]) => ({ t: t / total, pose: pose(p), ease })), { t: 1, pose: pose({ roll: last.roll, turn: last.turn }), ease: 'smooth' as const }],
  };
}

export const STUNT_CLIPS: Record<string, Clip> = Object.fromEntries(Object.entries(KEYS).map(([id, k]) => [id, build(id, k)]));
