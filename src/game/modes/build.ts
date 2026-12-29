import { MAX_PLAYERS } from './size';
import { DEFAULT_SQUAD, drawSquad, isSquad } from '../config/botTypes';
import { CHARACTER_IDS, isCharacterId } from '../config/characters';
import { isStyleId, STYLE_IDS } from '../config/styles';
import { allowedBlades, bladeFor, BLADES } from '../combat/blades';
import { typeAllows } from '../config/limits';
import { getRoomType, isRoomTypeId, ROOM_TYPE_IDS, weaponAllowed, type RoomTypeId } from '../config/rooms';
import { drawLoadout, isLoadout } from '../config/tools';
import { PREP } from '../config/traps';
import { getLevel } from '../level/maps';
import {
  AI_LEVELS, ARMS_RULES, DUMMY_BEHAVIORS, MAP_IDS, TEAMS, WEAPON_IDS,
  type BladeRule, type MapId, type MatchConfig, type ObjectiveKind, type Team, type WeaponId,
} from '../sim/types';
import { originOf, storyOf } from '../story/catalog';
import { getMode } from './registry';
import type { ModeChoices, ModeDef, SlotChoice } from './types';

/**
 * Mode choices → MatchConfig (INKDOM_Game_Modes_Plan.md §5). Shared by the local setup screen
 * and the game server, so a room's settings are validated with exactly the same rules.
 */

/** Siege squads: three bots per boss, one in teams of 3 and 4, none in bigger ones. */
export const siegeBots = (slotsPerTeam: number): number => (slotsPerTeam > 4 ? 0 : slotsPerTeam >= 3 ? 1 : 3);

export interface ObjectiveInfo {
  label: string;
  /** What the score counts (shown next to limits). */
  unit: string;
  /** Score limits offered when the mode does not fix them (custom). */
  scoreLimits: number[];
  defaultScore: number;
  teamCounts: (2 | 4)[];
  /** May the match run without a timer? */
  allowUnlimited: boolean;
}

export const OBJECTIVE_INFO: Record<ObjectiveKind, ObjectiveInfo> = {
  DEATHMATCH: { label: 'Deathmatch', unit: 'points', scoreLimits: [5, 10, 20, 30, 50], defaultScore: 10, teamCounts: [2, 4], allowUnlimited: true },
  SIEGE: { label: 'Building Siege', unit: '', scoreLimits: [], defaultScore: 0, teamCounts: [2], allowUnlimited: false },
  CTF: { label: 'Capture the Flag', unit: 'captures', scoreLimits: [1, 3, 5], defaultScore: 3, teamCounts: [2], allowUnlimited: false },
  TERRITORY: { label: 'Territory', unit: 'points', scoreLimits: [100, 150, 250], defaultScore: 150, teamCounts: [2], allowUnlimited: false },
  ROUNDS: { label: 'Rounds', unit: 'rounds', scoreLimits: [3, 5, 8, 13], defaultScore: 5, teamCounts: [2], allowUnlimited: false },
  STORY: { label: 'Story', unit: 'KOs', scoreLimits: [], defaultScore: 0, teamCounts: [2], allowUnlimited: true },
  TRAINING: { label: 'Training', unit: 'KOs', scoreLimits: [], defaultScore: 0, teamCounts: [2], allowUnlimited: true },
};

/** Can this map host the objective? */
export function mapSupports(map: MapId, objective: ObjectiveKind, teamCount: number): boolean {
  const L = getLevel(map);
  if (objective === 'STORY' || storyOf(map)) return objective === 'STORY' && !!storyOf(map);
  if (L.siegeOnly && objective !== 'SIEGE') return false;
  if (teamCount > 2 && !(L.spawns.EMERALD?.length && L.spawns.AMBER?.length)) return false;
  switch (objective) {
    case 'SIEGE': return !!L.flagZone && !!L.homeAnchors;
    case 'CTF': return !!L.ctfBases?.ATTACKER && !!L.ctfBases?.DEFENDER;
    case 'TERRITORY': return (L.zones?.length ?? 0) > 0;
    default: return true;
  }
}

