import type { CharacterId } from '../config/characters';
import type { MoveDef, MoveHit, ShotDef, Stunt } from './types';

/**
 * One signature move for every fighter type except the mage, who has whole books of them
 * (combat/magicMoves.ts): down + special. Paid with energy, the same with every weapon.
 */
interface More { stunt?: Stunt; shot?: ShotDef; heal?: number }
const make = (who: CharacterId, id: string, name: string, description: string, clip: string, energy: number, [startup, active, recovery]: [number, number, number], hit: MoveHit, more: More = {}): MoveDef => ({
  id, name, description, clip, category: 'special', source: 'Authored', skill: true, trigger: { button: 'S', dir: 'D', air: 'ground' },
  requires: { character: who, energy }, cost: { energy }, frames: { startup, active, recovery }, hit, ...more,
});
const hit = (damage: number, height: MoveHit['height'], reach: number, yBand: [number, number], knockback: number, hitstun: number, hitstop: number, stagger: number, more: Partial<MoveHit> = {}): MoveHit =>
  ({ damage, height, reach, yBand, knockback, hitstun, hitstop, stagger, ...more });
const MID: [number, number] = [0.6, 1.5];
const TALL: [number, number] = [0, 2.1];

export const SIGNATURE_MOVES: readonly MoveDef[] = [
  make('commander', 'sig_rally', 'Battle cry', 'A shout that throws enemies back and gives you and your bots 12 health.', 'cast_rise', 35, [12, 6, 18],
    hit(8, 'mid', 1.6, TALL, 11, 24, 6, 2, { around: true, word: 'CHARGE!' }), { heal: 12 }),
  make('warrior', 'sig_whirl', 'Whirlwind', 'Spin with the weapon out: everybody near you goes flying.', 'swing_spin', 40, [10, 14, 20],
    hit(22, 'mid', 1.6, TALL, 9, 28, 10, 4, { around: true, knockdown: true, react: 'spin', word: 'WHIRLWIND!' })),
  make('assassin', 'sig_shadow', 'Shadow step', 'Step through the shadows and strike from behind.', 'sword_dash', 35, [20, 4, 14],
    hit(15, 'mid', 1.15, MID, 5, 26, 8, 2, { word: 'BEHIND YOU!' }), { stunt: { at: 5, ticks: 10, floor: true, by: 3.6, land: 0.9, range: 5.5, evade: [3, 19], about: 17 } }),
  make('engineer', 'sig_orb', 'Shock orb', 'A home-made ball of electricity. It bursts and shocks.', 'object_throw', 40, [14, 2, 20],
    hit(16, 'mid', 8, MID, 4, 38, 8, 2, { react: 'shake', word: 'BZZZT!' }), { shot: { pellets: 1, speed: 10, range: 10, spread: 0, recoil: 0, blast: 1.8 } }),
  make('medic', 'sig_heal', 'First aid', 'Gives you and friends close to you 35 health.', 'cast_rise', 45, [20, 6, 18], hit(0, 'mid', 0, [0, 0], 0, 0, 0, 0), { heal: 35 }),
  make('sniper', 'sig_deadeye', 'Dead eye', 'One perfect shot across the room. Knocks them down.', 'cast_point', 45, [24, 2, 24],
    hit(24, 'mid', 14, MID, 9, 30, 10, 4, { knockdown: true, word: 'DEAD EYE!' }), { shot: { pellets: 1, speed: 44, range: 18, spread: 0, recoil: 2 } }),
  make('tank', 'sig_quake', 'Earthquake', 'Stamp so hard that everybody near you leaves the ground. Breaks a block.', 'cast_slam', 40, [18, 6, 24],
    hit(17, 'low', 2.5, [0, 0.8], 5, 30, 10, 3, { around: true, launch: 8, guardBreak: true, react: 'flat', word: 'BOOM!' })),
  make('pilot', 'sig_dive', 'Dive bomb', 'Rocket up, then come down on them.', 'meteor', 40, [43, 9, 18],
    hit(23, 'overhead', 0.8, [-0.3, 1.6], 8, 30, 11, 3, { around: true, knockdown: true, react: 'flat', word: 'INCOMING!' }), { stunt: { at: 6, ticks: 44, by: 3.5, land: -0.4, range: 5.5, evade: [7, 30] } }),
  make('strategist', 'sig_mate', 'Checkmate', 'Leave a cloud of smoke, appear behind them and hold them still.', 'poke', 35, [18, 4, 12],
    hit(9, 'mid', 1.1, MID, 1, 52, 6, 1, { react: 'wobble', word: 'CHECKMATE!' }), { stunt: { at: 5, ticks: 8, floor: true, by: 3.8, land: 0.85, range: 5.5, evade: [3, 17], about: 15 } }),
];

/** The signature move of a type; null for the mage. */
export const signatureOf = (character: string | null | undefined): MoveDef | null => SIGNATURE_MOVES.find((m) => m.requires!.character === character) ?? null;
