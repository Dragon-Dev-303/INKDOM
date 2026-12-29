'use client';

import { useState } from 'react';
import { EVENT_KIND_IDS, EVENT_KINDS, eventKind } from '@/meta/events';
import type { EventRow, SeasonRow } from '@/meta/types';
import { findCity, worldDef } from '@/meta/world';
import { effects, phaseOf, rewardText } from '../hub/EventsScreen';
import { useNow } from '../hub/hooks';
import { Chip, Empty, ErrorNote, Loading, Panel } from '../hub/ui';
import { adminPost } from './api';
import { ConfirmDialog, fmtWhen, fromLocal, ResultNote, toLocal, useAdminData } from './shared';

const DAY = 86_400_000;
const eventForm = (e: EventRow | null) => ({
  id: e?.id ?? '', kind: e?.kind ?? 'storm', title: e?.title ?? '', description: e?.description ?? '', city: e?.city_id ?? '', startsAt: toLocal(e?.starts_at ?? new Date(Date.now() + DAY).toISOString()), endsAt: toLocal(e?.ends_at ?? new Date(Date.now() + 2 * DAY).toISOString()),
  xpBonus: String(e?.xp_bonus ?? 50), rewardPoints: String(e?.reward_points ?? 0), truce: e?.truce ?? false,
});
const seasonForm = (s: SeasonRow | null, next: number, start: number) => ({
  number: String(s?.number ?? next), name: s?.name ?? '', theme: s?.theme ?? '', startsAt: toLocal(s?.starts_at ?? new Date(start).toISOString()), endsAt: toLocal(s?.ends_at ?? new Date(start + 90 * DAY).toISOString()),
  rewards: (s?.rewards ?? [{ top: 1, points: 500 }, { top: 10, points: 150 }]).map((r) => `${r.top}: ${r.points}`).join('\n'), exists: !!s,
});
type Ask = { kind: 'delete'; event: EventRow } | { kind: 'close'; season: SeasonRow } | { kind: 'drop'; season: SeasonRow };

