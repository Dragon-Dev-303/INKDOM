'use client';

import Link from 'next/link';
import { useState } from 'react';
import { countryName } from '@/lib/country';
import { fmtNum } from '../hub/format';
import { Chip, Empty, ErrorNote, Loading } from '../hub/ui';
import { adminUrl, type Paged, type PlayerRow } from './api';
import { CountryTag, ExportLink, fmtWhen, Pager, useAdminData } from './shared';

export default function PlayersTab({ country, onCountry }: { /** Only players of this country (two letters or `unknown`). */ country: string; onCountry: (c: string) => void }) {
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const [banned, setBanned] = useState(false);
  const [page, setPage] = useState(0);
  const [res] = useAdminData<Paged & { players: PlayerRow[] }>(adminUrl('/api/admin/players', { q, filter: banned ? 'banned' : null, country: country || null, page }));

  return (
    <div className="hub-grid">
      <form className="adm-toolbar hub-row" onSubmit={(e) => { e.preventDefault(); setQ(input.trim()); setPage(0); }}>
        <input className="input" type="search" placeholder="Username, email or user id" aria-label="Search players" value={input} onChange={(e) => setInput(e.target.value)} />
        <button className="btn primary" type="submit">Search</button>
        <ExportLink what="players" />
        <label className="small"><input type="checkbox" checked={banned} onChange={(e) => { setBanned(e.target.checked); setPage(0); }} /> Suspended only</label>
        {country && <button type="button" className="btn small" onClick={() => { onCountry(''); setPage(0); }}>{countryName(country === 'unknown' ? null : country)} ✕</button>}
        {q && <button type="button" className="btn small" onClick={() => { setInput(''); setQ(''); setPage(0); }}>Clear</button>}
      </form>

      {res.status === 'loading' && <Loading />}
      {res.status === 'error' && <ErrorNote error={res.error} />}
      {res.status === 'ready' && (res.data.players.length === 0 ? <Empty title="No players found">Email search needs the exact address.</Empty> : (
        <>
          <div className="hub-table-wrap">
            <table className="hub-table">
              <thead><tr><th>Player</th><th>Country</th><th className="hub-hide-sm">Email</th><th className="num">Points</th><th className="hub-hide-sm">Joined</th><th className="hub-hide-sm">Last sign-in</th><th>Status</th></tr></thead>
              <tbody>
                {res.data.players.map((p) => (
                  <tr key={p.user_id}>
                    <td>
                      <Link href={`/admin/players/${p.user_id}`}><strong>{p.username ?? '(no username)'}</strong></Link>
                      {p.display_name && p.display_name !== p.username && <div className="muted small">{p.display_name}</div>}
                    </td>
                    <td className="small"><CountryTag code={p.country} /></td>
                    <td className="hub-hide-sm small">{p.email ?? '—'}</td>
                    <td className={`num ${(p.balance ?? 0) < 0 ? 'hub-down' : ''}`}>{p.balance === null ? '—' : `◆ ${fmtNum(p.balance)}`}</td>
                    <td className="hub-hide-sm small">{fmtWhen(p.created_at)}</td>
                    <td className="hub-hide-sm small">{fmtWhen(p.last_sign_in_at)}</td>
                    <td>{p.banned_at ? <Chip tone="bad" title={p.ban_reason ?? ''}>suspended</Chip> : <Chip tone="good">active</Chip>}</td>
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
