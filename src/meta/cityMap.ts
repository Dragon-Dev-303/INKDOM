/**
 * The street map of a city, made from its name and always the same: blocks between bent streets, a
 * river with a few bridges, parks and a harbour. The 30 buildings stand in blocks of their own, and
 * main roads join them at random, but so that every building can be reached. Pure; drawn by CityMap.tsx.
 */
import { BUILDINGS_PER_CITY, seeded } from './world';

export interface Pt { x: number; y: number }
/** A main road between two buildings (numbers in the city's list). */
export interface CityLink { a: number; b: number; path: string }
export interface CityMapDef {
  sites: { x: number; y: number; /** Outline of the block. */ block: string }[];
  links: CityLink[];
  streets: string; avenues: string; bridges: string; river: string; sea: string;
  blocks: string; parks: string;
  /** Back to front, one entry per row of blocks: walls first, then the roofs by colour. */
  houses: { walls: string; roofs: string[] }[];
  trees: Pt[];
}

export const MAP_W = 1600;
export const MAP_H = 1000;
const COLS = 15;
const ROWS = 8;
const ROOFS = 4;

const n0 = Math.round;
const at = (p: Pt) => `${n0(p.x)} ${n0(p.y)}`;
const poly = (pts: Pt[]) => `M${pts.map(at).join('L')}Z`;
const line = (pts: Pt[]) => `M${pts.map(at).join('L')}`;
const mix = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
/** A soft line through points. */
const soft = (p: Pt[]) => `M${at(p[0])}${p.slice(1, -1).map((q, i) => `Q${at(q)} ${at(mix(q, p[i + 2], i === p.length - 3 ? 1 : 0.5))}`).join('')}`;

const made = new Map<string, CityMapDef>();
/** `id` = city id; private worlds share the map of their city. */
export function cityMap(id: string): CityMapDef {
  const name = id.slice(id.indexOf('~') + 1);
  let m = made.get(name);
  if (!m) made.set(name, (m = make(name)));
  return m;
}

