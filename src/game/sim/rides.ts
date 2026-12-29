import { TUNING, secondsToTicks } from '../config/tuning';
import { topFloor, type LevelDef } from '../level/building';
import type { Fighter, MatchState, Vec2 } from './types';

/**
 * Sieges: the defenders' boss and called bots come by helicopter onto the roof, the attackers by
 * truck into the street. A called bot is "DEAD" with deathTick = COMING until it lands; afterwards
 * deathTick = -(landing tick), so vehicles can be drawn from the match state alone (online too).
 */
export const COMING = -7_777_777;
const R = TUNING.rides;

export const isComing = (f: Fighter): boolean => f.action === 'DEAD' && f.deathTick === COMING;

export function sendFor(state: MatchState, f: Fighter): void {
  f.action = 'DEAD';
  f.hp = 0;
  f.grounded = false;
  f.deathTick = COMING;
  f.respawnAt = state.tick + R.arriveTicks;
}

/** Where the rope ends on the roof. */
export function roofDrop(level: LevelDef): Vec2 {
  const roof = level.floors[topFloor(level)];
  return { x: Math.max(roof.x0 + 1, Math.min(roof.x1 - 1, (level.flagPoleX ?? 0) - 2)), y: roof.y };
}

/** Ticks since a ride's first passenger got out (negative = on its way); null = no ride about. */
function since(state: MatchState, team: 'ATTACKER' | 'DEFENDER', keep: number): number | null {
  let best: number | null = null;
  for (const f of state.fighters) {
    if (f.team !== team) continue;
    const t = isComing(f) ? state.tick - f.respawnAt : f.deathTick < -1 && f.deathTick !== COMING && f.action !== 'DEAD' ? state.tick + f.deathTick : null;
    if (t !== null && t <= keep && (best === null || t < best)) best = t;
  }
  return best;
}

const ease = (t: number) => { const c = Math.max(0, Math.min(1, t)); return 1 - (1 - c) ** 3; };
/** Ticks since the match countdown began, or null long after it. */
const opening = (state: MatchState): number | null =>
  (state.phase === 'COUNTDOWN' ? state.phaseTick : state.phase === 'PLAYING' && state.playTicks < 200 ? secondsToTicks(TUNING.match.countdownSeconds) + state.playTicks : null);

/** Helicopter: horizontal distance from the drop point, or null when it is not there. `rope` = is it down? */
export function helicopter(state: MatchState): { dx: number; rope: boolean } | null {
  if (!state.doors.length) return null;
  const o = opening(state);
  const t = since(state, 'DEFENDER', R.leaveTicks + 60) ?? (o === null ? null : o - R.hopTick);
  if (t === null || t > R.leaveTicks + 60) return null;
  if (t < -20) return { dx: 26 * (1 - ease((t + 20 + 90) / 90)), rope: false };
  if (t < 60) return { dx: 0, rope: true };
  return { dx: -26 * ((t - 60) / R.leaveTicks) ** 2, rope: false };
}

/** Truck: distance left of its parking place. It waits in the street and drives off to fetch called bots. */
export function truck(state: MatchState): { dx: number; moving: boolean } | null {
  if (!state.doors.length) return null;
  if (state.phase === 'COUNTDOWN' && state.phaseTick < R.hopTick) return { dx: 9 * (1 - ease(state.phaseTick / (R.hopTick - 10))), moving: true };
  const t = since(state, 'ATTACKER', 0);
  if (t === null || t >= 0) return { dx: 0, moving: false };
  const gone = t + R.arriveTicks;
  return gone < 50 ? { dx: 9 * (gone / 50) ** 2, moving: true } : { dx: 9 * (1 - ease((gone - 60) / (R.arriveTicks - 70))), moving: true };
}

/** Opening scene: how far each fighter still is from their starting place; null = not out yet. */
export function entrance(state: MatchState, f: Fighter, order: number, level: LevelDef): Vec2 | null {
  if (!state.doors.length || state.phase !== 'COUNTDOWN' || (f.team === 'DEFENDER' && !f.isBoss)) return { x: 0, y: 0 };
  const t = (state.phaseTick - R.hopTick - order * (f.team === 'DEFENDER' ? 14 : 9)) / (f.team === 'DEFENDER' ? 50 : 26);
  if (t < 0) return null;
  if (t >= 1) return { x: 0, y: 0 };
  // Down the rope, then a few steps to their place.
  if (f.team === 'DEFENDER') return { x: (roofDrop(level).x - f.pos.x) * Math.min(1, (1 - t) / 0.35), y: R.dropHeight * Math.max(0, 1 - t / 0.65) };
  return { x: (R.truckX - f.pos.x) * (1 - t), y: 1.3 * (1 - t) + Math.sin(t * Math.PI) * 0.9 };
}
