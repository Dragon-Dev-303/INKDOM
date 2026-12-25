import { TUNING } from '../config/tuning';
import { fighterKit } from '../config/botTypes';
import type { GateDef, LevelDef } from '../level/building';
import { decorWidth, isTall } from '../level/furnish';
import type { AABB, Fighter, FloorId, GameEvent, MatchState } from './types';

/**
 * Damage to the building in a siege, and its repair.
 * - Walls, windows and furniture lose health to swings, stray bullets, blasts and falling bodies.
 *   They never block anybody; a wrecked floor makes the door out of it weaker.
 * - Defenders hold the repair key next to something damaged to mend it. A door can be mended as
 *   long as it still stands; a broken door stays broken, so a lost floor is lost.
 */
const D = TUNING.damage;

export type PartKind = 'wall' | 'window' | 'furniture' | 'slab';
export interface BuildingPart {
  kind: PartKind;
  floor: FloorId;
  rect: AABB;
  hp: number;
  /** Index into level.decor for furniture. */
  decor?: number;
}

const cache = new WeakMap<LevelDef, readonly BuildingPart[]>();

/** Everything in a building that can break; state.parts holds the health of each, same index. */
export function partsOf(level: LevelDef): readonly BuildingPart[] {
  let parts = cache.get(level);
  if (parts) return parts;
  const list: BuildingPart[] = [];
  level.floors.slice(0, -1).forEach((fl, floor) => {
    // The ground floor includes the street: only what is inside has walls.
    const x0 = Math.max(fl.x0, level.building.x0);
    const step = (Math.min(fl.x1, level.building.x1) - x0) / D.wallsPerFloor;
    for (let i = 0; i < D.wallsPerFloor; i++) {
      list.push({ kind: 'wall', floor, hp: D.wallHp, rect: { x0: x0 + step * i, y0: fl.y, x1: x0 + step * (i + 1), y1: fl.y + 3.6 } });
    }
  });
  for (const p of level.panes ?? []) list.push({ kind: 'window', floor: p.floor, rect: p.rect, hp: D.windowHp });
  (level.decor ?? []).forEach((d, decor) => {
    const w = decorWidth(d.kind);
    if (!w) return; // on the wall or ceiling: goes with its piece of wall
    const tall = isTall(d.kind);
    list.push({ kind: 'furniture', floor: Math.round(d.y / 4), decor, hp: tall ? D.tallFurnitureHp : D.furnitureHp, rect: { x0: d.x - w / 2, y0: d.y, x1: d.x + w / 2, y1: d.y + (tall ? 2.2 : 1) } });
  });
  for (const s of level.slabs ?? []) list.push({ kind: 'slab', floor: s.floor, rect: s.rect, hp: D.slabHp });
  parts = list;
  cache.set(level, parts);
  return parts;
}

/** Index of breakable floor piece `i` among the parts (they come last). */
export const slabPart = (level: LevelDef, i: number): number => partsOf(level).length - (level.slabs?.length ?? 0) + i;

/** Broken open? The limit sits on a step of the online encoding, so both sides always agree. */
export function isSlabOpen(state: MatchState, level: LevelDef, i: number): boolean {
  const hp = state.parts[slabPart(level, i)];
  return hp !== undefined && hp <= D.slabHp * D.slabOpenBelow + 1e-6;
}

export const initParts = (state: MatchState, level: LevelDef): number[] => (state.doors.length ? partsOf(level).map((p) => p.hp) : []);

/** Share of a floor that is still intact, 1 = as new. */
export function floorCondition(state: MatchState, level: LevelDef, floor: number): number {
  let hp = 0;
  let max = 0;
  if (state.parts.length) partsOf(level).forEach((p, i) => { if (p.floor === floor && p.kind !== 'slab') { hp += Math.max(0, state.parts[i]); max += p.hp; } });
  return max ? hp / max : 1;
}

/** Extra damage a door takes because the floor in front of it is wrecked. */
export const doorWeakness = (state: MatchState, level: LevelDef, g: GateDef): number =>
  (g.from < 0 ? 1 : 1 + D.doorWeakness * (1 - floorCondition(state, level, g.from)));

