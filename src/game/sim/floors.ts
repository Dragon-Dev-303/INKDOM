import type { LevelDef } from '../level/building';
import { isSlabOpen, partsOf, slabPart } from './damage';
import type { AABB, GameEvent, MatchState } from './types';

/**
 * Holes in the floor (level/slabs.ts). The health of each weak piece is part of the building damage;
 * below a third or so it is open. Physics works on a copy of the level with the holes cut out.
 */
const views = new WeakMap<LevelDef, Map<string, LevelDef>>();

/** Indexes into level.slabs of the open holes. */
export function openSlabs(state: MatchState, level: LevelDef): number[] {
  if (!state.parts.length || !level.slabs?.length) return [];
  return level.slabs.flatMap((_, i) => (isSlabOpen(state, level, i) ? [i] : []));
}

/** The level as bodies and bullets meet it now. Same object as `level` while nothing is broken. */
export function solidView(state: MatchState, level: LevelDef): LevelDef {
  const open = openSlabs(state, level);
  if (!open.length) return level;
  let byKey = views.get(level);
  if (!byKey) { byKey = new Map(); views.set(level, byKey); }
  const key = open.join();
  let v = byKey.get(key);
  if (!v) {
    let solids: AABB[] = level.solids;
    for (const i of open) {
      const h = level.slabs![i].rect;
      solids = solids.flatMap((s) => (Math.abs(s.y1 - h.y1) > 1e-6 || s.x0 > h.x0 || s.x1 < h.x1 ? [s] : [{ ...s, x1: h.x0 }, { ...s, x0: h.x1 }].filter((p) => p.x1 - p.x0 > 1e-6)));
    }
    v = { ...level, solids };
    byKey.set(key, v);
  }
  return v;
}

/** Open holes on a floor. */
export const holesOn = (state: MatchState, level: LevelDef, floor: number): AABB[] =>
  openSlabs(state, level).filter((i) => level.slabs![i].floor === floor).map((i) => level.slabs![i].rect);

/** The nearest place to stand on a floor that is not over a hole. */
export function firmX(state: MatchState, level: LevelDef, floor: number, x: number): number {
  for (const h of holesOn(state, level, floor)) {
    if (x > h.x0 - 0.35 && x < h.x1 + 0.35) return x < (h.x0 + h.x1) / 2 ? h.x0 - 0.5 : h.x1 + 0.5;
  }
  return x;
}

/** Break a piece open at once (floor bomb). */
export function breakSlab(state: MatchState, level: LevelDef, i: number, by: number, events: GameEvent[]): void {
  const part = slabPart(level, i);
  if (part < 0 || isSlabOpen(state, level, i)) return;
  state.parts[part] = 0;
  const r = level.slabs![i].rect;
  events.push({ type: 'BREAK', part: 'slab', x: (r.x0 + r.x1) / 2, y: r.y1, by });
}

/** Furniture on a piece that broke this tick comes down on whoever is below. `from` = first event of the tick. */
export function dropFurniture(state: MatchState, level: LevelDef, events: readonly GameEvent[], from: number): void {
  const end = events.length;
  for (let n = from; n < end; n++) {
    const e = events[n];
    if (e.type !== 'BREAK' || e.part !== 'slab') continue;
    const slab = level.slabs?.find((s) => Math.abs(s.rect.y1 - e.y) < 0.1 && e.x > s.rect.x0 && e.x < s.rect.x1);
    if (!slab) continue;
    partsOf(level).forEach((p, i) => {
      const mid = (p.rect.x0 + p.rect.x1) / 2;
      if (p.kind !== 'furniture' || p.floor !== slab.floor || state.parts[i] <= 0 || mid < slab.rect.x0 || mid > slab.rect.x1) return;
      state.parts[i] = 0;
      // Falls as a thrown object: it hits the enemies of whoever broke the floor.
      state.shots.push({ id: state.nextShot++, owner: Math.max(0, e.by ?? 0), move: 'object_throw', x: mid, y: e.y + 0.5, px: mid, py: e.y + 0.5, vx: 0, vy: -7, left: 90, prop: i });
    });
  }
}
