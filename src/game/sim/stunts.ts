import { getMove } from '../combat/moves';
import { getRoomType } from '../config/rooms';
import { DT, TUNING } from '../config/tuning';
import type { Fighter, MatchState } from './types';

/**
 * Acrobatics: flips, slides and cartwheels (MoveDef.stunt). The flight is worked out once, at
 * take-off; the arc is the same in every room, also where gravity is low.
 */
const G = TUNING.movement.gravity;

/** Nearest standing enemy on this floor; `ahead` = only in front. */
function nearest(state: MatchState, f: Fighter, range: number, ahead: boolean): Fighter | null {
  let best: Fighter | null = null;
  for (const v of state.fighters) {
    if (v.team === f.team || v.action === 'DEAD' || Math.abs(v.pos.y - f.pos.y) > 1.6) continue;
    const dx = v.pos.x - f.pos.x;
    if (Math.abs(dx) > range || (ahead && dx * f.facing < -0.1)) continue;
    if (!best || Math.abs(dx) < Math.abs(best.pos.x - f.pos.x)) best = v;
  }
  return best;
}

export function stepStunt(state: MatchState, f: Fighter): void {
  const s = f.action === 'ATTACK' ? getMove(f.moveId)?.stunt : undefined;
  if (!s) return;
  const t = f.actionTick;
  if (t === s.at && f.mode === 'GROUND') {
    const target = s.land === undefined ? null : nearest(state, f, s.range ?? 3, true);
    const far = target ? Math.max(0.1, (target.pos.x - f.pos.x) * f.facing + s.land!) : s.by;
    f.vel.x = (f.facing * far * 60) / s.ticks;
    if (s.floor) f.dashTicks = s.ticks + 1;
    else {
      f.vel.y = (G * s.ticks) / 120;
      f.mode = 'AIR';
      f.grounded = false;
    }
  }
  if (!s.floor && f.mode === 'AIR' && t >= s.at && t < s.at + s.ticks) f.vel.y -= G * (1 - getRoomType(state.config.rules.room).gravity) * DT;
  if (s.evade && t === s.evade[0]) f.invulnUntil = Math.max(f.invulnUntil, state.tick + s.evade[1] - s.evade[0]);
  if (s.about === t) {
    const target = nearest(state, f, 4, false);
    f.facing = (target && target.pos.x !== f.pos.x ? Math.sign(target.pos.x - f.pos.x) : -f.facing) as 1 | -1;
  }
}