/** Damage everything the area touches. `power` = damage at full strength. */
export function damageParts(state: MatchState, level: LevelDef, area: AABB, by: Fighter | undefined, power: number, events: GameEvent[], walls = true): void {
  if (!state.parts.length) return;
  // Defenders are careful in their own house.
  const amount = power * (by?.team === 'DEFENDER' ? D.ownHouse : 1);
  partsOf(level).forEach((p, i) => {
    const hp = state.parts[i];
    if (hp <= 0 || (p.kind === 'wall' && !walls)) return;
    if (p.kind === 'slab' && !walls) return;
    const r = p.rect;
    if (area.x0 > r.x1 || area.x1 < r.x0 || area.y0 > r.y1 || area.y1 < r.y0) return;
    state.parts[i] = Math.max(0, hp - amount);
    if (p.kind === 'slab') {
      const limit = p.hp * D.slabOpenBelow + 1e-6;
      if (hp > limit && state.parts[i] <= limit) events.push({ type: 'BREAK', part: 'slab', x: (r.x0 + r.x1) / 2, y: r.y1, by: by?.id ?? -1 });
      return;
    }
    if (state.parts[i] > 0) return;
    const x = Math.max(r.x0, Math.min(r.x1, (area.x0 + area.x1) / 2));
    events.push({ type: 'BREAK', part: p.kind, x, y: p.kind === 'wall' ? Math.max(r.y0 + 0.8, Math.min(r.y1 - 0.4, (area.y0 + area.y1) / 2)) : (r.y0 + r.y1) / 2 });
  });
}

const around = (x: number, y: number, r: number): AABB => ({ x0: x - r, y0: y - r, x1: x + r, y1: y + r });
export const damageAt = (state: MatchState, level: LevelDef, x: number, y: number, radius: number, by: Fighter | undefined, power: number, events: GameEvent[]): void =>
  damageParts(state, level, around(x, y, radius), by, power, events);

/** A floor has fallen: its windows go with the door. */
export function shatterWindows(state: MatchState, level: LevelDef, floor: number): void {
  if (state.parts.length) partsOf(level).forEach((p, i) => { if (p.kind === 'window' && p.floor === floor) state.parts[i] = 0; });
}

// ---------------- repair ----------------
export interface RepairSpot { door: number; part: number; x: number; hp: number; maxHp: number }

const gapTo = (x: number, r: AABB) => Math.max(r.x0 - x, x - r.x1, 0);
const isWhole = (hp: number, max: number) => hp >= max - 1e-6;

/** What this defender could mend from where they stand: a door first, then the closest damaged thing. */
export function repairSpot(state: MatchState, level: LevelDef, f: Fighter): RepairSpot | null {
  if (f.team !== 'DEFENDER' || !state.parts.length || f.mode !== 'GROUND' || !f.grounded || f.action !== 'NONE') return null;
  const y = level.floors[f.floor]?.y ?? 0;
  if (Math.abs(f.pos.y - y) > 0.2) return null;
  for (let i = 0; i < state.doors.length; i++) {
    const d = state.doors[i];
    const g = level.gates![i];
    if (d.state === 'BROKEN' || isWhole(d.hp, d.maxHp) || Math.max(0, g.from) !== f.floor || gapTo(f.pos.x, g.rect) > D.repairReach) continue;
    return { door: i, part: -1, x: (g.rect.x0 + g.rect.x1) / 2, hp: d.hp, maxHp: d.maxHp };
  }
  let best: RepairSpot | null = null;
  let bestGap = Infinity;
  partsOf(level).forEach((p, i) => {
    if (p.floor !== f.floor || isWhole(state.parts[i], p.hp)) return;
    const mid = (p.rect.x0 + p.rect.x1) / 2;
    if (gapTo(f.pos.x, p.rect) > (p.kind === 'wall' ? 0 : D.repairReach)) return;
    // Things in front of the wall come first.
    const gap = Math.abs(f.pos.x - mid) + (p.kind === 'wall' ? 10 : 0);
    if (gap < bestGap) { bestGap = gap; best = { door: -1, part: i, x: mid, hp: Math.max(0, state.parts[i]), maxHp: p.hp }; }
  });
  return best;
}

