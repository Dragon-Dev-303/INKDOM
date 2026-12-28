import type { AABB, MapId, Vec2 } from '../sim/types';
import { CASTLE, HOTEL, OFFICE, SKYSCRAPER, WAREHOUSE } from './buildings';
import { BRIDGES } from './bridges';
import { SKYFLAG } from './skyflag';
import { LASTSLICE } from './lastslice';
import { MONDAY } from '../story/monday';
import { SOCK } from '../story/sock';
import { GRANDMA } from '../story/grandma';
import { CHICKEN } from '../story/chicken';
import { WIFI } from '../story/wifi';
import { HOMEWORK } from '../story/homework';
import { PIRATE } from '../story/pirate';
import { VAMPIRE } from '../story/vampire';
import { GYM } from '../story/gym';
import { ORIGIN_BUILDS } from '../story/origins';
import type { CharacterId } from '../config/characters';
import { BUILDING, type LevelDef, type NavEdge, type NavNode } from './building';

/**
 * Battlefields (INKDOM_Game_Modes_Plan.md §4.4). Every map follows the engine conventions the
 * physics and navigation rely on: floor n stands at y = 4n, each floor is one contiguous x-range,
 * stairs are 45° and 4 m high, the first three solids are the ground and the two world walls.
 * `validateLevel` (tests) checks reachability from every team spawn.
 */

const box = (x0: number, y0: number, x1: number, y1: number): AABB => ({ x0, y0, x1, y1 });
const p = (x: number, y: number): Vec2 => ({ x, y });
const node = (id: string, name: string, x: number, floor: 0 | 1 | 2): NavNode => ({ id, name, x, y: floor * 4, floor });
const walk = (a: string, b: string): NavEdge => ({ a, b, type: 'walk' });
const stair = (a: string, b: string, ref: number): NavEdge => ({ a, b, type: 'stair', ref });
const drop = (a: string, b: string, dir: 1 | -1): NavEdge => ({ a, b, type: 'drop', oneWay: true, dir });

/** Deterministic skyline blocks across [x0, x1] (background only). */
function skyline(x0: number, x1: number, seed: number): [number, number][] {
  const out: [number, number][] = [];
  let s = seed;
  for (let x = x0; x < x1; x += 2.6) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    out.push([x, 5 + (s % 900) / 100]);
  }
  return out;
}

/** Mirror a list of [x, y] spawn points to the other side of x = 0. */
const mirror = (pts: Vec2[]): Vec2[] => pts.map((q) => p(-q.x, q.y));

// ---------------------------------------------------------------------------------------------
// Ink Pit: a compact arena for duels and free-for-alls. Ground floor plus a central platform.
// ---------------------------------------------------------------------------------------------
const arenaWest = [p(-12, 0), p(-13, 0), p(-11, 0), p(-14, 0)];
export const ARENA: LevelDef = {
  id: 'arena',
  name: 'Ink Pit',
  blurb: 'A tight sunken arena with a raised centre platform. Nowhere to hide.',
  bounds: box(-15, -1, 15, 12),
  camera: box(-15, -1, 15, 10),
  building: box(-7, 0, 7, 4),
  interiors: [box(-7, 0, 7, 3.7)],
  solids: [
    box(-15.4, -1, 15.4, 0),
    box(-15.4, -1, -15, 30),
    box(15, -1, 15.4, 30),
    box(-6, 3.7, 6, 4),
  ],
  floors: [
    { id: 0, name: 'PIT', y: 0, x0: -14.6, x1: 14.6 },
    { id: 1, name: 'PLATFORM', y: 4, x0: -5.7, x1: 5.7 },
  ],
  stairs: [
    { id: 'S1', foot: p(-10, 0), top: p(-6, 4), footFloor: 0, topFloor: 1 },
    { id: 'S2', foot: p(10, 0), top: p(6, 4), footFloor: 0, topFloor: 1 },
  ],
  ladders: [],
  openings: [],
  doors: [],
  windows: [],
  pockets: [],
  nav: {
    nodes: [
      node('A1', 'West edge', -13, 0), node('A2', 'West stair foot', -10, 0), node('A3', 'Pit centre', 0, 0),
      node('A4', 'East stair foot', 10, 0), node('A5', 'East edge', 13, 0),
      node('A6', 'West stair top', -6, 1), node('A7', 'Platform', 0, 1), node('A8', 'East stair top', 6, 1),
    ],
    edges: [
      walk('A1', 'A2'), walk('A2', 'A3'), walk('A3', 'A4'), walk('A4', 'A5'), walk('A6', 'A7'), walk('A7', 'A8'),
      stair('A2', 'A6', 0), stair('A4', 'A8', 1),
      drop('A6', 'A2', -1), drop('A8', 'A4', 1),
    ],
  },
  spawns: {
    ATTACKER: arenaWest,
    DEFENDER: mirror(arenaWest),
    EMERALD: [p(-3, 4), p(-4, 4), p(-2, 4), p(-5, 4)],
    AMBER: [p(3, 4), p(4, 4), p(2, 4), p(5, 4)],
  },
  skyline: skyline(-15, 15, 7),
};

