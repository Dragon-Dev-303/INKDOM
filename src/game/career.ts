import type { Reward } from './modes/types';

/**
 * Browser career record (INKDOM_Game_Modes_Plan.md §7): XP, level and per-mode results, kept in
 * localStorage. Local matches apply the client-computed reward; online matches apply the reward
 * the game server sent in its `end` message. Wallet points are never touched by game modes.
 */
export interface ModeRecord { played: number; wins: number; draws: number; bestXp: number }
export interface Career {
  version: 1;
  xp: number;
  matches: number;
  wins: number;
  modes: Record<string, ModeRecord>;
}

const KEY = 'inkdom.career.v1';
export const EMPTY_CAREER: Career = { version: 1, xp: 0, matches: 0, wins: 0, modes: {} };

/** Level from total XP: level n needs 100·(n−1)² XP. */
export function levelFor(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1;
}

/** XP progress inside the current level: { into, needed }. */
export function levelProgress(xp: number): { level: number; into: number; needed: number } {
  const level = levelFor(xp);
  const start = 100 * (level - 1) ** 2;
  const next = 100 * level ** 2;
  return { level, into: xp - start, needed: next - start };
}

function sanitize(raw: unknown): Career {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_CAREER, modes: {} };
  const r = raw as Partial<Career>;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  const modes: Record<string, ModeRecord> = {};
  for (const [k, v] of Object.entries(r.modes ?? {})) {
    if (!v || typeof v !== 'object') continue;
    modes[k] = { played: n(v.played), wins: n(v.wins), draws: n(v.draws), bestXp: n(v.bestXp) };
  }
  return { version: 1, xp: n(r.xp), matches: n(r.matches), wins: n(r.wins), modes };
}

export function loadCareer(): Career {
  if (typeof window === 'undefined') return { ...EMPTY_CAREER, modes: {} };
  try {
    return sanitize(JSON.parse(window.localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return { ...EMPTY_CAREER, modes: {} };
  }
}

/** Pure: the career after one match. */
export function applyReward(c: Career, mode: string, reward: Reward): Career {
  const prev = c.modes[mode] ?? { played: 0, wins: 0, draws: 0, bestXp: 0 };
  return {
    version: 1,
    xp: c.xp + reward.xp,
    matches: c.matches + 1,
    wins: c.wins + (reward.result === 'WIN' ? 1 : 0),
    modes: {
      ...c.modes,
      [mode]: {
        played: prev.played + 1,
        wins: prev.wins + (reward.result === 'WIN' ? 1 : 0),
        draws: prev.draws + (reward.result === 'DRAW' ? 1 : 0),
        bestXp: Math.max(prev.bestXp, reward.xp),
      },
    },
  };
}

/** Record a finished match; returns { before, after } for level-up display. */
export function recordMatch(mode: string, reward: Reward): { before: Career; after: Career } {
  const before = loadCareer();
  const after = applyReward(before, mode, reward);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(after));
  } catch {
    // Storage full or disabled: the result still shows; it just is not kept.
  }
  return { before, after };
}
