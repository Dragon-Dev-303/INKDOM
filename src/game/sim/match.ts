import { TUNING, secondsToTicks } from '../config/tuning';
import { recordPresses, resolveMove } from '../combat/resolver';
import type { LevelDef } from '../level/building';
import { getLevel } from '../level/maps';
import { computeAiInput, createBotMemory, dummyInput } from '../ai/brain';
import { isAlive, killFighter, regenStamina, releaseTokensFor, resolveHits, spendStamina, startMove, updateComboState } from './combat';
import { endMatch, initObjective, tickObjective, timeoutWinner } from './objectives';
import { facingAt, spawnPoint } from './spawn';
import { depenetrate, nearDescent, separateEnemies, updateLocomotion } from './physics';
import {
  EMPTY_INPUT, TEAMS, otherTeam, teamRecord,
  type EndReason, type Fighter, type FloorId, type GameEvent, type InputFrame, type LegacyMatchConfig, type MatchConfig,
  type MatchRules, type MatchState, type ObjectiveKind, type PlayerSlot, type SquadCommand, type SquadState, type Team,
  type WeaponId,
} from './types';

const COMMAND_CYCLE: SquadCommand[] = ['FOLLOW', 'HOLD', 'ATTACK'];
/** Fighters in the classic siege layout (2 bosses × (1 + 3 bots)). */
export const FIGHTER_COUNT = 8;
const BOT_WEAPONS: WeaponId[] = ['FISTS', 'SHORT_SWORD', 'IRON_BAR'];

/** Default rules per objective; modes override them (src/game/modes). */
export function defaultRules(objective: ObjectiveKind): MatchRules {
  return {
    objective,
    timerSeconds: objective === 'TRAINING' ? 0 : TUNING.match.timerSeconds,
    scoreLimit: 0,
    bossKoPoints: 1,
    botKoPoints: 0,
    ai: 'NORMAL',
    dummy: 'IDLE',
  };
}

/** The classic two-player siege (P1 and P2 each lead 3 bots in The Tower). */
export function siegeConfig(legacy: LegacyMatchConfig): MatchConfig {
  const p2Team = otherTeam(legacy.p1Team);
  return {
    mode: 'siege',
    map: 'tower',
    players: [
      { team: legacy.p1Team, weapon: legacy.weapons[0], controller: legacy.controllers[0], bots: 3 },
      { team: p2Team, weapon: legacy.weapons[1], controller: legacy.controllers[1], bots: 3 },
    ],
    rules: defaultRules('SIEGE'),
  };
}

export const DEFAULT_CONFIG: MatchConfig = siegeConfig({ p1Team: 'ATTACKER', weapons: ['FISTS', 'FISTS'], controllers: ['HUMAN', 'HUMAN'] });

/** Accept both the N-slot config and the legacy two-player siege config. */
export function normalizeConfig(c: MatchConfig | LegacyMatchConfig): MatchConfig {
  if ('players' in c) {
    return {
      mode: c.mode,
      map: c.map,
      players: c.players.map((p) => ({ ...p })),
      rules: { ...defaultRules(c.rules.objective), ...c.rules },
    };
  }
  return siegeConfig(c);
}

