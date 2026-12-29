import type { Traits } from '../config/attributes';
import { BOT_TYPE_IDS, DEFAULT_SQUAD, fighterKit, getBotType, type BotTypeId } from '../config/botTypes';
import type { CharacterId } from '../config/characters';
import { evadeOf, evadeTravel } from '../config/evades';
import { powerOf, type PowerTable } from '../config/power';
import type { StyleId } from '../config/styles';
import { magOf } from '../config/weapons';
import { BURN_FLOOR, getRoomType, roomWeapon, type RoomTypeDef } from '../config/rooms';
import { SHOP } from '../config/tools';
import { PREP } from '../config/traps';
import { TUNING, secondsToTicks } from '../config/tuning';
import { getMove } from '../combat/moves';
import { weaponFor } from '../config/limits';
import { bladeFor, bookOf, canSkill, resolveSkill, TAP_TICKS } from '../combat/blades';
import { recordPresses, resolveMove } from '../combat/resolver';
import { floorFromY, topFloor, type LevelDef } from '../level/building';
import { getLevel } from '../level/maps';
import { computeAiInput, createBotMemory, dummyInput } from '../ai/brain';
import { storyInput } from '../ai/storyBrain';
import { besideHero, chapterOf, initStory, tickStory } from './story';
import { castAuras, healAllies, isAlive, killFighter, regenHealth, regenStamina, releaseTokensFor, holdStrikes, resolveHits, spendStamina, startMove, updateComboState } from './combat';
import { stepEvade, stepStunt } from './stunts';
import { endMatch, initObjective, tickObjective, timeoutWinner } from './objectives';
import { initParts, repairBuilding, repairSpot } from './damage';
import { dropFurniture, solidView } from './floors';
import { holdAtTraps, inPrep, initPrep, keepInside, tickPrep, tickTraps, trapKeys } from './traps';
import { tickObjects, handleObject } from './objects';
import { isComing, roofDrop, sendFor } from './rides';
import { fireGuns, predictShot, pullTrigger, stepShots, tickReload } from './shots';
import { cpuArms, enterRounds, initRounds, roundFrozen, tickRounds, waitingInput } from './rounds';
import { initMounts, manGun, tickMounts } from './mounts';
import { facingAt, spawnPoint } from './spawn';
import { depenetrate, nearDescent, updateLocomotion } from './physics';
import { cpuGear, tickGear } from './gear';
import { applyTool, buyTool, cpuTools, initWallets, newWallet, nextTool, shopOpen, throwByBot, tickCoins, walletOf } from './tools';
import { hasDoors, holdAtDoors, initDoors, ladderOpen, siegeEntry, tickDoors } from './siege';
import {
  EMPTY_INPUT, TEAMS, otherTeam, teamRecord,
  type EndReason, type Fighter, type GameEvent, type InputFrame, type LegacyMatchConfig, type MatchConfig,
  type MatchRules, type MatchState, type ObjectiveKind, type PlayerSlot, type SquadCommand, type SquadState, type Team,
  type WeaponId,
} from './types';

const COMMAND_CYCLE: SquadCommand[] = ['FOLLOW', 'HOLD', 'ATTACK'];
/** Fighters in the classic siege layout (2 bosses × (1 + 3 bots)). */
export const FIGHTER_COUNT = 8;
const BOT_WEAPONS: WeaponId[] = ['PISTOL', 'SHORT_SWORD', 'BASEBALL_BAT'];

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
      players: c.players.map((p) => ({ ...p, ...(p.squad ? { squad: [...p.squad] } : {}), ...(p.tools ? { tools: [...p.tools] } : {}) })),
      rules: { ...defaultRules(c.rules.objective), ...c.rules },
      ...(c.power ? { power: c.power } : {}),
    };
  }
  return siegeConfig(c);
}

