'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { FactionCard } from '@/meta/types';
import { fmtNum } from '../hub/format';
import { Empty, ErrorNote, FactionBadge, Loading } from '../hub/ui';
import { adminPost, adminUrl, type Paged } from './api';
import { ConfirmDialog, fmtWhen, Pager, ResultNote, useAdminData } from './shared';

interface TeamRow extends FactionCard { treasury: number; created_at: string; members: { id: string; name: string; role: string }[] | null; buildings: number }

export default function TeamsTab() {
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [res, reload] = useAdminData<Paged & { teams: TeamRow[] }>(adminUrl('/api/admin/teams', { q, page }));
  const [ask, setAsk] = useState<{ team: TeamRow; action: 'rename' | 'treasury' | 'disband' } | null>(null);
  const [form, setForm] = useState({ name: '', tag: '', delta: '' });
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const open = (team: TeamRow, action: 'rename' | 'treasury' | 'disband') => { setForm({ name: team.name, tag: team.tag, delta: '' }); setAsk({ team, action }); };
  const send = async (body: Record<string, unknown>, text: string) => {
    const r = await adminPost('/api/admin/teams', { team: ask!.team.id, action: ask!.action, ...body });
    if (!r.ok) return r.error;
    setResult({ ok: true, text }); reload(); return null;
  };
  return (
    <div className="hub-grid">
      <ResultNote result={result} onClose={() => setResult(null)} />
      <form className="adm-toolbar hub-row" onSubmit={(e) => { e.preventDefault(); setQ(input.trim()); setPage(0); }}>
        <input className="input" type="search" placeholder="Name or tag" aria-label="Search teams" value={input} onChange={(e) => setInput(e.target.value)} />
        <button className="btn primary">Search</button>
      </form>
      {res.status === 'loading' && <Loading />}
      {res.status === 'error' && <ErrorNote error={res.error} />}
      {res.status === 'ready' && (res.data.teams.length === 0 ? <Empty title="No teams found" /> : (
        <>
          <div className="hub-table-wrap"><table className="hub-table">
            <thead><tr><th>Team</th><th>Members</th><th className="num">Treasury</th><th className="num">Buildings</th><th className="hub-hide-sm">Founded</th><th /></tr></thead>
            <tbody>{res.data.teams.map((t) => (
              <tr key={t.id}>
                <td><FactionBadge faction={t} full /> <span className="muted small">[{t.tag}]</span>{t.motto && <div className="muted small">{t.motto}</div>}</td>
                <td className="small">{(t.members ?? []).map((m, i) => <span key={m.id}>{i > 0 && ', '}<Link href={`/admin/players/${m.id}`} title={m.role}>{m.name}</Link></span>)}</td>
                <td className="num">◆ {fmtNum(t.treasury)}</td><td className="num">{t.buildings}</td><td className="hub-hide-sm small">{fmtWhen(t.created_at)}</td>
                <td><div className="hub-row adm-actions"><button className="btn small" onClick={() => open(t, 'rename')}>Rename</button><button className="btn small" onClick={() => open(t, 'treasury')}>Treasury</button><button className="btn small adm-danger" onClick={() => open(t, 'disband')}>Close</button></div></td>
              </tr>
            ))}</tbody>
          </table></div>
          <Pager page={res.data.page} total={res.data.total} onPage={setPage} />
        </>
      ))}
      {ask?.action === 'rename' && (
        <ConfirmDialog title={`Rename ${ask.team.name}`} confirmLabel="Save" effect="For offensive names. The members are not told." onConfirm={() => send({ name: form.name, tag: form.tag }, 'The team has its new name.')} onClose={() => setAsk(null)}>
          <div className="field"><label htmlFor="t-name">Name</label><input id="t-name" className="input" maxLength={24} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="field"><label htmlFor="t-tag">Tag</label><input id="t-tag" className="input" maxLength={4} value={form.tag} onChange={(e) => setForm({ ...form, tag: e.target.value.toUpperCase() })} /></div>
        </ConfirmDialog>
      )}
      {ask?.action === 'treasury' && (
        <ConfirmDialog title={`Treasury of ${ask.team.name}`} confirmLabel="Apply" effect={`There are ◆ ${fmtNum(ask.team.treasury)} in it. The members see the change with your reason.`} note={{ label: 'Reason', required: true }}
          onConfirm={(note) => (Number.isInteger(Number(form.delta)) && Number(form.delta) !== 0 ? send({ delta: Number(form.delta), note }, 'The treasury was changed.') : Promise.resolve('Enter a whole number that is not 0.'))} onClose={() => setAsk(null)}>
          <div className="field"><label htmlFor="t-delta">Points (+ add, − remove)</label><input id="t-delta" className="input" value={form.delta} onChange={(e) => setForm({ ...form, delta: e.target.value.trim() })} /></div>
        </ConfirmDialog>
      )}
      {ask?.action === 'disband' && (
        <ConfirmDialog danger title={`Close ${ask.team.name}?`} confirmLabel="Close the team" effect={`Its ${ask.team.buildings} buildings become free and the treasury (◆ ${fmtNum(ask.team.treasury)}) is lost. This cannot be undone.`} note={{ label: 'Reason (sent to the members)', required: true }}
          onConfirm={(note) => send({ note }, 'The team is closed.')} onClose={() => setAsk(null)} />
      )}
    </div>
  );
}
