import type { Button, RelDir } from '../combat/types';
import { ARSENAL, type WeaponId } from '../config/arsenal';
import type { BotTypeId } from '../config/botTypes';
import type { StyleId } from '../config/styles';
import type { ToolId } from '../config/tools';
import type { CharacterId } from '../config/characters';
import type { Traits } from '../config/attributes';
import type { PowerTable } from '../config/power';
import type { RoomTypeId } from '../config/rooms';
import type { StoryState } from './story';

/**
 * Teams. Siege uses ATTACKER (red) vs DEFENDER (blue); other modes reuse the same ids as
 * colour teams (RED, BLUE, GREEN, GOLD). Names/colours for display live in teams.ts.
 */
export type Team = 'ATTACKER' | 'DEFENDER' | 'EMERALD' | 'AMBER';
export const TEAMS: readonly Team[] = ['ATTACKER', 'DEFENDER', 'EMERALD', 'AMBER'];
export const teamRecord = <T>(v: T): Record<Team, T> => ({ ATTACKER: v, DEFENDER: v, EMERALD: v, AMBER: v });
/** FISTS = unarmed (boxing / kickboxing / karate move set). */
export type { WeaponId };
export const WEAPON_IDS: readonly WeaponId[] = ['FISTS', ...ARSENAL.map((w) => w.id)];
/** FOLLOW, HOLD and ATTACK are on the squad key; the commander screen can give all six. */
export type SquadCommand = 'FOLLOW' | 'HOLD' | 'ATTACK' | 'RETREAT' | 'SUPPORT' | 'PATROL';
export const SQUAD_COMMANDS: readonly SquadCommand[] = ['FOLLOW', 'HOLD', 'ATTACK', 'RETREAT', 'SUPPORT', 'PATROL'];
export type FloorId = number; // index into level.floors: 0 = F1, last = the roof of a siege building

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
  /** Call in a reinforcement bot / change which type comes next. */
  addBotPressed: boolean;
  nextBotPressed: boolean;
  /** Held: mend the building (siege defenders). */
  repair: boolean;
  /** Lift, throw or push over a room object. */
  grabPressed: boolean;
  /** Use the chosen tool / choose the next one in the bag. */
  useToolPressed: boolean;
  nextToolPressed: boolean;
  /** Battle shop: buy tool number n (index + 1); 0 = nothing. */
  buy: number;
  /** Change gear: item number (sim/gear.ts); 0 = nothing. In round matches also buys it. */
  gear: number;
  /** Trigger held: a gun aimed with the mouse keeps firing (sim/shots.ts). */
  fire: boolean;
  /** Direction of the mouse from the fighter: 1…AIM_STEPS counter-clockwise from the right; 0 = no mouse. */
  aim: number;
}
export const AIM_STEPS = 1024;

