import { TUNING } from '../config/tuning';
import { floorFromY, type LevelDef } from '../level/building';
import type { Team, Vec2 } from './types';

/** Where fighter spawn slot `slot` of `team` appears; slots past the list are offset inward. */
export function spawnPoint(level: LevelDef, team: Team, slot: number): Vec2 {
  const list = level.spawns[team] ?? level.spawns.ATTACKER!;
  const base = list[slot % list.length];
  const wrap = Math.floor(slot / list.length);
  if (!wrap) return { x: base.x, y: base.y };
  const fl = level.floors[floorFromY(level, base.y)] ?? level.floors[0];
  const x = base.x + wrap * TUNING.modes.spawnSpread * facingAt(level, base.x);
  return { x: Math.max(fl.x0, Math.min(fl.x1, x)), y: base.y };
}

/** Fighters spawn facing the middle of the map. */
export function facingAt(level: LevelDef, x: number): 1 | -1 {
  return x <= (level.camera.x0 + level.camera.x1) / 2 ? 1 : -1;
}
