/** Points for everybody who joins during a campaign (`game_settings` key "welcome"). The database decides who gets them. */
export interface WelcomeGift {
  title: string; points: number;
  /** Days in UTC, "2026-12-28"; the last day counts. */ firstDay: string; lastDay: string;
  /** Only the first players get it; 0 = everybody. */ limit: number;
}
/** What a player or visitor is offered right now. */
export type WelcomeOffer = Pick<WelcomeGift, 'title' | 'points' | 'lastDay' | 'limit'>;

export const WELCOME_MAX_POINTS = 5000;
export const WELCOME_MAX_DAYS = 92;
const day = (v: string): number => (/^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v) ? Date.parse(`${v}T00:00:00Z`) : NaN);
const isDay = (v: string): boolean => { try { return Number.isFinite(day(v)); } catch { return false; } };

/** First problem, or null. */
export function welcomeProblem(g: WelcomeGift): string | null {
  if (g.title.length < 2 || g.title.length > 40) return 'Name: 2 to 40 characters';
  if (!Number.isInteger(g.points) || g.points < 1 || g.points > WELCOME_MAX_POINTS) return `Points: a whole number from 1 to ${WELCOME_MAX_POINTS}`;
  if (!isDay(g.firstDay) || !isDay(g.lastDay)) return 'Choose the first and the last day';
  if (day(g.lastDay) < day(g.firstDay)) return 'The last day must not be before the first day';
  if (day(g.lastDay) - day(g.firstDay) > WELCOME_MAX_DAYS * 86_400_000) return `At most ${WELCOME_MAX_DAYS} days`;
  if (!Number.isInteger(g.limit) || g.limit < 0 || g.limit > 1_000_000) return 'Number of players: a whole number, 0 for no limit';
  return null;
}

/** The saved campaign, or null when there is none or it is damaged. */
export function cleanWelcome(v: unknown): WelcomeGift | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const g: WelcomeGift = { title: String(o.title ?? ''), points: Number(o.points), firstDay: String(o.firstDay ?? ''), lastDay: String(o.lastDay ?? ''), limit: Number(o.limit ?? 0) };
  return welcomeProblem(g) ? null : g;
}
export const welcomePhase = (g: WelcomeGift, now: number): 'planned' | 'running' | 'over' => (now < day(g.firstDay) ? 'planned' : now < day(g.lastDay) + 86_400_000 ? 'running' : 'over');

/** "15 January": the last day in words, the same day everywhere. */
export const welcomeDay = (iso: string): string => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
