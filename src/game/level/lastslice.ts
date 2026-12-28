import type { AABB, Vec2 } from '../sim/types';
import type { LevelDef } from './building';

/**
 * The road of story 1 (story/lastSlice.ts), left to right: street, up a ladder over two roofs, down
 * a shaft into the sewer, up again to the desert, up the moon on cheese and down into the castle.
 */
const box = (x0: number, y0: number, x1: number, y1: number): AABB => ({ x0, y0, x1, y1 });
const p = (x: number, y: number): Vec2 => ({ x, y });
const block = (x0: number, x1: number, top: number): AABB => box(x0, 0, x1, top);
const thin = (x0: number, x1: number, y: number): AABB => box(x0, y - 0.28, x1, y);

const W = 240;
const solids: AABB[] = [
  box(-0.4, -1, W + 0.4, 0), box(-0.4, -1, 0, 60), box(W, -1, W + 0.4, 60),
  block(0, 53, 8), block(53, 66, 14.2), block(74.5, 88, 17.8),
  // Sewer: raised walkways with slime between them, and the rock above.
  block(88, 98, 1.2), block(100.2, 112, 1.2), block(114, 116, 2), block(118, 133, 1.2), box(92, 5.8, 129, 24),
  // Desert with a hole full of quicksand.
  block(133, 154.5, 8), block(156.7, 181.5, 8),
  // The big piece of moon, and the castle.
  box(188, 16.4, 200, 18), block(212, W, 8),
];
const platforms: AABB[] = [
  thin(21, 25, 9.4), thin(38, 42, 9.4),
  thin(67.6, 69.6, 15.4), thin(71.2, 73.2, 16.6),
  thin(143, 146.5, 9.4), thin(147.5, 150.5, 10.7), thin(163, 167, 9.4),
  thin(183, 186.2, 10.7), thin(178.4, 181, 13.2), thin(183, 186.2, 15.7),
  thin(202, 205, 20.6), thin(206.6, 210, 23),
  thin(218, 221, 9.4), thin(224, 228, 10.7), thin(232, 235, 9.4),
];
const heights = [...new Set([0, ...solids.slice(3).map((s) => s.y1), ...platforms.map((s) => s.y1)])].sort((a, b) => a - b);

export const LASTSLICE: LevelDef = {
  id: 'lastslice',
  name: 'The Last Slice',
  blurb: 'Story 1: from the street over the roofs, through the sewer and the desert to the moon and the oven castle.',
  freeform: true,
  bounds: box(0, -1, W, 34),
  camera: box(0, -1, W, 34),
  building: box(0, 0, W, 8),
  interiors: [],
  solids,
  platforms,
  floors: heights.map((y, id) => ({ id, name: `${y} m`, y, x0: 0.4, x1: W - 0.4 })),
  stairs: [],
  ladders: [
    { id: 'L1', x: 52.4, y0: 8, y1: 15.2, topExit: p(52.4, 15.2), bottomFloor: 0, topFloor: 0, free: true },
    { id: 'L2', x: 131.6, y0: 1.2, y1: 9, topExit: p(131.6, 9), bottomFloor: 0, topFloor: 0, free: true },
  ],
  openings: [], doors: [], windows: [], pockets: [],
  nav: { nodes: [], edges: [] },
  spawns: { ATTACKER: [p(3, 8)], DEFENDER: [p(227, 8)] },
};