function makeFighter(
  id: number, team: Team, isBoss: boolean, playerIndex: number, owner: number, botIndex: number, weapon: WeaponId,
  spawnSlot: number, level: LevelDef,
): Fighter {
  const sp = spawnPoint(level, team, spawnSlot);
  const maxHp = isBoss ? TUNING.fighters.bossHp : TUNING.fighters.botHp;
  return {
    id, team, isBoss, playerIndex, owner, botIndex, spawnSlot, weapon,
    scale: isBoss ? TUNING.fighters.bossScale : 1,
    pos: { x: sp.x, y: sp.y }, prevPos: { x: sp.x, y: sp.y }, vel: { x: 0, y: 0 },
    facing: facingAt(level, sp.x),
    grounded: true, lastGroundedTick: 0, floor: (Math.round(sp.y / 4) as FloorId),
    mode: 'GROUND', stairId: 0, stairS: 0, ladderId: 0,
    action: 'NONE', actionTick: 0, actionDuration: 0, moveId: null, attackHitIds: [],
    inputLog: [], crouching: false, stamina: TUNING.combat.stamina.max, staminaRegenAt: 0, energy: 0,
    comboHits: 0, comboDamage: 0, juggleHits: 0, reaction: 'high', dashTicks: 0, dodgeReadyAt: 0,
    hp: maxHp, maxHp, stagger: 0, lastHitTick: -1000, lastHitterId: -1,
    invulnUntil: 0, spawnProtected: false, hitstop: 0, flashUntil: 0, deathTick: -1, respawnAt: -1,
    buffer: { jump: 0 },
    stride: 0, stats: { kos: 0, deaths: 0, damage: 0 },
  };
}

/**
 * Build a fresh match. Rematches always call this — no state is carried over (plan §5.4).
 * Fighter ids = array index: teams in TEAMS order, then player slots in order, each boss followed
 * by its bots (the classic siege keeps attacker boss = 0, defender boss = 4).
 */
export function createMatch(input: MatchConfig | LegacyMatchConfig, seed: number, levelArg?: LevelDef): MatchState {
  const config = normalizeConfig(input);
  const level = levelArg ?? getLevel(config.map);
  const fighters: Fighter[] = [];
  const teams = TEAMS.filter((t) => config.players.some((p) => p.team === t));
  const used = teamRecord(0);
  for (const team of teams) {
    config.players.forEach((slot, pi) => {
      if (slot.team !== team) return;
      fighters.push(makeFighter(fighters.length, team, true, pi, pi, 0, slot.weapon, used[team]++, level));
      for (let b = 1; b <= Math.max(0, Math.min(3, slot.bots)); b++) {
        fighters.push(makeFighter(fighters.length, team, false, -1, pi, b, BOT_WEAPONS[(b - 1) % 3], used[team]++, level));
      }
    });
  }

  const rules = config.rules;
  const squads: SquadState[] = config.players.map((slot, pi) => {
    if (rules.objective === 'SIEGE' && slot.team === 'DEFENDER') {
      const anchors: SquadState['anchors'] = {};
      for (const f of fighters) if (f.owner === pi && !f.isBoss && level.homeAnchors) anchors[f.id] = { ...level.homeAnchors[f.botIndex] };
      return { command: 'HOLD', anchors };
    }
    // A CPU boss sends its squad straight at the objective (siege attackers: the flag).
    return { command: slot.controller === 'CPU' && rules.objective !== 'TRAINING' ? 'ATTACK' : 'FOLLOW', anchors: {} };
  });

  const state: MatchState = {
    version: 1,
    seed,
    rngState: seed | 0,
    tick: 0,
    phase: 'COUNTDOWN',
    phaseTick: 0,
    playTicks: 0,
    timeLeftTicks: secondsToTicks(rules.timerSeconds),
    capture: { progress: 0, state: 'IDLE', peak: 0, milestones: 0 },
    fighters,
    squads,
    bots: {},
    attackTokens: {},
    score: teamRecord(0),
    teams,
    ctf: [],
    zones: [],
    winner: null,
    endReason: null,
    config,
    stuckEvents: 0,
  };
  initObjective(state, level);
  for (const f of fighters) if (isAiControlled(state, f)) state.bots[f.id] = createBotMemory();
  return state;
}

export function isAiControlled(state: MatchState, f: Fighter): boolean {
  if (!f.isBoss) return true;
  return state.config.players[f.playerIndex]?.controller !== 'HUMAN';
}

/** First boss of a team (siege: the only one). */
export function bossOf(state: MatchState, team: Team): Fighter {
  return state.fighters.find((f) => f.isBoss && f.team === team)!;
}

export function bossForPlayer(state: MatchState, player: number): Fighter {
  return state.fighters.find((f) => f.isBoss && f.playerIndex === player)!;
}

