import { TUNING } from '../config/tuning';
import type { AABB, FloorId, Team, Vec2 } from '../sim/types';
import { furnish } from './furnish';
import { withRopes } from './ropes';
import { withSlabs } from './slabs';
export type { Team };

/**
 * Level data for the single beta building (plan §4.8).
 * Floors: F1 y=0 (ground + street), F2 y=4, F3 y=8, F4 y=12, ROOF y=16.
 * One switchback staircase (S1..S4), two doors (D1 front, D2 roof housing),
 * an outside ladder to the F2 window, and drop-through stairwell openings.
 */

export interface FloorDef {
  id: FloorId;
  name: string;
  y: number;
  /** Safe walkable x-range (used for goals and validation). */
  x0: number;
  x1: number;
}

export interface StairDef { id: string; foot: Vec2; top: Vec2; footFloor: FloorId; topFloor: FloorId }
export interface LadderDef {
  id: string; x: number; y0: number; y1: number; topExit: Vec2; bottomFloor: FloorId; topFloor: FloorId;
  /** Inside the building, through a hatch: bosses and Special Forces only. */
  inside?: boolean;
  /** Drawn as a rope instead of a ladder. */
  rope?: boolean;
  /** Hanging beams of this breakable floor piece (index into level.slabs): only there once it is broken. */
  slab?: number;
  /** Free-standing: grab it at any height, let go sideways. */
  free?: boolean;
}

export type NavEdgeType = 'walk' | 'stair' | 'ladder' | 'drop';
export interface NavNode { id: string; name: string; x: number; y: number; floor: FloorId }
export interface NavEdge {
  a: string;
  b: string;
  type: NavEdgeType;
  oneWay?: boolean;
  /** Index of the stair/ladder this edge uses. */
  ref?: number;
  /** For drop edges: horizontal direction to walk off the edge. */
  dir?: 1 | -1;
}

/** A piece of floor that can be broken open (level/slabs.ts). `floor` = the floor it belongs to. */
export interface SlabDef { floor: FloorId; rect: AABB }

/** A door that closes the way from floor `from` (-1 = street) to `to` in a siege (sim/siege.ts). */
export interface GateDef {
  id: string;
  name: string;
  rect: AABB;
  from: FloorId | -1;
  to: FloorId;
  /** Direction attackers go through it. */
  dir: 1 | -1;
  hp: number;
}

/** A gun on a stand that a player of `team` can man. */
export interface MountDef { name: string; team: Team; x: number; floor: FloorId; dir: 1 | -1 }

/** A territory control point (INKDOM_Game_Modes_Plan.md §4.4). */
export interface ZoneDef { id: string; name: string; rect: AABB; floor: FloorId }

/** Colours of a building; anything not set uses the renderer's defaults. */
export interface LevelTheme { interior: string; wall: string; slab: string; pocket: string; pocketLine: string; glass: string; accent: string }

export type DecorKind =
  // Home
  | 'sofa' | 'armchair' | 'coffeeTable' | 'tv' | 'bookcase' | 'dining' | 'chair' | 'kitchen' | 'fridge' | 'bed' | 'nightstand' | 'wardrobe'
  | 'dresser' | 'bath' | 'toilet' | 'washbasin' | 'plant' | 'lamp' | 'piano' | 'fireplace'
  // Work and storage
  | 'desk' | 'waterCooler' | 'vending' | 'server' | 'crate' | 'boxes' | 'barrel' | 'shelf' | 'workbench'
  // Castle
  | 'pillar' | 'armor' | 'feast' | 'throne' | 'chest'
  // On the wall or ceiling
  | 'painting' | 'mirror' | 'wallShelf' | 'clock' | 'banner' | 'torch' | 'lampHang' | 'chandelier';
/** Furniture drawn behind the fighters (never collides). y = its floor. */
export interface DecorDef { kind: DecorKind; x: number; y: number }

