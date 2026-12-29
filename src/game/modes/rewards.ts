import type { MatchResults } from '../sim/match';
import type { AiLevel, Team } from '../sim/types';
import type { ModeDef, Reward, RewardLine } from './types';

/**
 * End-of-match XP (INKDOM_Game_Modes_Plan.md §7). Pure: the same function runs on the client for
 * local matches and on the game server for online matches (where the client cannot change it).
 */
export const ONLINE_BONUS = 0.25;
export const AI_FACTOR: Record<AiLevel, number> = { EASY: 0.5, NORMAL: 1, HARD: 1.5 };

/** 1-based placement of a team by score (ties share the better place). */
export function placementOf(results: MatchResults, team: Team): number {
  if (results.objective === 'SIEGE') return results.winner === team ? 1 : 2;
  const mine = results.score[team];
  return 1 + results.teams.filter((t) => results.score[t] > mine).length;
}

/** Somebody who joined a running match earns the share of the XP they were there for. */
export function lateReward(r: Reward, share: number): Reward {
  if (share >= 0.98 || r.xp <= 0) return r;
  const xp = Math.round(r.xp * Math.max(0, share));
  return { ...r, xp, lines: [...r.lines, { label: `Joined late (${Math.round(Math.max(0, share) * 100)} % of the match)`, xp: xp - r.xp }] };
}

export function computeRewards(
  results: MatchResults, mode: ModeDef, player: number, opts: { online?: boolean; ai?: AiLevel } = {},
): Reward {
  const p = results.players[player];
  const team = p?.team;
  const r = mode.rewards;
  const placement = team ? placementOf(results, team) : results.teams.length;
  let result: Reward['result'];
  if (!team) result = 'LOSS';
  else if (results.objective === 'TRAINING') result = 'DRAW';
  else if (results.winner === team) result = 'WIN';
  else if (results.winner === null && placement === 1) result = 'DRAW';
  else result = 'LOSS';

  const lines: RewardLine[] = [];
  if (!mode.ranked || !p) return { xp: 0, result, placement, lines };

  const ffa = results.teams.length > 2;
  if (results.objective !== 'TRAINING') {
    if (result === 'WIN') lines.push({ label: ffa ? '1st place' : 'Victory', xp: r.win });
    else if (result === 'DRAW') lines.push({ label: 'Draw', xp: r.draw });
    else if (ffa && placement === 2) lines.push({ label: '2nd place', xp: r.draw });
    else lines.push({ label: 'Battle fought', xp: r.loss });
  }
  const kos = p.kos + p.squadKos;
  if (r.perKo && kos) lines.push({ label: `${kos} KO${kos === 1 ? '' : 's'} (you + squad)`, xp: Math.round(kos * r.perKo) });
  const teamScore = team ? results.score[team] : 0;
  if (r.perScore && teamScore && results.objective !== 'DEATHMATCH') {
    lines.push({ label: `Team objective score ${Math.round(teamScore)}`, xp: Math.round(teamScore * r.perScore) });
  }
  const minutes = Math.floor(results.durationSeconds / 60);
  if (r.perMinute && minutes) lines.push({ label: `${minutes} min in battle`, xp: minutes * r.perMinute });

  let xp = lines.reduce((s, l) => s + l.xp, 0);
  if (mode.id === 'vs-ai') {
    const f = AI_FACTOR[opts.ai ?? 'NORMAL'];
    if (f !== 1) {
      const delta = Math.round(xp * f) - xp;
      lines.push({ label: `${opts.ai} AI ×${f}`, xp: delta });
      xp += delta;
    }
  }
  if (xp > r.maxPerMatch) {
    lines.push({ label: `Match cap ${r.maxPerMatch}`, xp: r.maxPerMatch - xp });
    xp = r.maxPerMatch;
  }
  if (opts.online && xp > 0) {
    const bonus = Math.round(xp * ONLINE_BONUS);
    lines.push({ label: 'Online bonus +25%', xp: bonus });
    xp += bonus;
  }
  return { xp: Math.max(0, xp), result, placement, lines };
}