/** Battle length to suggest: big buildings need longer sieges. */
export function suggestedTimer(mode: ModeDef, map: MapId, objective: ObjectiveKind): number {
  const want = objective === 'SIEGE' ? getLevel(map).siegeSeconds : undefined;
  if (!want) return mode.defaultDuration;
  const timed = mode.durations.filter((d) => d > 0).sort((a, b) => a - b);
  return timed.find((d) => d >= want) ?? timed[timed.length - 1] ?? mode.defaultDuration;
}

/** Room types a mode cannot use: blades need a room where blades may be carried. */
export const roomsWithout = (mode: ModeDef): RoomTypeId[] => (mode.blades ? ROOM_TYPE_IDS.filter((id) => !BLADES.every((w) => weaponAllowed(getRoomType(id), w))) : []);

export interface ModeOptions {
  objectives: ObjectiveKind[];
  maps: MapId[];
  durations: number[];
  scoreLimits: number[];
  scoreUnit: string;
  teamCounts: (2 | 4)[];
  slotsPerTeam: number[];
  bots: number[];
}

/** The values each control may take, given the current objective / team count. */
export function optionsFor(mode: ModeDef, c: Pick<ModeChoices, 'objective' | 'teamCount'> & { slotsPerTeam?: number }): ModeOptions {
  const info = OBJECTIVE_INFO[c.objective];
  const custom = mode.id === 'custom';
  const teamCounts = mode.teamCounts.filter((n) => info.teamCounts.includes(n));
  const teamCount = teamCounts.includes(c.teamCount) ? c.teamCount : teamCounts[0] ?? 2;
  const durations = custom && c.objective === 'ROUNDS' ? [60, 90, 120] : mode.durations.filter((d) => d > 0 || info.allowUnlimited);
  const fixedScore = c.objective === 'SIEGE' || c.objective === 'TRAINING' || c.objective === 'STORY';
  return {
    objectives: mode.objectives,
    maps: mode.maps.filter((m) => mapSupports(m, c.objective, teamCount)),
    durations,
    scoreLimits: fixedScore ? [] : custom || mode.scoreLimits.length === 0 ? info.scoreLimits : mode.scoreLimits,
    scoreUnit: info.unit,
    teamCounts,
    slotsPerTeam: mode.slotsPerTeam.filter((n) => n * teamCount <= MAX_PLAYERS),
    // Four bosses a side lead one bot each at most, bigger teams none: never more than 32 fighters.
    // Rounds: one life each, no squads.
    bots: c.objective === 'ROUNDS' || (c.slotsPerTeam ?? 1) > 4 ? [0] : c.objective !== 'SIEGE' && (c.slotsPerTeam ?? 1) >= 4 ? mode.bots.filter((n) => n <= 1) : mode.bots,
  };
}

/** Team of each slot, team by team (slot order = player order). */
export function slotTeams(teamCount: number, slotsPerTeam: number): Team[] {
  const teams = teamCount >= 4 ? TEAMS : TEAMS.slice(0, 2);
  return teams.flatMap((t) => Array.from({ length: slotsPerTeam }, () => t));
}

const CPU_SLOT: SlotChoice = { controller: 'CPU', weapon: 'PISTOL' };
/** CPU opponents arrive with a mix of weapons. */
const CPU_WEAPONS: readonly WeaponId[] = ['SHOTGUN', 'BASEBALL_BAT', 'SMG', 'SHORT_SWORD', 'HAMMER', 'PISTOL', 'FRYING_PAN'];
export const cpuSlot = (i: number): SlotChoice => ({ controller: 'CPU', weapon: CPU_WEAPONS[(i + CPU_WEAPONS.length - 1) % CPU_WEAPONS.length] });

export function defaultChoices(mode: ModeDef): ModeChoices {
  const objective = mode.objectives[0];
  const opts = optionsFor(mode, { objective, teamCount: mode.teamCounts[0] });
  const teamCount = opts.teamCounts[0];
  const slotsPerTeam = opts.slotsPerTeam[0];
  const n = teamCount * slotsPerTeam;
  const info = OBJECTIVE_INFO[objective];
  const suggested = suggestedTimer(mode, opts.maps[0], objective);
  const human = (i: number) => i === 0 || (mode.playersOnly && i % slotsPerTeam === 0);
  const scoreDefault = mode.id === 'custom' || !mode.scoreLimits.length ? info.defaultScore : mode.defaultScore;
  return {
    map: opts.maps[0],
    room: 'classic',
    objective,
    teamCount,
    slotsPerTeam,
    bots: mode.bots[0],
    noBots: !!mode.playersOnly,
    arms: 'BUY',
    timerSeconds: opts.durations.includes(suggested) ? suggested : opts.durations[0],
    scoreLimit: opts.scoreLimits.length ? (opts.scoreLimits.includes(scoreDefault) ? scoreDefault : opts.scoreLimits[0]) : 0,
    ai: 'NORMAL',
    dummy: mode.dummies?.[0] ?? 'IDLE',
    slots: Array.from({ length: n }, (_, i) => (human(i) ? { controller: 'HUMAN', weapon: mode.blades ? BLADES[0] : 'PISTOL' } : cpuSlot(i))),
  };
}

