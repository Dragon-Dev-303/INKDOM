import type { Team } from '@/game/sim/types';

/** What the game server saved about a match; every field may be missing in old rows. */
export interface MatchDetails {
  objective?: string; map?: string; room?: string; score?: Partial<Record<Team, number>>; teams?: Team[];
  players?: { seat: number; team: Team | null; human: boolean; name: string; user: string | null; xp: number; kos: number; deaths: number; damage: number }[];
}
