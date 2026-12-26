import { BUILD_VERSION } from '../src/game/config/tuning';
import type { RoomTypeId } from '../src/game/config/rooms';
import type { ModeId } from '../src/game/modes/types';
import type { MatchResults } from '../src/game/sim/match';
import type { Team } from '../src/game/sim/types';
import { getAdmin } from './auth';

export interface MatchPlayerRecord { userId: string; name: string; guest: boolean; team: Team; xp: number }

export interface MatchRecord {
  roomCode: string;
  mode: ModeId;
  /** Room type (config/rooms.ts). */
  room: RoomTypeId;
  /** Index = seat; null = CPU seat. */
  players: (MatchPlayerRecord | null)[];
  results: MatchResults;
  disconnects: number;
}

export interface MatchStore { save(r: MatchRecord): Promise<void> }

const uuidOrNull = (p: MatchPlayerRecord | null | undefined) => (p && !p.guest && /^[0-9a-f-]{36}$/i.test(p.userId) ? p.userId : null);

/**
 * Writes finished online matches to Supabase `online_matches` (no-op when not configured).
 * attacker/defender columns hold the first human of the first two teams; `mode` and `details`
 * (migration 20261209000000_game_modes.sql) carry every seat, the score and the XP.
 */
export const supabaseMatchStore: MatchStore = {
  async save(r) {
    const db = getAdmin();
    if (!db) return;
    const [t0, t1] = r.results.teams;
    const first = (team: Team | undefined) => r.players.find((p) => p && p.team === team) ?? null;
    const a = first(t0);
    const d = first(t1);
    const row = {
      room_code: r.roomCode,
      attacker_user: uuidOrNull(a),
      defender_user: uuidOrNull(d),
      attacker_name: a?.name ?? null,
      defender_name: d?.name ?? null,
      winner: r.results.winner,
      reason: r.results.reason,
      duration_seconds: Math.round(r.results.durationSeconds * 100) / 100,
      attacker_kos: t0 ? r.results.kos[t0] : 0,
      defender_kos: t1 ? r.results.kos[t1] : 0,
      disconnects: r.disconnects,
      build_version: BUILD_VERSION,
      seed: r.results.seed,
    };
    const details = {
      objective: r.results.objective,
      map: r.results.map,
      room: r.room,
      score: r.results.score,
      teams: r.results.teams,
      players: r.players.map((p, i) => ({
        seat: i, team: r.results.players[i]?.team ?? null, human: !!p, name: p?.name ?? 'CPU', user: uuidOrNull(p), xp: p?.xp ?? 0,
        kos: r.results.players[i]?.kos ?? 0, deaths: r.results.players[i]?.deaths ?? 0, damage: Math.round(r.results.players[i]?.damage ?? 0),
      })),
    };
    const { error } = await db.from('online_matches').insert({ ...row, mode: r.mode, details });
    if (!error) return;
    // Database without the game-modes migration: classic siege rows still fit the old schema.
    if (r.mode === 'siege' && r.results.winner && /mode|details/.test(error.message)) {
      const retry = await db.from('online_matches').insert(row);
      if (!retry.error) return;
    }
    console.warn('online_matches insert failed:', error.message);
  },
};

export const memoryMatchStore = (): MatchStore & { records: MatchRecord[] } => {
  const records: MatchRecord[] = [];
  return { records, async save(r) { records.push(r); } };
};
