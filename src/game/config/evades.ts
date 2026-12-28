import type { Fighter, InputFrame } from '../sim/types';
import type { CharacterId } from './characters';
import { TUNING } from './tuning';

/**
 * How each fighter type gets out of the way (the dodge key, or a tap on block). One table for the
 * simulation, the AI, the drawing and the menus. All cost the same stamina (times the kit's
 * dodgeCost); what differs is where you end up, for how long nothing can touch you, and the look.
 */
export type EvadeStyle = 'flip' | 'roll' | 'whirl' | 'shadow' | 'vanish' | 'dome' | 'slide' | 'salto' | 'plow' | 'jet' | 'decoy';

export interface EvadeDef {
  style: EvadeStyle;
  name: string;
  text: string;
  ticks: number;
  /** Metres along the way the fighter faces: + forwards, − backwards, 0 stays put. */
  by: number;
  /** Untouchable for this many ticks from the start. */
  safe: number;
  /** Take-off speed: ends in the air. */
  lift?: number;
  /** Turns to the nearest enemy at the end. */
  about?: boolean;
  /** Health back. */
  heal?: number;
  /** Not drawn between these ticks. */
  hidden?: readonly [number, number];
}

const D = TUNING.combat.dodge;
export const PLAIN_EVADE: EvadeDef = { style: 'flip', name: 'Handspring', text: 'Springs back out of reach.', ticks: D.ticks, by: -D.distance, safe: D.invulnTo };

export const EVADES: Readonly<Record<CharacterId, EvadeDef>> = {
  commander: { style: 'roll', name: 'Combat roll', text: 'Rolls away under the blow.', ticks: 18, by: -2.2, safe: 12 },
  warrior: { style: 'whirl', name: 'Whirl step', text: 'Spins past the blow and stands in front of the enemy, ready to hit.', ticks: 14, by: 1.1, safe: 11, about: true },
  assassin: { style: 'shadow', name: 'Shadow dash', text: 'Runs straight through the enemy and turns up behind them.', ticks: 12, by: 2.8, safe: 11, about: true },
  mage: { style: 'vanish', name: 'Vanish', text: 'Disappears completely and comes back somewhere else.', ticks: 20, by: -2.8, safe: 16, about: true, hidden: [4, 15] },
  engineer: { style: 'dome', name: 'Electric dome', text: 'Stays put inside a dome of electricity that nothing gets through.', ticks: 22, by: 0, safe: 18 },
  medic: { style: 'slide', name: 'First-aid slide', text: 'Slides away and gets 2 HP back.', ticks: 16, by: -1.9, safe: 10, heal: 2 },
  sniper: { style: 'salto', name: 'Double backflip', text: 'Two flips back: far enough for a clear shot.', ticks: 22, by: -3, safe: 13 },
  tank: { style: 'plow', name: 'Bulldozer', text: 'Does not step aside for anybody: walks right through the blow.', ticks: 18, by: 1.3, safe: 14 },
  pilot: { style: 'jet', name: 'Jetpack', text: 'Shoots up into the air, ready for a kick from above.', ticks: 14, by: -0.8, safe: 11, lift: 10 },
  strategist: { style: 'decoy', name: 'Decoy', text: 'Leaves a dummy behind in a cloud of smoke and slips away.', ticks: 18, by: -2.3, safe: 11, about: true, hidden: [2, 12] },
};

export const evadeOf = (character: string | null | undefined): EvadeDef => EVADES[character as CharacterId] ?? PLAIN_EVADE;

/** Metres along x a dodge would travel now. A held direction decides, whichever way the fighter faces. */
export function evadeTravel(f: Pick<Fighter, 'character' | 'facing'>, input: Pick<InputFrame, 'left' | 'right'>): number {
  const { by } = evadeOf(f.character);
  return input.left !== input.right ? Math.abs(by) * (input.left ? -1 : 1) : by * f.facing;
}
