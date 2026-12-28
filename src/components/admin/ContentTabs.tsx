'use client';

import { useState } from 'react';
import { COSMETICS, formatUsd, isPrice, packPoints, POINT_PACKS, PRICE_MAX, SLOT_LABELS, type Catalog } from '@/game/config/shop';
import { NOTICE_MAX } from '@/lib/admin/rules';
import { DEFAULT_ECONOMY, ECONOMY_FIELDS, ECONOMY_KEYS, economyProblem, type Economy } from '@/meta/economy';
import type { MaintenancePlan, Notice } from '@/meta/notices';
import { MIN_PRICE_CENTS, saleProblem, saleRuns, type Sale } from '@/meta/sale';
import { fmtNum } from '../hub/format';
import { ErrorNote, Loading, Panel, RarityChip } from '../hub/ui';
import { adminPost } from './api';
import { ConfirmDialog, fmtWhen, fromLocal, ResultNote, toLocal, useAdminData } from './shared';

interface Content { economy: Economy; catalog: Catalog; announcement: Notice | null; maintenance: MaintenancePlan | null; sale: Sale | null; /** Server clock. */ now: number; saved: Record<string, { at: string; by: string | null }> }
type Save = (key: string, value: unknown, text: string) => Promise<string | null>;

/** Loads all settings and gives one part to a form, which starts afresh after every save. */
function useContent(render: (c: Content, save: Save, key: string) => React.ReactNode) {
  const [res, reload] = useAdminData<Content>('/api/admin/content');
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <ErrorNote error={res.error} />;
  const save: Save = async (key, value, text) => {
    const r = await adminPost<{ liveError?: string }>('/api/admin/content', { key, value });
    if (!r.ok) return r.error;
    setResult(r.data.liveError ? { ok: false, text: `Saved, but the running game server was not told (${r.data.liveError}). It reads the plan when it starts.` } : { ok: true, text });
    reload();
    return null;
  };
  return <div className="hub-grid"><ResultNote result={result} onClose={() => setResult(null)} />{render(res.data, save, JSON.stringify(res.data.saved))}</div>;
}
const Saved = ({ s }: { s?: { at: string; by: string | null } }) => <span className="muted small">{s ? `Last changed ${fmtWhen(s.at)} by ${s.by ?? 'unknown'}` : 'Never changed'}</span>;

export const EconomyTab = () => useContent((c, save, key) => <EconomyForm key={key} c={c} save={save} />);
function EconomyForm({ c, save }: { c: Content; save: Save }) {
  const start = Object.fromEntries(ECONOMY_KEYS.map((k) => [k, String(c.economy[k])]));
  const [f, setF] = useState<Record<string, string>>({ ...start, daily: c.economy.daily.join(', ') });
  const [ask, setAsk] = useState(false);
  const value: Record<string, unknown> = { ...Object.fromEntries(ECONOMY_KEYS.map((k) => [k, f[k].trim() === '' ? NaN : Number(f[k])])), daily: f.daily.split(',').map((x) => Number(x.trim() || NaN)) };
  const problem = economyProblem(value);
  const changed = ECONOMY_KEYS.filter((k) => value[k] !== c.economy[k]);
  const daily = JSON.stringify(value.daily) !== JSON.stringify(c.economy.daily);
  const groups = [...new Set(ECONOMY_KEYS.map((k) => ECONOMY_FIELDS[k].group))];
  return (
    <>
      <div className="notice" role="note">Points can be bought for money. What you give away here competes with the shop.</div>
      <Panel title="Daily reward" icon="🎁">
        <div className="field"><label htmlFor="ec-daily">Points for day 1, 2, 3 … in a row (then it starts again)</label><input id="ec-daily" className="input" value={f.daily} onChange={(e) => setF({ ...f, daily: e.target.value })} /></div>
      </Panel>
      <div className="hub-grid hub-grid-2">
        {groups.map((g) => (
          <Panel key={g} title={g}>
            {ECONOMY_KEYS.filter((k) => ECONOMY_FIELDS[k].group === g).map((k) => (
              <div key={k} className="field"><label htmlFor={`ec-${k}`}>{ECONOMY_FIELDS[k].label}{ECONOMY_FIELDS[k].unit && ` (${ECONOMY_FIELDS[k].unit})`}</label>
                <input id={`ec-${k}`} className="input" type="number" min={ECONOMY_FIELDS[k].min} max={ECONOMY_FIELDS[k].max} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
                {Number(f[k]) !== DEFAULT_ECONOMY[k] && <span className="muted small">Start value: {DEFAULT_ECONOMY[k]}</span>}</div>
            ))}
          </Panel>
        ))}
      </div>
      {problem && <p className="hub-down small" role="status">{problem}</p>}
      <div className="hub-row"><button className="btn primary" disabled={!!problem || (!changed.length && !daily)} onClick={() => setAsk(true)}>Save</button><Saved s={c.saved.economy} /></div>
      {ask && <ConfirmDialog title="Change the economy?" confirmLabel="Save" effect={<ul>{daily && <li>Daily reward: {(value.daily as number[]).join(', ')}</li>}{changed.map((k) => <li key={k}>{ECONOMY_FIELDS[k].label}: {c.economy[k]} → {String(value[k])}</li>)}</ul>} onConfirm={() => save('economy', value, 'Saved. The new numbers count from now on.')} onClose={() => setAsk(false)} />}
    </>
  );
}