/** Training: the team of the first human slot (slot 0 when nobody is human). */
export function traineeTeam(state: MatchState): Team {
  const p = state.config.players.find((x) => x.controller === 'HUMAN') ?? state.config.players[0];
  return p.team;
}

/** Does any human player fight for this team? */
export function isHumanTeam(state: MatchState, team: Team): boolean {
  return state.config.players.some((p) => p.team === team && p.controller === 'HUMAN');
}

export function respawnFighter(state: MatchState, f: Fighter, level: LevelDef, events: GameEvent[]): void {
  const sp = spawnPoint(level, f.team, f.spawnSlot);
  f.pos = { x: sp.x, y: sp.y };
  f.prevPos = { x: sp.x, y: sp.y };
  f.vel = { x: 0, y: 0 };
  f.facing = facingAt(level, sp.x);
  f.grounded = true;
  f.lastGroundedTick = state.tick;
  f.floor = Math.round(sp.y / 4) as FloorId;
  f.mode = 'GROUND';
  f.action = 'NONE';
  f.actionTick = 0;
  f.actionDuration = 0;
  f.moveId = null;
  f.attackHitIds = [];
  f.inputLog = [];
  f.crouching = false;
  f.stamina = TUNING.combat.stamina.max;
  f.comboHits = 0;
  f.comboDamage = 0;
  f.juggleHits = 0;
  f.dashTicks = 0;
  f.hp = f.maxHp;
  f.stagger = 0;
  f.hitstop = 0;
  f.respawnAt = -1;
  f.invulnUntil = state.tick + secondsToTicks(TUNING.fighters.spawnProtectionSeconds);
  f.spawnProtected = true;
  f.buffer = { jump: 0 };
  events.push({ type: 'RESPAWN', fighter: f.id });
}

function setCommand(state: MatchState, player: number, command: SquadCommand, events: GameEvent[], level: LevelDef) {
  const squad = state.squads[player];
  const b = bossForPlayer(state, player);
  if (!squad || !b) return;
  squad.command = command;
  if (command === 'HOLD') {
    const anchors: typeof squad.anchors = {};
    for (const f of state.fighters) {
      if (f.owner !== player || f.isBoss) continue;
      const fl = level.floors[b.floor] ?? level.floors[0];
      const x = Math.max(fl.x0, Math.min(fl.x1, b.pos.x + (f.botIndex - 2) * 1.5));
      anchors[f.id] = { floor: b.floor, x };
    }
    squad.anchors = anchors;
  }
  events.push({ type: 'COMMAND', team: b.team, player, command });
}

/** Upper floors (F4 and roof) the defenders must not lose control of. */
export function attackersThreatenTop(state: MatchState): boolean {
  return state.capture.progress > 0
    || state.fighters.some((f) => f.team === 'ATTACKER' && isAlive(f) && f.floor >= 3);
}

/**
 * Siege: a CPU defender boss reorders its squad once a second: HOLD home anchors while the
 * attack is far away, ATTACK (hunt) once attackers reach floor 4 or the roof.
 */
function cpuDefenderOrders(state: MatchState, events: GameEvent[], level: LevelDef) {
  if (state.config.rules.objective !== 'SIEGE' || state.playTicks % 60 !== 0 || !level.homeAnchors) return;
  const threat = attackersThreatenTop(state);
  state.config.players.forEach((slot, pi) => {
    if (slot.team !== 'DEFENDER' || slot.controller === 'HUMAN') return;
    const squad = state.squads[pi];
    const anchors: typeof squad.anchors = {};
    for (const f of state.fighters) {
      if (f.owner !== pi || f.isBoss) continue;
      anchors[f.id] = threat
        ? { floor: 4, x: (level.flagPoleX ?? 0) + (f.botIndex - 2) * 2 }
        : { ...level.homeAnchors![f.botIndex] };
    }
    if (squad.command === 'HOLD' && JSON.stringify(squad.anchors) === JSON.stringify(anchors)) return;
    squad.command = 'HOLD';
    squad.anchors = anchors;
    events.push({ type: 'COMMAND', team: 'DEFENDER', player: pi, command: 'HOLD' });
  });
}

