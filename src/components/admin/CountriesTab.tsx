'use client';

import { countryName } from '@/lib/country';
import { fmtNum } from '../hub/format';
import { Empty, ErrorNote, Loading, Panel, Stat } from '../hub/ui';
import type { CountryRow } from './api';
import { CountryTag, fmtUsd, useAdminData } from './shared';

const best = (rows: CountryRow[], key: 'players' | 'active_30d' | 'revenue_cents') => rows.reduce<CountryRow | null>((a, r) => (r[key] > (a?.[key] ?? 0) ? r : a), null);

/** Where players come from: which countries join, stay and pay. */
export default function CountriesTab({ show }: { /** Open the list of players of one country. */ show: (country: string) => void }) {
  const [res, reload] = useAdminData<{ countries: CountryRow[] }>('/api/admin/countries');
  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <ErrorNote error={res.error} />;
  const all = res.data.countries;
  const known = all.filter((r) => r.country);
  const sum = all.reduce((n, r) => n + r.players, 0);
  const located = known.reduce((n, r) => n + r.players, 0);
  const max = Math.max(1, ...all.map((r) => r.players));
  const [most, active, paying] = [best(known, 'players'), best(known, 'active_30d'), best(known, 'revenue_cents')];
  return (
    <div className="hub-grid">
      <div className="hub-stats">
        <Stat label="Countries" value={fmtNum(known.length)} sub={`${fmtNum(located)} of ${fmtNum(sum)} players known`} />
        <Stat label="Most players" value={most ? countryName(most.country) : '—'} sub={most ? `${fmtNum(most.players)} ${most.players === 1 ? 'player' : 'players'}` : undefined} />
        <Stat label="Most active" value={active ? countryName(active.country) : '—'} sub={active ? `${fmtNum(active.active_30d)} in 30 days` : undefined} />
        <Stat label="Most revenue" value={paying ? countryName(paying.country) : '—'} sub={paying ? fmtUsd(paying.revenue_cents) : undefined} />
      </div>
      <Panel title="Players by country" icon="🌍" actions={<button className="btn small" onClick={reload}>Refresh</button>}>
        {all.length === 0 ? <Empty title="No players yet" /> : (
          <div className="hub-table-wrap">
            <table className="hub-table">
              <thead><tr><th>Country</th><th>Players</th><th className="num hub-hide-sm">New (30 days)</th><th className="num hub-hide-sm">Active (30 days)</th><th className="num hub-hide-sm">Buyers</th><th className="num">Revenue</th></tr></thead>
              <tbody>
                {all.map((r) => (
                  <tr key={r.country ?? 'unknown'}>
                    <td><button type="button" className="adm-link" title="Show these players" onClick={() => show(r.country ?? 'unknown')}><CountryTag code={r.country} /></button></td>
                    <td><div className="adm-share"><span><i style={{ width: `${(r.players / max) * 100}%` }} /></span><b>{fmtNum(r.players)}</b> <span className="muted small">{Math.round((r.players / sum) * 100)}%</span></div></td>
                    <td className="num hub-hide-sm">{fmtNum(r.new_30d)}</td>
                    <td className="num hub-hide-sm">{fmtNum(r.active_30d)}</td>
                    <td className="num hub-hide-sm">{fmtNum(r.buyers)}</td>
                    <td className="num">{fmtUsd(r.revenue_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small hub-mt">The country is saved the first time a player visits while signed in. Players who joined earlier appear under “Not known yet” until they come back. A VPN shows the country of the VPN.</p>
      </Panel>
    </div>
  );
}