function make(name: string): CityMapDef {
  const r = seeded(`map:${name}`);
  const chance = (p: number) => r.next() < p;
  const shuffle = <T,>(a: T[]): T[] => { for (let i = a.length - 1; i > 0; i--) { const j = r.int(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // Crossings: a grid, bent until it looks grown.
  const W = COLS + 1;
  const ph = [r.next() * 6, r.next() * 6, r.next() * 6, r.next() * 6];
  const node: Pt[] = [];
  for (let y = 0; y <= ROWS; y++) for (let x = 0; x <= COLS; x++) {
    const bx = -60 + (x * (MAP_W + 120)) / COLS;
    const by = 46 + y * 102;
    node.push({ x: bx + 40 * Math.sin(by / 185 + ph[0]) + 15 * Math.sin(bx / 170 + ph[1]) + r.int(-9, 9), y: by + 25 * Math.sin(bx / 235 + ph[2]) + 9 * Math.sin(by / 120 + ph[3]) + r.int(-8, 8) });
  }
  const N = (x: number, y: number) => y * W + x;
  const cellOf = (i: number) => ({ x: i % COLS, y: Math.floor(i / COLS) });
  const quad = (i: number): Pt[] => { const { x, y } = cellOf(i); return [node[N(x, y)], node[N(x + 1, y)], node[N(x + 1, y + 1)], node[N(x, y + 1)]]; };
  const center = (i: number): Pt => { const q = quad(i); return mix(mix(q[0], q[2], 0.5), mix(q[1], q[3], 0.5), 0.5); };
  const inner = (q: Pt[], by: number): Pt[] => { const c = mix(mix(q[0], q[2], 0.5), mix(q[1], q[3], 0.5), 0.5); return q.map((p) => ({ x: p.x + Math.sign(c.x - p.x) * by, y: p.y + Math.sign(c.y - p.y) * by })); };

  // The river takes one column of blocks.
  const riverCol = r.int(4, 5) + (chance(0.5) ? 5 : 0);
  const riverPts = Array.from({ length: ROWS + 1 }, (_, y) => mix(node[N(riverCol, y)], node[N(riverCol + 1, y)], 0.5));
  const river = soft([{ x: riverPts[0].x - 30, y: -60 }, ...riverPts, { x: riverPts[ROWS].x + 14, y: MAP_H + 60 }]);
  const inRiver = (i: number) => i % COLS === riverCol;

  // Blocks: buildings first, then parks; the rest is houses.
  const cells = Array.from({ length: COLS * ROWS }, (_, i) => i);
  const free = shuffle(cells.filter((i) => !inRiver(i) && i % COLS > 0 && i % COLS < COLS - 1));
  let picked: number[] = [];
  for (let gap = 2.3; picked.length < BUILDINGS_PER_CITY; gap -= 0.15) {
    picked = [];
    for (const i of free) {
      const c = cellOf(i);
      if (picked.length < BUILDINGS_PER_CITY && picked.every((j) => Math.hypot(cellOf(j).x - c.x, cellOf(j).y - c.y) >= gap)) picked.push(i);
    }
  }
  // Number one, the command center, stands closest to the middle.
  const mid = { x: MAP_W / 2, y: MAP_H * 0.46 };
  picked.sort((a, b) => dist(center(a), mid) - dist(center(b), mid));
  picked = [picked[0], ...shuffle(picked.slice(1))];
  const taken = new Set(picked);
  const park = new Set<number>();
  const joined: [number, number][] = [];
  for (const i of free) {
    if (park.size >= 9) break;
    if (taken.has(i) || park.has(i)) continue;
    park.add(i);
    const next = i + 1;
    if ((next % COLS) && !inRiver(next) && !taken.has(next) && !park.has(next)) { park.add(next); joined.push([N(next % COLS, Math.floor(next / COLS)), N(next % COLS, Math.floor(next / COLS) + 1)]); }
  }

  // Streets. Some are missing, as in every town, but nobody is cut off.
  const key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const edges = new Map<string, [number, number]>();
  const add = (a: number, b: number) => edges.set(key(a, b), [a, b]);
  for (let y = 0; y <= ROWS; y++) for (let x = 0; x <= COLS; x++) { if (x < COLS) add(N(x, y), N(x + 1, y)); if (y < ROWS) add(N(x, y), N(x, y + 1)); }
  const nextTo = () => { const m = new Map<number, number[]>(); for (const [a, b] of edges.values()) { m.set(a, [...(m.get(a) ?? []), b]); m.set(b, [...(m.get(b) ?? []), a]); } return m; };
  const whole = () => { const m = nextTo(); const seen = new Set([0]); const todo = [0]; while (todo.length) for (const b of m.get(todo.pop()!) ?? []) if (!seen.has(b)) { seen.add(b); todo.push(b); } return seen.size === node.length; };
  const keep = new Set<string>();
  for (const i of picked) { const { x, y } = cellOf(i); for (const [a, b] of [[N(x, y), N(x + 1, y)], [N(x + 1, y), N(x + 1, y + 1)], [N(x, y + 1), N(x + 1, y + 1)], [N(x, y), N(x, y + 1)]]) keep.add(key(a, b)); }
  const drop = (k: string) => { const e = edges.get(k); if (!e || keep.has(k)) return; edges.delete(k); if (!whole()) edges.set(k, e); };
  const across = Array.from({ length: ROWS + 1 }, (_, y) => key(N(riverCol, y), N(riverCol + 1, y)));
  for (const [a, b] of joined) drop(key(a, b));
  for (const y of [0, 2, 3, 5, 7]) drop(across[y]);
  for (const k of shuffle([...edges.keys()])) if (!across.includes(k) && Math.min(...edges.get(k)!) < N(0, ROWS) && chance(0.26)) drop(k);
  // A few streets cut a block in two.
  const cut = new Set<number>();
  for (const i of shuffle(cells.filter((c) => !inRiver(c) && !taken.has(c) && !park.has(c))).slice(0, 9)) { const { x, y } = cellOf(i); cut.add(i); if (chance(0.5)) add(N(x, y), N(x + 1, y + 1)); else add(N(x + 1, y), N(x, y + 1)); }

  // Which buildings have a road to each other: near ones with nobody between them, some left out at random.
  const pos = picked.map(center);
  const pairs: { a: number; b: number; d: number }[] = [];
  for (let a = 0; a < pos.length; a++) for (let b = a + 1; b < pos.length; b++) {
    const m = mix(pos[a], pos[b], 0.5);
    const d = dist(pos[a], pos[b]);
    if (pos.every((p, i) => i === a || i === b || dist(p, m) >= d / 2)) pairs.push({ a, b, d });
  }
  const group = pos.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i])));
  const roads = pairs.sort((p, q) => p.d - q.d).filter(({ a, b }) => { const [x, y] = [root(a), root(b)]; if (x !== y) { group[x] = y; return true; } return chance(0.5); });

  // Every road takes the shortest way through the streets from front door to front door, and likes to share a main road.
  const near = nextTo();
  const main = new Set<string>();
  const doors = new Map<string, string>();
  const corners = (i: number) => { const { x, y } = cellOf(picked[i]); return [N(x, y + 1), N(x + 1, y + 1)]; };
  const door = (i: number) => { const [p, q] = corners(i); return mix(node[p], node[q], 0.5); };
  const links = roads.map(({ a, b }): CityLink => {
    const cost = new Map<number, number>(corners(a).map((c) => [c, dist(node[c], door(a))]));
    const from = new Map<number, number>();
    const open = new Set(cost.keys());
    const goal = new Set(corners(b));
    let end = -1;
    while (open.size) {
      let c = -1;
      for (const o of open) if (c < 0 || cost.get(o)! < cost.get(c)!) c = o;
      open.delete(c);
      if (goal.has(c)) { end = c; break; }
      for (const t of near.get(c) ?? []) {
        const v = cost.get(c)! + dist(node[c], node[t]) * (main.has(key(c, t)) ? 0.75 : 1);
        if (v < (cost.get(t) ?? Infinity)) { cost.set(t, v); from.set(t, c); open.add(t); }
      }
    }
    const way = [end];
    while (from.has(way[0])) way.unshift(from.get(way[0])!);
    way.slice(1).forEach((c, i) => main.add(key(c, way[i])));
    doors.set(`${a}-${way[0]}`, line([door(a), node[way[0]]])); doors.set(`${b}-${end}`, line([door(b), node[end]]));
    return { a, b, path: line([door(a), ...way.map((c) => node[c]), door(b)]) };
  });

  const paths = (want: (k: string) => boolean) => [...edges].filter(([k]) => want(k)).map(([, [a, b]]) => line([node[a], node[b]])).join('');
  // Houses: every other block is divided into lots; a lot is a roof over a front wall.
  const houses = Array.from({ length: ROWS }, (_, y) => {
    let walls = '';
    const roofs: string[] = Array(ROOFS).fill('');
    for (let x = 0; x < COLS; x++) {
      const i = y * COLS + x;
      if (inRiver(i) || taken.has(i) || park.has(i) || cut.has(i)) continue;
      const q = inner(quad(i), 14);
      const [nx, ny] = [r.int(2, 4), r.int(2, 3)];
      const P = (u: number, v: number) => mix(mix(q[0], q[1], u), mix(q[3], q[2], u), v);
      for (let v = 0; v < ny; v++) for (let u = 0; u < nx; u++) {
        if (chance(0.13)) continue;
        const g = 0.05;
        const f = [P(u / nx + g, v / ny + g * 1.6), P((u + 1) / nx - g, v / ny + g * 1.6), P((u + 1) / nx - g, (v + 1) / ny - g), P(u / nx + g, (v + 1) / ny - g)];
        const h = r.int(4, 13);
        const up = f.map((p) => ({ x: p.x, y: p.y - h }));
        walls += poly([up[0], up[1], f[1], f[2], f[3], f[0]]);
        roofs[r.int(0, ROOFS - 1)] += poly(up);
      }
    }
    return { walls, roofs };
  });
  const trees: Pt[] = [];
  const plant = (i: number, n: number) => { const q = inner(quad(i), 22); for (let k = 0; k < n; k++) trees.push(mix(mix(q[0], q[1], r.next()), mix(q[3], q[2], r.next()), r.next())); };
  for (const i of park) plant(i, 11);
  for (const i of cut) plant(i, 5);
  trees.sort((a, b) => a.y - b.y);
  const shore = Array.from({ length: W }, (_, x) => ({ x: node[N(x, ROWS)].x, y: node[N(x, ROWS)].y + 34 + r.int(-5, 8) }));
  return {
    sites: picked.map((i, k) => ({ x: n0(pos[k].x), y: n0(pos[k].y), block: poly(inner(quad(i), 13)) })),
    links, river,
    streets: paths(() => true), avenues: paths((k) => main.has(k)) + [...doors.values()].join(''), bridges: across.filter((k) => edges.has(k)).map((k) => { const [a, b] = edges.get(k)!; return line([mix(node[a], node[b], 0.12), mix(node[a], node[b], 0.88)]); }).join(''),
    sea: `${soft([{ x: -120, y: shore[0].y }, ...shore, { x: MAP_W + 120, y: shore[COLS].y }])}V${MAP_H + 60}H-120Z`,
    blocks: cells.filter((i) => !inRiver(i) && !park.has(i) && !taken.has(i)).map((i) => poly(inner(quad(i), 7))).join(''),
    parks: [...park, ...cut].map((i) => poly(inner(quad(i), 7))).join('') + joined.map(([a, b]) => { const [p, q] = [node[a], node[b]]; return poly([{ x: p.x - 9, y: p.y + 9 }, { x: p.x + 9, y: p.y + 9 }, { x: q.x + 9, y: q.y - 9 }, { x: q.x - 9, y: q.y - 9 }]); }).join(''),
    houses, trees,
  };
}

/** Buildings one road away, as numbers in the city's list. */
export const neighbours = (m: CityMapDef, i: number): number[] => m.links.flatMap((l) => (l.a === i ? [l.b] : l.b === i ? [l.a] : []));
