'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Chip, Empty, ErrorNote, Loading } from '../hub/ui';
import { adminPost, adminUrl, type Paged } from './api';
import { ConfirmDialog, fmtWhen, Pager, ResultNote, useAdminData } from './shared';

interface Report {
  id: number; created_at: string; reporter: string | null; reporter_name: string | null; target_user: string | null; target_name: string;
  reason: string; details: string; status: 'open' | 'resolved' | 'dismissed'; resolution: string | null; handled_by: string | null; handled_at: string | null; others: number;
}
const TONE = { open: 'warn', resolved: 'good', dismissed: 'neutral' } as const;

export default function ReportsTab() {
  const [status, setStatus] = useState('open');
  const [page, setPage] = useState(0);
  const [res, reload] = useAdminData<Paged & { open: number; reports: Report[] }>(adminUrl('/api/admin/reports', { status, page }));
  const [ask, setAsk] = useState<{ report: Report; status: Report['status'] } | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <div className="hub-grid">
      <ResultNote result={result} onClose={() => setResult(null)} />
      <div className="adm-toolbar hub-row">
        <select className="input" aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}>
          <option value="open">Open</option><option value="resolved">Resolved</option><option value="dismissed">Dismissed</option><option value="">All</option>
        </select>
        <button className="btn small" onClick={reload}>Refresh</button>
      </div>
      {res.status === 'loading' && <Loading />}
      {res.status === 'error' && <ErrorNote error={res.error} />}
      {res.status === 'ready' && (res.data.reports.length === 0 ? <Empty title={status === 'open' ? 'No open reports' : 'No reports'} /> : (
        <>
          {res.data.reports.map((r) => (
            <div key={r.id} className="hub-card">
              <span className="hub-card-title">
                <span>{r.target_user ? <Link href={`/admin/players/${r.target_user}`}>{r.target_name}</Link> : <>{r.target_name} <span className="muted small">(no such account)</span></>} · {r.reason}</span>
                <Chip tone={TONE[r.status]}>{r.status}</Chip>
              </span>
              {r.details && <p style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{r.details}</p>}
              <span className="muted small">
                #{r.id} · {fmtWhen(r.created_at)} · from {r.reporter ? <Link href={`/admin/players/${r.reporter}`}>{r.reporter_name}</Link> : 'a deleted account'}
                {r.others > 0 && ` · ${r.others} more about this player`}
                {r.handled_by && <> · {r.status} by {r.handled_by} {fmtWhen(r.handled_at)}{r.resolution && `: ${r.resolution}`}</>}
              </span>
              <div className="hub-row">
                {r.status === 'open' ? (
                  <><button className="btn small primary" onClick={() => setAsk({ report: r, status: 'resolved' })}>Resolve</button><button className="btn small" onClick={() => setAsk({ report: r, status: 'dismissed' })}>Dismiss</button></>
                ) : <button className="btn small" onClick={() => setAsk({ report: r, status: 'open' })}>Open again</button>}
              </div>
            </div>
          ))}
          <Pager page={res.data.page} total={res.data.total} onPage={setPage} />
        </>
      ))}
      {ask && (
        <ConfirmDialog title={ask.status === 'open' ? 'Open this report again?' : ask.status === 'resolved' ? 'Resolve this report?' : 'Dismiss this report?'} confirmLabel="Save"
          effect={ask.status === 'resolved' ? 'Use this once you have dealt with it. To kick or suspend the player, open their page first.' : ask.status === 'dismissed' ? 'Use this when nothing needs to be done.' : 'It goes back to the open reports.'}
          note={ask.status === 'open' ? undefined : { label: 'What was done', required: false, placeholder: 'Suspended for harassment' }}
          onConfirm={async (note) => { const r = await adminPost('/api/admin/reports', { id: ask.report.id, status: ask.status, note }); if (!r.ok) return r.error; setResult({ ok: true, text: `Report #${ask.report.id} is ${ask.status}.` }); reload(); return null; }}
          onClose={() => setAsk(null)} />
      )}
    </div>
  );
}
