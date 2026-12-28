import type { LevelDef } from '../level/building';
import { isAlive } from '../sim/combat';
import { MOUNT, mountNear, mountOf, pivotOf } from '../sim/mounts';
import type { Fighter, InputFrame, MatchState } from '../sim/types';

/** How far a bot walks to a free gun, and the distances at which the gun is worth it. */
const WALK = 6;
const NEAR = 2.2;
const FAR = 19;

/** The enemy a gun should shoot at: in front of it, within its cone; nearest first. */
function prey(state: MatchState, level: LevelDef, i: number): { enemy: Fighter; aim: number } | null {
  const d = level.guns![i];
  const at = pivotOf(level, d);
  let best: { enemy: Fighter; aim: number } | null = null;
  let near = FAR;
  for (const e of state.fighters) {
    if (e.team === d.team || !isAlive(e)) continue;
    const dx = (e.pos.x - at.x) * d.dir;
    if (dx < NEAR || dx > near) continue;
    const aim = Math.atan2(e.pos.y + (e.crouching ? 0.6 : 1) * e.scale - at.y, dx);
    // The floors above and below hide whoever is on them.
    if (Math.abs(aim) > MOUNT.maxAim || Math.abs(e.pos.y - level.floors[d.floor].y) > 3) continue;
    near = dx;
    best = { enemy: e, aim };
  }
  return best;
}

/** Somebody of the other side right here, where a gun is no help. */
const pressed = (state: MatchState, f: Fighter): boolean =>
  state.fighters.some((e) => e.team !== f.team && isAlive(e) && Math.abs(e.pos.y - f.pos.y) < 1.5 && Math.abs(e.pos.x - f.pos.x) < NEAR - 0.4);

/** Man a gun, go to one, or get off it. True = `input` is complete for this tick. */
export function gunnerInput(state: MatchState, level: LevelDef, f: Fighter, input: InputFrame): boolean {
  if (!state.guns.length || state.ctf.some((c) => c.carrier === f.id)) return false;
  const held = mountOf(state, f);
  if (held >= 0) {
    const target = prey(state, level, held);
    if (pressed(state, f) || (!target && (state.tick + f.id * 17) % 100 === 0)) { input.grabPressed = true; return true; }
    if (!target) return true;
    const g = state.guns[held];
    const off = target.aim - g.aim;
    if (off > MOUNT.turn) input.up = true;
    else if (off < -MOUNT.turn) input.down = true;
    // Short bursts keep the barrel cool.
    if (Math.abs(off) < 0.07 && g.heat < 0.85 && state.tick >= g.burstUntil + (f.id % 3) * 6 + 8) input.punchPressed = true;
    return true;
  }
  if (f.mode !== 'GROUND' || f.action !== 'NONE' || pressed(state, f)) return false;
  for (let i = 0; i < state.guns.length; i++) {
    const d = level.guns![i];
    if (state.guns[i].user >= 0 || d.team !== f.team || d.floor !== f.floor || state.guns[i].hot || !prey(state, level, i)) continue;
    const gap = d.x - f.pos.x;
    // Never run out onto the bridge for it, and leave it to the nearest friend.
    if (Math.abs(gap) > WALK || -gap * d.dir > 1.5) continue;
    if (state.fighters.some((o) => o.team === f.team && o.id !== f.id && isAlive(o) && o.floor === f.floor && Math.abs(d.x - o.pos.x) < Math.abs(gap) && o.action === 'NONE')) continue;
    if (mountNear(state, level, f) === i) input.grabPressed = true;
    else if (gap > 0) input.right = true;
    else input.left = true;
    return true;
  }
  return false;
}
