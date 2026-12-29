import { getMove } from '../combat/moves';
import { PREP, TRAPS, type TrapDef } from '../config/traps';
import { TUNING } from '../config/tuning';
import { nextRandom } from '../core/rng';
import { topFloor, type LevelDef } from '../level/building';
import { applyShotHit, hitbox, hurtbox, isAlive, isInvulnerable } from './combat';
import { holesOn } from './floors';
import { overlaps } from './physics';
import { closedDoorAt, hasDoors } from './siege';
import type { AABB, Fighter, GameEvent, InputFrame, MatchState, Trap } from './types';

/**
 * Trap time and traps (config/traps.ts). Runs on the server only; online clients see the traps in the
 * snapshots. Traps never touch the defenders.
 */
const HW = TUNING.movement.bodyHalfWidth;

export const inPrep = (state: MatchState): boolean => state.prep.left > 0;
export const trapDef = (t: Trap): TrapDef => TRAPS[t.kind];

export function trapBox(t: Trap): AABB {
  const d = trapDef(t);
  return { x0: t.x - d.half, y0: t.y, x1: t.x + d.half, y1: t.y + d.height };
}

const usable = (state: MatchState) => state.config.rules.objective === 'SIEGE';

export function initPrep(state: MatchState, level: LevelDef): void {
  const players = state.config.players;
  const size = Math.max(1, players.filter((p) => p.team === 'DEFENDER').length);
  const left = usable(state) && hasDoors(state) ? Math.round((state.config.rules.prepSeconds ?? 0) * 60) : 0;
  state.prep = {
    left,
    points: players.map((p) => (left && p.team === 'DEFENDER' ? PREP.points[Math.min(PREP.points.length, size) - 1] : 0)),
    pick: players.map(() => 0),
  };
  state.traps = [];
  let n = 0;
  state.drones = players.map((p) => ({ x: level.building.x0 - 5, y: 3 + (p.team === 'ATTACKER' ? n++ : 0) * 0.8, up: left > 0 && p.team === 'ATTACKER' }));
}

/** x of the door an electric trap would be wired to from here; null = no door close enough. */
function doorSpot(state: MatchState, level: LevelDef, floor: number, x: number): number | null {
  let best: number | null = null;
  let gap = 3;
  level.gates?.forEach((g, i) => {
    if (Math.max(0, g.from) !== floor || state.doors[i]?.state === 'BROKEN') return;
    const mid = (g.rect.x0 + g.rect.x1) / 2;
    if (Math.abs(mid - x) < gap) { gap = Math.abs(mid - x); best = mid - g.dir * 0.75; }
  });
  return best;
}

/** Where the trap would go, or null when it cannot stand there. */
export function trapSpot(state: MatchState, level: LevelDef, kind: number, floor: number, x: number): number | null {
  const d = TRAPS[kind];
  const fl = level.floors[floor];
  if (!d || !fl || floor >= topFloor(level)) return null;
  const at = d.id === 'shock' ? doorSpot(state, level, floor, x) : x;
  if (at === null) return null;
  if (d.id !== 'shock' && (at < Math.max(fl.x0, level.building.x0 + 0.8) || at > fl.x1)) return null;
  if (state.traps.some((t) => Math.abs(t.y - fl.y) < 0.5 && Math.abs(t.x - at) < PREP.spacing)) return null;
  // Not in a doorway or on the stairs, and never over a hole.
  if (d.solid && level.gates?.some((g) => Math.max(0, g.from) === floor && Math.abs((g.rect.x0 + g.rect.x1) / 2 - at) < 1)) return null;
  if (level.stairs.some((s) => (s.footFloor === floor && Math.abs(s.foot.x - at) < 0.8) || (s.topFloor === floor && Math.abs(s.top.x - at) < 0.8))) return null;
  if (holesOn(state, level, floor).some((h) => at > h.x0 && at < h.x1)) return null;
  return at;
}

export function placeTrap(state: MatchState, level: LevelDef, player: number, kind: number, floor: number, x: number, events: GameEvent[]): boolean {
  const at = trapSpot(state, level, kind, floor, x);
  const ok = at !== null && state.prep.points[player] >= TRAPS[kind].cost;
  if (ok) {
    state.prep.points[player] -= TRAPS[kind].cost;
    state.traps.push({ kind, owner: player, x: at, y: level.floors[floor].y, hp: TRAPS[kind].hp, seen: !!TRAPS[kind].solid, uses: TRAPS[kind].uses, readyAt: 0 });
  }
  events.push({ type: 'TRAP', action: ok ? 'SET' : 'DENIED', kind, player, x: at ?? x, y: level.floors[floor].y });
  return ok;
}

