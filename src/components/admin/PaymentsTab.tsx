'use client';

import Link from 'next/link';
import { useState } from 'react';
import { fmtNum } from '../hub/format';
import { Empty, ErrorNote, Loading } from '../hub/ui';
import { PAYMENT_PROVIDERS, PROVIDER_LABEL } from '@/lib/admin/rules';
import { adminUrl, type Paged, type PaymentRow } from './api';
import { PaymentActions } from './PaymentActions';
import { ExportLink, fmtUsd, fmtWhen, Pager, PaymentStatusChip, ResultNote, shortId, useAdminData } from './shared';

export default function PaymentsTab() {
  const [status, setStatus] = useState('');
  const [provider, setProvider] = useState('');
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [res, reload] = useAdminData<Paged & { payments: PaymentRow[]; stripeApi: boolean }>(adminUrl('/api/admin/payments', { status, provider, q, page }));

  return (
    <div className="hub-grid">
      <ResultNote result={result} onClose={() => setResult(null)} />
      <form className="adm-toolbar hub-row" onSubmit={(e) => { e.preventDefault(); setQ(input.trim()); setPage(0); }}>
        <select className="input" aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}>
          <option value="">All statuses</option>
          {['pending', 'paid', 'failed', 'expired', 'refunded'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="input" aria-label="Provider" value={provider} onChange={(e) => { setProvider(e.target.value); setPage(0); }}>
          <option value="">All providers</option>
          {PAYMENT_PROVIDERS.map((p) => <option key={p} value={p}>{PROVIDER_LABEL[p]}</option>)}
        </select>
        <input className="input" type="search" placeholder="Payment id, user id, email or username" aria-label="Search payments" value={input} onChange={(e) => setInput(e.target.value)} />
        <button className="btn primary" type="submit">Search</button>
        <ExportLink what="payments" />
      </form>

      {res.status === 'loading' && <Loading />}
      {res.status === 'error' && <ErrorNote error={res.error} />}
      {res.status === 'ready' && (res.data.payments.length === 0 ? <Empty title="No payments match" /> : (
        <>
          <div className="hub-table-wrap">
            <table className="hub-table">
              <thead><tr><th>Created</th><th>Player</th><th className="num">Amount</th><th className="num hub-hide-sm">Points</th><th className="hub-hide-sm">Provider</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {res.data.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="small">{fmtWhen(p.created_at)}<div className="muted adm-mono" title={p.id}>{shortId(p.id)}</div></td>
                    <td><Link href={`/admin/players/${p.user_id}`}>{p.username || shortId(p.user_id)}</Link></td>
                    <td className="num">{fmtUsd(p.amount_cents)}</td>
                    <td className="num hub-hide-sm">◆ {fmtNum(p.points)}</td>
                    <td className="hub-hide-sm small">{p.provider}<div className="muted adm-mono" title={p.provider_ref ?? ''}>{p.provider_status ?? ''}</div></td>
                    <td><PaymentStatusChip status={p.status} /></td>
                    <td><PaymentActions payment={p} stripeApi={res.data.stripeApi} onDone={(text) => { setResult({ ok: true, text }); reload(); }} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={res.data.page} total={res.data.total} onPage={setPage} />
        </>
      ))}
    </div>
  );
}
