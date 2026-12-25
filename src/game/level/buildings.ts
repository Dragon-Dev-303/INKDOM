import { TUNING } from '../config/tuning';
import type { AABB, FloorId, Vec2 } from '../sim/types';
import { furnish, type RoomSpec } from './furnish';
import { withRopes } from './ropes';
import { withSlabs } from './slabs';
import type { DecorDef, GateDef, LevelDef, LevelTheme, NavEdge, NavNode, StairDef } from './building';

/**
 * Siege buildings of any size. The layout is The Tower's, stretched: the stairs switch sides on every
 * floor, so attackers cross the whole floor to reach the next door. Every floor has two windows, a door
 * closes every staircase, and an outside ladder leads to F2. The left wall always stands at x = 0.
 */
export interface BuildingSpec {
  id: string;
  name: string;
  blurb: string;
  /** Fighting floors under the roof. */
  floors: number;
  /** Inside width in metres (The Tower: 24). */
  width: number;
  /** Door strength compared with The Tower. */
  doorScale: number;
  /** Suggested battle length. */
  siegeSeconds: number;
  theme: LevelTheme;
  /** One room per floor, from the ground up. */
  rooms: RoomSpec[];
}

const box = (x0: number, y0: number, x1: number, y1: number): AABB => ({ x0, y0, x1, y1 });
const H = 4;

/** Strength of door `i` of `n`, along the same curve as The Tower's five doors. */
function doorHp(i: number, n: number, scale: number): number {
  const base = TUNING.doors.hp;
  const t = (i / (n - 1)) * (base.length - 1);
  const a = Math.floor(t);
  const b = Math.min(base.length - 1, a + 1);
  return Math.round(((base[a] + (base[b] - base[a]) * (t - a)) * scale) / 10) * 10;
}

