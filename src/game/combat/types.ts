/**
 * Combat data types (INKDOM_v2_Plan.md §2). Pure: no browser or framework code.
 * A move is data; the engine (resolver + sim/combat) never needs code changes to add one.
 */
import type { CharacterId } from '../config/characters';
import type { StyleId } from '../config/styles';
import type { WeaponId } from '../sim/types';
import type { HitHeight, MoveCategory } from './movelist';

/** Abstract attack buttons: P punch, K kick, H heavy, W weapon/elbow, S special. */
export type Button = 'P' | 'K' | 'H' | 'W' | 'S';
export const BUTTONS: readonly Button[] = ['P', 'K', 'H', 'W', 'S'];

/** Direction relative to facing at the moment of the press. N = neutral. */
export type RelDir = 'N' | 'F' | 'B' | 'D' | 'U';

export interface Trigger {
  button: Button;
  /** Required direction; omitted = any direction falls back to this move. */
  dir?: RelDir;
  /** Where the move can start. */
  air?: 'ground' | 'air' | 'any';
  /** Further buttons pressed together with it (TUNING.combat.chordTicks): one or two. */
  chord?: readonly Button[];
}

export interface MoveHit {
  damage: number;
  height: HitHeight;
  /** Hitbox in units before boss scaling: from the body front forwards `reach`, vertical band above the feet. */
  reach: number;
  yBand: [number, number];
  /** Horizontal knockback speed (units/s) applied to the victim, away from the attacker. */
  knockback: number;
  /** Vertical launch speed for launchers (units/s); 0 = none. */
  launch?: number;
  hitstun: number;
  hitstop: number;
  /** Stagger points (towards the stagger-knockdown threshold). */
  stagger: number;
  /** Always knock down on hit, or only on counter-hit. */
  knockdown?: boolean | 'counter';
  /** Breaks a block outright (iron bar smash). */
  guardBreak?: boolean;
  /** Extra stamina removed from a blocking victim (guard crush). */
  guardCrush?: number;
  /** Throw or takedown: ignores a block, but only takes hold of someone standing on the ground. */
  grab?: boolean;
  /** The victim flies to the other side of the attacker. */
  behind?: boolean;
  /** Reaches to both sides of the attacker. */
  around?: boolean;
  /** The attacker bounces off with this upward speed. */
  bounce?: number;
  /** Comic reaction of the victim (drawing only). */
  react?: React;
  /** Comic-book word shown on a clean hit. */
  word?: string;
}

/** Comic reaction of someone who is hit, drawn by render/reactions.ts. */
export type React = 'flat' | 'spin' | 'toe' | 'butt' | 'shake' | 'wobble';

/** Gun moves fire these during their active frames; `hit` then describes one bullet. */
export interface ShotDef {
  pellets: number;
  /** Automatic fire: one shot every n active ticks. Omitted = a single shot. */
  every?: number;
  speed: number;
  range: number;
  /** Half angle of the spray, radians. */
  spread: number;
  /** Speed the shooter is pushed back with, per shot. */
  recoil: number;
  /** Explosion radius. */
  blast?: number;
  /** The blast blinds instead of hurting: everyone hit stands stunned for this many ticks. */
  flash?: number;
  /** Muzzle height above the feet; default TUNING.shots.muzzleHeight. Below 1 = at the legs, also of someone who ducks. */
  height?: number;
  /** Fixed angle towards the floor instead of aiming at someone. */
  down?: number;
  /** Upward push on the shooter. */
  lift?: number;
  /** Rounds used; default 1. */
  rounds?: number;
  /** Turns towards the nearest enemy, radians per second. */
  homing?: number;
  /** Falls on the nearest enemy from this high above their feet. */
  sky?: number;
  /** Drags enemies within this distance along. */
  pull?: number;
  /** Flies through people; only the end of its way counts. */
  ghost?: boolean;
  /** Fired from the hip: the gun is not put to the shoulder (drawing only). */
  hip?: boolean;
}

/**
 * Acrobatics (sim/stunts.ts): the fighter takes off, flies or slides to a spot next to the nearest
 * enemy in front, and may turn round to face them again. Times are ticks of the move.
 */
export interface Stunt {
  /** Take-off. Not before tick 5: until then another button can still change the move. */
  at: number;
  /** Time in the air, or sliding on the floor. */
  ticks: number;
  floor?: boolean;
  /** Distance travelled when nobody is in range; negative = backwards. */
  by: number;
  /** Where to come down: + = this far behind the enemy, − = this far in front. Omitted = always `by`. */
  land?: number;
  /** Enemies further away than this are not aimed at. */
  range?: number;
  /** Cannot be hit from … to. */
  evade?: readonly [from: number, to: number];
  /** Turns to face the enemy who is now behind. */
  about?: number;
}

export interface MoveDef {
  id: string;
  name: string;
  category: MoveCategory;
  description: string;
  /** How the move starts from neutral; null = only reachable through a chain. */
  trigger: Trigger | null;
  requires?: { style?: StyleId; character?: CharacterId; weapons?: readonly WeaponId[]; energy?: number; stamina?: number };
  cost?: { energy?: number; stamina?: number };
  frames: { startup: number; active: number; recovery: number };
  hit: MoveHit;
  shot?: ShotDef;
  /** Uses a room object instead of the weapon in hand. */
  prop?: boolean;
  /** Thrown from the hand in an arc (shop tools and bot throwables). */
  tool?: boolean;
  /** Health for the fighter and friends close by, when the active frames begin. */
  heal?: number;
  /** Skill of a blade, spell or signature move: no ammunition, and its numbers count as they are. */
  skill?: boolean;
  /** Forward travel in units spread over the startup frames (lunges). Negative = backwards. */
  dash?: number;
  stunt?: Stunt;
  /** Turn around before striking (back kick). */
  turn?: boolean;
  /** Follow-ups: button → candidate move ids, first whose requirements pass wins. */
  chains?: Partial<Record<Button, readonly string[]>>;
  /** Animation clip id (mocap clip when available, otherwise the authored fallback). */
  clip: string;
  /** Other animations of the same move; repeated presses take turns. */
  alts?: readonly string[];
  /** Provenance of the motion, shown in the move list. */
  source: string;
}
