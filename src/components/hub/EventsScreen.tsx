'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useAccount } from '@/lib/account/AccountContext';
import { services } from '@/services';
import { eventKind } from '@/meta/events';
import type { CalendarData, EventRow, SeasonRow } from '@/meta/types';
import { findCity } from '@/meta/world';
import { fmtDate, fmtDateTime, fmtNum, fmtRelative } from './format';
import { useAction, useNow, useService } from './hooks';
import { Chip, Empty, ErrorNote, HubPage, Loading, Panel, ResultLine } from './ui';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export type Phase = 'live' | 'upcoming' | 'over';
export const phaseOf = (x: { starts_at: string; ends_at: string }, now: number): Phase => (Date.parse(x.starts_at) > now ? 'upcoming' : Date.parse(x.ends_at) <= now ? 'over' : 'live');
export const currentSeason = (list: readonly SeasonRow[], now: number) => list.find((s) => !s.closed_at && phaseOf(s, now) === 'live') ?? null;
/** "Rank 1: 500 · up to 10: 150". */
export const rewardText = (s: SeasonRow) => s.rewards.map((r, i) => `${r.top === 1 ? 'Rank 1' : i === 0 ? `Top ${r.top}` : `up to rank ${r.top}`}: ◆ ${fmtNum(r.points)}`).join(' · ');

/** What an event changes, in plain words. */
export const effects = (e: Pick<EventRow, 'xp_bonus' | 'reward_points' | 'truce' | 'city_id'>): string[] => [
  ...(e.xp_bonus ? [`+${e.xp_bonus}% XP in online matches`] : []),
  ...(e.reward_points ? [`◆ ${e.reward_points} for playing one online match`] : []),
  ...(e.truce ? [e.city_id ? 'no sieges in this city' : 'no sieges anywhere'] : []),
];

function entries(d: CalendarData, y: number, m: number) {
  const out: { day: string; kind: string; title: string }[] = [];
  const add = (iso: string, kind: string, title: string) => { const t = new Date(iso); if (t.getUTCFullYear() === y && t.getUTCMonth() === m) out.push({ day: iso.slice(0, 10), kind, title }); };
  for (const e of d.events) add(e.starts_at, 'event', e.title);
  for (const s of d.seasons) { add(s.starts_at, 'season', `Season ${s.number} starts`); add(s.ends_at, 'season', `Season ${s.number} ends`); }
  if (d.maintenance) add(d.maintenance.startsAt, 'maintenance', 'Maintenance');
  return out;
}