/** Take back an own trap one stands on. */
function takeBack(state: MatchState, f: Fighter, events: GameEvent[]): boolean {
  const i = state.traps.findIndex((t) => t.owner === f.playerIndex && Math.abs(t.y - f.pos.y) < 0.3 && Math.abs(t.x - f.pos.x) < 0.45);
  if (i < 0) return false;
  const [t] = state.traps.splice(i, 1);
  state.prep.points[f.playerIndex] += trapDef(t).cost;
  events.push({ type: 'TRAP', action: 'TAKEN', kind: t.kind, player: f.playerIndex, x: t.x, y: t.y });
  return true;
}

/** Trap time for a defending boss: the tool keys choose and set traps. */
export function trapKeys(state: MatchState, level: LevelDef, f: Fighter, input: InputFrame, events: GameEvent[]): void {
  const p = f.playerIndex;
  if (input.nextToolPressed) state.prep.pick[p] = (state.prep.pick[p] + 1) % TRAPS.length;
  if (!input.useToolPressed || f.mode !== 'GROUND' || !f.grounded || !isAlive(f)) return;
  const kind = state.prep.pick[p];
  if (takeBack(state, f, events)) return;
  placeTrap(state, level, p, kind, f.floor, f.pos.x + (TRAPS[kind].solid ? f.facing * 0.7 : 0), events);
}

const chance = (state: MatchState) => nextRandom(state);

/** CPU defenders spread their traps over the building, the electric ones at the doors. */
function cpuTraps(state: MatchState, level: LevelDef, events: GameEvent[]): void {
  if (state.prep.left % 45 !== 0) return;
  state.config.players.forEach((p, i) => {
    if (p.team !== 'DEFENDER' || p.controller !== 'CPU' || state.prep.points[i] <= 0) return;
    for (let tries = 0; tries < 6; tries++) {
      const kind = Math.min(TRAPS.length - 1, Math.floor(chance(state) * TRAPS.length));
      if (TRAPS[kind].cost > state.prep.points[i]) continue;
      const floor = Math.floor(chance(state) * topFloor(level));
      const fl = level.floors[floor];
      const x0 = Math.max(fl.x0, level.building.x0 + 1);
      let x = x0 + chance(state) * (fl.x1 - x0);
      if (TRAPS[kind].id === 'shock') {
        const g = level.gates!.find((o) => o.from === floor);
        if (g) x = (g.rect.x0 + g.rect.x1) / 2;
      }
      if (trapSpot(state, level, kind, floor, x) !== null) { placeTrap(state, level, i, kind, floor, x, events); return; }
    }
  });
}

/** Scout drones: attacking bosses fly theirs with the movement keys. */
function flyDrones(state: MatchState, level: LevelDef, inputs: readonly InputFrame[], events: GameEvent[]): void {
  const D = PREP.drone;
  const total = Math.round((state.config.rules.prepSeconds ?? 0) * 60);
  state.config.players.forEach((p, i) => {
    const d = state.drones[i];
    if (!d.up) return;
    if (p.controller === 'CPU') {
      // Up through the building, back and forth across every floor.
      const floors = topFloor(level);
      const len = level.building.x1 - level.building.x0;
      const way = ((total - state.prep.left) / 60) * D.cpuSpeed + i * len;
      const k = Math.floor(way / len) % floors;
      const along = way % len;
      const goalX = level.building.x0 + (k % 2 ? len - along : along);
      const step = D.speed / 60;
      d.x += Math.max(-step, Math.min(step, goalX - d.x));
      d.y += Math.max(-step, Math.min(step, k * 4 + 2 - d.y));
    } else {
      const boss = state.fighters.find((f) => f.isBoss && f.playerIndex === i);
      const inp = boss ? inputs[boss.id] : undefined;
      if (!inp) return;
      const dx = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      const dy = (inp.up ? 1 : 0) - (inp.down ? 1 : 0);
      const n = (dx && dy ? Math.SQRT1_2 : 1) * (D.speed / 60);
      d.x = Math.max(level.bounds.x0 + 0.5, Math.min(level.bounds.x1 - 0.5, d.x + dx * n));
      d.y = Math.max(0.6, Math.min(level.camera.y1 - 0.5, d.y + dy * n));
    }
    for (const t of state.traps) {
      if (t.seen || Math.abs(t.x - d.x) > D.sight || d.y < t.y || d.y > t.y + 3.8) continue;
      t.seen = true;
      events.push({ type: 'TRAP', action: 'SPOTTED', kind: t.kind, player: i, x: t.x, y: t.y });
    }
    // Defenders swat it out of the air.
    const near: AABB = { x0: d.x - D.radius, y0: d.y - D.radius, x1: d.x + D.radius, y1: d.y + D.radius };
    const by = state.fighters.find((f) => { const hb = f.team === 'DEFENDER' ? hitbox(f) : null; return !!hb && overlaps(hb, near); });
    const shot = state.shots.some((s) => state.fighters[s.owner]?.team === 'DEFENDER' && Math.hypot(s.x - d.x, s.y - d.y) < 0.6);
    if (by || shot) {
      d.up = false;
      events.push({ type: 'TRAP', action: 'DRONE_DOWN', kind: 0, player: i, x: d.x, y: d.y });
    }
  });
}

