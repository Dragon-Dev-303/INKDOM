'use client';

import { useState } from 'react';
import { getRoomType } from '@/game/config/rooms';
import { getMode } from '@/game/modes/registry';
import { STAT_DAYS } from '@/lib/admin/rules';
import { fmtDuration, fmtNum } from '../hub/format';
import { Empty, ErrorNote, Loading, Panel, Stat } from '../hub/ui';
import { adminUrl, type StatsResponse } from './api';
import { fmtUsd, useAdminData } from './shared';

interface Bar { key: string; label: string; value: number }
const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** A round number at or above the largest value, so the axis reads easily. */
function niceTop(max: number): number {
  if (max <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(max));
  return ([1, 2, 4, 5, 10].find((k) => k * p >= max) ?? 10) * p;
}

/** Numbers per day: one bar a day, value on hover or keyboard focus, table below. */
function DayChart({ title, icon, bars, fmt, total }: { title: string; icon: string; bars: Bar[]; fmt: (n: number) => string; total: string }) {
  const [on, setOn] = useState<number | null>(null);
  const top = niceTop(Math.max(...bars.map((b) => b.value)));
  const shown = on === null ? null : bars[on];
  const every = Math.ceil(bars.length / 6);
  return (
    <Panel title={title} icon={icon} actions={<strong>{total}</strong>}>
      <div className="adm-chart" onMouseLeave={() => setOn(null)}>
        <div className="adm-axis" aria-hidden="true"><span>{fmt(top)}</span><span>{fmt(top / 2)}</span><span>0</span></div>
        <div className="adm-plot" role="group" aria-label={`${title}, one bar per day`}>
          {bars.map((b, i) => (
            <div key={b.key} className="adm-col" tabIndex={0} role="img" aria-label={`${b.label}: ${fmt(b.value)}`}
              onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)}>
              <span className="adm-bar" style={{ height: `${(b.value / top) * 100}%` }} />
            </div>
          ))}
          {shown && on !== null && (
            <div className="adm-tip" style={{ left: `${Math.min(88, Math.max(12, ((on + 0.5) / bars.length) * 100))}%` }}><b>{fmt(shown.value)}</b> {shown.label}</div>
          )}
        </div>
        <div className="adm-days" aria-hidden="true">{bars.map((b, i) => <span key={b.key}>{i % every === 0 ? b.label : ''}</span>)}</div>
      </div>
      <details className="small">
        <summary>Show as table</summary>
        <div className="hub-table-wrap adm-table-short">
          <table className="hub-table">
            <thead><tr><th>Day</th><th className="num">{title}</th></tr></thead>
            <tbody>{[...bars].reverse().map((b) => <tr key={b.key}><td>{b.label}</td><td className="num">{fmt(b.value)}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </Panel>
  );
}

/** Share per kind: labelled bars, largest first. */
function RankChart({ title, icon, bars }: { title: string; icon: string; bars: Bar[] }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  const sum = bars.reduce((n, b) => n + b.value, 0);
  return (
    <Panel title={title} icon={icon}>
      {!bars.length ? <Empty title="No online matches in this period" /> : (
        <dl className="adm-rank">
          {bars.map((b) => (
            <div key={b.key} title={`${b.label}: ${b.value} of ${sum} matches`}>
              <dt>{b.label}</dt>
              <dd><span className="adm-rank-bar" style={{ width: `${(b.value / max) * 100}%` }} /><span className="adm-rank-n">{fmtNum(b.value)} <span className="muted">({Math.round((b.value / sum) * 100)}%)</span></span></dd>
            </div>
          ))}
        </dl>
      )}
    </Panel>
  );
}

export default function StatsTab() {
  const [days, setDays] = useState<number>(30);
  const [res] = useAdminData<StatsResponse>(adminUrl('/api/admin/stats', { days }));
  const picker = (
    <div className="hub-row adm-toolbar" role="group" aria-label="Period">
      {STAT_DAYS.map((d) => <button key={d} className={`btn small ${d === days ? 'primary' : ''}`} aria-pressed={d === days} onClick={() => setDays(d)}>Last {d} days</button>)}
      <span className="muted small">Days are counted in UTC.</span>
    </div>
  );
  if (res.status !== 'ready') return <div className="hub-grid">{picker}{res.status === 'loading' ? <Loading /> : <ErrorNote error={res.error} />}</div>;
  const s = res.data;
  const series = (key: 'matches' | 'players' | 'revenue_cents'): Bar[] => s.days.map((d) => ({ key: d.day, label: dayLabel(d.day), value: Number(d[key]) }));
  const total = (b: Bar[]) => b.reduce((n, x) => n + x.value, 0);
  const [matches, players, revenue] = [series('matches'), series('players'), series('revenue_cents')];
  return (
    <div className="hub-grid">
      {picker}
      <div className="hub-stats">
        <Stat label="Online matches" value={fmtNum(total(matches))} />
        <Stat label="New players" value={fmtNum(total(players))} />
        <Stat label="Revenue" value={fmtUsd(total(revenue))} />
        <Stat label="Average match" value={s.avg_seconds === null ? '—' : fmtDuration(Number(s.avg_seconds))} />
      </div>
      <DayChart title="Online matches" icon="⚔️" bars={matches} fmt={fmtNum} total={fmtNum(total(matches))} />
      <div className="hub-grid hub-grid-2">
        <RankChart title="Matches by mode" icon="🎮" bars={s.modes.map((m) => ({ key: m.id, label: getMode(m.id)?.title ?? m.id, value: Number(m.matches) }))} />
        <RankChart title="Matches by room type" icon="🚪" bars={s.rooms.map((r) => ({ key: r.id, label: `${getRoomType(r.id).icon} ${getRoomType(r.id).name}`, value: Number(r.matches) }))} />
      </div>
      <div className="hub-grid hub-grid-2">
        <DayChart title="New players" icon="👥" bars={players} fmt={fmtNum} total={fmtNum(total(players))} />
        <DayChart title="Revenue" icon="💳" bars={revenue} fmt={fmtUsd} total={fmtUsd(total(revenue))} />
      </div>
    </div>
  );
}