export interface LevelDef {
  id: string;
  name: string;
  blurb: string;
  bounds: AABB;
  camera: AABB;
  solids: AABB[];
  floors: FloorDef[];
  stairs: StairDef[];
  ladders: LadderDef[];
  openings: AABB[];
  doors: { id: string; rect: AABB }[];
  windows: AABB[];
  /** Closed-off ground: whoever is knocked down here is out (credited to the last hitter). */
  pit?: AABB;
  /** Glass windows in the back wall (drawn behind the fighters). */
  panes?: { floor: FloorId; rect: AABB }[];
  /** Siege doors from the street up to the roof. */
  gates?: GateDef[];
  /** Siege: x where defenders stand guard on each floor. */
  garrison?: readonly number[];
  /** Breakable pieces of floor. */
  slabs?: SlabDef[];
  /** Thin platforms: jump up through them, stand on top, drop through with down + jump. */
  platforms?: AABB[];
  /** Mounted guns (sim/mounts.ts): each looks along `dir` and belongs to one team. */
  guns?: MountDef[];
  /** No storeys: floors are just the heights one can stand at, and there is no way-finding for bots. */
  freeform?: boolean;
  pockets: AABB[];
  housing?: AABB;
  nav: { nodes: NavNode[]; edges: NavEdge[] };
  /** Spawn points per team (index = spawn slot; extra fighters are offset inward). */
  spawns: Partial<Record<Team, Vec2[]>>;
  /** Siege only: rooftop capture zone, flag pole and defender HOLD anchors (bot index 1..3). */
  flagZone?: AABB;
  flagPoleX?: number;
  homeAnchors?: Record<number, { floor: FloorId; x: number }>;
  /** Capture-the-flag bases (flag home positions) per team. */
  ctfBases?: Partial<Record<Team, Vec2>>;
  /** Territory control points. */
  zones?: ZoneDef[];
  /** Main structure outline (drawn as interior). */
  building: AABB;
  /** Extra interior backdrops (drawn before solids). */
  interiors?: AABB[];
  /** Background skyline blocks [x, height]. */
  skyline?: readonly (readonly [number, number])[];
  /** World x where floor labels are drawn; omitted = no labels. */
  labelX?: number;
  /** Built for sieges only (not offered in other modes). */
  siegeOnly?: boolean;
  /** Suggested siege length in seconds. */
  siegeSeconds?: number;
  theme?: LevelTheme;
  decor?: DecorDef[];
}

const box = (x0: number, y0: number, x1: number, y1: number): AABB => ({ x0, y0, x1, y1 });

const pockets = [box(20, 3.7, 24, 8), box(0, 7.7, 4, 12), box(20, 11.7, 24, 16)];
const housingMass = box(0, 15.7, 4, 19.3);
const panes = [
  { floor: 0, rect: box(4, 1.3, 6.4, 3.0) }, { floor: 0, rect: box(10, 1.3, 12.4, 3.0) },
  { floor: 1, rect: box(9, 5.3, 11.4, 7.0) }, { floor: 1, rect: box(13, 5.3, 15.4, 7.0) },
  { floor: 2, rect: box(9, 9.3, 11.4, 11.0) }, { floor: 2, rect: box(13, 9.3, 15.4, 11.0) },
  { floor: 3, rect: box(9, 13.3, 11.4, 15.0) }, { floor: 3, rect: box(13, 13.3, 15.4, 15.0) },
];
const windowsOf = (floor: FloorId) => panes.filter((p) => p.floor === floor).map((p) => p.rect);

