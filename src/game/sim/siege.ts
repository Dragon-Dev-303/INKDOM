import { botKit } from '../config/botTypes';
import { TUNING } from '../config/tuning';
import { topFloor, type GateDef, type LevelDef } from '../level/building';
import { doorWeakness, isSlabOpen, shatterWindows } from './damage';
import { firmX } from './floors';
import type { Fighter, FloorId, GameEvent, MatchState, Vec2 } from './types';

/**
 * Building fight. Every floor is closed by a door the attackers must break:
 * - the front door can be attacked from the start;
 * - an inner door stays LOCKED while a defender is alive on its floor. Once attackers are inside
 *   and every defender there is down, it is UNLOCKED for good and can be smashed;
 * - a fallen defender returns on the floor above the fight, never on the contested floor;
 * - defenders hold the keys: doors never stop them.
 */
const HW = TUNING.movement.bodyHalfWidth;
/** Doors close the whole passage, not just the leaf: nobody jumps over one. */
const PASSAGE_H = 3.6;

const alive = (f: Fighter) => f.action !== 'DEAD';
const midX = (g: GateDef) => (g.rect.x0 + g.rect.x1) / 2;

export const hasDoors = (state: MatchState): boolean => state.doors.length > 0;

/** The entry of a tuning table for this match's team size (bosses per side). */
function byTeamSize(state: MatchState, table: readonly number[]): number {
  return table[Math.min(table.length, state.config.players.filter((p) => p.team === 'DEFENDER').length) - 1] ?? 1;
}

/** Home ground: share of the damage a siege defender takes. */
export function defenderDamage(state: MatchState, f: Fighter): number {
  if (f.team !== 'DEFENDER' || !hasDoors(state)) return 1;
  return byTeamSize(state, TUNING.doors.teamDamageTaken) * (f.isBoss ? 1 : TUNING.doors.guardDamageTaken);
}

export function initDoors(state: MatchState, level: LevelDef): void {
  const gates = state.config.rules.objective === 'SIEGE' ? level.gates ?? [] : [];
  const strength = byTeamSize(state, TUNING.doors.teamDoorHp);
  state.doors = gates.map((g, i) => ({ state: i === 0 ? 'UNLOCKED' : 'LOCKED', hp: g.hp * strength, maxHp: g.hp * strength, hitTick: -1000 }));
}

/** Floor being fought over: the lowest one whose exit is still locked; the roof once none is. */
export function frontFloor(state: MatchState, level: LevelDef): FloorId {
  const i = state.doors.findIndex((d) => d.state === 'LOCKED');
  return i < 0 ? topFloor(level) : Math.max(0, level.gates![i].from) as FloorId;
}

/** Attackers who climbed past the fight: above the lowest floor whose door is still locked. */
export function intruders(state: MatchState, level: LevelDef): Fighter[] {
  if (!hasDoors(state)) return [];
  const front = frontFloor(state, level);
  return state.fighters.filter((f) => f.team === 'ATTACKER' && alive(f) && f.floor > front);
}

/** The flag is chained to the roof door: it can only be taken once that door is broken, from either side. */
export const flagLocked = (state: MatchState): boolean => hasDoors(state) && state.doors[state.doors.length - 1].state !== 'BROKEN';

/** Closed doors as walls for an attacker's path finding. */
export const closedDoors = (state: MatchState, level: LevelDef, f: Fighter): { floor: FloorId; x: number }[] =>
  (f.team !== 'ATTACKER' ? [] : state.doors.flatMap((d, i) => (d.state === 'BROKEN' ? [] : [{ floor: Math.max(0, level.gates![i].from), x: midX(level.gates![i]) }])));

/** Index of the next door in the attackers' way, or -1. */
export const nextDoor = (state: MatchState): number => state.doors.findIndex((d) => d.state !== 'BROKEN');

/** Is (x, y) on the attackers' side of the gate, on its floor? */
function inRoom(g: GateDef, f: Fighter): boolean {
  return f.floor === Math.max(0, g.from) && (midX(g) - f.pos.x) * g.dir > 0;
}

export function defendersInRoom(state: MatchState, g: GateDef): Fighter[] {
  return state.fighters.filter((f) => f.team === 'DEFENDER' && alive(f) && inRoom(g, f));
}

const atGateHeight = (g: GateDef, y: number, h: number) => y >= g.rect.y0 - 0.1 && y < g.rect.y0 + h;