// ---------------------------------------------------------------------------------------------
// Foundry Yard: symmetric capture-the-flag map. Ground yard, long catwalk, central furnace deck.
// ---------------------------------------------------------------------------------------------
const foundryWest = [p(-21, 0), p(-20, 0), p(-22, 0), p(-19.5, 0)];
export const FOUNDRY: LevelDef = {
  id: 'foundry',
  name: 'Foundry Yard',
  blurb: 'Twin flag bases at the yard gates, a long catwalk and a furnace deck in the middle.',
  bounds: box(-23, -1, 23, 13),
  camera: box(-23, -1, 23, 11),
  building: box(-14.5, 0, 14.5, 4),
  interiors: [box(-14.5, 0, 14.5, 3.7), box(-4.5, 4, 4.5, 7.7)],
  solids: [
    box(-23.4, -1, 23.4, 0),
    box(-23.4, -1, -23, 30),
    box(23, -1, 23.4, 30),
    box(-14, 3.7, 14, 4),
    box(-4, 7.7, 4, 8),
  ],
  floors: [
    { id: 0, name: 'YARD', y: 0, x0: -22.6, x1: 22.6 },
    { id: 1, name: 'CATWALK', y: 4, x0: -13.7, x1: 13.7 },
    { id: 2, name: 'FURNACE', y: 8, x0: -3.7, x1: 3.7 },
  ],
  stairs: [
    { id: 'S1', foot: p(-18, 0), top: p(-14, 4), footFloor: 0, topFloor: 1 },
    { id: 'S2', foot: p(18, 0), top: p(14, 4), footFloor: 0, topFloor: 1 },
    { id: 'S3', foot: p(-8, 4), top: p(-4, 8), footFloor: 1, topFloor: 2 },
    { id: 'S4', foot: p(8, 4), top: p(4, 8), footFloor: 1, topFloor: 2 },
  ],
  ladders: [],
  openings: [],
  doors: [],
  windows: [],
  pockets: [],
  nav: {
    nodes: [
      node('G1', 'West base', -21, 0), node('G2', 'West stair foot', -18, 0), node('G3', 'Yard', 0, 0),
      node('G4', 'East stair foot', 18, 0), node('G5', 'East base', 21, 0),
      node('C1', 'West catwalk end', -14, 1), node('C2', 'West furnace stair', -8, 1), node('C3', 'Catwalk centre', 0, 1),
      node('C4', 'East furnace stair', 8, 1), node('C5', 'East catwalk end', 14, 1),
      node('T1', 'Furnace west', -4, 2), node('T2', 'Furnace deck', 0, 2), node('T3', 'Furnace east', 4, 2),
    ],
    edges: [
      walk('G1', 'G2'), walk('G2', 'G3'), walk('G3', 'G4'), walk('G4', 'G5'),
      walk('C1', 'C2'), walk('C2', 'C3'), walk('C3', 'C4'), walk('C4', 'C5'),
      walk('T1', 'T2'), walk('T2', 'T3'),
      stair('G2', 'C1', 0), stair('G4', 'C5', 1), stair('C2', 'T1', 2), stair('C4', 'T3', 3),
      drop('C1', 'G2', -1), drop('C5', 'G4', 1), drop('T1', 'C2', -1), drop('T3', 'C4', 1),
    ],
  },
  spawns: {
    ATTACKER: foundryWest,
    DEFENDER: mirror(foundryWest),
    EMERALD: [p(-11, 4), p(-10, 4), p(-12, 4), p(-9.5, 4)],
    AMBER: [p(11, 4), p(10, 4), p(12, 4), p(9.5, 4)],
  },
  ctfBases: { ATTACKER: p(-21.5, 0), DEFENDER: p(21.5, 0) },
  skyline: skyline(-23, 23, 19),
  labelX: 22.6,
};

