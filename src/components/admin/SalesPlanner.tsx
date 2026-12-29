'use client';

import { useState } from 'react';
import { formatUsd, packPoints, POINT_PACKS } from '@/game/config/shop';
import { holidays, MIN_PRICE_CENTS, pricesAt, saleProblem, saleRuns, salesProblem, saleTop, type Sale } from '@/meta/sale';
import { fmtNum } from '../hub/format';
import { Chip, Panel } from '../hub/ui';
import { Saved, type Content, type Save } from './ContentTabs';
import { ConfirmDialog, fmtWhen, fromLocal, toLocal } from './shared';

const dollars = (cents: number) => (cents / 100).toFixed(2);
const priceText = (prices: Record<string, number>) => Object.fromEntries(POINT_PACKS.map((p) => [p.id, dollars(prices[p.id] ?? p.priceCents)]));
const QUICK = [10, 30, 50];

/** Lower prices for point packs on holidays and special days: several sales, planned ahead. */
export default function SalesPlanner({ c, save }: { c: Content; save: Save }) {
  const open = c.sales.filter((s) => Date.parse(s.endsAt) > c.now);
  const running = (s: Sale): boolean => saleRuns(s, c.now);
  const empty = { title: '', startsAt: toLocal(new Date(c.now).toISOString()), endsAt: toLocal(new Date(c.now + 3 * 86_400_000).toISOString()) };
  const [f, setF] = useState(empty);
  const [prices, setPrices] = useState<Record<string, string>>(priceText({}));
  const [pct, setPct] = useState('20');
  /** The planned sale being changed; null = a new one. */
  const [editing, setEditing] = useState<Sale | null>(null);
  const [ask, setAsk] = useState<{ kind: 'save' } | { kind: 'remove'; sale: Sale } | null>(null);
  const cents = (id: string) => (prices[id].trim() === '' ? NaN : Math.round(Number(prices[id]) * 100));
  const draft: Sale = { title: f.title.trim(), startsAt: fromLocal(f.startsAt), endsAt: fromLocal(f.endsAt), prices: Object.fromEntries(POINT_PACKS.filter((p) => cents(p.id) !== p.priceCents).map((p) => [p.id, cents(p.id)])) };
  const others = open.filter((s) => s !== editing);
  const problem = saleProblem(draft) ?? (Date.parse(draft.endsAt) <= c.now ? 'The end is in the past' : salesProblem([...others, draft]));
  const share = Number(pct);
  const cheaper = (n: number) => setPrices(priceText(pricesAt(n)));
  const isPct = (n: number) => { const want = priceText(pricesAt(n)); return POINT_PACKS.every((p) => prices[p.id] === want[p.id]); };
  const edit = (s: Sale) => { setEditing(s); setF({ title: s.title, startsAt: toLocal(s.startsAt), endsAt: toLocal(s.endsAt) }); setPrices(priceText(s.prices)); };
  const today = toLocal(new Date(c.now).toISOString()).slice(0, 10);

  return (
    <Panel title="Holiday sales of point packs" icon="🎉">
      <p className="muted small">Players pay less money for the same points. Every sale starts and ends by itself: the shop shows the old price crossed out, and every page shows a banner. Payments started during a sale keep the low price.</p>
      {open.length === 0 ? <p>No sale is planned.</p> : (
        <div className="hub-table-wrap"><table className="hub-table">
          <thead><tr><th>Sale</th><th>From</th><th>To</th><th className="num">Cheaper by</th><th /></tr></thead>
          <tbody>{open.map((s) => (
            <tr key={s.startsAt}>
              <td><b>{s.title}</b> {running(s) ? <Chip tone="good">running</Chip> : <Chip tone="info">planned</Chip>}</td>
              <td className="small">{fmtWhen(s.startsAt)}</td><td className="small">{fmtWhen(s.endsAt)}</td><td className="num">up to {saleTop(s)}%</td>
              <td><div className="hub-row adm-actions"><button className="btn small" onClick={() => edit(s)}>Change</button><button className="btn small" onClick={() => setAsk({ kind: 'remove', sale: s })}>{running(s) ? 'End now' : 'Remove'}</button></div></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}

      <h3>{editing ? `Change “${editing.title}”` : 'Plan a new sale'}</h3>
      {!editing && (
        <div className="hub-row adm-toolbar" role="group" aria-label="Holidays" style={{ marginBottom: 12 }}>
          {holidays(today).map((h) => (
            <button key={h.name} className="btn small" title={`From ${h.from}, ${h.pct}% cheaper`} onClick={() => { setF({ title: h.title, startsAt: `${h.from}T00:00`, endsAt: `${h.to}T00:00` }); cheaper(h.pct); }}>{h.name}</button>
          ))}
          <span className="muted small">fills in name, days and a discount</span>
        </div>
      )}
      <div className="hub-row" style={{ alignItems: 'flex-end' }}>
        <div className="field" style={{ flex: 1, minWidth: 180 }}><label htmlFor="sl-t">Name</label><input id="sl-t" className="input" maxLength={60} placeholder="New Year sale" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
        <div className="field"><label htmlFor="sl-a">Start</label><input id="sl-a" className="input" type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></div>
        <div className="field"><label htmlFor="sl-b">End</label><input id="sl-b" className="input" type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></div>
      </div>
      <div className="hub-row" style={{ alignItems: 'flex-end' }}>
        <div className="field"><span className="muted small">Everything cheaper by</span><div className="hub-row" role="group" aria-label="Discount">{QUICK.map((n) => <button key={n} className={`btn ${isPct(n) ? 'primary' : ''}`} aria-pressed={isPct(n)} onClick={() => cheaper(n)}>{n}%</button>)}</div></div>
        <div className="field"><label htmlFor="sl-p">Other %</label><input id="sl-p" className="input" style={{ width: 90 }} type="number" min={1} max={90} value={pct} onChange={(e) => setPct(e.target.value)} /></div>
        <div className="field"><button className="btn" disabled={!(share >= 1 && share <= 90)} onClick={() => cheaper(share)}>Fill in the prices</button></div>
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
      <div className="hub-row">
        <button className="btn primary" disabled={!!problem} onClick={() => setAsk({ kind: 'save' })}>Save the sale</button>
        {editing && <button className="btn" onClick={() => { setEditing(null); setF(empty); setPrices(priceText({})); }}>Cancel</button>}
        <Saved s={c.saved.sale} />
      </div>
      {ask?.kind === 'save' && <ConfirmDialog title={`Save “${draft.title}”?`} confirmLabel="Save the sale" effect={<><p>From {fmtWhen(draft.startsAt)} to {fmtWhen(draft.endsAt)} (your time):</p><ul>{POINT_PACKS.filter((p) => draft.prices[p.id]).map((p) => <li key={p.id}>◆ {fmtNum(packPoints(p))}: {formatUsd(p.priceCents)} → {formatUsd(draft.prices[p.id])}</li>)}</ul></>} onConfirm={() => save('sale', { sales: [...others, draft] }, 'The sale is saved.')} onClose={() => setAsk(null)} />}
      {ask?.kind === 'remove' && <ConfirmDialog title={running(ask.sale) ? `End “${ask.sale.title}” now?` : `Remove “${ask.sale.title}”?`} confirmLabel={running(ask.sale) ? 'End the sale' : 'Remove the sale'} effect={running(ask.sale) ? 'The normal prices are back right away.' : 'It will not start. Nothing changes for players now.'} onConfirm={() => save('sale', { sales: open.filter((s) => s !== ask.sale) }, running(ask.sale) ? 'The sale is over.' : 'The sale is removed.')} onClose={() => setAsk(null)} />}
    </Panel>
  );
}
