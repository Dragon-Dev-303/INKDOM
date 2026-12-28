'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type CSSProperties } from 'react';
import { services } from '@/services';
import { GLOBAL_WORLD, GOVERNANCE_THRESHOLD, type CityControl } from '@/meta/world';
import type { FactionCard, WorldData } from '@/meta/types';
import { emptyWorld, sideIn, viewWorld, type CityView } from '@/meta/view';
import { ConfirmDialog } from './ConfirmDialog';
import { fmtRelative } from './format';
import { useAction, useService, type Loadable } from './hooks';
import { Chip, ErrorNote, FactionBadge, HubPage, Loading, Panel, ResultLine } from './ui';

/**
 * A world for the map pages. Without a database (or before its migration) the map is still shown,
 * with nobody in it, and `note` says what is missing.
 */
export function useWorld(id: string): { res: Loadable<WorldData>; note: string | null; reload: () => void } {
  const [res, reload] = useService(`world:${id}`, () => services.world(id));
  if (res.status === 'error' && (res.code === 'no_database' || res.code === 'not_installed')) {
    // The clock only matters for attack times, and nobody owns anything here.
    return { res: { status: 'ready', data: emptyWorld(0) }, note: res.error, reload };
  }
  return { res, note: null, reload };
}

export function ControlChip({ control }: { control: CityControl }) {
  if (control.level === 'full') return <Chip tone="good" title="All ten buildings held by one team">★ Full control 10/10</Chip>;
  if (control.level === 'governed') return <Chip tone="info" title={`At least ${GOVERNANCE_THRESHOLD} of 10 buildings`}>◆ Governed {control.counts[control.controllerId ?? ''] ?? 0}/10</Chip>;
  if (control.level === 'free') return <Chip title="Nobody holds a building here yet">◌ Free</Chip>;
  return <Chip tone="warn" title="No team holds six or more buildings">⚑ Contested</Chip>;
}

/** Stacked bar of building ownership with the 6/10 and 10/10 thresholds marked. */
export function ControlBar({ control, factions }: { control: CityControl; factions: readonly FactionCard[] }) {
  const of = (id: string) => factions.find((f) => f.id === id);
  const entries = Object.entries(control.counts).sort((a, b) => (a[0] === '' ? 1 : b[0] === '' ? -1 : b[1] - a[1]));
  const label = entries.map(([id, n]) => `${id ? of(id)?.name ?? 'a closed team' : 'Free'} ${n}`).join(', ');
  return (
    <div>
      <div className="hub-control-bar" role="img" aria-label={`Who holds the buildings: ${label}`}>
        {entries.map(([id, n]) => <span key={id || 'none'} style={{ width: `${n * 10}%`, background: id ? of(id)?.color ?? '#64748b' : '#334155' }} />)}
      </div>
      <div className="hub-control-marks" aria-hidden="true">
        <span style={{ left: '60%' }}>6 govern</span>
        <span style={{ left: 'calc(100% - 22px)' }}>10 full</span>
      </div>
    </div>
  );
}

function CityNode({ city, onOpen }: { city: CityView; onOpen: (id: string) => void }) {
  const { def, control, controller: f } = city;
  const color = f?.color ?? '#64748b';
  const r = def.isCapital ? 20 : 15;
  const fights = city.buildings.filter((b) => b.siege).length;
  const what = f ? `${control.level === 'full' ? 'fully held' : 'governed'} by ${f.name}` : control.level === 'free' ? 'free' : 'contested';
  return (
    <g className="city" role="link" tabIndex={0} aria-label={`${def.name}${def.isCapital ? ', capital' : ''}: ${what}${fights ? `, ${fights} siege${fights === 1 ? '' : 's'} running` : ''}`}
      onClick={() => onOpen(def.id)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(def.id); } }}>
      {control.level === 'full' && <circle cx={def.pos.x} cy={def.pos.y} r={r + 9} fill="none" stroke={color} strokeWidth={2} opacity={0.8} />}
      {control.level === 'contested' && <circle cx={def.pos.x} cy={def.pos.y} r={r + 7} fill="none" stroke="#f59e0b" strokeWidth={2} strokeDasharray="4 4" />}
      <circle className="city-node" cx={def.pos.x} cy={def.pos.y} r={r} fill={color} stroke="#0e1320" strokeWidth={3} />
      <text x={def.pos.x} y={def.pos.y + 5} textAnchor="middle" fontSize={def.isCapital ? 16 : 13} fill="#0e1320" fontWeight={900}>
        {control.level === 'full' ? '★' : f?.emblem ?? (control.level === 'free' ? '◌' : '?')}
      </text>
      {fights > 0 && <text x={def.pos.x + r + 4} y={def.pos.y - r + 4} fontSize={18}>⚔️</text>}
      <text className="city-name" x={def.pos.x} y={def.pos.y + r + 18} textAnchor="middle">{def.name}</text>
      <text className="city-sub" x={def.pos.x} y={def.pos.y + r + 32} textAnchor="middle">{f ? `[${f.tag}] ${control.counts[f.id]}/10` : control.level}</text>
    </g>
  );
}

