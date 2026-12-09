import type { Button, RelDir } from '../combat/types';

/**
 * Teams. Siege uses ATTACKER (red) vs DEFENDER (blue); other modes reuse the same ids as
 * colour teams (RED, BLUE, GREEN, GOLD). Names/colours for display live in teams.ts.
 */
export type Team = 'ATTACKER' | 'DEFENDER' | 'EMERALD' | 'AMBER';
export const TEAMS: readonly Team[] = ['ATTACKER', 'DEFENDER', 'EMERALD', 'AMBER'];
export const teamRecord = <T>(v: T): Record<Team, T> => ({ ATTACKER: v, DEFENDER: v, EMERALD: v, AMBER: v });
/** FISTS = unarmed (boxing / kickboxing / karate move set). */
export type WeaponId = 'FISTS' | 'IRON_BAR' | 'SHORT_SWORD';
export const WEAPON_IDS: readonly WeaponId[] = ['FISTS', 'SHORT_SWORD', 'IRON_BAR'];
export type SquadCommand = 'FOLLOW' | 'HOLD' | 'ATTACK';
export type FloorId = 0 | 1 | 2 | 3 | 4; // F1, F2, F3, F4, ROOF

export interface Vec2 { x: number; y: number }
export interface AABB { x0: number; y0: number; x1: number; y1: number }

/** Identical for humans and bots — the seam for future online play. */
export interface InputFrame {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jumpPressed: boolean;
  punchPressed: boolean;
  kickPressed: boolean;
  heavyPressed: boolean;
  weaponPressed: boolean;
  specialPressed: boolean;
  block: boolean;
  dodgePressed: boolean;
  commandPressed: boolean;
}

export const EMPTY_INPUT: Readonly<InputFrame> = Object.freeze({
  left: false, right: false, up: false, down: false, jumpPressed: false,
  punchPressed: false, kickPressed: false, heavyPressed: false, weaponPressed: false, specialPressed: false,
  block: false, dodgePressed: false, commandPressed: false,
});

/** Locomotion mode. */
export type Mode = 'GROUND' | 'AIR' | 'STAIR' | 'LADDER';

/** Action layer on top of locomotion. */
export type ActionState =
  | 'NONE' | 'ATTACK' | 'BLOCK' | 'BLOCKSTUN' | 'GUARDBREAK' | 'HITSTUN' | 'KNOCKDOWN' | 'GETUP' | 'DODGE' | 'DEAD';

/** Which body height a hit reaction shows (render only). */
export type HitReaction = 'high' | 'mid' | 'low' | 'launch';

/** One recorded button press (INKDOM_v2_Plan.md §2.3). Serializable for online play. */
export interface PressRecord { b: Button; dir: RelDir; air: boolean; tick: number; used: boolean }

export interface Fighter {
  id: number;
  team: Team;
  isBoss: boolean;
  /** Player slot index for bosses (0 = P1, 1 = P2, …); -1 for bots. */
  playerIndex: number;
  /** Player slot whose squad this fighter belongs to (bosses own themselves). */
  owner: number;
  /** 1..3 for bots, 0 for bosses. */
  botIndex: number;
  /** Index into level.spawns[team] (assigned at creation, used for respawns). */
  spawnSlot: number;
  weapon: WeaponId;
  scale: number;

  pos: Vec2;
  prevPos: Vec2;
  vel: Vec2;
  facing: 1 | -1;
  grounded: boolean;
  lastGroundedTick: number;
  /** Floor last stood on (updated while grounded / on stairs / ladder). */
  floor: FloorId;

  mode: Mode;
  stairId: number;    // index into level.stairs while mode === 'STAIR'
  stairS: number;     // 0 = foot, 1 = top
  ladderId: number;