function makeFighter(
  id: number, team: Team, isBoss: boolean, playerIndex: number, owner: number, botIndex: number, weapon: WeaponId,
  spawnSlot: number, level: LevelDef, character: CharacterId | null = null,
  botType: BotTypeId | null = null, style: StyleId | null = null, room: RoomTypeDef = getRoomType(null), power?: PowerTable,
): Fighter {
  weapon = roomWeapon(room, weapon);
  const sp = spawnPoint(level, team, spawnSlot);
  const kit = fighterKit({ isBoss, character, botType });
  const { hp, ...boost } = powerOf(power, { isBoss, character, botType });
  const maxHp = Math.max(1, Math.round((isBoss ? TUNING.fighters.bossHp : TUNING.fighters.botHp) * kit.hp * room.hp * hp));
  return {
    id, team, isBoss, playerIndex, owner, botIndex, spawnSlot, weapon, ammo: magOf(weapon), reloadAt: 0, aim: 0, aiming: false, shotAt: 0, rounds: {}, wantGear: 0, wantUntil: 0, character, style, botType, boost,
    scale: (isBoss ? TUNING.fighters.bossScale : 1) * kit.size * room.size,
    pos: { x: sp.x, y: sp.y }, prevPos: { x: sp.x, y: sp.y }, vel: { x: 0, y: 0 },
    facing: facingAt(level, sp.x),
    grounded: true, lastGroundedTick: 0, floor: floorFromY(level, sp.y),
    mode: 'GROUND', stairId: 0, stairS: 0, ladderId: 0,
    action: 'NONE', actionTick: 0, actionDuration: 0, moveId: null, attackHitIds: [],
    inputLog: [], crouching: false, stamina: TUNING.combat.stamina.max, staminaRegenAt: 0, energy: 0,
    comboHits: 0, comboDamage: 0, juggleHits: 0, reaction: 'high', dashTicks: 0, dodgeReadyAt: 0,
    hp: maxHp, maxHp, stagger: 0, lastHitTick: -1000, lastHitterId: -1,
    invulnUntil: 0, spawnProtected: false, hitstop: 0, flashUntil: 0, deathTick: -1, respawnAt: -1,
    buffer: { jump: 0 }, repairing: false, carry: -1,
    stride: 0, stats: { kos: 0, deaths: 0, damage: 0 },
  };
}

/** Attributes from the boss editor on top of the fighter type. */
export function applyTraits(f: Fighter, t: Traits | undefined): void {
  if (!t) return;
  f.maxHp = Math.round(f.maxHp * t.hp);
  f.hp = f.maxHp;
  f.boost = { damage: f.boost.damage * t.damage, speed: f.boost.speed * t.speed, stamina: t.stamina, energy: t.energy, counter: t.counter };
}

/** The weapon a player walks in with: blades and stories have their own rules, otherwise the type decides. */
const armed = (config: MatchConfig, slot: PlayerSlot): WeaponId =>
  config.rules.blades || config.rules.objective === 'STORY' ? slot.weapon : weaponFor(slot.character, getRoomType(config.rules.room), slot.weapon);

function makeBot(id: number, team: Team, owner: number, botIndex: number, type: BotTypeId | null, spawnSlot: number, level: LevelDef, room: RoomTypeDef, power?: PowerTable): Fighter {
  const weapon = getBotType(type).weapon ?? BOT_WEAPONS[(botIndex - 1) % 3];
  return makeFighter(id, team, false, -1, owner, botIndex, weapon, spawnSlot, level, null, type, null, room, power);
}

/** Bots each player may call in: big teams get fewer, so 4 v 4 stays at 24 fighters. */
export function reservesPerPlayer(config: MatchConfig): number {
  if (config.rules.noBots) return 0;
  const perTeam = Math.max(...TEAMS.map((t) => config.players.filter((p) => p.team === t).length));
  return perTeam >= 3 ? 1 : TUNING.reinforcements.perMatch;
}

/** Bots a slot starts with. */
export const startingBots = (slot: PlayerSlot): number => Math.max(0, Math.min(3, slot.bots));

