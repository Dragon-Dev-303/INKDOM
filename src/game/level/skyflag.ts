import type { AABB, Vec2 } from '../sim/types';
import type { LevelDef } from './building';

/**
 * Sky Tower: capture the flag for players only. No building: a tall ladder tower in the middle, a
 * flag on a low platform on each side and thin platforms floating at different heights. One can jump
 * up through every platform, drop through it with down + jump, and grab the ladder at any height.
 */
const box = (x0: number, y0: number, x1: number, y1: number): AABB => ({ x0, y0, x1, y1 });
const p = (x: number, y: number): Vec2 => ({ x, y });
const thin = (x0: number, x1: number, y: number): AABB => box(x0, y - 0.28, x1, y);

/** Heights one can stand at, from the ground up. */
const Y = { ground: 0, flag: 1.2, step: 1.4, mid: 5.4, right: 6.6, left: 7.6, high: 8.8 };

const WEST = [p(-14.5, Y.flag), p(-13.3, Y.flag), p(-17.6, Y.flag), p(-18.4, Y.flag)];

export const SKYFLAG: LevelDef = {
  id: 'skyflag',
  name: 'Sky Tower',
  blurb: 'Two flags, one tall ladder and platforms in the sky. Go over, under or straight through the middle.',
  freeform: true,
  bounds: box(-21, -1, 21, 15),
  camera: box(-21, -1.4, 21, 14),
  building: box(-0.6, 0, 0.6, 12),
  interiors: [],
  solids: [
    box(-21.4, -1, 21.4, 0),
    box(-21.4, -1, -21, 30),
    box(21, -1, 21.4, 30),
  ],
  platforms: [
    // The thick ones under the flags.
    box(-19, 0.5, -12.6, Y.flag), box(12.6, 0.5, 19, Y.flag),
    // Left of the tower: at its foot, half way, near the top, and one far out.
    thin(-5.4, -0.6, Y.step), thin(-11.4, -7.2, Y.mid), thin(-6.8, -0.6, Y.high), thin(-15, -10, Y.left),
    // Right of the tower: half way, and a small one far out.
    thin(0.6, 6.8, Y.mid), thin(9.4, 12.8, Y.right),
  ],
  floors: Object.values(Y).map((y, id) => ({ id, name: `${y} m`, y, x0: -20.6, x1: 20.6 })),
  stairs: [],
  ladders: [{ id: 'L1', x: 0, y0: 0, y1: 11.6, topExit: p(0, 11.6), bottomFloor: 0, topFloor: 6, free: true }],
  openings: [], doors: [], windows: [], pockets: [],
  nav: { nodes: [], edges: [] },
  spawns: { ATTACKER: WEST, DEFENDER: WEST.map((q) => p(-q.x, q.y)) },
  ctfBases: { ATTACKER: p(-16, Y.flag), DEFENDER: p(16, Y.flag) },
};