export const BUILDING: LevelDef = withSlabs(withRopes({
  id: 'tower',
  name: 'The Tower',
  blurb: 'Four floors, a roof flag, a rope or ladder on every floor.',
  bounds: box(-12, -1, 26, 21),
  camera: box(-12, -1, 26, 20.2),
  building: box(0, 0, 24, 16),
  pit: box(24.4, -1, 26, 1.5),
  solids: [
    box(-12.4, -1, 26.4, 0),          // ground / street
    box(-12.4, -1, -12, 30),          // world wall left
    box(26, -1, 26.4, 30),            // world wall right
    box(-0.4, 2.6, 0, 4),             // left wall between door D1 and F2 window
    box(-0.4, 6.4, 0, 17.2),          // left wall above F2 window (to parapet)
    box(24, 0, 24.4, 17.2),           // right wall (to parapet)
    box(0, 3.7, 16, 4),               // F2 slab (opening x16–20)
    box(8, 7.7, 24, 8),               // F3 slab (opening x4–8)
    box(0, 11.7, 16, 12),             // F4 slab (opening x16–20)
    box(8, 15.7, 24, 16),             // roof slab (opening x4–8)
    ...pockets,                       // solid storage pockets
    housingMass,                      // roof housing left mass
    box(0, 19, 9.8, 19.3),            // housing ceiling
    box(9.4, 18.6, 9.8, 19.0),        // housing wall above door D2
  ],
  floors: [
    { id: 0, name: 'F1', y: 0, x0: -11.6, x1: 23.6 },
    { id: 1, name: 'F2', y: 4, x0: 0.5, x1: 15.7 },
    { id: 2, name: 'F3', y: 8, x0: 8.3, x1: 23.6 },
    { id: 3, name: 'F4', y: 12, x0: 0.4, x1: 15.7 },
    { id: 4, name: 'ROOF', y: 16, x0: 8.3, x1: 23.6 },
  ],
  stairs: [
    { id: 'S1', foot: { x: 20, y: 0 }, top: { x: 16, y: 4 }, footFloor: 0, topFloor: 1 },
    { id: 'S2', foot: { x: 4, y: 4 }, top: { x: 8, y: 8 }, footFloor: 1, topFloor: 2 },
    { id: 'S3', foot: { x: 20, y: 8 }, top: { x: 16, y: 12 }, footFloor: 2, topFloor: 3 },
    { id: 'S4', foot: { x: 4, y: 12 }, top: { x: 8, y: 16 }, footFloor: 3, topFloor: 4 },
  ],
  ladders: [{ id: 'L1', x: -1, y0: 0, y1: 4, topExit: { x: 0.8, y: 4 }, bottomFloor: 0, topFloor: 1 }],
  openings: [box(16, 3.7, 20, 4), box(4, 7.7, 8, 8), box(16, 11.7, 20, 12), box(4, 15.7, 8, 16)],
  doors: [
    { id: 'D1', rect: box(-0.4, 0, 0, 2.6) },
    { id: 'D2', rect: box(9.4, 16, 9.8, 18.6) },
  ],
  windows: [box(-0.4, 4, 0, 6.4)],
  panes,
  gates: [
    { id: 'G1', name: 'Front door', rect: box(-0.4, 0, 0, 2.6), from: -1, to: 0, dir: 1, hp: TUNING.doors.hp[0] },
    { id: 'G2', name: 'F1 door', rect: box(16.95, 0, 17.3, 2.6), from: 0, to: 1, dir: 1, hp: TUNING.doors.hp[1] },
    { id: 'G3', name: 'F2 door', rect: box(6.7, 4, 7.05, 6.6), from: 1, to: 2, dir: -1, hp: TUNING.doors.hp[2] },
    { id: 'G4', name: 'F3 door', rect: box(16.95, 8, 17.3, 10.6), from: 2, to: 3, dir: 1, hp: TUNING.doors.hp[3] },
    { id: 'G5', name: 'F4 door', rect: box(6.7, 12, 7.05, 14.6), from: 3, to: 4, dir: -1, hp: TUNING.doors.hp[4] },
  ],
  garrison: [12, 11, 13, 11, 17],
  pockets,
  housing: box(0, 16, 9.8, 19.3),
  nav: {
    nodes: [
      { id: 'N01', name: 'Attacker spawn', x: -7, y: 0, floor: 0 },
      { id: 'N02', name: 'Ladder bottom', x: -1, y: 0, floor: 0 },
      { id: 'N03', name: 'Door D1', x: 0.6, y: 0, floor: 0 },
      { id: 'N04', name: 'F1 middle', x: 10, y: 0, floor: 0 },
      { id: 'N05', name: 'S1 foot', x: 20, y: 0, floor: 0 },
      { id: 'N06', name: 'F1 back', x: 22.5, y: 0, floor: 0 },
      { id: 'N07', name: 'S1 top', x: 16, y: 4, floor: 1 },
      { id: 'N08', name: 'F2 middle', x: 10, y: 4, floor: 1 },
      { id: 'N09', name: 'S2 foot', x: 4, y: 4, floor: 1 },
      { id: 'N10', name: 'Window / ladder top', x: 0.8, y: 4, floor: 1 },
      { id: 'N11', name: 'S2 top', x: 8, y: 8, floor: 2 },
      { id: 'N12', name: 'F3 middle', x: 14, y: 8, floor: 2 },
      { id: 'N13', name: 'S3 foot', x: 20, y: 8, floor: 2 },
      { id: 'N14', name: 'F3 back', x: 22.5, y: 8, floor: 2 },
      { id: 'N15', name: 'S3 top', x: 16, y: 12, floor: 3 },
      { id: 'N16', name: 'F4 middle / defender spawn', x: 11, y: 12, floor: 3 },
      { id: 'N17', name: 'S4 foot', x: 4, y: 12, floor: 3 },
      { id: 'N18', name: 'S4 top (housing)', x: 8, y: 16, floor: 4 },
      { id: 'N19', name: 'Door D2', x: 9.8, y: 16, floor: 4 },
      { id: 'N20', name: 'Flag centre', x: 17, y: 16, floor: 4 },
      { id: 'N21', name: 'Roof right', x: 22, y: 16, floor: 4 },
    ],
    edges: [
      { a: 'N01', b: 'N02', type: 'walk' },
      { a: 'N02', b: 'N03', type: 'walk' },
      { a: 'N03', b: 'N04', type: 'walk' },
      { a: 'N04', b: 'N05', type: 'walk' },
      { a: 'N05', b: 'N06', type: 'walk' },
      { a: 'N10', b: 'N09', type: 'walk' },
      { a: 'N09', b: 'N08', type: 'walk' },
      { a: 'N08', b: 'N07', type: 'walk' },
      { a: 'N11', b: 'N12', type: 'walk' },
      { a: 'N12', b: 'N13', type: 'walk' },
      { a: 'N13', b: 'N14', type: 'walk' },
      { a: 'N17', b: 'N16', type: 'walk' },
      { a: 'N16', b: 'N15', type: 'walk' },
      { a: 'N18', b: 'N19', type: 'walk' },
      { a: 'N19', b: 'N20', type: 'walk' },
      { a: 'N20', b: 'N21', type: 'walk' },
      { a: 'N05', b: 'N07', type: 'stair', ref: 0 },
      { a: 'N09', b: 'N11', type: 'stair', ref: 1 },
      { a: 'N13', b: 'N15', type: 'stair', ref: 2 },
      { a: 'N17', b: 'N18', type: 'stair', ref: 3 },
      { a: 'N02', b: 'N10', type: 'ladder', ref: 0 },
      { a: 'N07', b: 'N05', type: 'drop', oneWay: true, dir: 1 },
      { a: 'N11', b: 'N09', type: 'drop', oneWay: true, dir: -1 },
      { a: 'N15', b: 'N13', type: 'drop', oneWay: true, dir: 1 },
      { a: 'N18', b: 'N17', type: 'drop', oneWay: true, dir: -1 },
    ],
  },
  spawns: {
    ATTACKER: [{ x: -7, y: 0 }, { x: -8.5, y: 0 }, { x: -5.5, y: 0 }, { x: -10, y: 0 }],
    DEFENDER: [{ x: 11, y: 12 }, { x: 9, y: 12 }, { x: 13, y: 12 }, { x: 10, y: 12 }],
    EMERALD: [{ x: 7, y: 4 }, { x: 6, y: 4 }, { x: 8, y: 4 }, { x: 9, y: 4 }],
    AMBER: [{ x: 14, y: 8 }, { x: 13, y: 8 }, { x: 15, y: 8 }, { x: 16, y: 8 }],
  },
  flagZone: box(14, 16, 20, 18),
  flagPoleX: 17,
  homeAnchors: {
    1: { floor: 1, x: 13 },
    2: { floor: 2, x: 12 },
    3: { floor: 4, x: 17 },
  },
  skyline: [[-12, 6], [-9.5, 9], [-7, 5], [-5, 11], [-2.5, 7], [25, 8], [27, 12]],
  labelX: 24.7,
  siegeSeconds: 300,
  // A family home: living room, kitchen, bedroom, study.
  decor: [
    ...furnish({ floor: ['bookcase', 'sofa', 'tv', 'coffeeTable', 'armchair', 'plant'], wall: ['painting', 'clock'], corner: 'boxes' }, 0, 1, 15.8, windowsOf(0), 22.2),
    ...furnish({ floor: ['kitchen', 'dining', 'chair'], wall: ['wallShelf'], corner: 'fridge' }, 4, 8.4, 15.9, windowsOf(1), 2.2),
    ...furnish({ floor: ['bed', 'nightstand', 'armchair', 'dresser', 'plant'], wall: ['painting'], corner: 'wardrobe' }, 8, 8.7, 15.8, windowsOf(2), 22.2),
    ...furnish({ floor: ['desk', 'piano', 'lamp', 'plant'], wall: ['painting'], corner: 'bookcase' }, 12, 8.4, 15.6, windowsOf(3), 2.2),
  ],
}, 1.3)); // ropes near the stairs: the staggered floors need the middle for their weak pieces

export const floorY = (level: LevelDef, floor: FloorId): number => level.floors[floor].y;

/** Height of the first surface at or below a point (free-form maps). */
export function surfaceBelow(level: LevelDef, x: number, y: number): number {
  let best = 0;
  for (const s of [...level.solids.slice(3), ...(level.platforms ?? [])]) if (x >= s.x0 && x <= s.x1 && s.y1 <= y + 0.1 && s.y1 > best) best = s.y1;
  return best;
}

/** The top floor: the roof of a siege building. */
export const topFloor = (level: LevelDef): FloorId => level.floors.length - 1;

/** Floor index for a grounded y position. */
export function floorFromY(level: LevelDef, y: number): FloorId {
  if (level.freeform) {
    let k = 0;
    level.floors.forEach((f, i) => { if (f.y <= y + 0.1) k = i; });
    return k;
  }
  return Math.max(0, Math.min(topFloor(level), Math.round(y / 4)));
}
