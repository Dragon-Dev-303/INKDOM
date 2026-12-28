import type { MoveDef } from '../combat/types';
import type { BaseWeapon } from '../config/arsenal';
import { baseOf, getWeapon } from '../config/weapons';
import type { MatchState, WeaponId } from './types';

/**
 * What makes a weapon different from its base weapon. In round matches weapons cost money and the
 * damage of config/arsenal.ts counts. Everywhere else they are free, so a faster or longer weapon
 * hits proportionally softer: no weapon is simply the best one.
 */
export const TRIGGER_MOVE: Partial<Record<BaseWeapon, string>> = {
  PISTOL: 'pistol_shot', SMG: 'smg_burst', SHOTGUN: 'shotgun_blast', SNIPER: 'sniper_shot', ROCKET: 'rocket_shot',
};
export const inRounds = (state: MatchState): boolean => state.config.rules.objective === 'ROUNDS';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Recovery time relative to the base weapon. */
export function tempoOf(w: WeaponId): number {
  const d = getWeapon(w);
  if (d.melee) return d.melee.tempo;
  const own = d.gun?.rate;
  const base = getWeapon(d.base).gun?.rate;
  return own && base ? clamp(own / base, 0.65, 1.4) : 1;
}

/** Length of a move in the hands of its user. */
export function moveTicks(w: WeaponId, m: MoveDef): number {
  const { startup, active, recovery } = m.frames;
  return startup + active + (m.category === 'weapon' && !m.stunt && !m.prop && !m.tool && !m.skill ? Math.round(recovery * tempoOf(w)) : recovery);
}

/** Reach of a strike relative to the move. */
export const reachOf = (w: WeaponId, m: MoveDef): number => (m.category === 'weapon' && !m.shot && !m.skill ? getWeapon(w).melee?.reach ?? 1 : 1);

export const pelletsOf = (w: WeaponId, m: MoveDef): number => (m.shot!.pellets > 1 ? getWeapon(w).gun?.pellets ?? m.shot!.pellets : m.shot!.pellets);

/** Damage relative to the move. `trigger` = fired with the mouse, one bullet at a time. */
export function powerOf(state: MatchState, w: WeaponId, m: MoveDef, trigger = false): number {
  if (m.category !== 'weapon' || m.prop || m.tool) return 1;
  const d = getWeapon(w);
  const cycle = moveTicks(w, m) / (m.frames.startup + m.frames.active + m.frames.recovery);
  if (d.melee) return inRounds(state) ? 2 * d.melee.damage : cycle / d.melee.reach ** 0.6;
  const base = getWeapon(baseOf(w)).gun;
  if (!d.gun || !base || !m.shot) return 1;
  // Rounds: the listed damage, whichever attack of the gun it is.
  if (inRounds(state)) return d.gun.damage / BASE_DAMAGE[d.base]!;
  const pellets = m.shot.pellets / pelletsOf(w, m);
  return pellets * (trigger ? d.gun.rate / base.rate : cycle);
}
/** Damage per bullet of the plain shot of each base gun (combat/moves.ts). */
const BASE_DAMAGE: Partial<Record<BaseWeapon, number>> = { PISTOL: 7, SMG: 3, SHOTGUN: 5, SNIPER: 24, ROCKET: 22 };