/** Cycle a player's squad order. A team id means that team's first boss (classic siege). */
export function cycleCommand(state: MatchState, who: Team | number, events: GameEvent[], level: LevelDef = getLevel(state.config.map)): void {
  const player = typeof who === 'number' ? who : bossOf(state, who)?.playerIndex ?? -1;
  const squad = state.squads[player];
  if (!squad) return;
  const next = COMMAND_CYCLE[(COMMAND_CYCLE.indexOf(squad.command) + 1) % COMMAND_CYCLE.length];
  setCommand(state, player, next, events, level);
}

/** Per-fighter action timers (plan §4.4.6). */
function advanceAction(state: MatchState, f: Fighter, level: LevelDef, events: GameEvent[]) {
  const S = TUNING.combat.stagger;
  f.actionTick++;
  if (f.dashTicks > 0) f.dashTicks--;
  switch (f.action) {
    case 'DODGE':
    case 'ATTACK':
    case 'BLOCKSTUN':
    case 'GUARDBREAK':
    case 'HITSTUN':
    case 'GETUP':
      if (f.actionTick >= f.actionDuration) {
        f.action = 'NONE';
        f.moveId = null;
        f.actionTick = 0;
        f.dashTicks = 0;
      }
      break;
    case 'KNOCKDOWN':
      if (f.actionTick >= f.actionDuration) {
        f.action = 'GETUP';
        f.actionTick = 0;
        f.actionDuration = S.getupTicks;
        f.invulnUntil = state.tick + S.getupInvulnTicks;
      }
      break;
    case 'DEAD':
      if (f.respawnAt >= 0 && state.tick >= f.respawnAt) respawnFighter(state, f, level, events);
      break;
    default:
      break;
  }
  if (f.spawnProtected && state.tick >= f.invulnUntil) f.spawnProtected = false;
}

/** Turn an InputFrame into actions: block, crouch, dodge and moves via the combo resolver (v2 plan §2). */
function applyInput(state: MatchState, f: Fighter, input: InputFrame, events: GameEvent[], level: LevelDef) {
  const B = TUNING.movement.bufferTicks;
  const D = TUNING.combat.dodge;
  f.buffer.jump = Math.max(0, f.buffer.jump - 1);
  if (input.jumpPressed) f.buffer.jump = B;

  if (f.action === 'BLOCK' && !input.block) { f.action = 'NONE'; f.actionTick = 0; }

  // Chains and chord upgrades happen during an attack.
  if (f.action === 'ATTACK') {
    const d = resolveMove(f, state.tick, false);
    if (d) startMove(state, f, d.move, events);
    return;
  }

  const onFlat = f.grounded && f.mode === 'GROUND';
  f.crouching = onFlat && input.down && (f.action === 'NONE' || f.action === 'BLOCK') && !nearDescent(level, f);
  if (f.action !== 'NONE' && f.action !== 'BLOCK') return;

  if (f.mode !== 'LADDER' && f.mode !== 'STAIR' && input.left !== input.right && f.action === 'NONE' && !f.crouching) {
    f.facing = input.left ? -1 : 1;
  }

  if (input.dodgePressed && onFlat && state.tick >= f.dodgeReadyAt && f.stamina >= D.stamina) {
    spendStamina(f, D.stamina, state.tick);
    f.action = 'DODGE';
    f.actionTick = 0;
    f.actionDuration = D.ticks;
    f.crouching = false;
    f.dashTicks = D.ticks;
    f.vel.x = (-f.facing * D.distance * 60) / D.ticks;
    f.invulnUntil = state.tick + D.invulnTo;
    f.dodgeReadyAt = state.tick + D.ticks + D.cooldownTicks;
    events.push({ type: 'DODGE', fighter: f.id });
    return;
  }

  if (input.block && f.grounded && (f.mode === 'GROUND' || f.mode === 'STAIR')) {
    if (f.action !== 'BLOCK') {
      f.action = 'BLOCK';
      f.actionTick = 0;
      f.vel.x *= 0.5;
    }
    return;
  }
  if (f.mode === 'LADDER') return;
  const d = resolveMove(f, state.tick, true);
  if (d) {
    f.crouching = false;
    startMove(state, f, d.move, events);
  }
}

