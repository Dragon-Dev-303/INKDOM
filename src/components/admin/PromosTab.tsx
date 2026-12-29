'use client';

import Link from 'next/link';
import { useState } from 'react';
import { BRAND } from '@/lib/brand';
import { PROMO_START, promoProblem, promoTerms, type PromoTerms } from '@/lib/promo';
import { inviteLink } from '@/lib/referral';
import { fmtNum } from '../hub/format';
import { Chip, Empty, ErrorNote, Loading, Panel, Stat } from '../hub/ui';
import { adminPost, adminUrl } from './api';
import { CountryTag, fmtUsd, fmtWhen, ResultNote, useAdminData } from './shared';

interface Promo {
  id: string; code: string; promoter: string; percent: number; months: number; gift: number; active: boolean; created_at: string;
  /** In the chosen period. */ visits: number; joined: number; gifts: number; buyers: number; revenue: number; commission: number;
}
interface Purchase { id: string; user_id: string | null; name: string; amount_cents: number; percent: number; cents: number; refunded: boolean; created_at: string }
interface Detail {
  purchases: Purchase[];
  players: { user_id: string; name: string; at: string; gift: number; confirmed: boolean; country: string | null; spent: number }[];
}

const PERIODS = [{ days: 7, label: 'Last 7 days' }, { days: 30, label: 'Last 30 days' }, { days: 0, label: 'All time' }];
/** Not shown when more joined than clicked: they typed the code in. */
const share = (part: number, of: number) => (of > 0 && part <= of ? `${Math.round((part / of) * 100)}%` : undefined);
const linkOf = (p: Promo) => inviteLink(window.location.origin, p.code);
const termsOf = (p: Promo): PromoTerms => ({ code: p.code, promoter: p.promoter, percent: p.percent, months: p.months, gift: p.gift, active: p.active });
/** For the promoter: numbers only, no names of players. */
const report = (p: Promo, period: string) => [
  `${BRAND}, promo code ${p.code} (${period.toLowerCase()})`, `Link: ${linkOf(p)}`, `Visitors: ${p.visits}`, `New players: ${p.joined}`, `Paying players: ${p.buyers}`, `They paid: ${fmtUsd(p.revenue)}`, `Your commission: ${fmtUsd(p.commission)} (${promoTerms(p.percent, p.months)})`,
].join('\n');