export default function EventsScreen() {
  const [res, reload] = useService('calendar', () => services.calendar());
  const { account, refresh } = useAccount();
  const act = useAction();
  const now = useNow();
  const [shift, setShift] = useState(0);
  if (res.status !== 'ready' || !now) return <HubPage featureId="events">{res.status === 'error' ? <ErrorNote {...res} from="/events" /> : <Loading />}</HubPage>;
  const d = res.data;
  const t = new Date(now);
  const month = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + shift, 1));
  const [y, m] = [month.getUTCFullYear(), month.getUTCMonth()];
  const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const today = t.toISOString().slice(0, 10);
  const list = entries(d, y, m);
  const claim = (e: EventRow) => void act.run(() => services.claimEvent(e.id), (r) => `◆ ${r.points} collected.`).then((ok) => { if (ok) { reload(); void refresh(); } });

  return (
    <HubPage featureId="events">
      <div className="hub-stack">
        <ResultLine result={act.result} onClose={act.clear} />
        <section aria-labelledby="ev-live">
          <div className="hub-section-title" style={{ marginTop: 0 }}><h2 id="ev-live">World events</h2></div>
          {d.events.length === 0 ? <Empty title="No events planned">New events show up here and in the calendar.</Empty> : (
            <div className="hub-auto-grid">
              {[...d.events].sort((a, b) => ['live', 'upcoming', 'over'].indexOf(phaseOf(a, now)) - ['live', 'upcoming', 'over'].indexOf(phaseOf(b, now))).map((e) => {
                const k = eventKind(e.kind);
                const phase = phaseOf(e, now);
                const city = e.city_id ? findCity(e.city_id) : null;
                const open = e.reward_points > 0 && phase !== 'upcoming' && !e.claimed && Date.parse(e.ends_at) > now - 7 * 86_400_000;
                return (
                  <div key={e.id} className={`hub-card${phase === 'over' && !open ? ' locked' : ''}`}>
                    <span className="hub-card-title"><span><span aria-hidden="true">{k.icon}</span> {e.title}</span></span>
                    <span className="hub-chips">
                      <Chip tone={phase === 'live' ? 'bad' : phase === 'upcoming' ? 'info' : 'neutral'}>{phase === 'live' ? `● Now · ends ${fmtRelative(e.ends_at, now)}` : phase === 'upcoming' ? `Starts ${fmtRelative(e.starts_at, now)}` : 'Over'}</Chip>
                      <Chip>{k.label}</Chip>
                    </span>
                    {e.description && <span className="muted">{e.description}</span>}
                    {effects(e).map((x) => <span key={x} className="small">• {x}</span>)}
                    <span className="muted small">{fmtDateTime(e.starts_at)}{city && <> · <Link href={`/world/city/${city.id}`}>{city.name}</Link></>}</span>
                    {e.claimed && <Chip tone="good">✓ Reward collected</Chip>}
                    {open && account.signedIn && (e.played ? <button className="btn small primary" disabled={act.busy} onClick={() => claim(e)}>Collect ◆ {e.reward_points}</button> : phase === 'live' && <Link className="btn small" href="/online">Play a match for the reward</Link>)}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <Panel title={`${MONTHS[m]} ${y}`} icon="📅" actions={
          <div className="hub-row">
            <button className="btn small" onClick={() => setShift(shift - 1)} aria-label="Previous month">‹</button>
            {shift !== 0 && <button className="btn small" onClick={() => setShift(0)}>Today</button>}
            <button className="btn small" onClick={() => setShift(shift + 1)} aria-label="Next month">›</button>
          </div>}>
          <div className="hub-calendar" role="grid" aria-label={`Calendar ${MONTHS[m]} ${y}`}>
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((x) => <div key={x} className="hub-cal-head" role="columnheader">{x}</div>)}
            {Array.from({ length: month.getUTCDay() }, (_, i) => <div key={`pad${i}`} className="hub-cal-day pad" aria-hidden="true" />)}
            {Array.from({ length: days }, (_, i) => {
              const iso = new Date(Date.UTC(y, m, i + 1)).toISOString().slice(0, 10);
              const on = list.filter((e) => e.day === iso);
              return (
                <div key={iso} role="gridcell" className={`hub-cal-day${iso === today ? ' today' : ''}`} aria-label={`${i + 1}: ${on.map((e) => e.title).join(', ') || 'nothing planned'}`}>
                  <span className="hub-cal-num">{i + 1}</span>
                  {on.map((e) => <span key={e.title} className={`hub-cal-entry ${e.kind}`} title={e.title}>{e.title}</span>)}
                </div>
              );
            })}
          </div>
          <p className="muted small">All times are UTC.</p>
        </Panel>

        <Panel title="Seasons" icon="🏆" actions={<Link href="/leaderboard" className="btn small">Rankings</Link>}>
          {d.seasons.length === 0 ? <Empty title="No season yet" /> : (
            <ul className="hub-timeline">
              {[...d.seasons].reverse().map((s) => {
                const phase = s.closed_at ? 'over' : phaseOf(s, now);
                return (
                  <li key={s.number} style={{ ['--dot' as string]: phase === 'live' ? 'var(--accent)' : phase === 'upcoming' ? 'var(--info)' : '#64748b' }}>
                    <div className="hub-row" style={{ gap: 8 }}><strong>Season {s.number}: {s.name}</strong><Chip tone={phase === 'live' ? 'good' : phase === 'upcoming' ? 'info' : 'neutral'}>{phase === 'live' ? 'now' : phase}</Chip></div>
                    <div className="muted small">{s.theme && `${s.theme} · `}{fmtDate(s.starts_at)} to {fmtDate(s.ends_at)}</div>
                    {s.rewards.length > 0 && <div className="small">{rewardText(s)}</div>}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>
    </HubPage>
  );
}