/**
 * Bring a (possibly partly edited) set of choices back to a valid state: resize the slot list,
 * replace values the current objective does not offer, cap human players.
 */
export function normalizeChoices(mode: ModeDef, input: Partial<ModeChoices>, maxHumans = mode.humans.max): ModeChoices {
  // Players only on one keyboard: one player a side, both human.
  if (mode.playersOnly && maxHumans === mode.humans.max) {
    const slots = [0, 1].map((i) => ({ ...(input.slots?.[i] ?? { weapon: 'PISTOL' as WeaponId }), controller: 'HUMAN' as const }));
    input = { ...input, slotsPerTeam: 1, slots };
  }
  const d = defaultChoices(mode);
  const objective = input.objective && mode.objectives.includes(input.objective) ? input.objective : d.objective;
  const o0 = optionsFor(mode, { objective, teamCount: input.teamCount ?? d.teamCount });
  const teamCount = input.teamCount && o0.teamCounts.includes(input.teamCount) ? input.teamCount : o0.teamCounts[0];
  const o = optionsFor(mode, { objective, teamCount });
  const pick = <T>(v: T | undefined, list: T[], fallback: T): T => (v !== undefined && list.includes(v) ? v : list.includes(fallback) ? fallback : list[0]);
  const slotsPerTeam = pick(input.slotsPerTeam, o.slotsPerTeam, d.slotsPerTeam);
  const botOptions = optionsFor(mode, { objective, teamCount, slotsPerTeam }).bots;
  const n = teamCount * slotsPerTeam;
  const prev = input.slots ?? d.slots;
  const slots: SlotChoice[] = Array.from({ length: n }, (_, i) => {
    const s = prev[i];
    if (!s || (s.controller !== 'HUMAN' && s.controller !== 'CPU') || !WEAPON_IDS.includes(s.weapon)) return cpuSlot(i);
    const { character, style, squad, tools, ...rest } = s;
    return { ...rest, ...(isCharacterId(character) ? { character } : {}), ...(isStyleId(style) ? { style } : {}), ...(isSquad(squad) ? { squad: [...squad] } : {}), ...(isLoadout(tools) ? { tools: [...tools] } : {}) };
  });
  let humans = 0;
  for (const s of slots) if (s.controller === 'HUMAN' && ++humans > maxHumans) s.controller = 'CPU';
  if (humans === 0 && mode.humans.min > 0) slots[0].controller = 'HUMAN';
  const info = OBJECTIVE_INFO[objective];
  const scoreFallback = mode.id === 'custom' || !mode.scoreLimits.length ? info.defaultScore : mode.defaultScore;
  const map = pick(input.map, o.maps, d.map);
  return {
    map,
    room: isRoomTypeId(input.room) && !roomsWithout(mode).includes(input.room) ? input.room : 'classic',
    objective,
    teamCount,
    slotsPerTeam,
    bots: pick(input.bots, botOptions, d.bots),
    noBots: !!mode.playersOnly || input.noBots === true,
    arms: input.arms && ARMS_RULES.includes(input.arms) ? input.arms : 'BUY',
    timerSeconds: pick(input.timerSeconds, o.durations, suggestedTimer(mode, map, objective)),
    scoreLimit: o.scoreLimits.length ? pick(input.scoreLimit, o.scoreLimits, scoreFallback) : 0,
    ai: mode.aiLevels.length ? pick(input.ai, mode.aiLevels, 'NORMAL') : 'NORMAL',
    dummy: mode.dummies?.length ? pick(input.dummy, mode.dummies, mode.dummies[0]) : 'IDLE',
    slots,
  };
}