export const PricesTab = () => useContent((c, save, key) => <><SaleForm key={`s${key}`} c={c} save={save} /><PricesForm key={`p${key}`} c={c} save={save} /></>);
/** Lower prices for point packs, for a holiday or a weekend. */
function SaleForm({ c, save }: { c: Content; save: Save }) {
  const s = c.sale;
  const over = !!s && Date.parse(s.endsAt) <= c.now;
  const running: boolean = saleRuns(s, c.now);
  const dollars = (cents: number) => (cents / 100).toFixed(2);
  const [f, setF] = useState(() => ({ title: s?.title ?? '', startsAt: toLocal(s && !over ? s.startsAt : new Date(c.now).toISOString()), endsAt: toLocal(s && !over ? s.endsAt : new Date(c.now + 7 * 86_400_000).toISOString()) }));
  const [prices, setPrices] = useState<Record<string, string>>(Object.fromEntries(POINT_PACKS.map((p) => [p.id, dollars(s?.prices[p.id] ?? p.priceCents)])));
  const [pct, setPct] = useState('30');
  const [ask, setAsk] = useState<'save' | 'end' | null>(null);
  const cents = (id: string) => (prices[id].trim() === '' ? NaN : Math.round(Number(prices[id]) * 100));
  const draft: Sale = { title: f.title.trim(), startsAt: fromLocal(f.startsAt), endsAt: fromLocal(f.endsAt), prices: Object.fromEntries(POINT_PACKS.filter((p) => cents(p.id) !== p.priceCents).map((p) => [p.id, cents(p.id)])) };
  const problem = saleProblem(draft);
  const share = Number(pct);
  const fill = () => setPrices(Object.fromEntries(POINT_PACKS.map((p) => [p.id, dollars(Math.max(MIN_PRICE_CENTS, Math.round(p.priceCents * (1 - share / 100))))])));
  return (
    <Panel title="Sale of point packs" icon="🎉">
      <p>{!s || over ? 'No sale is planned.' : running ? <><b>“{s.title}” is running</b> until {fmtWhen(s.endsAt)}.</> : <><b>“{s.title}” is planned</b> from {fmtWhen(s.startsAt)} to {fmtWhen(s.endsAt)}.</>}</p>
      <p className="muted small">It starts and ends by itself. Players see the old price crossed out, the end of the sale, and a banner on every page. Payments started during the sale keep the low price.</p>
      <div className="hub-row" style={{ alignItems: 'flex-end' }}>
        <div className="field" style={{ flex: 1, minWidth: 180 }}><label htmlFor="sl-t">Name</label><input id="sl-t" className="input" maxLength={60} placeholder="New Year sale" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
        <div className="field"><label htmlFor="sl-a">Start</label><input id="sl-a" className="input" type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></div>
        <div className="field"><label htmlFor="sl-b">End</label><input id="sl-b" className="input" type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></div>
      </div>
      <div className="hub-row" style={{ alignItems: 'flex-end' }}>
        <div className="field"><label htmlFor="sl-p">Everything cheaper by %</label><input id="sl-p" className="input" style={{ width: 110 }} type="number" min={1} max={90} value={pct} onChange={(e) => setPct(e.target.value)} /></div>
        <div className="field"><button className="btn" disabled={!(share >= 1 && share <= 90)} onClick={fill}>Fill in the prices</button></div>
      </div>
      <div className="hub-table-wrap"><table className="hub-table">
        <thead><tr><th>Pack</th><th className="num">Normal price</th><th>Sale price in $</th><th className="num">Cheaper by</th></tr></thead>
        <tbody>{POINT_PACKS.map((p) => (
          <tr key={p.id}><td>◆ {fmtNum(packPoints(p))}</td><td className="num">{formatUsd(p.priceCents)}</td>
            <td><input className="input" style={{ width: 110 }} type="number" step="0.01" min={MIN_PRICE_CENTS / 100} max={dollars(p.priceCents)} aria-label={`Sale price of ${packPoints(p)} points`} value={prices[p.id]} onChange={(e) => setPrices({ ...prices, [p.id]: e.target.value })} /></td>
            <td className="num">{cents(p.id) < p.priceCents ? `${Math.round((1 - cents(p.id) / p.priceCents) * 100)}%` : '—'}</td></tr>
        ))}</tbody>
      </table></div>
      {problem && <p className="muted small" role="status">{problem}</p>}
      <div className="hub-row"><button className="btn primary" disabled={!!problem} onClick={() => setAsk('save')}>Save the sale</button>{s && !over && <button className="btn" onClick={() => setAsk('end')}>End the sale</button>}<Saved s={c.saved.sale} /></div>
      {ask === 'save' && <ConfirmDialog title={`Save “${draft.title}”?`} confirmLabel="Save the sale" effect={<><p>From {fmtWhen(draft.startsAt)} to {fmtWhen(draft.endsAt)} (your time):</p><ul>{POINT_PACKS.filter((p) => draft.prices[p.id]).map((p) => <li key={p.id}>◆ {fmtNum(packPoints(p))}: {formatUsd(p.priceCents)} → {formatUsd(draft.prices[p.id])}</li>)}</ul></>} onConfirm={() => save('sale', draft, 'The sale is saved.')} onClose={() => setAsk(null)} />}
      {ask === 'end' && <ConfirmDialog title="End the sale?" confirmLabel="End the sale" effect="The normal prices are back right away." onConfirm={() => save('sale', null, 'The sale is over.')} onClose={() => setAsk(null)} />}
    </Panel>
  );
}
function PricesForm({ c, save }: { c: Content; save: Save }) {
  const [prices, setPrices] = useState<Record<string, string>>(Object.fromEntries(COSMETICS.map((i) => [i.id, String(c.catalog.prices[i.id] ?? i.price)])));
  const [hidden, setHidden] = useState<string[]>(c.catalog.hidden);
  const [ask, setAsk] = useState(false);
  const price = (id: string) => (prices[id].trim() === '' ? NaN : Number(prices[id]));
  const bad = COSMETICS.find((i) => !isPrice(price(i.id)));
  const changes = COSMETICS.flatMap((i) => {
    const old = c.catalog.prices[i.id] ?? i.price;
    const was = c.catalog.hidden.includes(i.id);
    const is = hidden.includes(i.id);
    return [...(price(i.id) !== old ? [`${i.name}: ${old} → ${price(i.id)} points`] : []), ...(was !== is ? [`${i.name}: ${is ? 'taken out of the shop' : 'for sale again'}`] : [])];
  });
  return (
    <>
      <Panel title="Cosmetics" icon="🏷">
        <p className="muted small">Lower prices show up as a sale with the old price crossed out. Players keep what they own.</p>
        <div className="hub-table-wrap"><table className="hub-table">
          <thead><tr><th>Item</th><th className="hub-hide-sm">Kind</th><th className="num">Normal</th><th>Price</th><th>For sale</th></tr></thead>
          <tbody>{COSMETICS.map((i) => (
            <tr key={i.id}><td>{i.name} <RarityChip rarity={i.rarity} /></td><td className="hub-hide-sm small">{SLOT_LABELS[i.slot]}</td><td className="num">{fmtNum(i.price)}</td>
              <td><input className="input" style={{ width: 110 }} type="number" min={0} max={PRICE_MAX} aria-label={`Price of ${i.name}`} value={prices[i.id]} onChange={(e) => setPrices({ ...prices, [i.id]: e.target.value })} /></td>
              <td><input type="checkbox" aria-label={`${i.name} for sale`} checked={!hidden.includes(i.id)} onChange={() => setHidden(hidden.includes(i.id) ? hidden.filter((x) => x !== i.id) : [...hidden, i.id])} /></td></tr>
          ))}</tbody>
        </table></div>
      </Panel>
      {bad && <p className="hub-down small" role="status">{bad.name}: a whole number from 0 to {fmtNum(PRICE_MAX)}</p>}
      <div className="hub-row"><button className="btn primary" disabled={!!bad || !changes.length} onClick={() => setAsk(true)}>Save prices</button><button className="btn" onClick={() => { setPrices(Object.fromEntries(COSMETICS.map((i) => [i.id, String(i.price)]))); setHidden([]); }}>Back to normal prices</button><Saved s={c.saved.catalog} /></div>
      {ask && <ConfirmDialog title="Change the shop?" confirmLabel="Save" effect={<ul>{changes.map((x) => <li key={x}>{x}</li>)}</ul>} onConfirm={() => save('catalog', { prices: Object.fromEntries(COSMETICS.map((i) => [i.id, price(i.id)])), hidden }, 'The shop uses the new prices now.')} onClose={() => setAsk(false)} />}
    </>
  );
}

