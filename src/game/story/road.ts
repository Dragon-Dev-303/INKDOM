import type { BotTypeId } from '../config/botTypes';
import type { CharacterId } from '../config/characters';
import type { LessonId } from './lessons';
import type { LevelDef } from '../level/building';
import type { AABB, MapId, Vec2, WeaponId } from '../sim/types';
import type { BossDef, Chapter, Fight, Foe, Hazard, Line, Npc, Prop, Story, StoryLook } from './types';

/**
 * Builds a story from a script. The script lists pieces of road from left to right; this works out
 * the ground, the platforms, the ladders, where everybody stands and the way through (for the tests).
 *
 * Lines are written "H 😴 text" (hero), "B 👑 text" (boss) or "😂 text" (one of the enemies).
 * Limits: jump up 1.4, across 2.4 (with gravity 0.4: up 2.8).
 */
export type FoeSpec = [type: BotTypeId, weapon: WeaponId, face: string, hp?: number, scale?: number];
type Thin = [dx: number, dy: number, w: number];

interface Ground {
  /** Height change at the start of this piece. */
  up?: number;
  /** Solid rock this far above the ground. */
  roof?: number;
  thin?: Thin[];
  props?: [icon: string, size: number][];
  npc?: [face: string, shirt: string, icon: string, text: string];
}
export type Piece =
  | (Ground & { go: number })
  | (Ground & { fight: number; intro: string[]; waves: FoeSpec[][] })
  | (Ground & { boss: number; intro: string[] })
  /** A hole. `up` = how much higher the other side is. */
  | { gap: number; up?: number; kind: Hazard['kind'] }
  /** Platforms over something nasty: [distance (negative = back to the left), height change, width]. `to` = the ground after them. */
  | { hop: Thin[]; to: [dx: number, dy: number]; kind: Hazard['kind'] }
  | { ladder: number }
  | { stairs: number }
  /** Zigzag up a wall: an even number of platforms, `rise` apart. */
  | { tower: number; rise?: number };

export interface ChapterScript {
  title: string; sub: string; look: StoryLook; decor?: string[]; weapon: WeaponId; gravity?: number; wind?: number; grip?: number;
  lessons?: LessonId[]; becomes?: CharacterId;
  lines: string[]; taunts: string[]; ouch: string[]; road: Piece[];
}
export interface BossScript {
  name: string; face: string; scale: number; hp: number; weapon: WeaponId;
  phases: { at: number; weapon: WeaponId; gift: WeaponId; lines: string[]; helpers: FoeSpec[] }[];
  ending: string[];
}
export interface Script { id: string; map: MapId; name: string; blurb: string; y: number; chapters: ChapterScript[]; boss: BossScript }
export interface Waypoint extends Vec2 { ladder?: boolean }
export interface Built { story: Story; level: LevelDef; way: Waypoint[] }

const WHO = { H: 'HERO', F: 'FOE', B: 'BOSS' } as const;
export function line(s: string): Line {
  const parts = s.split(' ');
  const who = parts[0] in WHO ? WHO[parts.shift() as keyof typeof WHO] : 'FOE';
  return { who, face: parts.shift() ?? '', text: parts.join(' ') };
}
const r2 = (n: number) => Math.round(n * 100) / 100;
const box = (x0: number, y0: number, x1: number, y1: number): AABB => ({ x0: r2(x0), y0: r2(y0), x1: r2(x1), y1: r2(y1) });
const thin = (x0: number, w: number, y: number): AABB => box(x0, y - 0.28, x0 + w, y);
const foeAt = ([type, weapon, face, hp = 0.6, scale]: FoeSpec, x: number, y: number): Foe => ({ type, weapon, x: r2(x), y, face, hp, ...(scale ? { scale } : {}) });