/** Append a bot to a player's squad (reinforcements; also replayed on online clients). */
export function addBot(state: MatchState, player: number, type: BotTypeId, level: LevelDef = getLevel(state.config.map)): Fighter {
  const team = state.config.players[player].team;
  const index = state.fighters.filter((f) => f.owner === player && !f.isBoss).length + 1;
  const slot = state.fighters.filter((f) => f.team === team).length;
  const f = makeBot(state.fighters.length, team, player, index, type, slot, level, getRoomType(state.config.rules.room), state.config.power);
  // One against one, a full bot would decide the match: this one hits softer and has one life (killFighter).
  if (leadsAlone(state.config, player) && !state.story) {
    f.hp = f.maxHp = Math.max(1, Math.round(f.maxHp * LONE_BOT.hp));
    f.boost.damage *= LONE_BOT.damage;
  }
  state.fighters.push(f);
  state.bots[f.id] = createBotMemory();
  return f;
}

/** Can this player call bots at all in this match? */
export const canReinforce = (state: MatchState, player: number): boolean => (state.config.players[player]?.bots ?? 0) > 0 || leadsAlone(state.config, player);

/** Strength of the only bot a commander calls into a match without squads. */
export const LONE_BOT = { hp: 1, damage: 0.6 };

/** A commander without a squad may still call one bot, where bots are allowed at all. */
function leadsAlone(config: MatchConfig, player: number): boolean {
  const p = config.players[player];
  const { rules } = config;
  return p?.character === 'commander' && !p.bots && !p.late && !rules.noBots && !rules.blades && !['ROUNDS', 'TRAINING'].includes(rules.objective);
}

function reinforce(state: MatchState, player: number, events: GameEvent[], level: LevelDef): void {
  const r = state.reserves[player];
  if (!canReinforce(state, player) || r.left <= 0 || state.tick < r.readyTick) return;
  r.left--;
  r.readyTick = state.tick + secondsToTicks(TUNING.reinforcements.cooldownSeconds);
  const f = addBot(state, player, r.pick, level);
  const squad = state.squads[player];
  const boss = bossForPlayer(state, player);
  if (squad.command === 'HOLD' && !hasDoors(state)) squad.anchors[f.id] = { floor: boss.floor, x: boss.pos.x };
  // Sieges: the bot comes by helicopter or truck and gets out when it arrives.
  if (hasDoors(state)) sendFor(state, f);
  else respawnFighter(state, f, level, events);
  if (state.story) besideHero(state, f, level);
  events.push({ type: 'REINFORCE', player, fighter: f.id });
}

/** A CPU boss answers the reinforcements of human opponents, never more than they called. */
function cpuReinforce(state: MatchState, events: GameEvent[], level: LevelDef): void {
  if (state.playTicks % 60 !== 0) return;
  const players = state.config.players;
  const called = (i: number) => state.fighters.filter((f) => f.owner === i && !f.isBoss).length - startingBots(players[i]);
  players.forEach((p, i) => {
    if (p.controller !== 'CPU') return;
    const rival = Math.max(0, ...players.map((q, j) => (q.team !== p.team && q.controller === 'HUMAN' ? called(j) : 0)));
    if (called(i) < rival || (leadsAlone(state.config, i) && state.playTicks >= 900)) reinforce(state, i, events, level);
  });
}

/**
 * Build a fresh match. Rematches always call this — no state is carried over (plan §5.4).
 * Fighter ids = array index: teams in TEAMS order, then player slots in order, each boss followed
 * by its bots (the classic siege keeps attacker boss = 0, defender boss = 4).
 */