export function makeBuilding(spec: BuildingSpec): LevelDef {
  const { width: W, floors: N } = spec;
  const roofY = N * H;
  /** Stairs i goes from floor i to i + 1: on the right from even floors, on the left from odd ones. */
  const right = (i: number) => i % 2 === 0;
  const stairs: StairDef[] = Array.from({ length: N }, (_, i) => ({
    id: `S${i + 1}`, footFloor: i, topFloor: i + 1,
    foot: { x: right(i) ? W - 4 : 4, y: i * H }, top: { x: right(i) ? W - 8 : 8, y: (i + 1) * H },
  }));
  const floors = Array.from({ length: N + 1 }, (_, k) => ({
    id: k, name: k === N ? 'ROOF' : `F${k + 1}`, y: k * H,
    x0: k === 0 ? -11.6 : right(k - 1) ? 0.5 : 8.3,
    x1: k > 0 && right(k - 1) ? W - 8.3 : W - 0.4,
  }));
  const pocketAt = (k: number, y1: number) => (right(k - 1) ? box(W - 4, k * H - 0.3, W, y1) : box(0, k * H - 0.3, 4, y1));
  const pockets = Array.from({ length: N - 1 }, (_, i) => pocketAt(i + 1, (i + 2) * H));
  const slabs = Array.from({ length: N }, (_, i) => (right(i) ? box(0, (i + 1) * H - 0.3, W - 8, (i + 1) * H) : box(8, (i + 1) * H - 0.3, W, (i + 1) * H)));
  const openings = Array.from({ length: N }, (_, i) => (right(i) ? box(W - 8, (i + 1) * H - 0.3, W - 4, (i + 1) * H) : box(4, (i + 1) * H - 0.3, 8, (i + 1) * H)));

  // The last staircase ends in a small housing on the roof; the flag stands on the open part.
  const houseRight = right(N - 1);
  const housing = houseRight ? box(W - 9.8, roofY, W, roofY + 3.3) : box(0, roofY, 9.8, roofY + 3.3);
  const roofDoor = houseRight ? box(W - 9.8, roofY, W - 9.4, roofY + 2.6) : box(9.4, roofY, 9.8, roofY + 2.6);
  const flagX = houseRight ? (W - 9.8) / 2 : (W + 9.8) / 2;

  const gates: GateDef[] = [{ id: 'G1', name: 'Front door', rect: box(-0.4, 0, 0, 2.6), from: -1, to: 0, dir: 1, hp: doorHp(0, N + 1, spec.doorScale) }];
  for (let i = 0; i < N; i++) {
    const y = i * H;
    gates.push({
      id: `G${i + 2}`, name: `F${i + 1} door`, from: i, to: i + 1, dir: right(i) ? 1 : -1, hp: doorHp(i + 1, N + 1, spec.doorScale),
      rect: right(i) ? box(W - 7.05, y, W - 6.7, y + 2.6) : box(6.7, y, 7.05, y + 2.6),
    });
  }

  // Waypoints, floor by floor from left to right.
  const nodes: NavNode[] = [];
  const edges: NavEdge[] = [];
  const mid = (k: number) => (k === N ? flagX : k === 0 ? W / 2 : (floors[k].x0 + floors[k].x1) / 2);
  for (let k = 0; k <= N; k++) {
    const row: NavNode[] = [];
    const add = (id: string, name: string, x: number) => row.push({ id: `${id}${k}`, name: `${floors[k].name} ${name}`, x, y: k * H, floor: k });
    if (k === 0) { add('A', 'attacker spawn', -7); add('L', 'ladder bottom', -1); add('D', 'front door', 0.6); }
    if (k === 1) add('L', 'ladder top', 0.8);
    if (k > 0) add('T', 'stair top', stairs[k - 1].top.x);
    add('M', 'middle', mid(k));
    if (k < N) add('S', 'stair foot', stairs[k].foot.x);
    if (k < N && right(k)) add('B', 'back', W - 1.5);
    row.sort((a, b) => a.x - b.x);
    row.forEach((n, i) => { if (i) edges.push({ a: row[i - 1].id, b: n.id, type: 'walk' }); });
    nodes.push(...row);
  }
  for (let i = 0; i < N; i++) {
    edges.push({ a: `S${i}`, b: `T${i + 1}`, type: 'stair', ref: i });
    edges.push({ a: `T${i + 1}`, b: `S${i}`, type: 'drop', oneWay: true, dir: right(i) ? 1 : -1 });
  }
  edges.push({ a: 'L0', b: 'L1', type: 'ladder', ref: 0 });

  // Two windows on every floor, wider in wider buildings.
  const half = 1.2 + (W - 24) * 0.035;
  const paneX = [W * 0.38, W * 0.62];
  const panes = Array.from({ length: N }, (_, k) => paneX.map((x) => ({ floor: k as FloorId, rect: box(x - half, k * H + 1.3, x + half, k * H + 3) }))).flat();

  // Furniture keeps clear of the stairs and the doors; one more piece stands in the corner behind the stairs.
  const decor: DecorDef[] = Array.from({ length: N }, (_, k) => furnish(
    spec.rooms[k % spec.rooms.length], k * H,
    right(k) ? (k === 0 ? 1 : 8.7) : 8.4, right(k) ? W - 8.2 : W - 8.4,
    panes.filter((p) => p.floor === k).map((p) => p.rect), right(k) ? W - 1.8 : 2.2,
  )).flat();

  const spread = (x: number): Vec2[] => [0, -2, 2, -1].map((d) => ({ x: x + d, y: (N - 1) * H }));
  const skyline: [number, number][] = [];
  for (let x = -12, s = W * 7 + N; x < W + 2; x += 2.6) { s = (s * 1103515245 + 12345) & 0x7fffffff; skyline.push([x, 5 + (s % 900) / 100]); }

  return withSlabs(withRopes({
    id: spec.id, name: spec.name, blurb: spec.blurb,
    siegeOnly: true, siegeSeconds: spec.siegeSeconds, theme: spec.theme, decor,
    bounds: box(-12, -1, W + 2, roofY + 5),
    camera: box(-12, -1, W + 2, roofY + 4.2),
    building: box(0, 0, W, roofY),
    pit: box(W + 0.4, -1, W + 2, 1.5),
    solids: [
      box(-12.4, -1, W + 2.4, 0), box(-12.4, -1, -12, roofY + 14), box(W + 2, -1, W + 2.4, roofY + 14),
      box(-0.4, 2.6, 0, 4), box(-0.4, 6.4, 0, roofY + 1.2), box(W, 0, W + 0.4, roofY + 1.2),
      ...slabs, ...pockets,
      houseRight ? box(W - 4, roofY - 0.3, W, roofY + 3.3) : box(0, roofY - 0.3, 4, roofY + 3.3),
      box(housing.x0, roofY + 3, housing.x1, roofY + 3.3),
      box(roofDoor.x0, roofY + 2.6, roofDoor.x1, roofY + 3),
    ],
    floors, stairs,
    ladders: [{ id: 'L1', x: -1, y0: 0, y1: 4, topExit: { x: 0.8, y: 4 }, bottomFloor: 0, topFloor: 1 }],
    openings,
    doors: [{ id: 'D1', rect: box(-0.4, 0, 0, 2.6) }, { id: 'D2', rect: roofDoor }],
    windows: [box(-0.4, 4, 0, 6.4)],
    panes, gates, pockets, housing,
    garrison: floors.map((_, k) => mid(k)),
    nav: { nodes, edges },
    spawns: { ATTACKER: [-7, -8.5, -5.5, -10].map((x) => ({ x, y: 0 })), DEFENDER: spread(mid(N - 1)) },
    flagZone: box(flagX - 3, roofY, flagX + 3, roofY + 2),
    flagPoleX: flagX,
    homeAnchors: { 1: { floor: 1, x: mid(1) }, 2: { floor: 2, x: mid(2) }, 3: { floor: N, x: flagX } },
    skyline,
    labelX: W + 0.7,
  }));
}