export const EMPTY_INPUT: Readonly<InputFrame> = Object.freeze({
  left: false, right: false, up: false, down: false, jumpPressed: false,
  punchPressed: false, kickPressed: false, heavyPressed: false, weaponPressed: false, specialPressed: false,
  block: false, dodgePressed: false, commandPressed: false, addBotPressed: false, nextBotPressed: false, repair: false, grabPressed: false,
  useToolPressed: false, nextToolPressed: false, buy: 0, gear: 0, fire: false, aim: 0,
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
  /** Guns: trigger pulls left, tick the magazine is refilled, and the angle of the current shot (up = +). */
  ammo: number;
  reloadAt: number;
  aim: number;
  /** Mouse aiming: `aim` follows the mouse; earliest tick of the next shot. */
  aiming: boolean;
  shotAt: number;
  /** Rounds left in the guns put away (sim/gear.ts). */
  rounds: Partial<Record<WeaponId, number>>;
  /** Gear order waiting for a free hand, and when it is forgotten. */
  wantGear: number;
  wantUntil: number;
  /** Fighter type of a boss (config/characters.ts); null for bots and untyped bosses. */
  character: CharacterId | null;
  /** Fighting method of a boss (config/styles.ts); null = street. */
  style: StyleId | null;
  /** Bot type (config/botTypes.ts); null for bosses and plain bots. */
  botType: BotTypeId | null;
  /** Admin's multipliers (config/power.ts); health is already in maxHp. */
  boost: { damage: number; speed: number; /** From the boss attributes (config/attributes.ts); omitted = 1. */ stamina?: number; energy?: number; counter?: number };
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
  /** Mending the building right now (sim/damage.ts). */
  repairing: boolean;
  /** Room object held overhead: index into partsOf(level), or -1 (sim/objects.ts). */
  carry: number;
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
  /** Crouch under gunfire until this tick. */
  duckUntil: number;
  /** Footwork: direction (0 = stand) kept until a tick. */
  footwork: -1 | 0 | 1;
  footworkUntil: number;
  /** Bots with throwables: next throw. */
  throwAt: number;
}

export type CaptureState = 'IDLE' | 'CAPTURING' | 'CONTESTED' | 'DECAYING';
export type MatchPhase = 'COUNTDOWN' | 'PLAYING' | 'ENDED';
export type Controller = 'HUMAN' | 'CPU';

/** Win rules a match runs under (INKDOM_Game_Modes_Plan.md §4.3). */
export type ObjectiveKind = 'SIEGE' | 'DEATHMATCH' | 'CTF' | 'TERRITORY' | 'TRAINING' | 'ROUNDS' | 'STORY';
export const OBJECTIVES: readonly ObjectiveKind[] = ['SIEGE', 'DEATHMATCH', 'CTF', 'TERRITORY', 'TRAINING', 'ROUNDS', 'STORY'];
/** Round matches: weapons are bought with money, or drawn at random every round. */
export type ArmsRule = 'BUY' | 'RANDOM';
export const ARMS_RULES: readonly ArmsRule[] = ['BUY', 'RANDOM'];
/** Skill of AI fighters on teams that have no human player. */
export type AiLevel = 'EASY' | 'NORMAL' | 'HARD';
export const AI_LEVELS: readonly AiLevel[] = ['EASY', 'NORMAL', 'HARD'];
/** Training dummies: stand still, hold block, or fight back (easy AI). */
export type DummyBehavior = 'IDLE' | 'BLOCK' | 'FIGHT';
export const DUMMY_BEHAVIORS: readonly DummyBehavior[] = ['IDLE', 'BLOCK', 'FIGHT'];
export type MapId = 'tower' | 'arena' | 'foundry' | 'city' | 'office' | 'hotel' | 'warehouse' | 'castle' | 'skyscraper' | 'skyflag' | 'bridges' | 'lastslice'
  | 'monday' | 'sock' | 'grandma' | 'chicken' | 'wifi' | 'homework' | 'pirate' | 'vampire' | 'gym' | `origin-${CharacterId}`;
export const MAP_IDS: readonly MapId[] = ['tower', 'arena', 'foundry', 'city', 'office', 'hotel', 'warehouse', 'castle', 'skyscraper', 'skyflag', 'bridges', 'lastslice',
  'monday', 'sock', 'grandma', 'chicken', 'wifi', 'homework', 'pirate', 'vampire', 'gym',
  'origin-commander', 'origin-warrior', 'origin-assassin', 'origin-mage', 'origin-engineer', 'origin-medic', 'origin-sniper', 'origin-tank', 'origin-pilot', 'origin-strategist'];
export type EndReason = 'CAPTURE' | 'TIMEOUT' | 'SCORE';

/** One player: a boss (human or CPU) plus its squad of bots. */
export interface PlayerSlot {
  team: Team;
  weapon: WeaponId;
  controller: Controller;
  /** Squad size, 0..3. */
  bots: number;
  /** Fighter type; omitted = the plain boss. */
  character?: CharacterId;
  /** Fighting method; omitted = street. */
  style?: StyleId;
  /** Bot types: the starting bots in order, then the first reinforcement. Omitted = plain soldiers. */
  squad?: BotTypeId[];
  /** Tools bought before the battle with the starting coins (config/tools.ts). */
  tools?: ToolId[];
  /** Attributes of the boss editor, local games only (config/attributes.ts). */
  traits?: Traits;
  /** Joined after the match had started: their fighter comes after all others (sim/match.ts addPlayer). */
  late?: boolean;
}

export type BladeRule = 'ALL' | 'DEFAULT';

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
  /** Siege: seconds of trap time before the fight (sim/traps.ts); omitted = none. */
  prepSeconds?: number;
  /** Real players only: nobody calls in bots, and the CPU never takes over a boss. */
  noBots?: boolean;
  /** Room type: look and house rules (config/rooms.ts); omitted = classic. */
  room?: RoomTypeId;
  /** Round matches (sim/rounds.ts): where the weapons come from. `timerSeconds` = length of one round. */
  arms?: ArmsRule;
  /** Blades only (combat/blades.ts): every blade may be used, or just the standard knife. */
  blades?: BladeRule;
}