/** One tick of trap time. `inputs` = this tick's inputs by fighter id, before the attackers' are cleared. */
export function tickPrep(state: MatchState, level: LevelDef, inputs: readonly InputFrame[], events: GameEvent[]): void {
  if (!inPrep(state)) return;
  flyDrones(state, level, inputs, events);
  cpuTraps(state, level, events);
  if (--state.prep.left === 0) {
    for (const d of state.drones) d.up = false;
    events.push({ type: 'TRAP', action: 'START', kind: 0, player: -1, x: 0, y: 0 });
  }
}

/** During trap time the defenders stay in the house (the attackers do not move at all). */
export function keepInside(state: MatchState, level: LevelDef, who: readonly Fighter[] = state.fighters): void {
  if (!inPrep(state)) return;
  for (const f of who) {
    const x = level.building.x0 + HW + 0.05;
    if (f.team !== 'DEFENDER' || f.floor > 1 || f.pos.x >= x || !isAlive(f)) continue;
    f.pos.x = x;
    f.vel.x = 0;
  }
}

/** The barricade or gun an attacker runs into between two x positions, or -1. */
export function blockerAt(state: MatchState, x0: number, x1: number, y: number): number {
  return state.traps.findIndex((t) => {
    if (!trapDef(t).solid) return false;
    const b = trapBox(t);
    return y >= b.y0 - 0.1 && y < b.y1 && Math.max(x0, x1) > b.x0 && Math.min(x0, x1) < b.x1;
  });
}

/** Barricades and guns stop attackers, whatever moved them. Jumping does not help against a barricade. */
export function holdAtTraps(state: MatchState, who: readonly Fighter[] = state.fighters): void {
  for (const t of state.traps) {
    const d = trapDef(t);
    if (!d.solid) continue;
    for (const f of who) {
      if (f.team !== 'ATTACKER' || f.mode === 'STAIR' || f.mode === 'LADDER') continue;
      const reach = d.id === 'barricade' ? 3.4 : d.height;
      if (f.pos.y < t.y - 0.1 || f.pos.y >= t.y + reach) continue;
      const left = f.prevPos.x < t.x;
      const limit = left ? t.x - d.half - HW : t.x + d.half + HW;
      if (left ? f.pos.x <= limit : f.pos.x >= limit) continue;
      f.pos.x = limit;
      f.vel.x = 0;
    }
  }
}

export function hurtTrap(state: MatchState, t: Trap, damage: number, by: number, events: GameEvent[]): void {
  if (t.hp <= 0) return;
  t.hp = Math.max(0, t.hp - damage);
  events.push({ type: 'TRAP', action: t.hp > 0 ? 'HIT' : 'BROKEN', kind: t.kind, player: state.fighters[by]?.owner ?? -1, x: t.x, y: t.y });
}

/** Attackers' swings smash what stands in the way, and floor traps they strike low. */
function smash(state: MatchState, events: GameEvent[]): void {
  for (const a of state.fighters) {
    if (a.team !== 'ATTACKER' || !isAlive(a)) continue;
    const hb = hitbox(a);
    const m = getMove(a.moveId);
    if (!hb || !m) continue;
    state.traps.forEach((t, i) => {
      const mark = -100 - i;
      if (a.attackHitIds.includes(mark) || !overlaps(hb, trapBox(t))) return;
      a.attackHitIds.push(mark);
      hurtTrap(state, t, m.hit.damage, a.id, events);
    });
  }
}

