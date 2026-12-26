import type { WeaponId } from '../sim/types';
import type { WeaponClass } from './arsenal';
import { getWeapon } from './weapons';

/** Numbers of the round mode (sim/rounds.ts). Money is the wallet's coins. */
export const ROUNDS = {
  buySeconds: 14, drawSeconds: 5, overSeconds: 4,
  startMoney: 800, maxMoney: 16000,
  ko: 300, knifeKo: 1500,
  win: 3250, draw: 1900, loss: 1400, lossStep: 500, lossMax: 3400,
  /** Shop tools cost this many times their usual price. */
  toolPrice: 10,
} as const;

/** What a player holds: a big weapon, a pistol and a knife. */
export const SLOT_NAMES = ['Main weapon', 'Pistol', 'Knife'] as const;
export const slotOf = (w: WeaponId): 0 | 1 | 2 => {
  const cls = getWeapon(w).cls;
  return cls === 'pistol' ? 1 : cls === 'knife' ? 2 : 0;
};
export const STARTERS: readonly WeaponId[] = ['PISTOL', 'COMBAT_KNIFE'];
/** Random weapons: everybody gets the same class, so nobody brings a pistol to a rocket fight. */
export const DRAW_CLASSES: readonly WeaponClass[] = ['smg', 'shotgun', 'rifle', 'rifle', 'sniper', 'heavy', 'pistol', 'blade', 'blunt'];