/** Every defender who is repairing adds to what they stand at. */
export function repairBuilding(state: MatchState, level: LevelDef, events: GameEvent[]): void {
  for (const f of state.fighters) {
    if (!f.repairing) continue;
    const s = repairSpot(state, level, f);
    if (!s) { f.repairing = false; continue; }
    const hp = Math.min(s.maxHp, s.hp + ((s.door >= 0 ? D.repairDoorPerSecond : D.repairPerSecond) * fighterKit(f).repair) / 60);
    if (s.door >= 0) state.doors[s.door].hp = hp; else state.parts[s.part] = hp;
    if (isWhole(hp, s.maxHp)) events.push({ type: 'REPAIRED', by: f.id, door: s.door, x: s.x, y: f.pos.y + 1.4 });
  }
}

/** Repair kit: everything on the floor as new, and a good part of its door. False = nothing to mend. */
export function repairFloor(state: MatchState, level: LevelDef, f: Fighter, doorShare: number, events: GameEvent[]): boolean {
  if (f.team !== 'DEFENDER' || !state.parts.length) return false;
  let mended = false;
  state.doors.forEach((d, i) => {
    if (d.state === 'BROKEN' || Math.max(0, level.gates![i].from) !== f.floor || isWhole(d.hp, d.maxHp)) return;
    d.hp = Math.min(d.maxHp, d.hp + d.maxHp * doorShare);
    mended = true;
  });
  partsOf(level).forEach((p, i) => {
    if (p.floor !== f.floor || isWhole(state.parts[i], p.hp)) return;
    state.parts[i] = p.hp;
    mended = true;
  });
  if (mended) events.push({ type: 'REPAIRED', by: f.id, door: -1, x: f.pos.x, y: f.pos.y + 1.4 });
  return mended;
}

/** AI: where a defender with nobody to fight goes to mend the floor it is on; null = nothing worth it. */
export function repairGoal(state: MatchState, level: LevelDef, f: Fighter): { floor: FloorId; x: number } | null {
  if (f.team !== 'DEFENDER' || !state.parts.length || f.mode !== 'GROUND') return null;
  if (state.fighters.some((o) => o.team === 'ATTACKER' && o.action !== 'DEAD' && o.floor === f.floor && o.pos.x > level.building.x0)) return null;
  const { x0, x1 } = level.floors[f.floor];
  const at = (x: number) => ({ floor: f.floor, x: Math.max(x0 + 0.3, Math.min(x1 - 0.3, x)) });
  for (let i = 0; i < state.doors.length; i++) {
    const d = state.doors[i];
    const g = level.gates![i];
    if (Math.max(0, g.from) === f.floor && d.state !== 'BROKEN' && d.hp < d.maxHp * (f.repairing ? 1 : 0.9)) return at(g.from < 0 ? g.rect.x1 + 0.6 : (g.dir > 0 ? g.rect.x0 : g.rect.x1) - g.dir * 0.6);
  }
  let best: number | null = null;
  let bestGap = Infinity;
  partsOf(level).forEach((p, i) => {
    if (p.floor !== f.floor || state.parts[i] >= p.hp * (f.repairing ? 0.999 : D.aiRepairBelow)) return;
    if (p.kind === 'slab') {
      // From the edge, never standing on it.
      const edge = f.pos.x < (p.rect.x0 + p.rect.x1) / 2 ? p.rect.x0 - 0.7 : p.rect.x1 + 0.7;
      const gap = Math.abs(edge - f.pos.x) + ((f.id + i) % 3) * 1.5;
      if (gap < bestGap) { bestGap = gap; best = edge; }
      return;
    }
    const x = Math.max(p.rect.x0 + 0.2, Math.min(p.rect.x1 - 0.2, p.kind === 'wall' ? f.pos.x : (p.rect.x0 + p.rect.x1) / 2));
    // Several bots spread over the room instead of queueing at one chair.
    const gap = Math.abs(x - f.pos.x) + ((f.id + i) % 3) * 1.5;
    if (gap < bestGap) { bestGap = gap; best = x; }
  });
  return best === null ? null : at(best);
}