/** Traps go off, guns shoot. After the attackers have moved. */
export function tickTraps(state: MatchState, level: LevelDef, events: GameEvent[]): void {
  if (!state.traps.length || inPrep(state)) return;
  smash(state, events);
  for (const t of state.traps) {
    const d = trapDef(t);
    if (t.hp <= 0 || state.tick < t.readyAt || d.id === 'barricade') continue;
    const owner = state.fighters.find((f) => f.isBoss && f.playerIndex === t.owner);
    if (!owner) continue;
    if (d.id === 'turret') { shoot(state, level, t, owner, events); continue; }
    const b = trapBox(t);
    const reach = d.id === 'shock' ? 1.2 : 0.35;
    const victim = state.fighters.find((v) => v.team === 'ATTACKER' && isAlive(v) && !isInvulnerable(v, state.tick) && v.mode === 'GROUND' && v.grounded
      && v.action !== 'KNOCKDOWN' && v.action !== 'GETUP' && Math.abs(v.pos.y - t.y) < 0.2 && v.pos.x > b.x0 - reach + 0.3 && v.pos.x < b.x1 + reach - 0.3);
    if (!victim) continue;
    const going = (Math.sign(victim.vel.x) || victim.facing) as 1 | -1;
    // The slip carries on forwards; the spring and the current throw people back.
    const dir = d.id === 'banana' ? going : d.id === 'spring' ? (-going as 1 | -1) : ((Math.sign(victim.pos.x - t.x) || -going) as 1 | -1);
    applyShotHit(state, owner, victim, getMove(`trap_${d.id}`)!, dir, 1, events);
    t.readyAt = state.tick + d.cooldown;
    t.seen = true;
    if (d.uses && --t.uses <= 0) t.hp = 0;
    events.push({ type: 'TRAP', action: 'FIRED', kind: t.kind, player: t.owner, x: t.x, y: t.y });
  }
  if (state.traps.some((t) => t.hp <= 0)) state.traps = state.traps.filter((t) => t.hp > 0);
}

function shoot(state: MatchState, level: LevelDef, t: Trap, owner: Fighter, events: GameEvent[]): void {
  let target: Fighter | null = null;
  let best: number = PREP.turretRange;
  for (const v of state.fighters) {
    if (v.team !== 'ATTACKER' || !isAlive(v) || isInvulnerable(v, state.tick) || v.action === 'KNOCKDOWN' || v.pos.y < t.y - 0.3 || v.pos.y > t.y + 2) continue;
    const gap = Math.abs(v.pos.x - t.x);
    if (gap < best && closedDoorAt(state, level, t.x, v.pos.x, t.y + 0.8) < 0) { best = gap; target = v; }
  }
  if (!target) return;
  const m = getMove('trap_turret')!;
  const y = t.y + 0.85;
  const hb = hurtbox(target);
  const dx = target.pos.x - t.x;
  const a = Math.max(-0.5, Math.min(0.5, Math.atan2(Math.min(hb.y1 - 0.2, target.pos.y + 1.1) - y, Math.abs(dx))));
  const dir = dx < 0 ? -1 : 1;
  state.shots.push({ id: state.nextShot++, owner: owner.id, move: m.id, x: t.x + dir * 0.4, y, px: t.x + dir * 0.4, py: y, vx: Math.cos(a) * m.shot!.speed * dir, vy: Math.sin(a) * m.shot!.speed, left: Math.round((m.shot!.range / m.shot!.speed) * 60), prop: -1 });
  t.readyAt = state.tick + trapDef(t).cooldown;
  if (--t.uses <= 0) t.hp = 0;
  events.push({ type: 'TRAP', action: 'SHOT', kind: t.kind, player: t.owner, x: t.x + dir * 0.4, y });
}

/** Blast damage to everything set up nearby. */
export function blastTraps(state: MatchState, x: number, y: number, r: number, damage: number, by: number, events: GameEvent[]): void {
  if (state.fighters[by]?.team !== 'ATTACKER') return;
  for (const t of state.traps) if (Math.hypot(t.x - x, t.y + 0.4 - y) <= r) hurtTrap(state, t, damage, by, events);
}

