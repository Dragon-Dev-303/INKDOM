'use client';

import Link from 'next/link';
import { useState } from 'react';
import { fmtNum } from '../hub/format';
import { Chip, type ChipTone, Empty, ErrorNote, Loading, Panel, Stat } from '../hub/ui';
import { adminPost, adminUrl, type Paged } from './api';
import { ConfirmDialog, fmtUsd, fmtWhen, Pager, ResultNote, useAdminData } from './shared';

type Status = 'joined' | 'paid' | 'owed' | 'sent' | 'cancelled';
interface Row {
  user_id: string; name: string; referrer: string; referrer_name: string; created_at: string; status: Status; percent: number | null; points: number; cents: number;
  bought_at: string | null; due_at: string | null; settled_at: string | null; note: string | null; payout: string | null; spent: number | null;
}
interface Data extends Paged { percent: number; cash: boolean; holdDays: number; now: number; sums: { members: number; buyers: number; points: number; owed: number; due: number; sent: number }; rows: Row[] }
const LABEL: Record<Status, { text: string; tone: ChipTone }> = { joined: { text: 'joined', tone: 'neutral' }, paid: { text: 'points paid', tone: 'good' }, owed: { text: 'money owed', tone: 'warn' }, sent: { text: 'money sent', tone: 'good' }, cancelled: { text: 'cancelled', tone: 'bad' } };

export default function ReferralsTab() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(0);
  const [res, reload] = useAdminData<Data>(adminUrl('/api/admin/referrals', { status, page }));
  const [ask, setAsk] = useState<{ row: Row; action: 'sent' | 'cancel' } | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <ErrorNote error={res.error} />;
  const d = res.data;
  return (
    <div className="hub-grid">
      <ResultNote result={result} onClose={() => setResult(null)} />
      <Panel title="Invite friends" icon="🎉">
        <p>{d.percent > 0 ? <>The first purchase of an invited member pays <b>{d.percent}%</b> to the person who invited them, {d.cash ? <>in <b>money</b>. You send it by PayPal, {d.holdDays} days after the purchase, and mark it here.</> : <>in <b>points</b>, automatically.</>}</> : 'Rewards are switched off (0%).'} Change it under Economy → Inviting friends.</p>
        <div className="hub-stats">
          <Stat label="Invited members" value={fmtNum(d.sums.members)} sub={`${fmtNum(d.sums.buyers)} bought something`} />
          <Stat label="Points paid" value={`◆ ${fmtNum(d.sums.points)}`} />
          <Stat label="Money owed" value={fmtUsd(d.sums.owed)} sub={`${fmtUsd(d.sums.due)} to send now`} />
          <Stat label="Money sent" value={fmtUsd(d.sums.sent)} />
        </div>
      </Panel>
      <div className="adm-toolbar hub-row">
        <select className="input" aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}><option value="">All</option>{(Object.keys(LABEL) as Status[]).map((s) => <option key={s} value={s}>{LABEL[s].text}</option>)}</select>
        <button className="btn small" onClick={reload}>Refresh</button>
      </div>
      {d.rows.length === 0 ? <Empty title="Nothing here yet" /> : (
        <>
          <div className="hub-table-wrap"><table className="hub-table">
            <thead><tr><th>New member</th><th>Invited by</th><th className="num">First purchase</th><th className="num">Reward</th><th>Status</th><th /></tr></thead>
            <tbody>{d.rows.map((r) => {
              const due = !!r.due_at && Date.parse(r.due_at) <= d.now;
              return (
                <tr key={r.user_id}>
                  <td><Link href={`/admin/players/${r.user_id}`}>{r.name}</Link><div className="muted small">{fmtWhen(r.created_at)}</div></td>
                  <td><Link href={`/admin/players/${r.referrer}`}>{r.referrer_name}</Link>{r.cents > 0 && <div className="small">{r.payout ?? <span className="hub-down">no PayPal address yet</span>}</div>}</td>
                  <td className="num">{r.spent ? fmtUsd(r.spent) : '—'}{r.bought_at && <div className="muted small">{fmtWhen(r.bought_at)}</div>}</td>
                  <td className="num">{r.cents ? fmtUsd(r.cents) : r.points ? `◆ ${fmtNum(r.points)}` : '—'}{r.percent && <div className="muted small">{r.percent}%</div>}</td>
                  <td><Chip tone={LABEL[r.status].tone}>{LABEL[r.status].text}</Chip>{r.status === 'owed' && <div className="muted small">{due ? 'send it now' : `from ${fmtWhen(r.due_at)}`}</div>}{r.note && <div className="muted small">{r.note}</div>}</td>
                  <td>{r.status === 'owed' && <div className="hub-row adm-actions"><button className="btn small primary" disabled={!due || !r.payout} title={!r.payout ? 'The player has not entered a PayPal address' : !due ? 'Wait until the refund time is over' : undefined} onClick={() => setAsk({ row: r, action: 'sent' })}>Mark as sent</button><button className="btn small adm-danger" onClick={() => setAsk({ row: r, action: 'cancel' })}>Cancel</button></div>}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
          <Pager page={d.page} total={d.total} onPage={setPage} />
        </>
      )}
      {ask && (
        <ConfirmDialog title={ask.action === 'sent' ? `Did you send ${fmtUsd(ask.row.cents)} to ${ask.row.referrer_name}?` : `Cancel the reward of ${ask.row.referrer_name}?`} danger={ask.action === 'cancel'} confirmLabel={ask.action === 'sent' ? 'Yes, it is sent' : 'Cancel the reward'}
          effect={ask.action === 'sent' ? <>Send it to <b>{ask.row.payout}</b> in PayPal first. This button only records it and tells the player.</> : 'Use this for cheating, such as a second account. The player sees your reason.'}
          note={{ label: ask.action === 'sent' ? 'PayPal transaction number' : 'Reason (sent to the player)', required: true }}
          onConfirm={async (note) => { const r = await adminPost('/api/admin/referrals', { member: ask.row.user_id, action: ask.action, note }); if (!r.ok) return r.error; setResult({ ok: true, text: ask.action === 'sent' ? 'Recorded as sent.' : 'The reward is cancelled.' }); reload(); return null; }}
          onClose={() => setAsk(null)} />
      )}
    </div>
  );
}