/**
 * Advance the match by one 60 Hz tick (plan §5.5).
 * `playerInputs[i]` = player slot i (CPU slots are ignored). AI fighters compute their own inputs.
 */
export function stepMatch(
  state: MatchState, playerInputs: readonly InputFrame[], events: GameEvent[], level: LevelDef = getLevel(state.config.map),
): void {
  const firstEvent = events.length;
  for (const f of state.fighters) { f.prevPos.x = f.pos.x; f.prevPos.y = f.pos.y; }

  if (state.phase === 'COUNTDOWN') {
    const total = secondsToTicks(TUNING.match.countdownSeconds);
    const before = Math.ceil((total - state.phaseTick) / 60);
    if (state.phaseTick === 0) events.push({ type: 'COUNTDOWN', value: before });
    state.phaseTick++;
    const after = Math.ceil((total - state.phaseTick) / 60);
    if (after !== before && after > 0) events.push({ type: 'COUNTDOWN', value: after });
    if (state.phaseTick >= total) {
      state.phase = 'PLAYING';
      state.phaseTick = 0;
      events.push({ type: 'MATCH_START' });
    }
    state.tick++;
    return;
  }

  const playing = state.phase === 'PLAYING';
  if (!playing) state.phaseTick++;
  const rules = state.config.rules;
  const trainingTeam = rules.objective === 'TRAINING' ? traineeTeam(state) : undefined;

  // 1. Inputs.
  const inputs: InputFrame[] = state.fighters.map((f) => {
    if (!playing) return EMPTY_INPUT;
    if (f.isBoss && !isAiControlled(state, f)) return playerInputs[f.playerIndex] ?? EMPTY_INPUT;
    if (trainingTeam && f.team !== trainingTeam && rules.dummy !== 'FIGHT') return dummyInput(state, f, rules.dummy);
    return computeAiInput(state, f, level, events);
  });

  // 2. Squad commands.
  if (playing) {
    for (const f of state.fighters) {
      if (f.isBoss && inputs[f.id].commandPressed) cycleCommand(state, f.playerIndex, events, level);
    }
    cpuDefenderOrders(state, events, level);
  }

  // 3. Fighter updates.
  for (const f of state.fighters) {
    // Presses are recorded even during hit-stop so combos typed on hit are never lost.
    if (isAlive(f) && playing) recordPresses(f, inputs[f.id], state.tick);
    if (f.hitstop > 0) { f.hitstop--; continue; }
    advanceAction(state, f, level, events);
    if (isAlive(f)) applyInput(state, f, inputs[f.id], events, level);
    let move = isAlive(f) ? inputs[f.id] : EMPTY_INPUT;
    if (f.crouching) move = { ...move, left: false, right: false, jumpPressed: false };
    updateLocomotion(level, f, move, state.tick, events);
    regenStamina(f, state.tick);
    updateComboState(f);
  }

  // 4. Soft separation, 5. combat.
  separateEnemies(level, state.fighters);
  if (playing) resolveHits(state, events);
  // Hits/KOs can knock fighters off stairs or ladders (where solids are ignored).
  for (const f of state.fighters) if (f.mode === 'AIR' || f.mode === 'GROUND') depenetrate(level, f);

  // Safety net: anything that left the world (should never happen) is respawned.
  for (const f of state.fighters) {
    if (isAlive(f) && (f.pos.y < -5 || !Number.isFinite(f.pos.x) || !Number.isFinite(f.pos.y))) {
      killFighter(state, f, -1, events);
    }
  }

  if (playing) {
    state.playTicks++;
    tickObjective(state, level, events, firstEvent);
    if (state.phase === 'PLAYING' && rules.timerSeconds > 0) {
      state.timeLeftTicks = Math.max(0, state.timeLeftTicks - 1);
      if (state.timeLeftTicks % 60 === 0) {
        const s = state.timeLeftTicks / 60;
        if ((TUNING.match.timerWarnings as readonly number[]).includes(s)) events.push({ type: 'TIMER_WARNING', secondsLeft: s });
      }
      if (state.timeLeftTicks === 0) endMatch(state, timeoutWinner(state), 'TIMEOUT', events);
    }
    // Release tokens on dead targets.
    for (const key of Object.keys(state.attackTokens)) {
      const t = state.fighters[+key];
      if (!t || !isAlive(t)) delete state.attackTokens[+key];
    }
  }
  state.tick++;
}