  action: ActionState;
  actionTick: number;
  actionDuration: number;
  /** Current move id from the move database while action === 'ATTACK'. */
  moveId: string | null;
  attackHitIds: number[];
  /** Recent presses (newest last), used for chains, chords and buffering. */
  inputLog: PressRecord[];
  crouching: boolean;
  stamina: number;
  staminaRegenAt: number;
  energy: number;
  /** Victim-side combo bookkeeping: hits taken since last recovery, airborne hits. */
  comboHits: number;
  comboDamage: number;
  juggleHits: number;
  /** Hit reaction to display while in HITSTUN. */
  reaction: HitReaction;
  /** Ticks left of scripted move/dodge travel (no ground friction while > 0). */
  dashTicks: number;
  dodgeReadyAt: number;

  hp: number;
  maxHp: number;
  stagger: number;
  lastHitTick: number;
  lastHitterId: number;
  invulnUntil: number;
  spawnProtected: boolean;
  hitstop: number;
  flashUntil: number;
  deathTick: number;
  respawnAt: number;

  buffer: { jump: number };
  /** Distance travelled — drives run-cycle animation with no foot sliding. */
  stride: number;
  stats: { kos: number; deaths: number; damage: number };
}

export interface SquadState {
  command: SquadCommand;
  /** Per-bot HOLD anchors keyed by fighter id. */
  anchors: Record<number, { floor: FloorId; x: number }>;
}

export type BotFsm = 'IDLE' | 'FOLLOW' | 'MOVE' | 'ATTACK' | 'RETREAT' | 'DEAD' | 'RESPAWN';

export interface BotMemory {
  fsm: BotFsm;
  targetId: number;
  reactionReadyTick: number;
  nextDecisionTick: number;
  blockUntil: number;
  /** Crouch while blocking (incoming low). */
  blockLow: boolean;
  /** Button sequence the bot is executing (combo routine), e.g. ['P','P','K']. */
  routine: Button[];
  routineStep: number;
  retreatUntil: number;
  retreatCooldownUntil: number;
  bestCost: number;
  lastProgressTick: number;
  stuckLevel: number;
  goalKey: string;
  prevUp: boolean;
}

export type CaptureState = 'IDLE' | 'CAPTURING' | 'CONTESTED' | 'DECAYING';
export type MatchPhase = 'COUNTDOWN' | 'PLAYING' | 'ENDED';
export type Controller = 'HUMAN' | 'CPU';

/** Win rules a match runs under (INKDOM_Game_Modes_Plan.md §4.3). */
export type ObjectiveKind = 'SIEGE' | 'DEATHMATCH' | 'CTF' | 'TERRITORY' | 'TRAINING';
export const OBJECTIVES: readonly ObjectiveKind[] = ['SIEGE', 'DEATHMATCH', 'CTF', 'TERRITORY', 'TRAINING'];
/** Skill of AI fighters on teams that have no human player. */
export type AiLevel = 'EASY' | 'NORMAL' | 'HARD';
export const AI_LEVELS: readonly AiLevel[] = ['EASY', 'NORMAL', 'HARD'];
/** Training dummies: stand still, hold block, or fight back (easy AI). */
export type DummyBehavior = 'IDLE' | 'BLOCK' | 'FIGHT';
export const DUMMY_BEHAVIORS: readonly DummyBehavior[] = ['IDLE', 'BLOCK', 'FIGHT'];
export type MapId = 'tower' | 'arena' | 'foundry' | 'city';
export const MAP_IDS: readonly MapId[] = ['tower', 'arena', 'foundry', 'city'];
export type EndReason = 'CAPTURE' | 'TIMEOUT' | 'SCORE';

/** One player: a boss (human or CPU) plus its squad of bots. */
export interface PlayerSlot {
  team: Team;
  weapon: WeaponId;
  controller: Controller;
  /** Squad size, 0..3. */
  bots: number;
}

export interface MatchRules {
  objective: ObjectiveKind;
  /** Match length; 0 = unlimited. */
  timerSeconds: number;
  /** Score that wins immediately; 0 = none. */
  scoreLimit: number;
  /** Deathmatch points for KO-ing a boss / a bot. */
  bossKoPoints: number;
  botKoPoints: number;
  ai: AiLevel;
  dummy: DummyBehavior;
}