export default function EventsTab() {
  const [res, reload] = useAdminData<{ seasons: SeasonRow[]; events: EventRow[] }>('/api/admin/events');
  const now = useNow();
  const [ev, setEv] = useState<ReturnType<typeof eventForm> | null>(null);
  const [se, setSe] = useState<ReturnType<typeof seasonForm> | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [reset, setReset] = useState(true);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  if (res.status === 'error') return <ErrorNote error={res.error} />;
  if (res.status === 'loading' || !now) return <Loading />;
  const { seasons, events } = res.data;
  const send = async (body: Record<string, unknown>, text: string | ((d: Record<string, unknown>) => string)) => {
    const r = await adminPost('/api/admin/events', body);
    if (!r.ok) return r.error;
    setResult({ ok: true, text: typeof text === 'string' ? text : text(r.data) }); reload(); return null;
  };
  const text = (id: string, label: string, value: string, set: (v: string) => void, type = 'text') => <div className="field"><label htmlFor={id}>{label}</label><input id={id} className="input" type={type} value={value} onChange={(e) => set(e.target.value)} /></div>;
  const last = Math.max(now, ...seasons.filter((s) => !s.closed_at).map((s) => Date.parse(s.ends_at) + 60_000));

  return (
    <div className="hub-grid">
      <ResultNote result={result} onClose={() => setResult(null)} />
      <Panel title="Events" icon="📅" actions={<button className="btn small primary" onClick={() => setEv(eventForm(null))}>New event</button>}>
        {events.length === 0 ? <Empty title="No events yet" /> : (
          <div className="hub-table-wrap"><table className="hub-table">
            <thead><tr><th>Event</th><th>When</th><th>Effect</th><th /></tr></thead>
            <tbody>{events.map((e) => (
              <tr key={e.id}>
                <td>{eventKind(e.kind).icon} <strong>{e.title}</strong> <Chip tone={phaseOf(e, now) === 'live' ? 'good' : phaseOf(e, now) === 'upcoming' ? 'info' : 'neutral'}>{phaseOf(e, now)}</Chip><div className="muted small">{e.city_id ? findCity(e.city_id)?.name : 'Everywhere'}</div></td>
                <td className="small">{fmtWhen(e.starts_at)} to {fmtWhen(e.ends_at)}</td><td className="small">{effects(e).join(', ') || 'none'}</td>
                <td><div className="hub-row adm-actions"><button className="btn small" onClick={() => setEv(eventForm(e))}>Edit</button><button className="btn small adm-danger" onClick={() => setAsk({ kind: 'delete', event: e })}>Delete</button></div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Panel>
      <Panel title="Seasons" icon="🏆" actions={<button className="btn small primary" onClick={() => setSe(seasonForm(null, Math.max(0, ...seasons.map((s) => s.number)) + 1, last))}>New season</button>}>
        {seasons.length === 0 ? <Empty title="No seasons yet" /> : (
          <div className="hub-table-wrap"><table className="hub-table">
            <thead><tr><th>Season</th><th>When</th><th>Rewards</th><th /></tr></thead>
            <tbody>{seasons.map((s) => {
              const phase = s.closed_at ? 'closed' : phaseOf(s, now);
              return (
                <tr key={s.number}>
                  <td><strong>{s.number}: {s.name}</strong> <Chip tone={phase === 'live' ? 'good' : phase === 'over' ? 'warn' : 'neutral'}>{phase === 'over' ? 'over, not paid yet' : phase}</Chip><div className="muted small">{s.theme}</div></td>
                  <td className="small">{fmtWhen(s.starts_at)} to {fmtWhen(s.ends_at)}</td><td className="small">{rewardText(s) || 'none'}</td>
                  <td>{!s.closed_at && <div className="hub-row adm-actions"><button className="btn small" onClick={() => setSe(seasonForm(s, 0, now))}>Edit</button>{phase === 'upcoming' ? <button className="btn small adm-danger" onClick={() => setAsk({ kind: 'drop', season: s })}>Delete</button> : <button className="btn small adm-danger" onClick={() => { setReset(true); setAsk({ kind: 'close', season: s }); }}>End and pay</button>}</div>}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </Panel>

      {ev && (
        <ConfirmDialog title={ev.id ? 'Edit event' : 'New event'} confirmLabel="Save" effect="Players see it on the Events page and, while it runs, on the hub. Times are in your own time zone."
          onConfirm={() => send({ action: 'save_event', ...ev, id: ev.id || undefined, startsAt: fromLocal(ev.startsAt), endsAt: fromLocal(ev.endsAt), xpBonus: Number(ev.xpBonus), rewardPoints: Number(ev.rewardPoints) }, 'The event is saved.')} onClose={() => setEv(null)}>
          {text('ev-title', 'Title', ev.title, (title) => setEv({ ...ev, title }))}
          <div className="field"><label htmlFor="ev-kind">Kind</label><select id="ev-kind" className="input" value={ev.kind} onChange={(e) => setEv({ ...ev, kind: e.target.value })}>{EVENT_KIND_IDS.map((k) => <option key={k} value={k}>{EVENT_KINDS[k].icon} {EVENT_KINDS[k].label}</option>)}</select></div>
          <div className="field"><label htmlFor="ev-desc">Description</label><textarea id="ev-desc" className="input" rows={2} maxLength={500} value={ev.description} onChange={(e) => setEv({ ...ev, description: e.target.value })} /></div>
          <div className="field"><label htmlFor="ev-city">City</label><select id="ev-city" className="input" value={ev.city} onChange={(e) => setEv({ ...ev, city: e.target.value })}><option value="">Everywhere</option>{worldDef('prime')!.cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          {text('ev-start', 'Start', ev.startsAt, (startsAt) => setEv({ ...ev, startsAt }), 'datetime-local')}
          {text('ev-end', 'End', ev.endsAt, (endsAt) => setEv({ ...ev, endsAt }), 'datetime-local')}
          {text('ev-xp', 'Extra XP in online matches, in % (0 to 200)', ev.xpBonus, (xpBonus) => setEv({ ...ev, xpBonus }), 'number')}
          {text('ev-pts', 'Points for everybody who plays an online match (0 to 1000)', ev.rewardPoints, (rewardPoints) => setEv({ ...ev, rewardPoints }), 'number')}
          <label className="small"><input type="checkbox" checked={ev.truce} onChange={(e) => setEv({ ...ev, truce: e.target.checked })} /> No sieges {ev.city ? 'in this city' : 'anywhere'} while it runs</label>
        </ConfirmDialog>
      )}
      {se && (
        <ConfirmDialog title={se.exists ? `Edit season ${se.number}` : 'New season'} confirmLabel="Save" effect="Seasons must not overlap. Rankings start at a rating of 1000 in every season."
          onConfirm={() => {
            const rewards = se.rewards.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [top, points] = l.split(':').map((x) => Number(x.trim())); return { top, points }; });
            return send({ action: 'save_season', number: Number(se.number), name: se.name, theme: se.theme, startsAt: fromLocal(se.startsAt), endsAt: fromLocal(se.endsAt), rewards }, 'The season is saved.');
          }} onClose={() => setSe(null)}>
          {!se.exists && text('se-n', 'Number', se.number, (number) => setSe({ ...se, number }), 'number')}
          {text('se-name', 'Name', se.name, (name) => setSe({ ...se, name }))}
          {text('se-theme', 'Theme', se.theme, (theme) => setSe({ ...se, theme }))}
          {text('se-start', 'Start', se.startsAt, (startsAt) => setSe({ ...se, startsAt }), 'datetime-local')}
          {text('se-end', 'End', se.endsAt, (endsAt) => setSe({ ...se, endsAt }), 'datetime-local')}
          <div className="field"><label htmlFor="se-r">Rewards: one line each, last rank: points</label><textarea id="se-r" className="input" rows={4} value={se.rewards} onChange={(e) => setSe({ ...se, rewards: e.target.value })} /></div>
        </ConfirmDialog>
      )}
      {ask?.kind === 'delete' && <ConfirmDialog danger title={`Delete “${ask.event.title}”?`} confirmLabel="Delete" effect="It disappears for everybody. Rewards already collected stay with the players." onConfirm={() => send({ action: 'delete_event', id: ask.event.id }, 'The event is deleted.')} onClose={() => setAsk(null)} />}
      {ask?.kind === 'drop' && <ConfirmDialog danger title={`Delete season ${ask.season.number}?`} confirmLabel="Delete" effect="It has not started, so nobody loses anything." onConfirm={() => send({ action: 'delete_season', number: ask.season.number }, 'The season is deleted.')} onClose={() => setAsk(null)} />}
      {ask?.kind === 'close' && (
        <ConfirmDialog danger title={`End season ${ask.season.number} and pay the rewards?`} confirmLabel="End the season" effect={<><p>The season ends now. Rewards: {rewardText(ask.season) || 'none'}.</p><p>This cannot be undone.</p></>}
          onConfirm={() => send({ action: 'close_season', number: ask.season.number, resetMap: reset }, (d) => `The season is closed: ${d.points} points for ${d.players} players, ${d.buildings} buildings are free again.`)} onClose={() => setAsk(null)}>
          <label className="small"><input type="checkbox" checked={reset} onChange={(e) => setReset(e.target.checked)} /> Free every building on the shared map for the next season</label>
        </ConfirmDialog>
      )}
    </div>
  );
}