/** Problems with a set of choices (empty = valid). `online` checks seat rules instead of keyboard limits. */
export function validateChoices(mode: ModeDef, c: ModeChoices, opts: { online?: boolean } = {}): string[] {
  const errors: string[] = [];
  if (!mode.objectives.includes(c.objective)) errors.push(`objective ${c.objective} not offered`);
  const o = optionsFor(mode, c);
  if (!o.teamCounts.includes(c.teamCount)) errors.push(`team count ${c.teamCount} not offered`);
  if (!o.slotsPerTeam.includes(c.slotsPerTeam)) errors.push(`slots per team ${c.slotsPerTeam} not offered`);
  if (!o.bots.includes(c.bots)) errors.push(`bots ${c.bots} not offered`);
  if (!MAP_IDS.includes(c.map) || !o.maps.includes(c.map)) errors.push(`map ${c.map} not available`);
  if (!isRoomTypeId(c.room) || roomsWithout(mode).includes(c.room)) errors.push(`room type ${String(c.room)} not available`);
  if (!o.durations.includes(c.timerSeconds)) errors.push(`duration ${c.timerSeconds} not offered`);
  if (o.scoreLimits.length ? !o.scoreLimits.includes(c.scoreLimit) : c.scoreLimit !== 0) errors.push(`score limit ${c.scoreLimit} not offered`);
  if (!ARMS_RULES.includes(c.arms)) errors.push(`weapons rule ${String(c.arms)} not offered`);
  if (!AI_LEVELS.includes(c.ai) || (mode.aiLevels.length ? !mode.aiLevels.includes(c.ai) : c.ai !== 'NORMAL')) errors.push(`AI level ${c.ai} not offered`);
  if (!DUMMY_BEHAVIORS.includes(c.dummy)) errors.push(`dummy ${c.dummy} not offered`);
  if (c.slots.length !== c.teamCount * c.slotsPerTeam) errors.push('slot count does not match teams');
  if (c.slots.some((s) => !WEAPON_IDS.includes(s.weapon) || (s.controller !== 'HUMAN' && s.controller !== 'CPU') || (s.character !== undefined && !isCharacterId(s.character)) || (s.style !== undefined && !isStyleId(s.style)) || (s.squad !== undefined && !isSquad(s.squad)) || (s.tools !== undefined && !isLoadout(s.tools)))) errors.push('bad slot');
  const humans = c.slots.filter((s) => s.controller === 'HUMAN').length;
  if (!opts.online) {
    if (humans < mode.humans.min) errors.push(`needs at least ${mode.humans.min} human player(s)`);
    if (humans > mode.humans.max) errors.push(`at most ${mode.humans.max} human player(s) on one keyboard`);
  } else if (c.noBots && c.slots.length && playedTeams(c) < 2) {
    errors.push('without bots, at least two sides need a player');
  } else if (!mode.online) {
    errors.push('mode is local only');
  }
  return errors;
}

/** Sides with at least one real player. */
const playedTeams = (c: ModeChoices): number => {
  const teams = slotTeams(c.teamCount, c.slotsPerTeam);
  return new Set(teams.filter((_, i) => c.slots[i]?.controller === 'HUMAN')).size;
};

/**
 * The MatchConfig the simulation runs. `blades` = which blades may be used in the blades mode; the
 * standard knife only, unless the caller knows this is a test at home (local game or LAN server).
 */
export function buildConfig(mode: ModeDef, c: ModeChoices, blades: BladeRule = 'DEFAULT'): MatchConfig {
  const config = mode.blades ? bladesOnly(configOf(mode, c), blades) : configOf(mode, c);
  // No bots: seats nobody took are not in the match at all (order of the others kept).
  return c.noBots ? { ...config, players: config.players.filter((p) => p.controller === 'HUMAN') } : config;
}

/** The blade of a slot: the one chosen, or for the CPU another one in every slot. */
export function slotBlade(blades: BladeRule, s: Pick<SlotChoice, 'controller' | 'weapon'>, i: number): WeaponId {
  const pool = allowedBlades(blades);
  return s.controller === 'CPU' && !BLADES.includes(s.weapon) ? pool[i % pool.length] : bladeFor(blades, s.weapon);
}

/** No guns, tools or fighting methods. */
function bladesOnly(config: MatchConfig, blades: BladeRule): MatchConfig {
  return {
    ...config,
    rules: { ...config.rules, blades },
    players: config.players.map((p, i) => ({
      ...p, style: undefined, tools: undefined, weapon: slotBlade(blades, p, i),
    })),
  };
}

