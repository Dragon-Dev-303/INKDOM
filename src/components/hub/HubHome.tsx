'use client';

import Link from 'next/link';
import { featureHref, featuresByGroup } from '@/features/registry';
import { HighlightBadge, useHighlights } from '@/components/Highlight';
import { useAccount } from '@/lib/account/AccountContext';
import { getCharacter } from '@/game/config/characters';
import { levelFor, loadCareer } from '@/game/career';
import { loadFighter } from '@/game/fighterPref';
import { eventKind } from '@/meta/events';
import type { MeData } from '@/meta/types';
import { services } from '@/services';
import { currentSeason, effects, phaseOf } from './EventsScreen';
import { fmtRelative } from './format';
import { useAction, useMounted, useNow, useService } from './hooks';
import { MESSAGE_KINDS } from './InboxScreen';
import { StickFigure } from './StickFigure';
import { ErrorNote, FactionBadge, Loading, Panel, ResultLine, StatusBadge } from './ui';

/** Main hub (GDD §16): boss card, quick play, daily rewards, notifications, season, every feature. */
export default function HubHome() {
  const { account, refresh } = useAccount();
  const marks = useHighlights();
  const name = account.signedIn ? ((account as { username?: string }).username ?? account.email ?? 'Player') : null;
  const [me, reloadMe] = useService(`me:${account.signedIn}`, () => services.me());
  const [box] = useService(`inbox:${account.signedIn}`, () => services.inbox());
  const [cal] = useService('calendar', () => services.calendar());
  const now = useNow();
  const mounted = useMounted();
  const act = useAction();
  const data = me.status === 'ready' ? me.data : null;
  const boss = getCharacter(data?.boss?.character ?? (mounted ? loadFighter() : null));
  const level = mounted ? Math.max(levelFor(loadCareer().xp), levelFor(data?.stats?.xp ?? 0)) : 1;
  const season = cal.status === 'ready' && now ? currentSeason(cal.data.seasons, now) : null;
  const live = cal.status === 'ready' && now ? cal.data.events.filter((e) => phaseOf(e, now) === 'live') : [];
  const claim = () => void act.run(() => services.claimDaily(), (r) => `◆ ${r.points} collected. Come back tomorrow for the next one.`).then((ok) => { if (ok) { reloadMe(); void refresh(); } });

  return (
    <div className="hub-page">
      <section className="hub-hero" aria-label="Quick play">
        <div>
          <p className="hub-badge hub-badge-live" style={{ margin: 0 }}>Beta · {name ? `Welcome back, ${name}` : 'Playing as guest'}</p>
          <h1 style={{ marginTop: 10 }}>
            Take the <span style={{ color: 'var(--attacker)' }}>roof</span>. Hold the <span style={{ color: 'var(--defender)' }}>flag</span>.
          </h1>
          <p>Fight as a boss and command your squad across 16 game modes: funny stories, duels, team battles, siege, capture the flag, territory and more. Solo vs bots, two players on one keyboard, or online.</p>
          <div className="hub-hero-actions">
            <Link href="/play" className="btn primary">⚔ Game modes</Link>
            <Link href="/online" className="btn">🌐 Play online</Link>
            <Link href="/tutorial" className="btn">🎓 Training</Link>
          </div>
        </div>
        <div className="hub-boss-card">
          <StickFigure className="hub-boss-figure" color="#f3f4f6" accent="var(--attacker)" pose="fight" label="Your boss" />
          <div style={{ minWidth: 0, flex: 1 }}>
            <strong style={{ fontSize: 18 }}>{boss ? `${boss.icon} ${boss.name}` : 'Your boss'}</strong>
            <div className="muted small" style={{ marginBottom: 8 }}>Level {level}{data?.stats ? ` · Rating ${data.stats.rating}` : ''}</div>
            {boss && <p className="small" style={{ margin: 0 }}>{boss.tagline}</p>}
            {data?.team && <p className="small" style={{ margin: '6px 0 0' }}><FactionBadge faction={data.team} full /></p>}
            <div className="hub-row" style={{ marginTop: 10 }}>
              <Link href="/boss" className="btn small">Edit boss</Link>
              <Link href="/hangar" className="btn small">Squad</Link>
            </div>
          </div>
        </div>
      </section>

      {season && (
        <div className="hub-season hub-mt" role="region" aria-label="Season">
          <div>
            <strong>🏆 Season {season.number}: {season.name}</strong>
            <div className="muted small">{season.theme && `${season.theme} · `}ends {fmtRelative(season.ends_at, now)}{data?.season ? ` · you are number ${data.season.rank}` : ''}</div>
          </div>
          <Link href="/leaderboard" className="btn small">Rankings</Link>
        </div>
      )}
      {live.map((e) => (
        <div key={e.id} className="hub-season hub-mt" role="region" aria-label="Event">
          <div><strong>{eventKind(e.kind).icon} {e.title}</strong><div className="muted small">{effects(e).join(' · ') || e.description} · ends {fmtRelative(e.ends_at, now)}</div></div>
          <Link href="/events" className="btn small">Event</Link>
        </div>
      ))}

      <div className="hub-mt"><ResultLine result={act.result} onClose={act.clear} /></div>
      <div className="hub-grid hub-grid-main hub-mt">
        <Panel title="Daily reward" icon="🎁" actions={data && <button className="btn small primary" disabled={data.daily.claimed || act.busy} onClick={claim}>{data.daily.claimed ? 'Collected today' : 'Collect'}</button>}>
          {me.status === 'loading' ? <Loading /> : me.status === 'error' ? <ErrorNote {...me} from="/" /> : <DailyRow me={me.data} />}
        </Panel>
        <Panel title="Messages" icon="📬" actions={<Link href="/inbox" className="btn small">Inbox</Link>}>
          {box.status === 'loading' ? <Loading /> : box.status === 'error' ? <p className="muted small">{box.code === 'signed_out' ? 'Messages are for players with an account.' : box.error}</p> : box.data.messages.length === 0 ? <p className="muted small">No messages yet.</p> : (
            <ul className="hub-notes">
              {box.data.messages.slice(0, 4).map((m) => (
                <li key={m.id} className={`hub-note-item${m.read_at ? '' : ' unread'}`}>
                  <span className="hub-note-icon" aria-hidden="true">{MESSAGE_KINDS[m.kind].icon}</span>
                  <div style={{ minWidth: 0 }}><strong style={{ fontSize: 14 }}>{m.subject}</strong><p>{now ? `${fmtRelative(m.created_at, now)} · ` : ''}{m.from_name}</p></div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {featuresByGroup().map((g) => (
        <section key={g.group} aria-labelledby={`tiles-${g.group}`}>
          <div className="hub-section-title">
            <h2 id={`tiles-${g.group}`}>{g.label}</h2>
          </div>
          <div className="hub-auto-grid">
            {g.features
              .filter((f) => f.id !== 'hub')
              .map((f) => (
                <Link key={f.id} href={featureHref(f)} className="hub-card hub-tile">
                  <StatusBadge status={f.status} />
                  <span className="hub-card-icon" aria-hidden="true">{f.icon}</span>
                  <span className="hub-tile-title">{f.title} <HighlightBadge items={marks} kind="menu" id={f.id} /></span>
                  <span className="muted">{f.description}</span>
                </Link>
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** The days of the reward cycle; a missed day starts it again. */
function DailyRow({ me }: { me: MeData }) {
  const { streak, claimed } = me.daily;
  const n = me.dailyRewards.length;
  const got = claimed ? ((streak - 1) % n) + 1 : streak % n;
  return (
    <>
      <div className="hub-rewards">
        {me.dailyRewards.map((points, i) => {
          const state = i < got ? 'claimed' : i === got && !claimed ? 'today' : 'locked';
          return <div key={i} className={`hub-reward ${state}`}><span className="muted">Day {i + 1}</span><b>{points}</b><span aria-label={state === 'claimed' ? 'collected' : state === 'today' ? 'today' : 'later'}>{state === 'claimed' ? '✓' : state === 'today' ? '★' : '·'}</span></div>;
        })}
      </div>
      <p className="muted small" style={{ marginTop: 10 }}>{streak > 0 ? `${streak} ${streak === 1 ? 'day' : 'days'} in a row. ` : ''}A new day starts at midnight UTC.</p>
    </>
  );
}