export const OFFICE = makeBuilding({
  id: 'office', name: 'Office Block', blurb: 'Wide open floors full of desks. Room to run, nowhere to hide from a sniper.',
  floors: 5, width: 36, doorScale: 0.75, siegeSeconds: 420,
  theme: { interior: '#2f3a48', wall: '#64748b', slab: '#475569', pocket: '#3b4757', pocketLine: '#566579', glass: '#3f6d92', accent: '#38bdf8' },
  rooms: [
    { floor: ['sofa', 'coffeeTable', 'armchair', 'plant', 'desk', 'vending', 'waterCooler'], wall: ['painting', 'clock'], corner: 'plant' }, // Lobby
    { floor: ['desk', 'desk', 'bookcase', 'plant', 'desk', 'waterCooler'], wall: ['clock', 'painting'], corner: 'boxes' }, // Open office
    { floor: ['kitchen', 'fridge', 'dining', 'dining', 'vending', 'plant'], wall: ['wallShelf', 'clock'], corner: 'boxes' }, // Canteen
    { floor: ['server', 'desk', 'server', 'server', 'boxes', 'desk'], wall: ['lampHang', 'clock'], corner: 'server' }, // Server room
    { floor: ['bookcase', 'desk', 'armchair', 'lamp', 'sofa', 'coffeeTable', 'piano', 'plant'], wall: ['painting'], corner: 'bookcase' }, // Boss's office
  ],
});

export const HOTEL = makeBuilding({
  id: 'hotel', name: 'Grand Hotel', blurb: 'Six floors of bedrooms under a red-carpet lobby. Pillow fights not included.',
  floors: 6, width: 32, doorScale: 0.9, siegeSeconds: 420,
  theme: { interior: '#40303a', wall: '#8a6a5c', slab: '#7a4b45', pocket: '#4d3b40', pocketLine: '#6d555a', glass: '#4b4f7d', accent: '#fbbf24' },
  rooms: [
    { floor: ['sofa', 'coffeeTable', 'armchair', 'lamp', 'piano', 'fireplace', 'plant'], wall: ['chandelier', 'painting'], corner: 'plant' }, // Lobby
    { floor: ['dining', 'plant', 'dining', 'kitchen', 'fridge'], wall: ['chandelier', 'wallShelf'], corner: 'boxes' }, // Restaurant
    { floor: ['bed', 'nightstand', 'armchair', 'wardrobe', 'tv', 'plant'], wall: ['painting'], corner: 'wardrobe' }, // Bedroom
    { floor: ['bath', 'washbasin', 'toilet', 'plant', 'chair', 'dresser'], wall: ['mirror', 'clock'], corner: 'plant' }, // Bathroom
    { floor: ['nightstand', 'bed', 'bed', 'dresser', 'wardrobe', 'lamp'], wall: ['painting', 'mirror'], corner: 'dresser' }, // Family room
    { floor: ['sofa', 'coffeeTable', 'tv', 'bed', 'nightstand', 'fireplace', 'plant'], wall: ['chandelier', 'painting'], corner: 'bookcase' }, // Suite
  ],
});

