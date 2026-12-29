import type { WelcomeOffer } from './welcome';
import type { MatchDetails } from '@/lib/matchDetails';
import type { Team as Side } from '@/game/sim/types';
import type { BossBuild } from './boss';
import type { Economy } from './economy';
import type { MaintenancePlan } from './notices';
import type { TeamRole } from './team';
import type { WonderType } from './world';

/** Shapes the /api/meta routes answer with (made by the database functions; times are ISO strings). */
export interface FactionCard { id: string; name: string; tag: string; emblem: string; color: string; secondary: string; motto: string }

export interface PlayerStats {
  rating: number; xp: number; matches: number; wins: number; losses: number; draws: number; kos: number; deaths: number;
  captures: number; defences: number; streak: number; best_streak: number; seconds: number;
}
export interface MatchRow { id: string; created_at: string; mode: string | null; winner: Side | null; reason: string; duration_seconds: number; details: MatchDetails | null }
export interface MeData {
  id: string;
  name: string; joined_at: string | null; stats: PlayerStats | null;
  season: { number: number; rating: number; rank: number } | null;
  team: (FactionCard & { role: TeamRole }) | null;
  boss: BossBuild | null;
  daily: { today: string; claimed: boolean; streak: number };
  dailyRewards: number[];
  /** Gift for joining during a campaign, not collected yet. */ welcome: WelcomeOffer | null;
  matches: MatchRow[];
}

export interface SeasonRow { number: number; name: string; theme: string; starts_at: string; ends_at: string; rewards: { top: number; points: number }[]; closed_at: string | null }
export interface EventRow {
  id: string; kind: string; title: string; description: string; city_id: string | null; starts_at: string; ends_at: string;
  xp_bonus: number; reward_points: number; truce: boolean; claimed: boolean; played: boolean;
}
export interface CalendarData { seasons: SeasonRow[]; events: EventRow[]; maintenance: MaintenancePlan | null }

export interface PlayerRank { rank: number; id: string; name: string; team: string | null; rating: number; wins: number; losses: number; draws: number; captures: number; you: boolean }
export interface TeamRank { id: string; buildings: number; cities: number; members: number; won: number; defended: number; points: number; you: boolean }
export interface RankingsData { players: PlayerRank[]; teams: TeamRank[] }

export type MessageKind = 'system' | 'team' | 'siege' | 'reward' | 'diplomacy' | 'direct';
export interface InboxMessage { id: number; kind: MessageKind; from_name: string; can_reply: boolean; subject: string; body: string; action_label: string | null; action_href: string | null; read_at: string | null; created_at: string }
export interface InboxData { unread: number; messages: InboxMessage[]; blocked: { id: string; name: string }[] }

export type RelationKind = 'alliance' | 'ceasefire' | 'war' | 'cooldown';
export interface Relation { faction: string; kind: RelationKind | null; since: string; expires_at: string | null; reputation: number; pending: 'alliance' | 'ceasefire' | null; mine: boolean | null }
export interface RosterMember { id: string; name: string; role: TeamRole; contribution: number; joined_at: string; you: boolean; character: string | null; xp: number; rating: number; last_match: string | null }
export interface TeamView {
  faction: FactionCard; founded_at: string; treasury: number; income: number; upkeep: number; held: number; cities: number;
  roster: RosterMember[]; invited: { id: string; name: string; at: string }[];
  entries: { id: number; created_at: string; delta: number; reason: string; by_name: string }[];
  log: { id: number; created_at: string; kind: string; building_id: string | null; opponent: string | null; summary: string; points: number }[];
  relations: Relation[];
  sieges: { id: string; building_id: string; building: string; attacker: string; defender: string | null; status: string; expires_at: string }[];
}
export interface TeamData { team: TeamView | null; invites: (FactionCard & { by: string; at: string; members: number })[]; factions: FactionCard[]; teamCost: number }

export interface FriendsData {
  code: string; payout: string | null; invited_by: string | null; /** Promo code this player joined with. */ promo?: string | null; points: number; cents_sent: number; cents_owed: number; total: number;
  friends: { name: string; at: string; status: 'joined' | 'paid' | 'owed' | 'sent' | 'cancelled'; points: number; cents: number; due_at: string | null }[];
  percent: number; cash: boolean; holdDays: number;
}

export interface BuildingState { id: string; owner: string | null; captured_by: string | null; captured_at: string | null; defence: number; repair: number; garrison: number; shield_until: string | null }
export interface WonderState { city_id: string; type: WonderType; progress: number; built_at: string | null; used_at: string | null }
export interface LiveSiege { id: string; building_id: string; attacker: string; defender: string | null; status: 'open' | 'playing'; expires_at: string; muster_until: string }
export interface SiegeRecord { id: string; ended_at: string; attacker: string; defender: string | null; winner: 'attacker' | 'defender'; duration: number; attacker_boss: string | null; defender_boss: string | null }
export interface WorldData {
  worlds: { id: string; name: string; code: string; members: number; mine: boolean }[];
  found: boolean;
  factions: FactionCard[];
  buildings: BuildingState[];
  wonders: WonderState[];
  sieges: LiveSiege[];
  me: { faction: string; role: TeamRole; treasury: number; allies: string[] } | null;
  economy: Economy;
  /** Server clock (epoch ms). */
  now: number;
  /** False = no database behind this site: the map is shown without owners. */
  online: boolean;
  history?: SiegeRecord[];
}
