'use client';

import Link from 'next/link';
import { useState, type CSSProperties } from 'react';
import { services } from '@/services';
import { cityMap, neighbours } from '@/meta/cityMap';
import { BUILDING_ARCHETYPES, BUILDINGS_PER_CITY, FULL_CONTROL_THRESHOLD, GLOBAL_WORLD, GOVERNANCE_THRESHOLD, type CityControl } from '@/meta/world';
import type { FactionCard, WorldData } from '@/meta/types';
import { emptyWorld, sideIn, viewWorld, type AttackState, type CityView } from '@/meta/view';
import { BuildingArt } from '@/components/fx/BuildingArt';
import { GameIcon } from '@/components/fx/GameIcon';
import { CityMap } from './CityMap';
import { ConfirmDialog } from './ConfirmDialog';
import { fmtRelative } from './format';
import { useAction, useService, type Loadable } from './hooks';
import { Chip, ErrorNote, FactionBadge, HubPage, Loading, Meter, Panel, ResultLine } from './ui';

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

export function AttackChip({ attack, now }: { attack: AttackState; now: number }) {
  const at = (t: number) => fmtRelative(new Date(t).toISOString(), now);
  if (attack.kind === 'free') return <Chip tone="good">◌ Free: attack any time</Chip>;
  if (attack.kind === 'open') return <Chip tone="bad">⚠ Open to attack{attack.until ? ` · closes ${at(attack.until)}` : ''}</Chip>;
  if (attack.kind === 'shielded') return <Chip tone="info">🛡 Protected · ends {at(attack.until)}</Chip>;
  return <Chip>🕒 Attack time {at(attack.opens)}</Chip>;
}

export function ControlChip({ control }: { control: CityControl }) {
  const all = FULL_CONTROL_THRESHOLD;
  if (control.level === 'full') return <Chip tone="good" title={`All ${all} buildings held by one team`}>★ Full control {all}/{all}</Chip>;
  if (control.level === 'governed') return <Chip tone="info" title={`At least ${GOVERNANCE_THRESHOLD} of ${all} buildings`}>◆ Governed {control.counts[control.controllerId ?? ''] ?? 0}/{all}</Chip>;
  if (control.level === 'free') return <Chip title="Nobody holds a building here yet">◌ Free</Chip>;
  return <Chip tone="warn" title={`No team holds ${GOVERNANCE_THRESHOLD} or more buildings`}>⚑ Contested</Chip>;
}

/** Stacked bar of building ownership with the marks for governing and for full control. */
export function ControlBar({ control, factions }: { control: CityControl; factions: readonly FactionCard[] }) {
  const of = (id: string) => factions.find((f) => f.id === id);
  const share = (n: number) => `${(n / FULL_CONTROL_THRESHOLD) * 100}%`;
  const entries = Object.entries(control.counts).sort((a, b) => (a[0] === '' ? 1 : b[0] === '' ? -1 : b[1] - a[1]));
  const label = entries.map(([id, n]) => `${id ? of(id)?.name ?? 'a closed team' : 'Free'} ${n}`).join(', ');
  return (
    <div>
      <div className="hub-control-bar" role="img" aria-label={`Who holds the buildings: ${label}`}>
        {entries.map(([id, n]) => <span key={id || 'none'} style={{ width: share(n), background: id ? of(id)?.color ?? '#64748b' : '#334155' }} />)}
      </div>
      <div className="hub-control-marks" aria-hidden="true">
        <span style={{ left: share(GOVERNANCE_THRESHOLD) }}>{GOVERNANCE_THRESHOLD} govern</span>
        <span style={{ left: 'calc(100% - 22px)' }}>{FULL_CONTROL_THRESHOLD} full</span>
      </div>
    </div>
  );
}

/** What the player sees after picking a building on the map. */
function SiteCard({ city, id, d, onSelect }: { city: CityView; id: string; d: WorldData; onSelect: (id: string | null) => void }) {
  const i = city.buildings.findIndex((x) => x.def.id === id);
  const b = city.buildings[i];
  const arch = BUILDING_ARCHETYPES[b.def.archetype];
  const side = b.siege ? sideIn(d, b.siege) : null;
  return (
    <section className="map-card" aria-label={b.def.name} style={{ '--fc': b.owner?.color ?? '#475569' } as CSSProperties}>
      <button type="button" className="map-card-close" aria-label="Close" onClick={() => onSelect(null)}><GameIcon name="close" size={22} /></button>
      <div className="map-card-art"><BuildingArt kind={b.def.archetype} floors={b.def.floors} color={b.owner?.color ?? null} emblem={b.owner?.emblem} fight={!!b.siege} /></div>
      <h2>{b.def.name}</h2>
      <p className="muted small map-card-about">{b.def.floors} floors · {arch.trait}</p>
      <div className="hub-row">{b.owner ? <FactionBadge faction={b.owner} full /> : <Chip tone="good">◌ Free</Chip>}{b.owner && <AttackChip attack={b.attack} now={d.now} />}</div>
      <div className="meter"><Meter label="Defence" value={b.rating} tone={b.rating > 60 ? 'good' : 'accent'} /></div>
      <div className="map-card-go">
        <Link className="btn primary" href={`/world/building/${encodeURIComponent(id)}`}>{b.siege ? 'See the siege' : b.owner && b.owner.id === d.me?.faction ? 'Look after it' : 'Go to the building'}</Link>
        {side && <Link className="btn" href={`/online?siege=${b.siege!.id}`}>{side === 'attacker' ? 'Join the attack' : 'Defend'}</Link>}
      </div>
      <div className="map-card-roads"><strong>Roads to</strong>{neighbours(cityMap(city.def.id), i).map((k) => { const x = city.buildings[k]; return <button key={k} type="button" style={{ '--fc': x.owner?.color ?? '#475569' } as CSSProperties} onClick={() => onSelect(x.def.id)}>{x.def.street}</button>; })}</div>
    </section>
  );
}

