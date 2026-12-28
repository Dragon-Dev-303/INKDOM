import { getMove } from '../combat/moves';
import { nextRandom } from '../core/rng';
import type { LevelDef, MountDef } from '../level/building';
import { AIM_STEPS, type Fighter, type GameEvent, type InputFrame, type MatchState } from './types';

/**
 * Mounted guns at the bridge ends. The grab key takes hold of a gun of your own team; grab, jump,
 * dodge or a step backwards lets go, and so does any hit that staggers the gunner. Up / down or
 * the mouse aims. There is no ammunition, but the barrel overheats. Runs in online prediction too.
 */
export const MOUNT = {
  move: 'mount_gun',
  /** How near one must stand, and where the gunner stands behind the gun. */
  reach: 1, stand: 0.55,
  height: 1.25, barrel: 0.95,
  maxAim: 0.65, turn: 0.022,
  rate: 6, burst: 20,
  heat: 0.055, cool: 0.0055, ready: 0.35,
} as const;

export const initMounts = (state: MatchState, level: LevelDef): MatchState['guns'] =>
  // Blades only means blades only.
  (state.config.rules.blades ? [] : (level.guns ?? []).map(() => ({ user: -1, aim: 0, heat: 0, hot: false, shotAt: 0, burstUntil: 0 })));

/** Index of the gun this fighter mans, or -1. */
export const mountOf = (state: MatchState, f: Fighter): number => state.guns.findIndex((g) => g.user === f.id);

const canHold = (f: Fighter) => f.action === 'NONE' && f.mode === 'GROUND' && f.grounded && f.carry < 0;

/** Index of a free gun this fighter could take hold of here, or -1. */
export function mountNear(state: MatchState, level: LevelDef, f: Fighter): number {
  if (!state.guns.length || !canHold(f)) return -1;
  return state.guns.findIndex((g, i) => {
    const d = level.guns![i];
    return g.user < 0 && d.team === f.team && Math.abs(level.floors[d.floor].y - f.pos.y) < 0.3 && Math.abs(d.x - f.pos.x) <= MOUNT.reach;
  });
}

/** Pivot and muzzle of a gun. */
export const pivotOf = (level: LevelDef, d: MountDef) => ({ x: d.x, y: level.floors[d.floor].y + MOUNT.height });
export function muzzleOf(level: LevelDef, d: MountDef, aim: number) {
  const at = pivotOf(level, d);
  return { x: at.x + Math.cos(aim) * MOUNT.barrel * d.dir, y: at.y + Math.sin(aim) * MOUNT.barrel };
}

const clampAim = (a: number) => Math.max(-MOUNT.maxAim, Math.min(MOUNT.maxAim, a));

function letGo(state: MatchState, i: number, f: Fighter, events: GameEvent[]): void {
  state.guns[i].user = -1;
  state.guns[i].burstUntil = 0;
  f.inputLog = [];
  events.push({ type: 'MOUNT', fighter: f.id, action: 'OFF' });
}

/**
 * One tick of a fighter at (or next to) a gun. True = the gun has used this tick's input.
 * `real` false = online prediction: no bullet, and the gun cools here instead of in tickMounts.
 */
export function manGun(state: MatchState, level: LevelDef, f: Fighter, input: InputFrame, events: GameEvent[], real: boolean): boolean {
  if (!state.guns.length) return false;
  const held = mountOf(state, f);
  if (held < 0) {
    const near = input.grabPressed ? mountNear(state, level, f) : -1;
    if (near < 0) return false;
    state.guns[near].user = f.id;
    f.crouching = false;
    f.inputLog = [];
    events.push({ type: 'MOUNT', fighter: f.id, action: 'ON' });
    return true;
  }
  const g = state.guns[held];
  const d = level.guns![held];
  const back = d.dir > 0 ? input.left && !input.right : input.right && !input.left;
  if (!canHold(f) || Math.abs(d.x - f.pos.x) > MOUNT.reach + 0.3 || Math.abs(level.floors[d.floor].y - f.pos.y) > 0.3 || input.grabPressed || input.jumpPressed || input.dodgePressed || back) {
    letGo(state, held, f, events);
    return input.grabPressed;
  }
  f.facing = d.dir;
  f.crouching = false;
  f.vel.x = 0;
  f.inputLog = [];
  const gap = d.x - d.dir * MOUNT.stand - f.pos.x;
  f.pos.x += Math.max(-0.12, Math.min(0.12, gap));

  if (input.aim > 0) {
    const a = ((input.aim - 1) / AIM_STEPS) * Math.PI * 2;
    if (Math.cos(a) * d.dir > 0) g.aim = clampAim(Math.atan2(Math.sin(a), Math.abs(Math.cos(a))));
  } else if (input.up !== input.down) g.aim = clampAim(g.aim + (input.up ? MOUNT.turn : -MOUNT.turn));

  if (input.punchPressed || input.kickPressed || input.heavyPressed || input.weaponPressed || input.specialPressed) g.burstUntil = state.tick + MOUNT.burst;
  if ((input.fire || state.tick < g.burstUntil) && !g.hot && state.tick >= g.shotAt) shoot(state, level, f, held, events, real);
  if (!real) cool(g);
  return true;
}

function shoot(state: MatchState, level: LevelDef, f: Fighter, i: number, events: GameEvent[], real: boolean): void {
  const g = state.guns[i];
  const d = level.guns![i];
  const shot = getMove(MOUNT.move)!.shot!;
  g.shotAt = state.tick + MOUNT.rate;
  g.heat = Math.min(1, g.heat + MOUNT.heat);
  if (f.spawnProtected) { f.spawnProtected = false; f.invulnUntil = state.tick; }
  const at = muzzleOf(level, d, g.aim);
  if (real) {
    const a = g.aim + (nextRandom(state) * 2 - 1) * shot.spread;
    state.shots.push({
      id: state.nextShot++, owner: f.id, move: MOUNT.move, x: at.x, y: at.y, px: at.x, py: at.y,
      vx: Math.cos(a) * shot.speed * d.dir, vy: Math.sin(a) * shot.speed, left: Math.round((shot.range / shot.speed) * 60), prop: -1, power: 1, free: true,
    });
  }
  events.push({ type: 'SHOT', fighter: f.id, move: MOUNT.move, x: at.x, y: at.y, aim: g.aim });
  if (g.heat >= 1) { g.hot = true; events.push({ type: 'MOUNT', fighter: f.id, action: 'HOT' }); }
}

function cool(g: MatchState['guns'][number]): void {
  g.heat = Math.max(0, g.heat - MOUNT.cool);
  if (g.hot && g.heat <= MOUNT.ready) g.hot = false;
}

/** Cool every gun and free those whose gunner was knocked away. */
export function tickMounts(state: MatchState, events: GameEvent[]): void {
  state.guns.forEach((g, i) => {
    cool(g);
    const f = state.fighters[g.user];
    if (f && !canHold(f)) letGo(state, i, f, events);
  });
}