/** A closed door stands between two points on the same floor (no sight, no hits). */
export function doorBetween(state: MatchState, level: LevelDef, a: Vec2, b: Vec2): boolean {
  return state.doors.some((d, i) => {
    if (d.state === 'BROKEN') return false;
    const g = level.gates![i];
    const h = g.rect.y1 - g.rect.y0;
    return atGateHeight(g, a.y, h) && atGateHeight(g, b.y, h) && (a.x - midX(g)) * (b.x - midX(g)) < 0;
  });
}

/** Index of the closed door between two x positions at height y (bullets, blasts), or -1. */
export function closedDoorAt(state: MatchState, level: LevelDef, x0: number, x1: number, y: number): number {
  return state.doors.findIndex((d, i) => d.state !== 'BROKEN' && atGateHeight(level.gates![i], y, PASSAGE_H)
    && (x0 - midX(level.gates![i])) * (x1 - midX(level.gates![i])) <= 0 && x0 !== x1);
}

/** Stop attackers at closed doors, whatever moved them this tick (running, knockback, lunges). */
export function holdAtDoors(state: MatchState, level: LevelDef, who: readonly Fighter[] = state.fighters): void {
  state.doors.forEach((d, i) => {
    if (d.state === 'BROKEN') return;
    const g = level.gates![i];
    for (const f of who) {
      if (f.team !== 'ATTACKER' || f.mode === 'STAIR' || f.mode === 'LADDER' || !atGateHeight(g, f.pos.y, PASSAGE_H)) continue;
      const left = f.prevPos.x < midX(g);
      const limit = left ? g.rect.x0 - HW : g.rect.x1 + HW;
      if (left ? f.pos.x <= limit : f.pos.x >= limit) continue;
      f.pos.x = limit;
      f.vel.x = 0;
    }
  });
}

/** Trained to use the ropes and ladders between the floors. */
export const isClimber = (f: Fighter): boolean => f.isBoss || botKit(f.botType).climbs;

/**
 * May this fighter use ladder `n`? Inside: bosses and Special Forces, at any time. The outside
 * ladder: anyone, but its shutter opens for attackers once the floor it leads to has fallen.
 */
export function ladderOpen(state: MatchState, level: LevelDef, f: Fighter, n = 0): boolean {
  const l = level.ladders[n];
  // The beams of a broken floor: players only (bots know nothing about them).
  if (l?.slab !== undefined) return f.isBoss && state.config.players[f.playerIndex]?.controller === 'HUMAN' && isSlabOpen(state, level, l.slab);
  if (l?.inside) return isClimber(f);
  if (!hasDoors(state) || f.team !== 'ATTACKER') return true;
  const i = level.gates!.findIndex((g) => g.from === l?.topFloor);
  return i < 0 || state.doors[i].state === 'BROKEN';
}

/** The closed door within reach of this attacker (door bomb), or -1. A locked one only from behind. */
export function closedDoorNear(state: MatchState, level: LevelDef, f: Fighter, reach: number): number {
  return state.doors.findIndex((d, i) => {
    const g = level.gates![i];
    if (d.state === 'BROKEN' || Math.max(0, g.from) !== f.floor || Math.abs(f.pos.x - midX(g)) > reach) return false;
    return d.state === 'UNLOCKED' || (f.pos.x - midX(g)) * g.dir > 0;
  });
}

/** One attack landing on a door. */
export function hitDoor(state: MatchState, level: LevelDef, i: number, a: Fighter, damage: number, events: GameEvent[]): void {
  const d = state.doors[i];
  const g = level.gates![i];
  const x = midX(g) - g.dir * 0.25;
  const y = a.pos.y + 1.1;
  // From behind (after climbing past it) the bolt is in reach: a locked door gives way too.
  if (d.state === 'LOCKED' && (a.pos.x - midX(g)) * g.dir > 0 && a.floor === Math.max(0, g.from)) d.state = 'UNLOCKED';
  if (d.state !== 'UNLOCKED') {
    events.push({ type: 'DOOR', door: i, action: 'BLOCKED', by: a.id, x, y });
    return;
  }
  const fortify = state.fighters.reduce((m, f) => (f.team === 'DEFENDER' && !f.isBoss && alive(f) ? Math.min(m, botKit(f.botType).fortify) : m), 1);
  d.hp = Math.max(0, d.hp - damage * (a.isBoss ? 1 : botKit(a.botType).doorDamage) * fortify * doorWeakness(state, level, g));
  d.hitTick = state.tick;
  if (d.hp > 0) { events.push({ type: 'DOOR', door: i, action: 'HIT', by: a.id, x, y }); return; }
  d.state = 'BROKEN';
  shatterWindows(state, level, g.from);
  events.push({ type: 'DOOR', door: i, action: 'BROKEN', by: a.id, x, y });
}