// ---------------------------------------------------------------------------------------------
// Market District: the city map. Wide street, a row of rooftops and the clock tower in the middle.
// ---------------------------------------------------------------------------------------------
const cityWest = [p(-25, 0), p(-24, 0), p(-26, 0), p(-23, 0)];
export const CITY: LevelDef = {
  id: 'city',
  name: 'Market District',
  blurb: 'A city street with a rooftop row and the clock tower: three control points to hold.',
  bounds: box(-27, -1, 27, 16),
  camera: box(-27, -1, 27, 14),
  building: box(-16.5, 0, 16.5, 4),
  interiors: [box(-16.5, 0, 16.5, 3.7), box(-5.5, 4, 5.5, 7.7), box(-1.2, 8, 1.2, 11.5)],
  solids: [
    box(-27.4, -1, 27.4, 0),
    box(-27.4, -1, -27, 30),
    box(27, -1, 27.4, 30),
    box(-16, 3.7, 16, 4),
    box(-5, 7.7, 5, 8),
  ],
  floors: [
    { id: 0, name: 'STREET', y: 0, x0: -26.6, x1: 26.6 },
    { id: 1, name: 'ROOFTOPS', y: 4, x0: -15.7, x1: 15.7 },
    { id: 2, name: 'TOWER', y: 8, x0: -4.7, x1: 4.7 },
  ],
  stairs: [
    { id: 'S1', foot: p(-20, 0), top: p(-16, 4), footFloor: 0, topFloor: 1 },
    { id: 'S2', foot: p(20, 0), top: p(16, 4), footFloor: 0, topFloor: 1 },
    { id: 'S3', foot: p(-9, 4), top: p(-5, 8), footFloor: 1, topFloor: 2 },
    { id: 'S4', foot: p(9, 4), top: p(5, 8), footFloor: 1, topFloor: 2 },
  ],
  ladders: [],
  openings: [],
  doors: [],
  windows: [],
  pockets: [],
  nav: {
    nodes: [
      node('G1', 'West gate', -25, 0), node('G2', 'West stair foot', -20, 0), node('G3', 'Market', 0, 0),
      node('G4', 'East stair foot', 20, 0), node('G5', 'East gate', 25, 0),
      node('R1', 'West roof end', -16, 1), node('R2', 'West rooftops', -12, 1), node('R3', 'West tower stair', -9, 1),
      node('R4', 'Roof centre', 0, 1), node('R5', 'East tower stair', 9, 1), node('R6', 'East rooftops', 12, 1),
      node('R7', 'East roof end', 16, 1),
      node('T1', 'Tower west', -5, 2), node('T2', 'Clock tower', 0, 2), node('T3', 'Tower east', 5, 2),
    ],
    edges: [
      walk('G1', 'G2'), walk('G2', 'G3'), walk('G3', 'G4'), walk('G4', 'G5'),
      walk('R1', 'R2'), walk('R2', 'R3'), walk('R3', 'R4'), walk('R4', 'R5'), walk('R5', 'R6'), walk('R6', 'R7'),
      walk('T1', 'T2'), walk('T2', 'T3'),
      stair('G2', 'R1', 0), stair('G4', 'R7', 1), stair('R3', 'T1', 2), stair('R5', 'T3', 3),
      drop('R1', 'G2', -1), drop('R7', 'G4', 1), drop('T1', 'R3', -1), drop('T3', 'R5', 1),
    ],
  },
  spawns: {
    ATTACKER: cityWest,
    DEFENDER: mirror(cityWest),
    EMERALD: [p(-7, 4), p(-6, 4), p(-8, 4), p(-6.5, 4)],
    AMBER: [p(7, 4), p(6, 4), p(8, 4), p(6.5, 4)],
  },
  ctfBases: { ATTACKER: p(-24.5, 0), DEFENDER: p(24.5, 0) },
  zones: [
    { id: 'W', name: 'West Rooftops', rect: box(-14, 4, -10, 6), floor: 1 },
    { id: 'C', name: 'Clock Tower', rect: box(-2, 8, 2, 10), floor: 2 },
    { id: 'E', name: 'East Rooftops', rect: box(10, 4, 14, 6), floor: 1 },
  ],
  skyline: skyline(-27, 27, 31),
  labelX: 26.6,
};

/** Every battlefield. */
export const MAPS: Record<MapId, LevelDef> = {
  tower: BUILDING, arena: ARENA, foundry: FOUNDRY, city: CITY,
  office: OFFICE, hotel: HOTEL, warehouse: WAREHOUSE, castle: CASTLE, skyscraper: SKYSCRAPER,
  skyflag: SKYFLAG, bridges: BRIDGES, lastslice: LASTSLICE,
  monday: MONDAY.level, sock: SOCK.level, grandma: GRANDMA.level, chicken: CHICKEN.level, wifi: WIFI.level, homework: HOMEWORK.level, pirate: PIRATE.level, vampire: VAMPIRE.level, gym: GYM.level,
  ...(Object.fromEntries(ORIGIN_BUILDS.map((b) => [b.story.map, b.level])) as Record<`origin-${CharacterId}`, LevelDef>),
};

/** Siege buildings, in the order they are offered. */
export const SIEGE_MAPS: readonly MapId[] = ['office', 'tower', 'warehouse', 'castle', 'hotel', 'skyscraper'];

export function getLevel(id: MapId | string | undefined): LevelDef {
  return MAPS[(id ?? 'tower') as MapId] ?? BUILDING;
}