function configOf(mode: ModeDef, c: ModeChoices): MatchConfig {
  const teams = slotTeams(c.teamCount, c.slotsPerTeam);
  const training = c.objective === 'TRAINING';
  const fixedScore = c.objective === 'SIEGE' || c.objective === 'TRAINING' || c.objective === 'STORY';
  return {
    mode: mode.id,
    map: c.map,
    players: teams.map((team, i) => {
      const s = c.slots[i] ?? CPU_SLOT;
      // Training: the trainee fights alone; the bots are the dummies' squad.
      const bots = c.noBots ? 0 : c.objective === 'SIEGE' ? siegeBots(c.slotsPerTeam) : training && s.controller === 'HUMAN' ? 0 : c.bots;
      return { team, weapon: s.weapon, controller: s.controller, bots, ...(s.character ? { character: s.character } : {}), ...(s.style ? { style: s.style } : {}), ...(s.squad && bots ? { squad: s.squad } : {}), ...(s.tools && !training && c.objective !== 'STORY' ? { tools: s.tools } : {}) };
    }),
    rules: {
      objective: c.objective,
      timerSeconds: c.timerSeconds,
      scoreLimit: fixedScore ? 0 : c.scoreLimit,
      bossKoPoints: mode.koPoints.boss || 1,
      botKoPoints: mode.koPoints.bot,
      ai: c.ai,
      dummy: c.dummy,
      ...(c.objective === 'ROUNDS' ? { arms: c.arms } : {}),
      ...(c.noBots ? { noBots: true } : {}),
      ...(c.room !== 'classic' ? { room: c.room } : {}),
      ...(c.objective === 'SIEGE' ? { prepSeconds: PREP.seconds } : {}),
    },
  };
}

/**
 * Give every slot without a fighter type a random one, avoiding repeats while unused types remain,
 * and every boss with bots a squad (random for the CPU).
 * Training dummies stay plain so damage numbers are comparable between sessions.
 */
export function drawFighters(config: MatchConfig, random: () => number = Math.random): MatchConfig {
  const used = new Set(config.players.map((p) => p.character));
  const training = config.rules.objective === 'TRAINING';
  const drawn = {
    ...config,
    players: config.players.map((p) => {
      if ((training || config.rules.objective === 'STORY') && p.controller === 'CPU') return p;
      if (p.bots > 0 && !p.squad) p = { ...p, squad: p.controller === 'CPU' ? drawSquad(random) : [...DEFAULT_SQUAD] };
      // Origin stories start with somebody quite normal.
      if (originOf(config.map)) return { ...p, character: undefined };
      if (p.character) return p;
      const free = CHARACTER_IDS.filter((id) => !used.has(id));
      // Somebody who can use what the player has chosen.
      const fit = p.controller === 'HUMAN' && !config.rules.blades && !['ROUNDS', 'STORY'].includes(config.rules.objective) ? free.filter((id) => typeAllows(id, p.weapon)) : [];
      const pool = fit.length ? fit : free.length ? free : CHARACTER_IDS;
      const character = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
      used.add(character);
      return { ...p, character };
    }),
  };
  // CPU bosses also bring a fighting method and tools from the shop.
  return { ...drawn, players: drawn.players.map((p) => (training || config.rules.objective === 'STORY' || config.rules.blades || p.controller !== 'CPU' ? p : {
    ...p,
    style: p.style ?? STYLE_IDS[Math.min(STYLE_IDS.length - 1, Math.floor(random() * STYLE_IDS.length))],
    tools: p.tools ?? drawLoadout(random, config.rules.objective, p.team),
  })) };
}

/** Convenience for tests, soak runs and the server: build a mode's default config. */
export function defaultConfig(modeId: string, over: Partial<ModeChoices> = {}): MatchConfig {
  const mode = getMode(modeId);
  if (!mode) throw new Error(`unknown mode ${modeId}`);
  return buildConfig(mode, normalizeChoices(mode, { ...defaultChoices(mode), timerSeconds: undefined, ...over }, 99));
}

/** Seconds → "5:00" / "∞". */
export const fmtDuration = (s: number): string => (s <= 0 ? 'Unlimited' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