export function isMatchOverForUi(state: MatchState): boolean {
  return state.phase === 'ENDED' && state.phaseTick >= secondsToTicks(TUNING.match.endBannerSeconds);
}

export interface PlayerResult {
  player: number;
  team: Team;
  kos: number;
  deaths: number;
  /** Damage dealt by this player's boss. */
  damage: number;
  /** KOs by this player's squad bots. */
  squadKos: number;
  controller: 'HUMAN' | 'CPU';
}

export interface MatchResults {
  mode: string;
  objective: ObjectiveKind;
  map: string;
  /** null = draw (or a training session). */
  winner: Team | null;
  reason: EndReason;
  durationSeconds: number;
  peakCapture: number;
  /** Team KOs (bosses + bots). */
  kos: Record<Team, number>;
  /** Objective score per team. */
  score: Record<Team, number>;
  teams: Team[];
  players: PlayerResult[];
  seed: number;
  stuckEvents: number;
}

export function computeResults(state: MatchState): MatchResults {
  const kos = teamRecord(0);
  for (const f of state.fighters) kos[f.team] += f.stats.kos;
  const players = state.config.players.map((slot, p): PlayerResult => {
    const b = bossForPlayer(state, p);
    const squadKos = state.fighters.filter((f) => f.owner === p && !f.isBoss).reduce((n, f) => n + f.stats.kos, 0);
    return {
      player: p, team: slot.team, kos: b?.stats.kos ?? 0, deaths: b?.stats.deaths ?? 0,
      damage: Math.round(b?.stats.damage ?? 0), squadKos, controller: slot.controller,
    };
  });
  return {
    mode: state.config.mode,
    objective: state.config.rules.objective,
    map: state.config.map,
    winner: state.phase === 'ENDED' ? state.winner : null,
    reason: state.endReason ?? 'TIMEOUT',
    durationSeconds: state.playTicks / 60,
    peakCapture: state.capture.peak,
    kos,
    score: { ...state.score },
    teams: [...state.teams],
    players,
    seed: state.seed,
    stuckEvents: state.stuckEvents,
  };
}

/** End a match early (training "end session", local quit with results). */
export function forfeitMatch(state: MatchState, winner: Team | null, events: GameEvent[]): void {
  if (state.phase === 'ENDED') return;
  endMatch(state, winner, 'TIMEOUT', events);
}

// ---- Debug helpers (plan §5.9) ----
export function debugKillBots(state: MatchState, team: Team, events: GameEvent[]): void {
  for (const f of state.fighters) if (f.team === team && !f.isBoss && isAlive(f)) killFighter(state, f, -1, events);
}
export function debugSetCapture(state: MatchState, value: number): void {
  state.capture.progress = value;
}
export function debugSetTimer(state: MatchState, seconds: number): void {
  state.timeLeftTicks = secondsToTicks(seconds);
}

export { otherTeam, releaseTokensFor, spawnPoint };
export type { PlayerSlot };
