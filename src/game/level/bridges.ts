import type { AABB, Vec2 } from '../sim/types';
import type { LevelDef, NavEdge, NavNode } from './building';

/**
 * Twin Towers of the Bridge War: two small buildings of three floors, joined by a bridge on the
 * second and one on the third floor. Thin platforms hang over both bridges, and a mounted gun
 * stands inside each building at every bridge end (sim/mounts.ts). Everything is mirrored.
 *
 * The stairs climb inwards, so each floor is one piece: F3 is shorter than F2, F2 shorter than F1.
 */
const box = (x0: number, y0: number, x1: number, y1: number): AABB => ({ x0, y0, x1, y1 });
const p = (x: number, y: number): Vec2 => ({ x, y });
const thin = (x0: number, x1: number, y: number): AABB => box(x0, y - 0.2, x1, y);
/** Left and right copy of a box. */
const both = (b: AABB): AABB[] => [b, box(-b.x1, b.y0, -b.x0, b.y1)];

const OUTER = 22;
const INNER = 8;
/** Where the slabs of the second and third floor end, at the top of the stairs. */
const F2 = 17.5;
const F3 = 12.5;
const DOOR = 2.7;

const node = (id: string, name: string, x: number, floor: 0 | 1 | 2): NavNode => ({ id, name, x, y: floor * 4, floor });
const side = (s: 1 | -1, k: 'W' | 'E', name: string): NavNode[] => [
  node(`${k}0`, `${name} yard`, s * 26, 0), node(`${k}1`, `${name} stair foot`, s * 21.5, 0), node(`${k}2`, `${name} hall`, s * 12, 0),
  node(`${k}3`, `${name} second floor`, s * F2, 1), node(`${k}4`, `${name} upper stair foot`, s * 16.5, 1), node(`${k}5`, `${name} lower gun`, s * 9.6, 1),
  node(`${k}6`, `${name} third floor`, s * F3, 2), node(`${k}7`, `${name} upper gun`, s * 9.6, 2),
];
const walk = (a: string, b: string): NavEdge => ({ a, b, type: 'walk' });
const ways = (s: 1 | -1, k: 'W' | 'E', stairs: number): NavEdge[] => [
  walk(`${k}0`, `${k}1`), walk(`${k}1`, `${k}2`), walk(`${k}2`, 'C0'),
  walk(`${k}3`, `${k}4`), walk(`${k}4`, `${k}5`), walk(`${k}5`, 'C1'),
  walk(`${k}6`, `${k}7`), walk(`${k}7`, 'C2'),
  { a: `${k}1`, b: `${k}3`, type: 'stair', ref: stairs }, { a: `${k}4`, b: `${k}6`, type: 'stair', ref: stairs + 1 },
  { a: `${k}3`, b: `${k}1`, type: 'drop', oneWay: true, dir: s }, { a: `${k}6`, b: `${k}4`, type: 'drop', oneWay: true, dir: s },
];

const WEST = [p(-13, 0), p(-14.5, 0), p(-11.5, 0), p(-16, 0)];

export const BRIDGES: LevelDef = {
  id: 'bridges',
  name: 'Twin Bridges',
  blurb: 'Two small buildings, two bridges and a mounted gun at every bridge end. Hold your side.',
  bounds: box(-28, -1, 28, 14),
  camera: box(-28, -1, 28, 13.4),
  building: box(-OUTER, 0, -INNER, 12),
  interiors: both(box(-OUTER, 0, -INNER, 11.7)),
  solids: [
    box(-28.4, -1, 28.4, 0),
    box(-28.4, -1, -28, 30),
    box(28, -1, 28.4, 30),
    // The two bridges are one piece with the floors they join.
    box(-F2, 3.7, F2, 4),
    box(-F3, 7.7, F3, 8),
    // Roofs.
    ...both(box(-OUTER, 11.7, -INNER, 12)),
    // Outside walls with a door to the yard.
    ...both(box(-OUTER, DOOR, -OUTER + 0.3, 11.7)),
    // Walls to the bridges: open below, a lintel above every way out.
    ...[0, 4, 8].flatMap((y) => both(box(-INNER - 0.3, y + DOOR, -INNER, y + 3.7))),
  ],
  platforms: [
    ...both(thin(-6, -3.4, 5.35)), thin(-1.4, 1.4, 5.35),
    ...both(thin(-5.8, -3.2, 9.35)), thin(-1.7, 1.7, 10.6),
  ],
  floors: [
    { id: 0, name: 'F1', y: 0, x0: -27.6, x1: 27.6 },
    { id: 1, name: 'F2', y: 4, x0: -17.2, x1: 17.2 },
    { id: 2, name: 'F3', y: 8, x0: -12.2, x1: 12.2 },
  ],
  stairs: [
    { id: 'S1', foot: p(-21.5, 0), top: p(-F2, 4), footFloor: 0, topFloor: 1 },
    { id: 'S2', foot: p(-16.5, 4), top: p(-F3, 8), footFloor: 1, topFloor: 2 },
    { id: 'S3', foot: p(21.5, 0), top: p(F2, 4), footFloor: 0, topFloor: 1 },
    { id: 'S4', foot: p(16.5, 4), top: p(F3, 8), footFloor: 1, topFloor: 2 },
  ],
  ladders: [], openings: [], doors: [], windows: [], pockets: [],
  guns: [
    { name: 'West lower gun', team: 'ATTACKER', x: -9.3, floor: 1, dir: 1 },
    { name: 'West upper gun', team: 'ATTACKER', x: -9.3, floor: 2, dir: 1 },
    { name: 'East lower gun', team: 'DEFENDER', x: 9.3, floor: 1, dir: -1 },
    { name: 'East upper gun', team: 'DEFENDER', x: 9.3, floor: 2, dir: -1 },
  ],
  nav: {
    nodes: [
      ...side(-1, 'W', 'West'), ...side(1, 'E', 'East'),
      node('C0', 'Courtyard', 0, 0), node('C1', 'Lower bridge', 0, 1), node('C2', 'Upper bridge', 0, 2),
    ],
    edges: [...ways(-1, 'W', 0), ...ways(1, 'E', 2)],
  },
  spawns: { ATTACKER: WEST, DEFENDER: WEST.map((q) => p(-q.x, q.y)) },
  ctfBases: { ATTACKER: p(-14.5, 4), DEFENDER: p(14.5, 4) },
  skyline: [[-28, 7], [-25.4, 10], [-7, 6.5], [-4.4, 9], [-1.8, 7.5], [0.8, 10.5], [3.4, 6], [6, 8], [23, 9], [25.6, 6]],
  labelX: 22.4,
  decor: [
    { kind: 'crate', x: -10.5, y: 0 }, { kind: 'crate', x: 10.5, y: 0 }, { kind: 'lampHang', x: -13, y: 0 }, { kind: 'lampHang', x: 13, y: 0 },
    { kind: 'shelf', x: -12.2, y: 4 }, { kind: 'shelf', x: 12.2, y: 4 }, { kind: 'barrel', x: -11.6, y: 8 }, { kind: 'barrel', x: 11.6, y: 8 },
  ],
};