/** Codes for promoters: who brings players, who of them pays, and the commission. The promoter is paid outside the game. */
export default function PromosTab() {
  const [days, setDays] = useState(0);
  const [res, reload] = useAdminData<{ codes: Promo[] }>(adminUrl('/api/admin/promos', { days: days || null }));
  const [form, setForm] = useState<{ id: string | null; t: PromoTerms } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const period = PERIODS.find((p) => p.days === days)!.label;
  const codes = res.status === 'ready' ? res.data.codes : [];
  const sum = (k: 'visits' | 'joined' | 'buyers' | 'revenue' | 'commission') => codes.reduce((n, p) => n + p[k], 0);
  const shown = codes.find((p) => p.id === open);
  const copy = (text: string, done: string) => void navigator.clipboard.writeText(text).then(() => setResult({ ok: true, text: done }), () => setResult({ ok: false, text: `Copying is blocked in this browser: ${text}` }));
  return (
    <div className="hub-grid">
      <ResultNote result={result} onClose={() => setResult(null)} />
      <Panel title="Promo codes" icon="📢" actions={!form && <button className="btn small primary" onClick={() => setForm({ id: null, t: PROMO_START })}>New code</button>}>
        <p>Give every promoter their own code. New players come with the promoter’s link or type the code when they sign up. You see how many visit, join and pay, and the commission for it. Refunded purchases do not count. You pay the promoter yourself, outside the game.</p>
        <div className="hub-row adm-toolbar" role="group" aria-label="Period">{PERIODS.map((p) => <button key={p.days} className={`btn small ${p.days === days ? 'primary' : ''}`} aria-pressed={p.days === days} onClick={() => setDays(p.days)}>{p.label}</button>)}<button className="btn small" onClick={reload}>Refresh</button></div>
        {res.status === 'ready' && codes.length > 0 && (
          <div className="hub-stats hub-mt">
            <Stat label="Visitors" value={fmtNum(sum('visits'))} />
            <Stat label="New players" value={fmtNum(sum('joined'))} sub={share(sum('joined'), sum('visits')) && `${share(sum('joined'), sum('visits'))} of the visitors`} />
            <Stat label="Paying players" value={fmtNum(sum('buyers'))} sub={`paid ${fmtUsd(sum('revenue'))}`} />
            <Stat label="Commission" value={fmtUsd(sum('commission'))} sub={sum('buyers') > 0 ? `${fmtUsd(Math.round(sum('commission') / sum('buyers')))} per paying player` : undefined} />
          </div>
        )}
      </Panel>
      {form && <PromoForm key={form.id ?? 'new'} id={form.id} start={form.t} onClose={() => setForm(null)} onSaved={(code) => { setForm(null); setResult({ ok: true, text: form.id ? `${code} is saved.` : `${code} is ready. Copy the link and send it to the promoter.` }); reload(); }} />}
      {res.status === 'loading' && <Loading />}
      {res.status === 'error' && <ErrorNote error={res.error} />}
      {res.status === 'ready' && codes.length === 0 && !form && <Empty title="No promo codes yet">Press “New code” to make the first one.</Empty>}
      {codes.length > 0 && (
        <div className="hub-table-wrap"><table className="hub-table">
          <thead><tr><th>Code</th><th className="num">Visitors</th><th className="num">Joined</th><th className="num">Paying</th><th className="num">They paid</th><th className="num">Commission</th><th /></tr></thead>
          <tbody>{codes.map((p) => (
            <tr key={p.id}>
              <td><b>{p.code}</b> {!p.active && <Chip>off</Chip>}<div className="small">{p.promoter}</div><div className="muted small">{promoTerms(p.percent, p.months)}{p.gift > 0 && `, ◆ ${fmtNum(p.gift)} for the player`}</div></td>
              <td className="num">{fmtNum(p.visits)}</td>
              <td className="num">{fmtNum(p.joined)}<div className="muted small">{share(p.joined, p.visits)}</div></td>
              <td className="num">{fmtNum(p.buyers)}<div className="muted small">{share(p.buyers, p.joined)}</div></td>
              <td className="num">{fmtUsd(p.revenue)}</td><td className="num">{fmtUsd(p.commission)}</td>
              <td><div className="hub-row adm-actions">
                <button className="btn small primary" onClick={() => copy(linkOf(p), `The link of ${p.code} is copied.`)}>Copy link</button>
                <button className="btn small" onClick={() => copy(report(p, period), 'The report is copied. Paste it into a message to the promoter.')}>Copy report</button>
                <button className="btn small" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>Details</button>
                <button className="btn small" onClick={() => setForm({ id: p.id, t: termsOf(p) })}>Change</button>
              </div></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {shown && <Details key={shown.id} promo={shown} />}
    </div>
  );
}

function PromoForm({ id, start, onClose, onSaved }: { id: string | null; start: PromoTerms; onClose: () => void; onSaved: (code: string) => void }) {
  const [t, setT] = useState(start);
  const [nums, setNums] = useState({ percent: String(start.percent), months: String(start.months || 12), gift: String(start.gift) });
  const [every, setEvery] = useState(start.months > 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const int = (s: string) => (s.trim() === '' ? NaN : Number(s));
  const terms: PromoTerms = { ...t, promoter: t.promoter.trim(), percent: int(nums.percent), months: every ? int(nums.months) : 0, gift: int(nums.gift) };
  const problem = every && terms.months === 0 ? 'Months: at least 1' : promoProblem(terms);
  const number = (key: keyof typeof nums, label: string, max: number, min = 0) => (
    <div className="field"><label htmlFor={`pr-${key}`}>{label}</label><input id={`pr-${key}`} className="input" style={{ width: 130 }} type="number" min={min} max={max} value={nums[key]} onChange={(e) => setNums({ ...nums, [key]: e.target.value })} /></div>
  );
  return (
    <Panel title={id ? `Change ${start.code}` : 'New promo code'} icon="✏️">
      <form onSubmit={async (e) => {
        e.preventDefault();
        if (problem || busy) return;
        setBusy(true);
        const r = await adminPost<{ code: string }>('/api/admin/promos', { id, ...terms });
        setBusy(false);
        if (r.ok) onSaved(r.data.code); else setError(r.error);
      }}>
        <div className="hub-row" style={{ alignItems: 'flex-end' }}>
          <div className="field"><label htmlFor="pr-code">Code</label><input id="pr-code" className="input" style={{ width: 170 }} maxLength={16} placeholder="CHARLIE" autoComplete="off" disabled={!!id} value={t.code} onChange={(e) => setT({ ...t, code: e.target.value.toUpperCase().replace(/\s/g, '') })} /></div>
          <div className="field" style={{ flex: 1, minWidth: 180 }}><label htmlFor="pr-name">Promoter</label><input id="pr-name" className="input" maxLength={60} placeholder="Charlie, Reddit" autoComplete="off" value={t.promoter} onChange={(e) => setT({ ...t, promoter: e.target.value })} /></div>
        </div>
        <div className="hub-row" style={{ alignItems: 'flex-end' }}>
          {number('percent', 'Commission in %', 100)}
          <div className="field"><label htmlFor="pr-every">Counts for</label><select id="pr-every" className="input" value={every ? 'every' : 'first'} onChange={(e) => setEvery(e.target.value === 'every')}><option value="first">The first purchase of a player</option><option value="every">Every purchase for some months</option></select></div>
          {every && number('months', 'Months after joining', 60, 1)}
          {number('gift', 'Free points for the player', 5000)}
        </div>
        <label className="hub-row" style={{ marginBottom: 12 }}><input type="checkbox" checked={t.active} onChange={(e) => setT({ ...t, active: e.target.checked })} /> New players can use this code</label>
        <p className="muted small">The commission is a share of what the player paid, before the fees of the payment service.{id && ' Changes count for purchases from now on; earlier ones stay as they are.'}</p>
        {error && <div className="notice error" role="alert">{error}</div>}
        <div className="hub-row"><button className="btn primary" disabled={!!problem || busy}>{busy ? 'Saving…' : id ? 'Save changes' : 'Create code'}</button><button type="button" className="btn" onClick={onClose}>Cancel</button>{problem && t.code && <span className="muted small" role="status">{problem}</span>}</div>
      </form>
    </Panel>
  );
}

function Details({ promo: p }: { promo: Promo }) {
  const [res] = useAdminData<Detail>(adminUrl('/api/admin/promos', { id: p.id }));
  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <ErrorNote error={res.error} />;
  const d = res.data;
  return (
    <>
      <Panel title={`${p.code}: purchases`} icon="💵">
        {d.purchases.length === 0 ? <p className="muted">No purchase with commission yet.</p> : (
          <div className="hub-table-wrap"><table className="hub-table">
            <thead><tr><th>Player</th><th>Date</th><th className="num">Paid</th><th className="num">Commission</th></tr></thead>
            <tbody>{d.purchases.map((x) => (
              <tr key={x.id}>
                <td>{x.user_id ? <Link href={`/admin/players/${x.user_id}`}>{x.name}</Link> : 'Deleted account'}</td><td className="small">{fmtWhen(x.created_at)}</td>
                <td className="num">{fmtUsd(x.amount_cents)}</td><td className="num">{x.refunded ? <Chip tone="bad">refunded</Chip> : <>{fmtUsd(x.cents)}<div className="muted small">{x.percent}%</div></>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Panel>
      <Panel title={`${p.code}: players`} icon="👥">
        {d.players.length === 0 ? <p className="muted">Nobody has joined with this code yet.</p> : (
          <div className="hub-table-wrap"><table className="hub-table">
            <thead><tr><th>Player</th><th>Joined</th><th>Country</th><th>Email</th><th className="num">Free points</th><th className="num">Spent</th></tr></thead>
            <tbody>{d.players.map((x) => <tr key={x.user_id}><td><Link href={`/admin/players/${x.user_id}`}>{x.name}</Link></td><td className="small">{fmtWhen(x.at)}</td><td><CountryTag code={x.country} /></td><td>{x.confirmed ? <Chip tone="good">confirmed</Chip> : <Chip tone="warn">not confirmed</Chip>}</td><td className="num">{x.gift ? `◆ ${fmtNum(x.gift)}` : '—'}</td><td className="num">{fmtUsd(x.spent)}</td></tr>)}</tbody>
          </table></div>
        )}
      </Panel>
      {(d.players.length === 100 || d.purchases.length === 100) && <p className="muted small">The lists show the newest 100. The totals above count everything.</p>}
    </>
  );
}