export interface MatchConfig {
  /** Mode registry id (display/telemetry only: the simulation reads `rules`). */
  mode: string;
  map: MapId;
  /** Index = player slot (0 = P1, 1 = P2, …). */
  players: PlayerSlot[];
  rules: MatchRules;
  /** Strength of fighter and bot types set by the admin (config/power.ts); omitted = normal. */
  power?: PowerTable;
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

/** A siege door (geometry: level.gates, same index). */
export interface DoorState { state: 'LOCKED' | 'UNLOCKED' | 'BROKEN'; hp: number; maxHp: number; hitTick: number }

/** A bullet or rocket in flight. */
export interface Shot {
  id: number;
  owner: number;
  /** Move that fired it (damage and effects come from there). */
  move: string;
  x: number; y: number;
  /** Position one tick (online: one snapshot) ago, for drawing. */
  px: number; py: number;
  vx: number; vy: number;
  /** Ticks of flight left. */
  left: number;
  /** Thrown room object (index into partsOf(level)); -1 = a bullet or rocket. */
  prop: number;
  /** Damage relative to the move, and whether it was aimed freely (server only). */
  power?: number;
  free?: boolean;
}

export type RoundPhase = 'BUY' | 'LIVE' | 'OVER';
/** Round matches: `left` = ticks of this phase; `own[player]` = weapons held: [primary, sidearm, blade]. */
export interface RoundState {
  n: number;
  phase: RoundPhase;
  left: number;
  /** Winner of the round just played (OVER). */
  winner: Team | null;
  /** Rounds lost in a row, per team: losers get more money. */
  streak: Record<Team, number>;
  own: (WeaponId | null)[][];
}

/** Reinforcement bots a player can still call. */
export interface ReserveState { left: number; readyTick: number; pick: BotTypeId }

/** Battle shop: a player's coins, tools and what is active right now (sim/tools.ts). */
export interface Wallet {
  coins: number;
  /** Tools in the bag, index = TOOLS (instant tools: how many were bought). */
  bag: number[];
  /** Tool the use key uses. */
  pick: number;
  /** Damage the vest still takes. */
  armor: number;
  /** Damage the carried shield still stops; 0 = none. */
  shield: number;
  hasteUntil: number;
  glovesUntil: number;
  ammoUntil: number;
}

/** A trap set by a defending player: `kind` = index into TRAPS. */
export interface Trap {
  kind: number;
  /** Player slot. */
  owner: number;
  x: number; y: number;
  hp: number;
  /** Known to the attackers. */
  seen: boolean;
  uses: number;
  readyAt: number;
}

/** A mounted gun (geometry: level.guns, same index). */
export interface MountState {
  /** Fighter id of the gunner, or -1. */
  user: number;
  /** Barrel angle, up = positive. */
  aim: number;
  /** 0 = cold, 1 = overheated; `hot` = it has to cool down before it fires again. */
  heat: number;
  hot: boolean;
  /** Earliest tick of the next shot, and until when a tapped key keeps firing. */
  shotAt: number;
  burstUntil: number;
}

/** Trap time: ticks left, and trap points and the chosen trap per player slot. */
export interface PrepState { left: number; points: number[]; pick: number[] }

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
  shots: Shot[];
  nextShot: number;
  /** Squad orders per player slot. */
  squads: SquadState[];
  bots: Record<number, BotMemory>;
  attackTokens: Record<number, number[]>;
  /** Objective score per team (KOs, captures or territory points; siege: KOs, display only). */
  score: Record<Team, number>;
  /** Teams taking part, in TEAMS order. */
  teams: Team[];
  ctf: CtfFlag[];
  /** Round matches only (sim/rounds.ts). */
  rounds: RoundState | null;
  /** Story mode only (sim/story.ts); local games, never sent online. */
  story?: StoryState | null;
  zones: ZoneState[];
  /** Siege doors, street to roof; empty in other modes. */
  doors: DoorState[];
  /** Siege: health of every wall, window and piece of furniture (index = partsOf(level)); empty in other modes. */
  parts: number[];
  prep: PrepState;
  traps: Trap[];
  /** Mounted guns of the map. */
  guns: MountState[];
  /** Scout drones per player slot (attackers, during trap time). */
  drones: { x: number; y: number; up: boolean }[];
  /** Reinforcements per player slot. */
  reserves: ReserveState[];
  /** Battle shop, per player slot. */
  wallets: Wallet[];
  /** Winner once ENDED; null with phase ENDED = draw. */
  winner: Team | null;
  endReason: EndReason | null;
  config: MatchConfig;
  stuckEvents: number;
}