/** The city at a glance, while no building is picked. */
function CityCard({ city, d }: { city: CityView; d: WorldData }) {
  const teams = Object.entries(city.control.counts).filter(([id]) => id).sort((a, b) => b[1] - a[1]).slice(0, 4);
  return (
    <section className="map-card city" aria-label={`About ${city.def.name}`}>
      <h2>{city.def.name}</h2>
      <div className="hub-row">{city.controller ? <FactionBadge faction={city.controller} full /> : null}<ControlChip control={city.control} /></div>
      <ControlBar control={city.control} factions={d.factions} />
      {teams.length > 0 && <ol className="map-card-teams">{teams.map(([id, n]) => <li key={id}><FactionBadge faction={d.factions.find((f) => f.id === id)} full /><b>{n}</b></li>)}</ol>}
      <p className="muted small">Pick a building to see who holds it and where its roads lead. {GOVERNANCE_THRESHOLD} buildings govern the city, all {BUILDINGS_PER_CITY} give full control.</p>
      <div className="map-card-go"><Link className="btn" href={`/world/city/${encodeURIComponent(city.def.id)}`}>Income, wonders and all buildings</Link></div>
    </section>
  );
}

export default function WorldScreen() {
  const [worldId, setWorldId] = useState(GLOBAL_WORLD);
  const [cityId, setCityId] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const { res, note, reload } = useWorld(worldId);
  const act = useAction();
  const [dialog, setDialog] = useState<'create' | 'leave' | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  if (res.status !== 'ready') return <HubPage featureId="world">{res.status === 'loading' ? <Loading /> : <ErrorNote {...res} from="/world" />}</HubPage>;
  const d = res.data;
  const cities = viewWorld(d, worldId);
  const city = cities.find((c) => c.def.id === cityId) ?? cities[0];
  const mine = d.worlds.find((w) => w.id === worldId);
  const siegeIn = (id: string) => cities.flatMap((c) => c.buildings).find((b) => b.def.id === id);
  const site = city.buildings.some((b) => b.def.id === picked) ? picked : null;

  return (
    <HubPage
      featureId="world"
      actions={d.worlds.length > 0 && (
        <div className="segmented" role="group" aria-label="World">
          {[{ id: GLOBAL_WORLD, name: 'Stikaboom Prime' }, ...d.worlds].map((w) => (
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

        {mine && <p className="muted small">Only members see this world. Invite friends with the code <b>{mine.code}</b> ({mine.members} {mine.members === 1 ? 'member' : 'members'}). Attacks are always possible, and buildings here earn no points.</p>}
        <div className="map-tabs" role="group" aria-label="City">
          {cities.map((c) => <button key={c.def.id} type="button" className={c === city ? 'on' : ''} aria-pressed={c === city} onClick={() => { setCityId(c.def.id); setPicked(null); }}><GameIcon name="city" size={24} />{c.def.name}<small>{c.buildings.filter((b) => b.owner).length}/{BUILDINGS_PER_CITY} held</small></button>)}
          {!mine && <span><GameIcon name="lock" size={20} />More cities later</span>}
        </div>
        <div className="map-layout">
          <CityMap key={city.def.id} city={city} selected={site} onSelect={setPicked} />
          {site ? <SiteCard city={city} id={site} d={d} onSelect={setPicked} /> : <CityCard city={city} d={d} />}
        </div>
        <div className="hub-legend">
          <span><i className="map-key road" aria-hidden="true" /> Main road between buildings</span>
          <span><i className="map-key free" aria-hidden="true" /> Free building</span>
          <span><i className="map-key held" aria-hidden="true" /> Ground and flag in the colour of the team that holds it</span>
          <span><span aria-hidden="true">🎯</span> Can be attacked now</span>
          <span><span aria-hidden="true">🛡️</span> Protected</span>
          <span><span aria-hidden="true">⚔️</span> Siege</span>
        </div>

        {d.online && (
          <Panel title="Private worlds" icon="🔒">
            <p className="muted small">A small world of its own for you and your friends: one city, no attack times, no points.</p>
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