export function createMatch(input: MatchConfig | LegacyMatchConfig, seed: number, levelArg?: LevelDef): MatchState {
  const all = normalizeConfig(input);
  // Players who joined later are added the way the running match added them.
  const config = { ...all, players: all.players.filter((p) => !p.late) };
  const level = levelArg ?? getLevel(config.map);
  const fighters: Fighter[] = [];
  const teams = TEAMS.filter((t) => config.players.some((p) => p.team === t));
  const used = teamRecord(0);
  const room = getRoomType(config.rules.room);
  const { blades } = config.rules;
  if (blades) for (const p of config.players) p.weapon = bladeFor(blades, p.weapon);
  for (const team of teams) {
    config.players.forEach((slot, pi) => {
      if (slot.team !== team) return;
      fighters.push(makeFighter(fighters.length, team, true, pi, pi, 0, armed(config, slot), used[team]++, level, slot.character ?? null, null, slot.style ?? null, room, config.power));
      applyTraits(fighters[fighters.length - 1], slot.traits);
      for (let b = 1; b <= startingBots(slot); b++) {
        fighters.push(makeBot(fighters.length, team, pi, b, slot.squad?.[b - 1] ?? null, used[team]++, level, room, config.power));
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
    shots: [],
    nextShot: 1,
    squads,
    bots: {},
    attackTokens: {},
    score: teamRecord(0),
    teams,
    ctf: [],
    rounds: null,
    zones: [],
    doors: [],
    parts: [],
    prep: { left: 0, points: [], pick: [] },
    traps: [],
    guns: [],
    drones: [],
    reserves: config.players.map((p, i) => ({ left: leadsAlone(config, i) ? 1 : reservesPerPlayer(config), readyTick: 0, pick: p.squad?.[3] ?? DEFAULT_SQUAD[3] })),
    wallets: [],
    winner: null,
    endReason: null,
    config,
    stuckEvents: 0,
  };
  initWallets(state);
  initObjective(state, level);
  initDoors(state, level);
  state.parts = initParts(state, level);
  initPrep(state, level);
  state.guns = initMounts(state, level);
  initRounds(state);
  initStory(state, level);
  for (const f of fighters) {
    const at = siegeEntry(state, level, f, true);
    if (at) moveTo(f, at, level);
  }
  for (const f of fighters) if (isAiControlled(state, f)) state.bots[f.id] = createBotMemory();
  for (const p of all.players) if (p.late) addPlayer(state, p, level);
  return state;
}

/**
 * A player enters a running match without bots as an extra fighter. Runs on the server and on every
 * client, so all lists that go by player number grow in the same order.
 */
export function addPlayer(state: MatchState, slot: PlayerSlot, level: LevelDef = getLevel(state.config.map), events: GameEvent[] = []): Fighter {
  const player = state.config.players.length;
  const room = getRoomType(state.config.rules.room);
  const { blades } = state.config.rules;
  if (blades) slot = { ...slot, weapon: bladeFor(blades, slot.weapon) };
  state.config.players.push({ ...slot, bots: 0, late: true });
  state.squads.push({ command: 'FOLLOW', anchors: {} });
  state.reserves.push({ left: 0, readyTick: 0, pick: DEFAULT_SQUAD[3] });
  state.wallets.push(newWallet(state));
  state.prep.points.push(0);
  state.prep.pick.push(0);
  state.drones.push({ x: level.building.x0 - 5, y: 3, up: false });
  const spawnSlot = state.fighters.filter((f) => f.team === slot.team).length;
  const f = makeFighter(state.fighters.length, slot.team, true, player, player, 0, armed(state.config, slot), spawnSlot, level, slot.character ?? null, null, slot.style ?? null, room, state.config.power);
  state.fighters.push(f);
  if (isAiControlled(state, f)) state.bots[f.id] = createBotMemory();
  respawnFighter(state, f, level, events);
  enterRounds(state, f);
  return f;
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

function moveTo(f: Fighter, at: { x: number; y: number; facing?: 1 | -1 }, level: LevelDef): void {
  f.pos = { x: at.x, y: at.y };
  f.prevPos = { x: at.x, y: at.y };
  f.facing = at.facing ?? facingAt(level, at.x);
  f.floor = floorFromY(level, at.y);
}

export function respawnFighter(state: MatchState, f: Fighter, level: LevelDef, events: GameEvent[]): void {
  const landing = isComing(f);
  const entry = siegeEntry(state, level, f) ?? spawnPoint(level, f.team, f.spawnSlot);
  const rope = landing && f.team === 'DEFENDER';
  moveTo(f, rope ? roofDrop(level) : entry, level);
  f.vel = { x: 0, y: 0 };
  f.grounded = true;
  f.lastGroundedTick = state.tick;
  f.mode = 'GROUND';
  f.deathTick = landing ? -Math.max(2, state.tick) : -1;
  if (rope) {
    // Jump off the helicopter.
    f.pos.y += TUNING.rides.dropHeight;
    f.prevPos.y = f.pos.y;
    f.grounded = false;
    f.mode = 'AIR';
  }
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
  f.ammo = magOf(f.weapon);
  f.rounds = {};
  f.stagger = 0;
  f.hitstop = 0;
  f.aiming = false;
  f.shotAt = 0;
  f.respawnAt = -1;
  f.invulnUntil = state.tick + secondsToTicks(TUNING.fighters.spawnProtectionSeconds);
  f.spawnProtected = true;
  f.buffer = { jump: 0 };
  f.repairing = false;
  f.carry = -1;
  events.push({ type: 'RESPAWN', fighter: f.id });
}

/** Any of the six orders, straight from the commander screen. */
export function orderSquad(state: MatchState, player: number, command: SquadCommand, events: GameEvent[]): void {
  setCommand(state, player, command, events, getLevel(state.config.map));
}

/** The next bot of a type of your choice, like the call key. False = none left or too soon. */
export function callBot(state: MatchState, player: number, type: BotTypeId, events: GameEvent[]): boolean {
  const r = state.reserves[player];
  if (state.phase !== 'PLAYING' || !r || r.left <= 0 || state.tick < r.readyTick || !canReinforce(state, player)) return false;
  r.pick = type;
  reinforce(state, player, events, getLevel(state.config.map));
  return true;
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

/** The roof and the floor under it, which the defenders must not lose control of. */
export function attackersThreatenTop(state: MatchState, level: LevelDef = getLevel(state.config.map)): boolean {
  return state.capture.progress > 0
    || state.fighters.some((f) => f.team === 'ATTACKER' && isAlive(f) && f.floor >= topFloor(level) - 1);
}

/**
 * Siege: a CPU defender boss reorders its squad once a second: HOLD home anchors while the
 * attack is far away, ATTACK (hunt) once attackers reach floor 4 or the roof.
 */
function cpuDefenderOrders(state: MatchState, events: GameEvent[], level: LevelDef) {
  // With siege doors the garrison is posted by sim/siege.ts.
  if (hasDoors(state)) return;
  if (state.config.rules.objective !== 'SIEGE' || state.playTicks % 60 !== 0 || !level.homeAnchors) return;
  const threat = attackersThreatenTop(state, level);
  state.config.players.forEach((slot, pi) => {
    if (slot.team !== 'DEFENDER' || slot.controller === 'HUMAN') return;
    const squad = state.squads[pi];
    const anchors: typeof squad.anchors = {};
    for (const f of state.fighters) {
      if (f.owner !== pi || f.isBoss) continue;
      anchors[f.id] = threat
        ? { floor: topFloor(level), x: (level.flagPoleX ?? 0) + (f.botIndex - 2) * 2 }
        : { ...level.homeAnchors![f.botIndex] };
    }
    if (squad.command === 'HOLD' && JSON.stringify(squad.anchors) === JSON.stringify(anchors)) return;
    squad.command = 'HOLD';
    squad.anchors = anchors;
    events.push({ type: 'COMMAND', team: 'DEFENDER', player: pi, command: 'HOLD' });
  });
}

/** Rooms full of fire: everybody loses health slowly, but never the last part. */
function burn(state: MatchState): void {
  const rate = getRoomType(state.config.rules.room).burn;
  if (rate) for (const f of state.fighters) if (isAlive(f) && f.hp > f.maxHp * BURN_FLOOR) f.hp = Math.max(f.maxHp * BURN_FLOOR, f.hp - rate / 60);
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

  const { rules } = state.config;
  const low = input.down || f.crouching;
  const skills = bookOf(rules, f, low);
  let evade = input.dodgePressed;
  if (f.action === 'BLOCK' && !input.block) {
    // The block key only tapped: a skill where there is one, otherwise the fighter's own dodge.
    // The AI lets go of block all the time, so for it a tap means only the skill.
    const tap = f.actionTick <= TAP_TICKS && f.mode === 'GROUND';
    const tapped = !!skills && tap;
    if (tap && !rules.blades && !isAiControlled(state, f)) evade = true;
    f.action = 'NONE';
    f.actionTick = 0;
    if (tapped && canSkill(f, skills.L)) { f.crouching = false; startMove(state, f, skills.L, events); return; }
  }

  // Chains and chord upgrades happen during an attack.
  if (f.action === 'ATTACK') {
    const found = skills ? null : resolveMove(f, state.tick, false);
    const next = skills ? resolveSkill(rules, f, state.tick, false) : found?.move;
    // Another key made it a bigger move: the first one never happened, so it costs nothing.
    if (found?.via === 'chord') f.energy += getMove(f.moveId)?.cost?.energy ?? 0;
    if (next) startMove(state, f, next, events);
    return;
  }

  const onFlat = f.grounded && f.mode === 'GROUND';
  f.crouching = onFlat && input.down && (f.action === 'NONE' || f.action === 'BLOCK') && !nearDescent(level, f, (n) => ladderOpen(state, level, f, n));
  if (f.action !== 'NONE' && f.action !== 'BLOCK') return;

  if (f.mode !== 'LADDER' && f.mode !== 'STAIR' && input.left !== input.right && f.action === 'NONE' && !f.crouching) {
    f.facing = input.left ? -1 : 1;
  }

  const dodgeCost = fighterKit(f).dodgeCost;
  if (evade && onFlat && state.tick >= f.dodgeReadyAt && f.stamina >= D.stamina * dodgeCost) {
    spendStamina(f, D.stamina * dodgeCost, state.tick);
    f.action = 'DODGE';
    f.actionTick = 0;
    const how = evadeOf(f.character);
    f.actionDuration = how.ticks;
    f.crouching = false;
    f.dashTicks = how.ticks;
    f.vel.x = (evadeTravel(f, input) * 60) / how.ticks;
    if (how.lift) { f.vel.y = how.lift; f.mode = 'AIR'; f.grounded = false; }
    if (how.heal) f.hp = Math.min(f.maxHp, f.hp + how.heal);
    f.invulnUntil = Math.max(f.invulnUntil, state.tick + how.safe);
    f.dodgeReadyAt = state.tick + how.ticks + Math.round(D.cooldownTicks * dodgeCost);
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
  const attack = input.punchPressed || input.kickPressed || input.heavyPressed || input.weaponPressed || input.specialPressed;
  if ((input.grabPressed || f.carry >= 0) && handleObject(state, level, f, input.grabPressed, attack, events)) return;
  const next = skills ? resolveSkill(rules, f, state.tick, true) : resolveMove(f, state.tick, true)?.move;
  if (next) {
    f.crouching = false;
    startMove(state, f, next, events);
  }
}

/** The room's rules; a story chapter can change gravity and grip. */
function roomNow(state: MatchState): RoomTypeDef {
  const room = getRoomType(state.config.rules.room);
  const c = chapterOf(state);
  return c?.gravity || c?.grip ? { ...room, gravity: c.gravity ?? room.gravity, grip: c.grip ?? room.grip } : room;
}

/** One fighter's own part of a tick: presses, action timers, moves and locomotion. */
function stepFighter(state: MatchState, f: Fighter, input: InputFrame, level: LevelDef, events: GameEvent[], playing: boolean, real = true): void {
  // Presses are recorded even during hit-stop so combos typed on hit are never lost.
  if (isAlive(f) && playing) recordPresses(f, input, state.tick);
  f.repairing = false;
  if (f.hitstop > 0) { f.hitstop--; return; }
  advanceAction(state, f, level, events);
  const manning = isAlive(f) && playing && manGun(state, level, f, input, events, real);
  if (manning) input = EMPTY_INPUT;
  if (isAlive(f) && !manning) applyInput(state, f, input, events, level);
  stepStunt(state, f);
  stepEvade(state, f);
  let move = isAlive(f) ? input : EMPTY_INPUT;
  const spot = input.repair && playing && isAlive(f) && !input.jumpPressed ? repairSpot(state, level, f) : null;
  if (spot) {
    // Both hands on the job: no walking while repairing.
    f.repairing = true;
    f.crouching = false;
    if (Math.abs(spot.x - f.pos.x) > 0.2) f.facing = spot.x > f.pos.x ? 1 : -1;
    move = EMPTY_INPUT;
  }
  if (f.crouching) move = { ...move, left: false, right: false, jumpPressed: false };
  const hurry = inPrep(state) && f.team === 'DEFENDER' ? PREP.speed : 1;
  updateLocomotion(solidView(state, level), f, move, state.tick, events, (n) => ladderOpen(state, level, f, n), state.tick < (walletOf(state, f)?.hasteUntil ?? 0) ? SHOP.haste * hurry : hurry, roomNow(state));
  pullTrigger(state, f, isAlive(f) && playing ? input : EMPTY_INPUT, events, real);
  tickReload(f, state.tick);
  regenStamina(f, state.tick);
  regenHealth(f, state.tick);
  updateComboState(f);
}

/**
 * Online: advance only the local player's fighter by one tick, ahead of the server (net/onlineView.ts).
 * Hits, KOs and everything about other fighters stay with the server.
 */
export function predictFighter(state: MatchState, f: Fighter, input: InputFrame, events: GameEvent[], level: LevelDef = getLevel(state.config.map)): void {
  f.prevPos = { x: f.pos.x, y: f.pos.y };
  if (state.phase !== 'PLAYING' || !isAlive(f)) return;
  stepFighter(state, f, inPrep(state) && f.team === 'ATTACKER' ? EMPTY_INPUT : roundFrozen(state) ? waitingInput(input) : input, level, events, true, false);
  holdStrikes(state, [f]);
  holdAtDoors(state, level, [f]);
  holdAtTraps(state, [f]);
  keepInside(state, level, [f]);
  predictShot(f, events);
  if (f.mode === 'AIR' || f.mode === 'GROUND') depenetrate(solidView(state, level), f);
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
  const prep = playing && inPrep(state);
  if (!playing) state.phaseTick++;
  const rules = state.config.rules;
  const trainingTeam = rules.objective === 'TRAINING' ? traineeTeam(state) : undefined;

  // 1. Inputs.
  const inputs: InputFrame[] = state.fighters.map((f) => {
    if (!playing) return EMPTY_INPUT;
    if (f.isBoss && !isAiControlled(state, f)) return playerInputs[f.playerIndex] ?? EMPTY_INPUT;
    if (trainingTeam && f.team !== trainingTeam && rules.dummy !== 'FIGHT') return dummyInput(state, f, rules.dummy);
    if (state.story) return storyInput(state, f, level);
    // Free-form maps and rooms without bots: a player who lost the connection just stands there.
    if (level.freeform || rules.noBots || (prep && f.team === 'ATTACKER') || roundFrozen(state)) return EMPTY_INPUT;
    return computeAiInput(state, f, level, events);
  });
  if (prep) {
    tickPrep(state, level, inputs, events);
    for (const f of state.fighters) {
      const i = inputs[f.id];
      if (f.team === 'ATTACKER') inputs[f.id] = { ...EMPTY_INPUT, buy: i.buy, gear: i.gear, addBotPressed: i.addBotPressed, nextBotPressed: i.nextBotPressed, commandPressed: i.commandPressed };
      else if (f.isBoss && !isAiControlled(state, f)) {
        trapKeys(state, level, f, i, events);
        inputs[f.id] = { ...i, useToolPressed: false, nextToolPressed: false };
      }
    }
  }

  if (playing && roundFrozen(state)) for (const f of state.fighters) inputs[f.id] = waitingInput(inputs[f.id]);

  // 2. Squad commands.
  if (playing) {
    for (const f of state.fighters) {
      if (!f.isBoss) continue;
      if (inputs[f.id].commandPressed) cycleCommand(state, f.playerIndex, events, level);
      if (inputs[f.id].nextBotPressed && canReinforce(state, f.playerIndex)) {
        const r = state.reserves[f.playerIndex];
        r.pick = BOT_TYPE_IDS[(BOT_TYPE_IDS.indexOf(r.pick) + 1) % BOT_TYPE_IDS.length];
      }
    }
    // Joining bots act from the next tick on (they have no input yet this tick).
    const callers = state.fighters.filter((f) => f.isBoss && inputs[f.id].addBotPressed).map((f) => f.playerIndex);
    for (const p of callers) reinforce(state, p, events, level);
    cpuReinforce(state, events, level);
    for (const f of [...state.fighters]) {
      const i = inputs[f.id];
      if (!i) continue;
      const w = walletOf(state, f);
      if (!w) { if (i.useToolPressed) throwByBot(state, f, events); continue; }
      if (!shopOpen(state)) continue;
      if (i.buy > 0) buyTool(state, f.playerIndex, i.buy - 1, events);
      if (i.nextToolPressed) nextTool(w);
      if (i.useToolPressed) applyTool(state, level, f, events);
    }
    const cpu = prep ? [] : state.rounds ? cpuArms(state) : cpuGear(state);
    tickGear(state, state.fighters.map((f) => cpu[f.id] ?? inputs[f.id]?.gear ?? 0), events);
    if (!level.freeform) cpuTools(state, level, events);
    while (inputs.length < state.fighters.length) inputs.push(EMPTY_INPUT);
    cpuDefenderOrders(state, events, level);
  }

  // 3. Fighter updates.
  for (const f of state.fighters) stepFighter(state, f, inputs[f.id], level, events, playing);

  // 4. Strikes stop at their target, closed doors stop attackers, 5. combat. Otherwise fighters pass through each other.
  holdStrikes(state);
  holdAtDoors(state, level);
  holdAtTraps(state);
  keepInside(state, level);
  if (playing) {
    fireGuns(state, events);
    resolveHits(state, events, level);
    tickMounts(state, events);
    tickTraps(state, level, events);
    stepShots(state, level, events);
    healAllies(state);
    castAuras(state, events);
    if (!prep) burn(state);
    tickObjects(state, level, events);
    repairBuilding(state, level, events);
    dropFurniture(state, level, events, firstEvent);
  }
  // Hits/KOs can knock fighters off stairs or ladders (where solids are ignored).
  const body = solidView(state, level);
  for (const f of state.fighters) if (f.mode === 'AIR' || f.mode === 'GROUND') depenetrate(body, f);

  // Knocked off the roof into the pit behind the building: ring out.
  const pit = level.pit;
  if (pit && playing) {
    for (const f of state.fighters) {
      if (!isAlive(f) || f.pos.x < pit.x0 || f.pos.x > pit.x1 || f.pos.y > pit.y1) continue;
      const recent = state.tick - f.lastHitTick <= TUNING.combat.koCreditTicks * 2;
      killFighter(state, f, recent ? f.lastHitterId : -1, events);
    }
  }

  // Safety net: anything that left the world (should never happen) is respawned.
  for (const f of state.fighters) {
    if (isAlive(f) && (f.pos.y < -5 || !Number.isFinite(f.pos.x) || !Number.isFinite(f.pos.y))) {
      killFighter(state, f, -1, events);
    }
  }

  // The clock, the coins and the doors wait for the end of trap time.
  if (playing && !prep) {
    state.playTicks++;
    tickCoins(state, events, firstEvent);
    tickDoors(state, level, events);
    tickObjective(state, level, events, firstEvent);
    tickRounds(state, events, firstEvent, (f) => respawnFighter(state, f, level, events));
    tickStory(state, level, events, firstEvent, (type) => addBot(state, 1, type, level));
    if (state.phase === 'PLAYING' && !state.rounds && rules.timerSeconds > 0) {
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