/** Unlock the door of a cleared floor and pull surviving garrison orders up to the new front. */
export function tickDoors(state: MatchState, level: LevelDef, events: GameEvent[]): void {
  if (!hasDoors(state)) return;
  const i = nextDoor(state);
  const d = state.doors[i];
  if (d?.state === 'LOCKED') {
    const g = level.gates![i];
    const inside = state.fighters.some((f) => f.team === 'ATTACKER' && alive(f) && f.mode !== 'LADDER' && inRoom(g, f) && f.pos.x > level.building.x0);
    if (inside && defendersInRoom(state, g).length === 0) {
      d.state = 'UNLOCKED';
      events.push({ type: 'DOOR', door: i, action: 'UNLOCKED', by: -1, x: midX(g), y: g.rect.y0 + 1.2 });
    }
  }
  const front = frontFloor(state, level);
  state.config.players.forEach((slot, p) => {
    const squad = state.squads[p];
    if (slot.team !== 'DEFENDER' || squad.command !== 'HOLD') return;
    for (const key of Object.keys(squad.anchors)) {
      if (squad.anchors[+key].floor < front) squad.anchors[+key] = post(state, level, state.fighters[+key], front);
    }
  });
}

/** Where a defender stands guard on a floor. */
export function post(state: MatchState, level: LevelDef, f: Fighter, floor: FloorId): { floor: FloorId; x: number } {
  const { rank } = rankInTeam(state, f);
  const spread = f.isBoss ? Math.ceil(rank / 2) * (rank % 2 ? 1.6 : -1.6) : ((f.botIndex % 3) - 1) * 1.3 + rank * 0.4;
  return { floor, x: firmX(state, level, floor, (level.garrison?.[floor] ?? 12) + spread) };
}

/** Position of a fighter's player among the players of their team (0 = first), and the team's size. */
function rankInTeam(state: MatchState, f: Fighter): { rank: number; size: number } {
  const mates = state.config.players.flatMap((p, i) => (p.team === f.team ? [i] : []));
  return { rank: Math.max(0, mates.indexOf(f.owner)), size: mates.length };
}

/**
 * Floor a defender guards at the start: bots from the bottom up, the first boss right under the
 * roof. In team sieges every further boss takes the next floor down, and the squads spread out.
 */
function homeFloor(state: MatchState, level: LevelDef, f: Fighter): FloorId {
  const last = topFloor(level) - 1;
  const { rank, size } = rankInTeam(state, f);
  if (f.isBoss) return Math.max(0, last - rank);
  const bots = Math.max(1, state.config.players[f.owner].bots);
  return size === 1 ? Math.min(last, f.botIndex - 1) : (rank * bots + f.botIndex - 1) % (last + 1);
}

/** Where a fighter enters: null = the level's normal spawn point. */
export function siegeEntry(state: MatchState, level: LevelDef, f: Fighter, start = false): (Vec2 & { facing: 1 | -1 }) | null {
  if (!hasDoors(state)) return null;
  if (f.team === 'ATTACKER') return null;
  const front = frontFloor(state, level);
  const roof = topFloor(level);
  const home = homeFloor(state, level, f);
  // Roof fight: come up from the floor below. Otherwise wait on the floor above the fight.
  // The boss is let down onto the roof by helicopter.
  const floor = start ? (f.isBoss ? roof : home) : front === roof ? roof - 1 : Math.min(roof, Math.max(home, front + 1));
  const squad = state.squads[f.owner];
  const at = post(state, level, f, floor);
  if (!f.isBoss && squad?.command === 'HOLD') squad.anchors[f.id] = front === roof ? post(state, level, f, roof) : at;
  // Face the way the attackers come in.
  const exit = level.gates!.find((g) => g.from === floor);
  return { x: at.x, y: level.floors[floor].y, facing: exit?.dir === -1 ? 1 : -1 };
}