export const WAREHOUSE = makeBuilding({
  id: 'warehouse', name: 'Warehouse', blurb: 'Only three floors, but twice as wide as the Tower. Long sight lines: bring a gun.',
  floors: 3, width: 48, doorScale: 1.4, siegeSeconds: 300,
  theme: { interior: '#38352c', wall: '#7a7466', slab: '#8a6b3a', pocket: '#474236', pocketLine: '#676050', glass: '#5b6d66', accent: '#f59e0b' },
  rooms: [
    { floor: ['boxes', 'shelf', 'crate', 'barrel', 'workbench', 'boxes', 'shelf', 'crate'], wall: ['lampHang'], corner: 'crate' }, // Loading hall
    { floor: ['workbench', 'shelf', 'barrel', 'boxes', 'workbench', 'chair', 'shelf'], wall: ['lampHang', 'clock'], corner: 'shelf' }, // Workshop
    { floor: ['desk', 'sofa', 'tv', 'kitchen', 'fridge', 'dining', 'vending', 'crate', 'boxes', 'shelf'], wall: ['lampHang', 'clock'], corner: 'boxes' }, // Staff floor
  ],
});

export const CASTLE = makeBuilding({
  id: 'castle', name: 'Stone Castle', blurb: 'Four great halls behind heavy doors. Slow to break, glorious to hold.',
  floors: 4, width: 42, doorScale: 1.3, siegeSeconds: 420,
  theme: { interior: '#33323d', wall: '#7d7a86', slab: '#5e5a68', pocket: '#45434f', pocketLine: '#5f5c6b', glass: '#7a5a34', accent: '#ef4444' },
  rooms: [
    { floor: ['armor', 'barrel', 'crate', 'pillar', 'chest', 'armor', 'barrel'], wall: ['torch', 'banner'], corner: 'barrel' }, // Armoury
    { floor: ['feast', 'fireplace', 'pillar', 'barrel', 'feast', 'armor'], wall: ['chandelier', 'torch', 'banner'], corner: 'barrel' }, // Feast hall
    { floor: ['bed', 'nightstand', 'fireplace', 'armchair', 'wardrobe', 'chest', 'dresser', 'bath'], wall: ['torch', 'painting'], corner: 'chest' }, // Bedchamber
    { floor: ['pillar', 'throne', 'armor', 'chest', 'pillar', 'feast', 'plant'], wall: ['banner', 'torch'], corner: 'armor' }, // Throne room
  ],
});

export const SKYSCRAPER = makeBuilding({
  id: 'skyscraper', name: 'Skyscraper', blurb: 'Eight floors straight up. The longest climb in the city.',
  floors: 8, width: 28, doorScale: 0.7, siegeSeconds: 600,
  theme: { interior: '#26313f', wall: '#4d6a85', slab: '#35506a', pocket: '#2e3e50', pocketLine: '#466079', glass: '#2f86a8', accent: '#a78bfa' },
  rooms: [
    { floor: ['sofa', 'coffeeTable', 'plant', 'vending', 'armchair'], wall: ['painting', 'clock'], corner: 'plant' }, // Lobby
    { floor: ['desk', 'desk', 'server', 'waterCooler', 'bookcase'], wall: ['clock', 'painting'], corner: 'server' }, // Office
    { floor: ['sofa', 'coffeeTable', 'tv', 'armchair', 'lamp', 'bookcase'], wall: ['painting'], corner: 'plant' }, // Living room
    { floor: ['kitchen', 'dining', 'fridge', 'chair'], wall: ['wallShelf', 'clock'], corner: 'boxes' }, // Kitchen
    { floor: ['bed', 'nightstand', 'wardrobe', 'dresser', 'chair'], wall: ['painting', 'mirror'], corner: 'wardrobe' }, // Bedroom
    { floor: ['bath', 'washbasin', 'toilet', 'plant', 'dresser'], wall: ['mirror'], corner: 'plant' }, // Bathroom
    { floor: ['desk', 'armchair', 'bookcase', 'lamp', 'plant'], wall: ['painting', 'wallShelf'], corner: 'bookcase' }, // Study
    { floor: ['piano', 'sofa', 'fireplace', 'coffeeTable', 'plant', 'tv'], wall: ['chandelier', 'painting'], corner: 'plant' }, // Penthouse
  ],
});