export default function WorldScreen() {
  const router = useRouter();
  const [worldId, setWorldId] = useState(GLOBAL_WORLD);
  const { res, note, reload } = useWorld(worldId);
  const act = useAction();
  const [dialog, setDialog] = useState<'create' | 'leave' | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  if (res.status !== 'ready') return <HubPage featureId="world">{res.status === 'loading' ? <Loading /> : <ErrorNote {...res} from="/world" />}</HubPage>;
  const d = res.data;
  const regions = viewWorld(d, worldId);
  const mine = d.worlds.find((w) => w.id === worldId);
  const siegeIn = (id: string) => regions.flatMap((r) => r.cities).flatMap((c) => c.buildings).find((b) => b.def.id === id);

  return (
    <HubPage
      featureId="world"
      actions={d.worlds.length > 0 && (
        <div className="segmented" role="group" aria-label="World">
          {[{ id: GLOBAL_WORLD, name: 'Inkdom Prime' }, ...d.worlds].map((w) => (
            <button key={w.id} className={`btn small${w.id === worldId ? ' active' : ''}`} aria-pressed={w.id === worldId} onClick={() => setWorldId(w.id)}>
              {w.id === GLOBAL_WORLD ? '🌍' : '🔒'} {w.name}
            </button>
          ))}
        </div>
      )}
    >
      <div className="hub-stack">
        <ResultLine result={act.result} onClose={act.clear} />
        {note && <div className="notice" role="note">{note} The map shows every building as free until then.</div>}
        {d.online && !d.me && <div className="notice info">Capture buildings together: <Link href="/team">join or create a team</Link>, then pick a building on the map.</div>}

        {d.sieges.length > 0 && (
          <Panel title="Sieges right now" icon="⚔️">
            <ul className="hub-notes">
              {d.sieges.map((s) => {
                const b = siegeIn(s.building_id);
                const side = sideIn(d, s);
                return (
                  <li key={s.id} className="hub-note-item hub-row spread">
                    <span><FactionBadge faction={d.factions.find((f) => f.id === s.attacker)} /> attack <Link href={`/world/building/${s.building_id}`}>{b?.def.name}</Link> {b?.owner && <>of <FactionBadge faction={b.owner} /></>} · {s.status === 'playing' ? 'fighting' : 'getting ready'}</span>
                    {side && <Link className="btn small primary" href={`/online?siege=${s.id}`}>{side === 'attacker' ? 'Join the attack' : 'Defend'}</Link>}
                  </li>
                );
              })}
            </ul>
          </Panel>
        )}

        <Panel title={mine?.name ?? 'Inkdom Prime'} icon={mine ? '🔒' : '🌍'} actions={<Chip tone="info">{d.buildings.filter((b) => b.owner).length} of {regions.flatMap((r) => r.cities).length * 10} buildings held</Chip>}>
          <p className="muted small">
            {mine ? <>Only members see this world. Invite friends with the code <b>{mine.code}</b> ({mine.members} {mine.members === 1 ? 'member' : 'members'}). Attacks are always possible, and buildings here earn no points.</>
              : 'The world everybody shares: all teams compete for the same cities.'}
          </p>
          <svg className="hub-map" viewBox="0 0 1000 620" role="group" aria-label="Map of the world">
            {regions.map(({ region: r, cities }) => (
              <g key={r.id}>
                <rect className="region-box" x={r.box.x} y={r.box.y} width={r.box.w} height={r.box.h} rx={18} />
                <text className="region-label" x={r.box.x + 18} y={r.box.y + 30}>{r.name}</text>
                {cities.slice(1).map((c, i) => <line key={c.def.id} className="route" x1={cities[i].def.pos.x} y1={cities[i].def.pos.y} x2={c.def.pos.x} y2={c.def.pos.y} />)}
              </g>
            ))}
            {regions.flatMap((r) => r.cities).map((c) => <CityNode key={c.def.id} city={c} onOpen={(id) => router.push(`/world/city/${encodeURIComponent(id)}`)} />)}
          </svg>
          <div className="hub-legend">
            <span><span aria-hidden="true">★</span> Full control (10/10)</span>
            <span><span aria-hidden="true">✒</span> Team emblem: governed (6 or more)</span>
            <span><span aria-hidden="true" style={{ color: 'var(--warn)' }}>?</span> Contested</span>
            <span><span aria-hidden="true">◌</span> Free</span>
            <span>Large = regional capital</span>
          </div>
        </Panel>

        {regions.map(({ region, cities }) => (
          <section key={region.id} aria-labelledby={`region-${region.id}`}>
            <div className="hub-section-title"><h2 id={`region-${region.id}`}>{region.name}</h2><span className="muted small">{cities.length} cities · {cities.length * 10} buildings</span></div>
            <div className="hub-auto-grid">
              {cities.map((c) => (
                <Link key={c.def.id} href={`/world/city/${encodeURIComponent(c.def.id)}`} className="hub-card hub-building" style={{ '--fc': c.controller?.color ?? '#475569' } as CSSProperties}>
                  <span className="hub-card-title"><span>{c.def.isCapital ? '🏛 ' : '🏙 '}{c.def.name}</span></span>
                  {c.controller && <FactionBadge faction={c.controller} full />}
                  <ControlChip control={c.control} />
                  <ControlBar control={c.control} factions={d.factions} />
                </Link>
              ))}
            </div>
          </section>
        ))}

        {d.online && (
          <Panel title="Private worlds" icon="🔒">
            <p className="muted small">A small world of its own for you and your friends: two cities, no attack times, no points.</p>
            <div className="hub-row">
              <button className="btn" onClick={() => setDialog('create')}>Create one (◆ {d.economy.worldCost})</button>
              <form className="hub-row" onSubmit={(e) => { e.preventDefault(); void act.run(() => services.joinWorld(code), 'You are in. Pick the world at the top.').then((ok) => { if (ok) { setCode(''); reload(); } }); }}>
                <input className="hub-input" style={{ width: 150 }} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={12} aria-label="World code" placeholder="World code" required />
                <button className="btn" disabled={act.busy}>Join</button>
              </form>
              {mine && <button className="btn" onClick={() => setDialog('leave')}>{mine.mine ? 'Close this world' : 'Leave this world'}</button>}
            </div>
          </Panel>
        )}
      </div>

      {dialog === 'create' && (
        <ConfirmDialog title="Create a private world" confirmLabel={`Create for ◆ ${d.economy.worldCost}`} effect="You get a code to share. Your points pay for it once."
          onConfirm={async () => {
            if (name.trim().length < 3) return 'Give it a name with at least 3 letters.';
            const r = await services.createWorld(name.trim()).catch((e: Error) => e);
            if (r instanceof Error) return r.message;
            // Another world loads now, which takes this dialog off the page before it can close itself.
            setDialog(null); setName(''); setWorldId(r.id); return null;
          }} onClose={() => setDialog(null)}>
          <div className="field"><label htmlFor="world-name">Name</label><input id="world-name" className="input" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} autoFocus /></div>
        </ConfirmDialog>
      )}
      {dialog === 'leave' && mine && (
        <ConfirmDialog danger title={mine.mine ? `Close “${mine.name}”?` : `Leave “${mine.name}”?`} confirmLabel={mine.mine ? 'Close for everybody' : 'Leave'}
          effect={mine.mine ? 'The world and everything held in it is gone for all members. The points are not paid back.' : 'You can come back with the code.'}
          onConfirm={async () => { const r = await services.leaveWorld(mine.id).catch((e: Error) => e); if (r instanceof Error) return r.message; setDialog(null); setWorldId(GLOBAL_WORLD); reload(); return null; }}
          onClose={() => setDialog(null)} />
      )}
      <p className="muted small hub-mt">Last looked {d.now ? fmtRelative(new Date(d.now).toISOString(), d.now) : 'never'}. <button className="link small" onClick={reload}>Refresh</button></p>
    </HubPage>
  );
}
