import type { BotTypeId } from '../config/botTypes';
import type { CharacterId } from '../config/characters';
import type { StyleId } from '../config/styles';
import type { RoomTypeId } from '../config/rooms';
import type { ToolId } from '../config/tools';
import type { AiLevel, ArmsRule, Controller, DummyBehavior, MapId, ObjectiveKind, Team, WeaponId } from '../sim/types';

/**
 * Game mode definitions (INKDOM_Game_Modes_Plan.md §5). A mode is data: it picks an objective,
 * a team layout, battlefields, durations, score limits, AI settings, matchmaking and rewards.
 * The simulation only ever sees the MatchConfig that `buildConfig` produces.
 */
export type ModeId =
  | 'duel' | 'duo' | 'tdm' | 'ffa'
  | 'siege' | 'ctf' | 'territory' | 'alliance'
  | 'vs-ai' | 'training' | 'custom' | 'flagrun' | 'showdown' | 'bridgewar' | 'blades' | 'story';

export type ModeCategory = 'QUICK' | 'STRATEGIC' | 'PRACTICE' | 'STORY';

/** Experience awarded at the end of a match (§7). Values are XP. */
export interface RewardConfig {
  win: number;
  loss: number;
  draw: number;
  perKo: number;
  /** Per objective point scored by the player's team (captures, territory points). */
  perScore: number;
  perMinute: number;
  maxPerMatch: number;
}

export interface ModeDef {
  id: ModeId;
  category: ModeCategory;
  title: string;
  tagline: string;
  description: string;
  /** Single glyph used on cards. */
  glyph: string;
  /** Objectives the mode can run (first = default). More than one = the player chooses. */
  objectives: ObjectiveKind[];
  /** Team counts the mode allows (first = default). */
  teamCounts: (2 | 4)[];
  /** Boss slots per team (first = default). */
  slotsPerTeam: number[];
  /** Bots per boss (first = default). */
  bots: number[];
  /** Battlefields in display order (first = default); filtered by objective compatibility. */
  maps: MapId[];
  /** Match lengths in seconds (0 = unlimited); `defaultDuration` is preselected. */
  durations: number[];
  defaultDuration: number;
  /** Score limits (0 = none); `defaultScore` is preselected. Empty = not used by the objective. */
  scoreLimits: number[];
  defaultScore: number;
  /** Deathmatch points per boss / bot KO. */
  koPoints: { boss: number; bot: number };
  /** AI difficulty the player may pick (empty = always NORMAL). */
  aiLevels: AiLevel[];
  /** Training dummy behaviours (training only). */
  dummies?: DummyBehavior[];
  /** Human players allowed on one keyboard. */
  humans: { min: number; max: number };
  /** Players only: no bots, no CPU bosses. Local: one player a side; online: empty seats stay empty. */
  playersOnly?: boolean;
  /** Only blades and their skills (combat/blades.ts). */
  blades?: boolean;
  /** Online matchmaking (null = local only). */
  online: { quick: boolean; private: boolean } | null;
  /** Rules and victory text shown in the briefing. */
  rules: string[];
  victory: string;
  rewards: RewardConfig;
  /** Unranked modes still show results but give no XP. */
  ranked: boolean;
}

export interface SlotChoice {
  controller: Controller;
  weapon: WeaponId;
  /** Fighter type; omitted = random (drawn by `drawFighters` when the battle starts). */
  character?: CharacterId;
  /** Fighting method; omitted = street (CPU: drawn at random). */
  style?: StyleId;
  /** Bot types: up to three starters, then the first reinforcement; omitted = drawn with the fighters. */
  squad?: BotTypeId[];
  /** Tools bought with the starting coins; omitted = none (CPU: drawn at random). */
  tools?: ToolId[];
}

/** Everything a player can choose for a mode. `slots` is laid out team by team (slotTeams order). */
export interface ModeChoices {
  map: MapId;
  /** Room type: look and house rules. */
  room: RoomTypeId;
  objective: ObjectiveKind;
  teamCount: 2 | 4;
  slotsPerTeam: number;
  bots: number;
  /** Real players only: no squads, no reinforcements, and seats nobody takes stay empty. */
  noBots: boolean;
  /** Length of the match; in round matches of one round. */
  timerSeconds: number;
  /** Round matches: buy weapons, or get random ones every round. */
  arms: ArmsRule;
  scoreLimit: number;
  ai: AiLevel;
  dummy: DummyBehavior;
  slots: SlotChoice[];
}

export interface RewardLine { label: string; xp: number }
export interface Reward {
  xp: number;
  result: 'WIN' | 'LOSS' | 'DRAW';
  /** 1 = first place (FFA ranking; team modes: 1 = winners). */
  placement: number;
  lines: RewardLine[];
}

export type { Team };
