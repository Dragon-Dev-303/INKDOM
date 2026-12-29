'use client';

import { useState } from 'react';
import type { WorldData } from '@/meta/types';
import { viewWorld, type BuildingView } from '@/meta/view';
import { BUILDINGS_PER_CITY } from '@/meta/world';
import { AttackChip, ControlChip } from '../hub/WorldScreen';
import { Chip, ErrorNote, FactionBadge, Loading, Panel } from '../hub/ui';
import { adminPost } from './api';
import { ConfirmDialog, ResultNote, useAdminData } from './shared';

export default function WorldTab() {
  const [res, reload] = useAdminData<WorldData>('/api/admin/world');
  const [city, setCity] = useState('quillport');
  const [edit, setEdit] = useState<BuildingView | null>(null);
  const [f, setF] = useState({ owner: '', defence: '1', repair: '100', garrison: '1', shieldHours: '0' });
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <ErrorNote error={res.error} />;
  const d = res.data;
  const cities = viewWorld(d, 'prime');
  const c = cities.find((x) => x.def.id === city)!;
  const field = (key: 'defence' | 'repair' | 'garrison' | 'shieldHours', label: string, min: number, max: number) => (
    <div className="field"><label htmlFor={`b-${key}`}>{label} ({min} to {max})</label><input id={`b-${key}`} className="input" type="number" min={min} max={max} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} /></div>
  );
  return (
    <div className="hub-grid">
      <ResultNote result={result} onClose={() => setResult(null)} />
      <div className="adm-toolbar hub-row">
        <select className="input" aria-label="City" value={city} onChange={(e) => setCity(e.target.value)}>{cities.map((x) => <option key={x.def.id} value={x.def.id}>{x.def.name} ({BUILDINGS_PER_CITY - (x.control.counts[''] ?? 0)}/{BUILDINGS_PER_CITY})</option>)}</select>
        <ControlChip control={c.control} />
        <button className="btn small" onClick={reload}>Refresh</button>
        <span className="muted small">{d.sieges.length} sieges running in the world</span>
      </div>
      <Panel title={c.def.name} icon="🏙">
        <div className="hub-table-wrap"><table className="hub-table">
          <thead><tr><th>Building</th><th>Owner</th><th className="num">Defence</th><th className="num">Condition</th><th className="num">Garrison</th><th>State</th><th /></tr></thead>
          <tbody>{c.buildings.map((b) => (
            <tr key={b.def.id}>
              <td>{b.def.name}</td><td>{b.owner ? <FactionBadge faction={b.owner} full /> : <span className="muted">free</span>}</td>
              <td className="num">{b.state.defence}</td><td className="num">{b.state.repair}%</td><td className="num">{b.state.garrison}</td>
              <td>{b.siege ? <Chip tone="bad">siege</Chip> : <AttackChip attack={b.attack} now={d.now} />}</td>
              <td><button className="btn small" onClick={() => { setF({ owner: b.state.owner ?? '', defence: String(b.state.defence), repair: String(b.state.repair), garrison: String(b.state.garrison), shieldHours: '0' }); setEdit(b); }}>Change</button></td>
            </tr>
          ))}</tbody>
        </table></div>
      </Panel>
      {edit && (
        <ConfirmDialog title={edit.def.name} confirmLabel="Save" danger={(edit.state.owner ?? '') !== f.owner} effect={edit.siege ? 'A siege is running here. Saving calls it off.' : 'Takes effect right away.'}
          onConfirm={async () => {
            const r = await adminPost('/api/admin/world', { building: edit.def.id, owner: f.owner || null, defence: Number(f.defence), repair: Number(f.repair), garrison: Number(f.garrison), shieldHours: Number(f.shieldHours) });
            if (!r.ok) return r.error;
            setResult({ ok: true, text: `${edit.def.name} is changed.` }); reload(); return null;
          }} onClose={() => setEdit(null)}>
          <div className="field"><label htmlFor="b-owner">Owner</label><select id="b-owner" className="input" value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })}><option value="">Nobody (free)</option>{d.factions.map((x) => <option key={x.id} value={x.id}>[{x.tag}] {x.name}</option>)}</select></div>
          {field('defence', 'Defence level', 1, 10)}{field('repair', 'Condition in %', 0, 100)}{field('garrison', 'Garrison bots', 0, 3)}{field('shieldHours', 'Protected for hours, from now', 0, 720)}
        </ConfirmDialog>
      )}
    </div>
  );
}