export interface MatchConfig {
  /** Mode registry id (display/telemetry only: the simulation reads `rules`). */
  mode: string;
  map: MapId;
  /** Index = player slot (0 = P1, 1 = P2, …). */
  players: PlayerSlot[];
  rules: MatchRules;
}

/** The original two-player siege config; still accepted by createMatch (normalised). */
export interface LegacyMatchConfig {
  p1Team: 'ATTACKER' | 'DEFENDER';
  weapons: [WeaponId, WeaponId];
  controllers: [Controller, Controller];
}

/** Capture-the-flag: one flag per team. */
export interface CtfFlag {
  team: Team;
  x: number;
  y: number;
  /** Fighter id carrying it, or -1. */
  carrier: number;
  atHome: boolean;
  /** Tick it was dropped (for auto-return), -1 when not dropped. */
  droppedAt: number;
}

/** Territory zone state (zone geometry lives in the level). */
export interface ZoneState {
  owner: Team | null;
  /** Team currently moving the progress, or null. */
  capturer: Team | null;
  /** 0..1 towards the capturer's ownership. */
  progress: number;
  contested: boolean;
}

export interface MatchState {
  version: 1;
  seed: number;
  rngState: number;
  tick: number;
  phase: MatchPhase;
  phaseTick: number;
  playTicks: number;
  timeLeftTicks: number;
  capture: { progress: number; state: CaptureState; peak: number; milestones: number };
  fighters: Fighter[];
  /** Squad orders per player slot. */
  squads: SquadState[];
  bots: Record<number, BotMemory>;
  attackTokens: Record<number, number[]>;
  /** Objective score per team (KOs, captures or territory points; siege: KOs, display only). */
  score: Record<Team, number>;
  /** Teams taking part, in TEAMS order. */
  teams: Team[];
  ctf: CtfFlag[];
  zones: ZoneState[];
  /** Winner once ENDED; null with phase ENDED = draw. */
  winner: Team | null;
  endReason: EndReason | null;
  config: MatchConfig;
  stuckEvents: number;
}

export type GameEvent =
  | { type: 'ATTACK_START'; fighter: number; attack: string }
  | { type: 'HIT'; attacker: number; victim: number; attack: string; blocked: boolean; guardBreak: boolean; damage: number; x: number; y: number; heavy: boolean; counter: boolean; combo: number }
  | { type: 'DODGE'; fighter: number }
  | { type: 'KO'; victim: number; killer: number; x: number; y: number }
  | { type: 'RESPAWN'; fighter: number }
  | { type: 'JUMP'; fighter: number }
  | { type: 'COMMAND'; team: Team; player: number; command: SquadCommand }
  | { type: 'CAPTURE_STATE'; state: CaptureState }
  | { type: 'CAPTURE_MILESTONE'; pct: 25 | 50 | 75 }
  | { type: 'TIMER_WARNING'; secondsLeft: number }
  | { type: 'STUCK'; bot: number; level: 1 | 2 | 3; x: number; y: number }
  | { type: 'COUNTDOWN'; value: number }
  | { type: 'MATCH_START' }
  | { type: 'MATCH_END'; winner: Team | null; reason: EndReason }
  | { type: 'SCORE'; team: Team; score: number }
  | { type: 'FLAG'; action: 'TAKEN' | 'DROPPED' | 'RETURNED' | 'CAPTURED'; flagTeam: Team; by: number; x: number; y: number }
  | { type: 'ZONE'; zone: number; action: 'CAPTURED' | 'NEUTRALISED' | 'CONTESTED'; team: Team | null };

/** Siege opponent (ATTACKER ⇄ DEFENDER). */
export const otherTeam = (t: Team): Team => (t === 'ATTACKER' ? 'DEFENDER' : 'ATTACKER');