export function buildStory(s: Script): Built {
  const ground: AABB[] = [];
  const platforms: AABB[] = [];
  const ladders: LevelDef['ladders'] = [];
  const hazards: Hazard[] = [];
  const npcs: Npc[] = [];
  const props: Prop[] = [];
  const way: Waypoint[] = [];
  let x = 0;
  let y = s.y;
  let bossAt: Vec2 = { x: 0, y: 0 };
  let ends: [number, number] = [0, 0];
  const pool = (x0: number, x1: number, low: number, kind: Hazard['kind']) => hazards.push({ ...box(x0, 0, x1, Math.max(0.6, low - 3)), kind });

  const lay = (p: Ground, len: number) => {
    y = r2(y + (p.up ?? 0));
    ground.push(box(x, 0, x + len, y));
    if (p.roof) ground.push(box(x, y + p.roof, x + len, y + p.roof + 12));
    for (const [dx, dy, w] of p.thin ?? []) platforms.push(thin(x + dx, w, y + dy));
    p.props?.forEach(([icon, size], i, all) => props.push({ x: r2(x + (len * (i + 0.5)) / all.length), y, icon, size }));
    if (p.npc) npcs.push({ x: r2(x + len * 0.6), y, face: p.npc[0], shirt: p.npc[1], lines: [{ face: p.npc[2], text: p.npc[3] }] });
    way.push({ x: r2(x + 1), y }, { x: r2(x + len - 0.5), y });
  };

  const chapters: Chapter[] = s.chapters.map((c, n) => {
    const first = c.road[0];
    const y0 = r2(y + ('up' in first ? first.up ?? 0 : 0));
    const fights: Fight[] = [];
    const x0 = n ? r2(x + 0.4) : 0;
    const start = { x: r2(x + (n ? 1.5 : 3)), y: y0 };
    for (const [i, p] of c.road.entries()) {
      // A climb ends at the edge of the next ground, on its height.
      const after = c.road[i + 1] ?? s.chapters[n + 1]?.road[0];
      if (('ladder' in p || 'tower' in p) && !(after && ('go' in after || 'fight' in after || 'stairs' in after) && !('up' in after))) throw new Error(`${s.id}: no ground after the climb in ${c.title}`);
      if ('go' in p) { lay(p, p.go); x += p.go; }
      else if ('fight' in p || 'boss' in p) {
        const len = 'fight' in p ? p.fight : p.boss;
        lay(p, len);
        const [a, b] = [r2(x + 0.3), r2(x + len - 0.3)];
        if ('boss' in p) { bossAt = { x: r2(x + len * 0.58), y }; ends = [r2(a + 4), r2(b - 2)]; }
        fights.push({
          x0: a, x1: b, check: { x: r2(x + 2), y }, intro: p.intro.map(line), ...('boss' in p ? { boss: true } : {}),
          // They come from ahead; from the second wave on, the last one comes from behind.
          waves: 'fight' in p ? p.waves.map((w, k) => w.map((f, i) => foeAt(f, k > 0 && w.length > 1 && i === w.length - 1 ? a + 1.4 : b - 1.2 - i * 1.9, y))) : [],
        });
        x += len;
      } else if ('gap' in p) {
        pool(x, x + p.gap, Math.min(y, y + (p.up ?? 0)), p.kind);
        x += p.gap;
        y = r2(y + (p.up ?? 0));
      } else if ('hop' in p) {
        const from = x;
        let [l, r, low] = [x, x, y];
        for (const [dx, dy, w] of p.hop) {
          y = r2(y + dy);
          low = Math.min(low, y);
          [l, r] = dx >= 0 ? [r + dx, r + dx + w] : [l + dx - w, l + dx];
          platforms.push(thin(l, w, y));
          way.push({ x: r2((l + r) / 2), y });
        }
        x = r + p.to[0];
        y = r2(y + p.to[1]);
        pool(from, x, Math.min(low, y), p.kind);
      } else if ('ladder' in p) {
        const lx = r2(x - 0.6);
        const top = r2(y + p.ladder);
        ladders.push({ id: `L${ladders.length + 1}`, x: lx, y0: y, y1: r2(top + 1), topExit: { x: lx, y: r2(top + 1) }, bottomFloor: 0, topFloor: 0, free: true });
        way.push({ x: lx, y: r2(top + 0.5), ladder: true });
        y = top;
      } else if ('stairs' in p) {
        for (let i = 0; i < p.stairs; i++) { lay({ up: 1.2 }, 2.6); x += 2.6; }
      } else {
        const rise = p.rise ?? 1.25;
        ground.push(box(x, 0, x + 9.4, y));
        way.push({ x: r2(x + 0.8), y });
        for (let i = 0; i < p.tower; i++) {
          const px = x + (i % 2 ? 5.2 : 1);
          platforms.push(thin(px, 2.6, y + rise * (i + 1)));
          way.push({ x: r2(px + 1.3), y: r2(y + rise * (i + 1)) });
        }
        x += 9.4;
        y = r2(y + rise * (p.tower + 1));
      }
    }
    return {
      title: c.title, sub: c.sub, x0, start, look: c.look, weapon: c.weapon, lines: c.lines.map(line), taunts: c.taunts.map(line), ouch: c.ouch.map(line), fights,
      ...(c.lessons ? { lessons: c.lessons } : {}), ...(c.becomes ? { becomes: c.becomes } : {}),
      ...(c.decor ? { decor: c.decor } : {}), ...(c.gravity ? { gravity: c.gravity } : {}), ...(c.wind ? { wind: c.wind } : {}), ...(c.grip ? { grip: c.grip } : {}),
    };
  });

  const W = r2(x);
  const top = Math.max(...[...ground, ...platforms].map((b) => b.y1)) + 14;
  const heights = [...new Set([0, ...ground.map((b) => b.y1), ...platforms.map((b) => b.y1)])].sort((a, b) => a - b);
  const boss: BossDef = {
    ...s.boss, at: bossAt, ending: s.boss.ending.map(line),
    phases: s.boss.phases.map((p) => ({ ...p, lines: p.lines.map(line), helpers: p.helpers.map((h, i) => foeAt(h, ends[i % 2] + (i > 1 ? 1.5 : 0), bossAt.y)) })),
  };
  return {
    way,
    story: { id: s.id, map: s.map, chapters, boss, npcs, props, hazards },
    level: {
      id: s.map, name: s.name, blurb: s.blurb, freeform: true,
      bounds: box(0, -1, W, top), camera: box(0, -1, W, top), building: box(0, 0, W, 8), interiors: [],
      solids: [box(-0.4, -1, W + 0.4, 0), box(-0.4, -1, 0, top + 30), box(W, -1, W + 0.4, top + 30), ...ground],
      platforms,
      floors: heights.map((h, id) => ({ id, name: `${h} m`, y: h, x0: 0.4, x1: W - 0.4 })),
      stairs: [], ladders, openings: [], doors: [], windows: [], pockets: [], nav: { nodes: [], edges: [] },
      spawns: { ATTACKER: [chapters[0].start], DEFENDER: [bossAt] },
    },
  };
}
