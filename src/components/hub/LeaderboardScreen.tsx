'use client';

import Link from 'next/link';
import { useState } from 'react';
import FighterFigure from '@/components/modes/FighterFigure';
import { services } from '@/services';
import { currentSeason, rewardText } from './EventsScreen';
import { fmtDate, fmtNum, fmtRelative } from './format';
import { useNow, useService } from './hooks';
import { Tabs } from './Tabs';
import { Empty, ErrorNote, FactionBadge, HubPage, Loading } from './ui';

const medal = (n: number) => (n <= 3 ? ['🥇', '🥈', '🥉'][n - 1] : n);

/** The best three on their steps: second, first, third. */
function Podium({ list }: { list: { name: string; value: string }[] }) {
  return (
    <div className="podium" aria-hidden="true">
      {[1, 0, 2].map((i) => (
        <div key={i} className="podium-place">
          {list[i] && <FighterFigure id={(['commander', 'warrior', 'tank'] as const)[i]} team={i === 0 ? 'ATTACKER' : 'DEFENDER'} animate cheer />}
          {list[i] && <span className="podium-name">{list[i].name} <small>{list[i].value}</small></span>}
          <span className="podium-step">{i + 1}</span>
        </div>
      ))}
    </div>
  );
}

export default function LeaderboardScreen() {
  const now = useNow();
  const [tab, setTab] = useState<'players' | 'teams'>('players');
  const [chosen, setChosen] = useState<number | null>(null);
  const [cal] = useService('calendar', () => services.calendar());
  const [world] = useService('world:prime', () => services.world('prime'));
  const live = cal.status === 'ready' && now ? currentSeason(cal.data.seasons, now) : null;
  const season = chosen ?? live?.number ?? 0;
  const [res] = useService(`rankings:${season}:${cal.status}`, () => (cal.status === 'loading' || !now ? new Promise<never>(() => {}) : services.rankings(season)));
  const factions = world.status === 'ready' ? world.data.factions : [];
  const s = cal.status === 'ready' ? cal.data.seasons.find((x) => x.number === season) : null;

  return (
    <HubPage featureId="leaderboard">
      {res.status === 'error' || cal.status === 'error' ? <ErrorNote {...(res.status === 'error' ? res : cal as { error: string; code?: string })} from="/leaderboard" /> : (
        <>
          <div className="hub-season" style={{ marginBottom: 16 }}>
            <div>
              <strong>🏆 {s ? `Season ${s.number}: ${s.name}` : 'All time'}</strong>
              {s && <div className="muted small">{fmtDate(s.starts_at)} to {fmtDate(s.ends_at)}{s.closed_at ? ' · closed' : now ? ` · ends ${fmtRelative(s.ends_at, now)}` : ''}</div>}
              {s && s.rewards.length > 0 && <div className="small">{rewardText(s)}</div>}
            </div>
            <select className="hub-select" style={{ width: 'auto' }} aria-label="Season" value={season} onChange={(e) => setChosen(Number(e.target.value))}>
              <option value={0}>All time</option>
              {cal.status === 'ready' && [...cal.data.seasons].reverse().filter((x) => Date.parse(x.starts_at) < now).map((x) => <option key={x.number} value={x.number}>Season {x.number}</option>)}
            </select>
          </div>
          <Tabs<'players' | 'teams'> label="Rankings" value={tab} onChange={setTab} tabs={[{ id: 'players', label: 'Players' }, { id: 'teams', label: 'Teams' }]}>
            {res.status === 'loading' ? <Loading /> : tab === 'players' ? (
              res.data.players.length === 0 ? <Empty title="Nobody is ranked yet">Play an <Link href="/online">online match</Link> and be the first.</Empty> : (
                <><Podium list={res.data.players.slice(0, 3).map((p) => ({ name: p.name, value: `${fmtNum(p.rating)}` }))} />
                <div className="hub-table-wrap"><table className="hub-table">
                  <thead><tr><th className="num">#</th><th>Player</th><th className="hub-hide-sm">Team</th><th className="num">Rating</th><th className="num">Wins</th><th className="num hub-hide-sm">Losses</th><th className="num hub-hide-sm">Flags taken</th></tr></thead>
                  <tbody>{res.data.players.map((p) => (
                    <tr key={p.id} className={p.you ? 'you' : ''}>
                      <td className="num">{medal(p.rank)}</td><td><strong>{p.name}</strong>{p.you && ' (you)'}</td>
                      <td className="hub-hide-sm">{p.team ? <FactionBadge faction={factions.find((f) => f.id === p.team)} /> : '—'}</td>
                      <td className="num">{fmtNum(p.rating)}</td><td className="num">{p.wins}</td><td className="num hub-hide-sm">{p.losses}</td><td className="num hub-hide-sm">{p.captures}</td>
                    </tr>
                  ))}</tbody>
                </table></div></>
              )
            ) : res.data.teams.length === 0 ? <Empty title="No teams yet"><Link href="/team">Create the first one</Link></Empty> : (
              <>
                <Podium list={res.data.teams.slice(0, 3).map((t) => ({ name: factions.find((f) => f.id === t.id)?.name ?? '…', value: `${fmtNum(t.points)}` }))} />
                <div className="hub-table-wrap"><table className="hub-table">
                  <thead><tr><th className="num">#</th><th>Team</th><th className="num">Points</th><th className="num">Buildings</th><th className="num hub-hide-sm">Cities</th><th className="num hub-hide-sm">Sieges won</th><th className="num hub-hide-sm">Defended</th></tr></thead>
                  <tbody>{res.data.teams.map((t, i) => (
                    <tr key={t.id} className={t.you ? 'you' : ''}>
                      <td className="num">{medal(i + 1)}</td><td><FactionBadge faction={factions.find((f) => f.id === t.id)} full /></td>
                      <td className="num">{fmtNum(t.points)}</td><td className="num">{t.buildings}</td><td className="num hub-hide-sm">{t.cities}</td><td className="num hub-hide-sm">{t.won}</td><td className="num hub-hide-sm">{t.defended}</td>
                    </tr>
                  ))}</tbody>
                </table></div>
                <p className="muted small">100 for every siege won, 40 for every defence, 10 for every building held.</p>
              </>
            )}
          </Tabs>
        </>
      )}
    </HubPage>
  );
}
