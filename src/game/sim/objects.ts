import { getMove } from '../combat/moves';
import { TUNING } from '../config/tuning';
import type { DecorKind, LevelDef } from '../level/building';
import { applyShotHit, isAlive, isInvulnerable, startMove } from './combat';
import { partsOf } from './damage';
import type { Fighter, GameEvent, MatchState } from './types';

/**
 * Room objects as weapons (sieges). The grab key lifts the light piece of furniture next to the
 * fighter; the next press throws it. Tall, heavy pieces are pushed over onto whoever stands there.
 * A used piece leaves its place (health GONE) until a defender rebuilds it.
 */
const O = TUNING.objects;
export const GONE = -1;

/** Light pieces and the damage they do when thrown. */
const LIGHT: Partial<Record<DecorKind, number>> = {
  chair: 11, plant: 10, lamp: 9, nightstand: 12, boxes: 11, crate: 15, armchair: 16, coffeeTable: 13, tv: 16, chest: 15,
  waterCooler: 14, toilet: 15, washbasin: 13, barrel: 14,
};
/** Anything bigger only ever comes down through a hole in the floor: a bed, a piano… */
const BIG = 28;
const HEAVY: readonly DecorKind[] = ['bookcase', 'fridge', 'wardrobe', 'dresser', 'vending', 'server', 'shelf', 'armor'];

export interface GrabSpot { part: number; kind: DecorKind; heavy: boolean; x: number }

/** The piece this fighter would take or push from here. */
export function grabSpot(state: MatchState, level: LevelDef, f: Fighter, reach: number = O.reach): GrabSpot | null {
  if (!state.parts.length || f.mode !== 'GROUND' || !f.grounded || f.carry >= 0) return null;
  let best: GrabSpot | null = null;
  let bestGap = Infinity;
  partsOf(level).forEach((p, i) => {
    if (p.decor === undefined || p.floor !== f.floor || state.parts[i] <= 0 || Math.abs(p.rect.y0 - f.pos.y) > 0.3) return;
    const { kind, x } = level.decor![p.decor];
    const heavy = HEAVY.includes(kind);
    if (!heavy && !LIGHT[kind]) return;
    const gap = Math.max(p.rect.x0 - f.pos.x, f.pos.x - p.rect.x1, 0) + Math.abs(x - f.pos.x) * 0.1 + (heavy ? 0.2 : 0);
    if (gap <= reach && gap < bestGap) { bestGap = gap; best = { part: i, kind, heavy, x }; }
  });
  return best;
}

export const kindOf = (level: LevelDef, part: number): DecorKind | null => {
  const d = partsOf(level)[part]?.decor;
  return d === undefined ? null : level.decor![d].kind;
};

/** Grab key (or any attack while carrying). True when the press was used up. Also runs in online prediction. */
export function handleObject(state: MatchState, level: LevelDef, f: Fighter, grab: boolean, attack: boolean, events: GameEvent[]): boolean {
  if (f.carry >= 0) {
    if (!grab && !attack) return false;
    startMove(state, f, getMove(kindOf(level, f.carry) === 'barrel' ? 'object_barrel' : 'object_throw')!, events);
    f.inputLog = [];
    return true;
  }
  if (!grab) return false;
  const s = grabSpot(state, level, f);
  if (!s) return false;
  if (s.heavy) {
    if (Math.abs(s.x - f.pos.x) > 0.15) f.facing = s.x > f.pos.x ? 1 : -1;
    startMove(state, f, getMove('object_push')!, events);
  } else {
    f.carry = s.part;
    state.parts[s.part] = GONE;
    events.push({ type: 'PICKUP', fighter: f.id, part: s.part });
  }
  return true;
}

/** Share of the throw's damage this piece does. */
export const weightOf = (level: LevelDef, part: number): number => (LIGHT[kindOf(level, part) ?? 'chair'] ?? BIG) / getMove('object_throw')!.hit.damage;

/** Server side of a tick: heavy pieces fall over, and whoever is hit drops what they carry. */
export function tickObjects(state: MatchState, level: LevelDef, events: GameEvent[]): void {
  if (!state.parts.length) return;
  for (const f of state.fighters) {
    if (f.carry >= 0 && (f.action === 'HITSTUN' || f.action === 'KNOCKDOWN' || f.action === 'GUARDBREAK' || f.action === 'DEAD')) {
      f.carry = -1;
      events.push({ type: 'BREAK', part: 'furniture', x: f.pos.x, y: f.pos.y + 1.6 });
    }
    const push = f.action === 'ATTACK' && f.moveId === 'object_push' ? getMove('object_push')! : null;
    if (!push || f.hitstop > 0 || f.actionTick !== push.frames.startup) continue;
    const s = grabSpot(state, level, f, O.reach + 0.4);
    if (!s?.heavy) continue;
    state.parts[s.part] = 0;
    const from = s.x - f.facing * 0.6;
    const to = s.x + f.facing * O.toppleLength;
    events.push({ type: 'TOPPLE', part: s.part, x: s.x + f.facing, y: f.pos.y + 0.6 });
    for (const v of state.fighters) {
      if (v.team === f.team || !isAlive(v) || isInvulnerable(v, state.tick) || Math.abs(v.pos.y - f.pos.y) > 1.2) continue;
      if (v.pos.x < Math.min(from, to) || v.pos.x > Math.max(from, to)) continue;
      applyShotHit(state, f, v, push, f.facing, 1, events);
    }
  }
}
