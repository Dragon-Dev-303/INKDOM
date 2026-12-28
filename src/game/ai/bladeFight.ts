import { canSkill, skillsOf, type SkillKey } from '../combat/blades';
import type { Button } from '../combat/types';
import { nextRandom } from '../core/rng';
import type { Fighter, MatchState } from '../sim/types';

/** Strings a computer fighter tries: the first key opens, the others follow when it connects. */
const STRINGS: readonly { keys: readonly Button[]; weight: number }[] = [
  { keys: ['P', 'K'], weight: 2 }, { keys: ['P', 'K', 'P', 'H'], weight: 1.5 }, { keys: ['K', 'P', 'W'], weight: 1.2 },
  { keys: ['P', 'H', 'P'], weight: 1.2 }, { keys: ['H'], weight: 0.6 }, { keys: ['W'], weight: 1 }, { keys: ['P', 'K', 'S'], weight: 1 }, { keys: ['S'], weight: 1.4 },
];

/** Centre to centre distance at which a skill connects. */
export function skillRange(f: Fighter, k: SkillKey): number {
  const m = skillsOf(f.weapon)?.[k];
  if (!m) return 0;
  if (m.stunt) return (m.stunt.range ?? 3) - 0.4;
  return m.shot ? m.hit.reach - 0.5 : 0.5 + (m.hit.reach + (m.dash ?? 0) * 0.8) * f.scale;
}

/** Where to stand: just inside the reach of the plain cut. */
export const bladeRange = (f: Fighter): number => 0.3 + 0.75 * (skillsOf(f.weapon)?.P.hit.reach ?? 1) * f.scale;

/** What to do at this distance: a string of keys, the tapped block key ('L'), or nothing. */
export function chooseSkill(state: MatchState, f: Fighter, dist: number): readonly Button[] | 'L' | null {
  const set = skillsOf(f.weapon);
  if (!set) return null;
  if (canSkill(f, set.L) && dist < skillRange(f, 'L') && nextRandom(state) < (dist > 1.8 ? 0.35 : 0.12)) return 'L';
  const options = STRINGS.filter((s) => canSkill(f, set[s.keys[0]]) && dist < skillRange(f, s.keys[0]));
  let r = nextRandom(state) * options.reduce((n, s) => n + s.weight, 0);
  for (const s of options) { r -= s.weight; if (r <= 0) return s.keys; }
  return null;
}