export const MessagesTab = () => useContent((c, save, key) => <><Banner key={`b${key}`} c={c} save={save} /><Plan key={`p${key}`} c={c} save={save} /><Mail /></>);
function Banner({ c, save }: { c: Content; save: Save }) {
  const n = c.announcement;
  const [f, setF] = useState({ text: n?.text ?? '', level: n?.level ?? 'info', until: n?.until ? toLocal(n.until) : '' });
  const [ask, setAsk] = useState<'save' | 'clear' | null>(null);
  return (
    <Panel title="Banner on every page" icon="📣">
      <div className="field"><label htmlFor="nb-text">Text</label><textarea id="nb-text" className="input" rows={2} maxLength={NOTICE_MAX} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></div>
      <div className="hub-row" style={{ alignItems: 'flex-end' }}>
        <div className="field"><label htmlFor="nb-level">Look</label><select id="nb-level" className="input" value={f.level} onChange={(e) => setF({ ...f, level: e.target.value as Notice['level'] })}><option value="info">Information</option><option value="warn">Warning</option></select></div>
        <div className="field"><label htmlFor="nb-until">Until (empty = until you take it down)</label><input id="nb-until" className="input" type="datetime-local" value={f.until} onChange={(e) => setF({ ...f, until: e.target.value })} /></div>
      </div>
      <div className="hub-row"><button className="btn primary" disabled={!f.text.trim()} onClick={() => setAsk('save')}>Show the banner</button>{n && <button className="btn" onClick={() => setAsk('clear')}>Take it down</button>}<Saved s={c.saved.announcement} /></div>
      {ask && <ConfirmDialog title={ask === 'save' ? 'Show this banner?' : 'Take the banner down?'} confirmLabel={ask === 'save' ? 'Show it' : 'Take it down'} effect={ask === 'save' ? f.text : 'Nobody sees it any more.'}
        onConfirm={() => (ask === 'save' ? save('announcement', { text: f.text, level: f.level, until: f.until ? fromLocal(f.until) : null }, 'The banner is up.') : save('announcement', null, 'The banner is gone.'))} onClose={() => setAsk(null)} />}
    </Panel>
  );
}
function Plan({ c, save }: { c: Content; save: Save }) {
  const m = c.maintenance;
  const [f, setF] = useState({ startsAt: m ? toLocal(m.startsAt) : '', endsAt: m ? toLocal(m.endsAt) : '', message: m?.message ?? '' });
  const [ask, setAsk] = useState<'save' | 'clear' | null>(null);
  return (
    <Panel title="Planned maintenance" icon="🚧">
      <p className="muted small">The game server stops new matches at the start and allows them again at the end. Players see it on every page a day ahead, and in the calendar.</p>
      <div className="hub-row" style={{ alignItems: 'flex-end' }}>
        <div className="field"><label htmlFor="mp-a">Start</label><input id="mp-a" className="input" type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></div>
        <div className="field"><label htmlFor="mp-b">End</label><input id="mp-b" className="input" type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></div>
      </div>
      <div className="field"><label htmlFor="mp-m">Message (optional)</label><input id="mp-m" className="input" maxLength={NOTICE_MAX} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></div>
      <div className="hub-row"><button className="btn primary" disabled={!f.startsAt || !f.endsAt} onClick={() => setAsk('save')}>Plan it</button>{m && <button className="btn" onClick={() => setAsk('clear')}>Cancel the plan</button>}<Saved s={c.saved.maintenance} /></div>
      {ask && <ConfirmDialog title={ask === 'save' ? 'Plan this maintenance?' : 'Cancel the maintenance?'} confirmLabel={ask === 'save' ? 'Plan it' : 'Cancel the plan'} effect={ask === 'save' ? `From ${fmtWhen(fromLocal(f.startsAt))} to ${fmtWhen(fromLocal(f.endsAt))} (your time).` : 'If it is running, players can start matches again right away.'}
        onConfirm={() => (ask === 'save' ? save('maintenance', { startsAt: fromLocal(f.startsAt), endsAt: fromLocal(f.endsAt), message: f.message }, 'The maintenance is planned.') : save('maintenance', null, 'The plan is cancelled.'))} onClose={() => setAsk(null)} />}
    </Panel>
  );
}
function Mail() {
  const [f, setF] = useState({ subject: '', body: '' });
  const [ask, setAsk] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <Panel title="Message to everybody" icon="📬">
      <ResultNote result={result} onClose={() => setResult(null)} />
      <p className="muted small">Goes into the inbox of every player. To write to one player, use their page.</p>
      <div className="field"><label htmlFor="ml-s">Subject</label><input id="ml-s" className="input" maxLength={100} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></div>
      <div className="field"><label htmlFor="ml-b">Text</label><textarea id="ml-b" className="input" rows={4} maxLength={2000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></div>
      <button className="btn primary" disabled={f.subject.trim().length < 2 || f.body.trim().length < 2} onClick={() => setAsk(true)}>Send</button>
      {ask && <ConfirmDialog title="Send to every player?" confirmLabel="Send" effect={<><p><strong>{f.subject}</strong></p><p style={{ whiteSpace: 'pre-wrap' }}>{f.body}</p><p>It cannot be taken back.</p></>}
        onConfirm={async () => { const r = await adminPost<{ delivered: number }>('/api/admin/message', { player: null, ...f }); if (!r.ok) return r.error; setResult({ ok: true, text: `Sent to ${r.data.delivered} players.` }); setF({ subject: '', body: '' }); return null; }} onClose={() => setAsk(false)} />}
    </Panel>
  );
}