export type GameEvent =
  | { type: 'ATTACK_START'; fighter: number; attack: string }
  | { type: 'HIT'; attacker: number; victim: number; attack: string; blocked: boolean; guardBreak: boolean; damage: number; x: number; y: number; heavy: boolean; counter: boolean; combo: number }
  | { type: 'SHOT'; fighter: number; move: string; x: number; y: number; aim: number }
  | { type: 'IMPACT'; x: number; y: number }
  | { type: 'HEAL'; fighter: number; by: number }
  | { type: 'EXPLODE'; x: number; y: number; r: number; /** A spell or signature move. */ move?: string }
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
  | { type: 'DOOR'; door: number; action: 'BLOCKED' | 'HIT' | 'UNLOCKED' | 'BROKEN'; by: number; x: number; y: number }
  | { type: 'BREAK'; part: 'wall' | 'window' | 'furniture' | 'slab'; x: number; y: number; by?: number }
  | { type: 'TRAP'; action: 'SET' | 'DENIED' | 'TAKEN' | 'SPOTTED' | 'DRONE_DOWN' | 'START' | 'FIRED' | 'SHOT' | 'HIT' | 'BROKEN'; kind: number; player: number; x: number; y: number }
  | { type: 'PICKUP'; fighter: number; part: number }
  | { type: 'TOPPLE'; part: number; x: number; y: number }
  | { type: 'REPAIRED'; by: number; door: number; x: number; y: number }
  | { type: 'TOOL'; player: number; tool: number; action: 'BUY' | 'USE' | 'DENIED' }
  | { type: 'MOUNT'; fighter: number; action: 'ON' | 'OFF' | 'HOT' }
  | { type: 'GEAR'; fighter: number; gear: number }
  /** A hit stopped by a carried shield, or the hit that broke it. */
  | { type: 'SHIELD'; victim: number; broken: boolean; x: number; y: number }
  | { type: 'HEADSHOT'; victim: number; x: number; y: number }
  /** `player` = who bought (or could not); -1 otherwise. */
  | { type: 'ROUND'; action: 'START' | 'LIVE' | 'END' | 'BOUGHT' | 'DENIED'; n: number; winner: Team | null; player: number }
  /** `n` = chapter, fight or phase number. */
  | { type: 'STORY'; action: 'CHAPTER' | 'FIGHT' | 'CLEAR' | 'BOSS' | 'PHASE' | 'SPLAT' | 'LEARN'; n: number; x: number; y: number }
  | { type: 'REINFORCE'; player: number; fighter: number }
  | { type: 'ZONE'; zone: number; action: 'CAPTURED' | 'NEUTRALISED' | 'CONTESTED'; team: Team | null };

/** Siege opponent (ATTACKER ⇄ DEFENDER). */
export const otherTeam = (t: Team): Team => (t === 'ATTACKER' ? 'DEFENDER' : 'ATTACKER');
