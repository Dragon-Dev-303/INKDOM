'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { fmtNum } from '../hub/format';
import { Chip, Empty, ErrorNote, Loading, Panel, Stat } from '../hub/ui';
import { PAYMENT_STATUSES, paymentState, STATUS_LABEL } from '@/lib/admin/paymentState';
import { PAYMENT_PROVIDERS, PROVIDER_LABEL } from '@/lib/admin/rules';
import { adminUrl, type Paged, type PaymentRow, type PaymentSummary } from './api';
import { PaymentActions } from './PaymentActions';
import { ExportLink, fmtSince, fmtUsd, fmtWhen, KV, Pager, PaymentStatusChip, ResultNote, shortId, useAdminData } from './shared';

const REFRESH = 30_000;
type Data = Paged & { payments: PaymentRow[]; stripeApi: boolean; now: number; summary: PaymentSummary };

/** Every payment with its status in plain words. Refreshes by itself. */
export default function PaymentsTab() {
  const [status, setStatus] = useState('');
  const [provider, setProvider] = useState('');
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<PaymentRow | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [res, reload] = useAdminData<Data>(adminUrl('/api/admin/payments', { status, provider, q, page }));
  // The totals stay while another filter loads.
  const [last, setLast] = useState<Data | null>(null);
  if (res.status === 'ready' && res.data !== last) setLast(res.data);

  useEffect(() => {
    const t = window.setInterval(() => { if (!document.hidden) reload(); }, REFRESH);
    return () => window.clearInterval(t);
  }, [reload]);

  const show = (s: string) => { setStatus(s); setPage(0); };
  const sum = last?.summary;
  const tiles: [string, string, number | undefined][] = [
    ['', 'All', sum && PAYMENT_STATUSES.reduce((n, s) => n + sum.counts[s], 0)],
    ['check', 'Needs a look', sum?.check],
    ...PAYMENT_STATUSES.map((s): [string, string, number | undefined] => [s, STATUS_LABEL[s], sum?.counts[s]]),
  ];

  return (
    <div className="hub-grid">
      <ResultNote result={result} onClose={() => setResult(null)} />

      <Panel title="Payment status" icon="💳" actions={<><span className="muted small">{last ? `Updated ${new Date(last.now).toLocaleTimeString('en-GB')}` : ''}</span><button className="btn small" onClick={reload}>Refresh</button></>}>
        <div className="adm-tiles" role="group" aria-label="Show payments by status">
          {tiles.map(([key, label, n]) => (
            <button key={key} type="button" className={`adm-tile ${key || 'all'}`} aria-pressed={status === key} data-alert={key === 'check' && !!n} onClick={() => show(key)}>
              <b>{n === undefined ? '…' : fmtNum(n)}</b><span>{label}</span>
            </button>
          ))}
        </div>
        {sum?.money && (
          <div className="hub-stats">
            <Stat label="Money received" value={fmtUsd(sum.money.revenue_cents)} />
            <Stat label="Last 30 days" value={fmtUsd(sum.money.revenue_cents_30d)} />
            <Stat label="Refunded" value={fmtUsd(sum.money.refunded_cents)} />
          </div>
        )}
        {sum && (
          <div className="hub-chips" aria-label="Payment methods">
            {sum.methods.map((m) => <Chip key={m.provider} tone={!m.on ? 'neutral' : m.test ? 'warn' : 'good'} title={m.on ? undefined : 'Its keys are missing: see docs/PAYMENTS.md'}>{PROVIDER_LABEL[m.provider]}: {!m.on ? 'off' : m.test ? 'test mode, no real money' : 'on'}</Chip>)}
          </div>
        )}
      </Panel>

      <form className="adm-toolbar hub-row" onSubmit={(e) => { e.preventDefault(); setQ(input.trim()); setPage(0); }}>
        <select className="input" aria-label="Provider" value={provider} onChange={(e) => { setProvider(e.target.value); setPage(0); }}>
          <option value="">All methods</option>
          {PAYMENT_PROVIDERS.map((p) => <option key={p} value={p}>{PROVIDER_LABEL[p]}</option>)}
        </select>
        <input className="input" type="search" placeholder="Payment id, user id, email or username" aria-label="Search payments" value={input} onChange={(e) => setInput(e.target.value)} />
        <button className="btn primary" type="submit">Search</button>
        <ExportLink what="payments" />
      </form>

      {res.status === 'loading' && <Loading />}
      {res.status === 'error' && <ErrorNote error={res.error} />}
      {res.status === 'ready' && (res.data.payments.length === 0 ? <Empty title={status === 'check' && !q && !provider ? 'Nothing needs a look' : status || provider || q ? 'No payments match' : 'No payments yet'} /> : (
        <>
          <div className="hub-table-wrap">
            <table className="hub-table">
              <thead><tr><th>Status</th><th>Player</th><th className="num">Amount</th><th className="hub-hide-sm">Method</th><th className="hub-hide-sm">Created</th><th>Actions</th></tr></thead>
              <tbody>
                {res.data.payments.map((p) => {
                  const s = paymentState(p, res.data.now);
                  return (
                    <tr key={p.id} data-check={s.check}>
                      <td className="adm-pay-state"><PaymentStatusChip status={p.status} />{s.check && <Chip tone="bad">Needs a look</Chip>}<div className="muted small">{s.text}</div></td>
                      <td><Link href={`/admin/players/${p.user_id}`}>{p.username || shortId(p.user_id)}</Link></td>
                      <td className="num">{fmtUsd(p.amount_cents)}<div className="muted small">◆ {fmtNum(p.points)}{p.bonus_points ? ` + ${fmtNum(p.bonus_points)}` : ''}</div></td>
                      <td className="hub-hide-sm small">{PROVIDER_LABEL[p.provider] ?? p.provider}</td>
                      <td className="hub-hide-sm small">{fmtWhen(p.created_at)}<div className="muted">{fmtSince(Date.parse(p.created_at), res.data.now)} ago</div></td>
                      <td><div className="hub-row adm-actions"><button className="btn small" onClick={() => setOpen(p)}>Details</button><PaymentActions payment={p} stripeApi={res.data.stripeApi} onDone={(text) => { setResult({ ok: true, text }); reload(); }} /></div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager page={res.data.page} total={res.data.total} onPage={setPage} />
        </>
      ))}
      {open && last && <Details p={open} now={last.now} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Details({ p, now, onClose }: { p: PaymentRow; now: number; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  const s = paymentState(p, now);
  const id = (v: string | null) => (v ? <span className="adm-mono">{v}</span> : '—');
  return (
    <dialog ref={ref} className="adm-dialog" onClose={() => { if (!ref.current?.open) onClose(); }} aria-labelledby="pay-title">
      <h2 id="pay-title">{fmtUsd(p.amount_cents)} from {p.username || shortId(p.user_id)}</h2>
      <p><PaymentStatusChip status={p.status} /> {s.text}</p>
      <KV rows={[
        ['Points', `◆ ${fmtNum(p.points)}${p.bonus_points ? ` + ${fmtNum(p.bonus_points)} first purchase bonus` : ''}`],
        ['Method', PROVIDER_LABEL[p.provider] ?? p.provider],
        ['Created', fmtWhen(p.created_at)],
        ['Paid', fmtWhen(p.paid_at)],
        ['Last change', fmtWhen(p.updated_at)],
        ['Message from the payment service', id(p.provider_status)],
        ['Our payment id', id(p.id)],
        ['Id at the payment service', id(p.provider_payment_intent ?? p.provider_ref)],
      ]} />
      <div className="hub-row adm-dialog-actions"><Link className="btn" href={`/admin/players/${p.user_id}`}>Open player</Link><button type="button" className="btn primary" onClick={() => ref.current?.close()}>Close</button></div>
    </dialog>
  );
}
