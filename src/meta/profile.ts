import type { MatchRow, MeData } from './types';

/** One match from the player's side. */
export function myMatch(m: MatchRow, id: string): { result: 'win' | 'loss' | 'draw'; against: string; kos: number | null } {
  const players = m.details?.players ?? [];
  const me = players.find((p) => p.user === id);
  const others = players.filter((p) => p.team !== me?.team);
  const people = others.filter((p) => p.human).map((p) => p.name);
  return {
    result: m.winner === null ? 'draw' : me && m.winner === me.team ? 'win' : 'loss',
    against: people.length ? people.slice(0, 3).join(', ') + (people.length > 3 ? ` and ${people.length - 3} more` : '') : others.length ? 'Computer' : '—',
    kos: me?.kos ?? null,
  };
}

/** Badges follow from the statistics, so nobody can lose or miss one. */
export function badgesOf(me: Pick<MeData, 'stats' | 'season' | 'team'>): { icon: string; name: string; how: string }[] {
  const s = me.stats;
  if (!s) return [];
  const all: [boolean, string, string, string][] = [
    [s.matches >= 1, '🥊', 'First fight', 'Play an online match'],
    [s.wins >= 10, '🏅', 'Ten wins', 'Win 10 online matches'],
    [s.wins >= 100, '🏆', 'Hundred wins', 'Win 100 online matches'],
    [s.captures >= 1, '🚩', 'Roof runner', 'Take a rooftop flag'],
    [s.captures >= 25, '🏁', 'Flag collector', 'Take 25 rooftop flags'],
    [s.defences >= 10, '🧱', 'Nobody passes', 'Hold 10 roofs'],
    [s.kos >= 500, '💥', 'Wrecking ball', '500 KOs'],
    [s.best_streak >= 5, '🔥', 'On fire', 'Win 5 in a row'],
    [s.rating >= 1200, '⭐', 'Expert', 'Reach a rating of 1200'],
    [!!me.season && me.season.rank <= 10, '👑', 'Top ten', 'Be in the top ten of the season'],
    [!!me.team, '🛡', 'Team player', 'Join a team'],
  ];
  return all.filter(([ok]) => ok).map(([, icon, name, how]) => ({ icon, name, how }));
}
