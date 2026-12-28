'use client';

import Link from 'next/link';
import { useState, type CSSProperties } from 'react';
import { services } from '@/services';
import { rankOf } from '@/meta/team';
import { BUILDING_ARCHETYPES, worldOf, WONDERS, type WonderType } from '@/meta/world';
import { viewCity, type AttackState } from '@/meta/view';
import { BuildingArt } from '@/components/fx/BuildingArt';
import { ConfirmDialog } from './ConfirmDialog';
import { fmtNum, fmtRelative } from './format';
import { useAction } from './hooks';
import { Chip, Empty, ErrorNote, FactionBadge, HubPage, Loading, Meter, Panel, ResultLine, Stat } from './ui';
import { ControlBar, ControlChip, useWorld } from './WorldScreen';

export function AttackChip({ attack, now }: { attack: AttackState; now: number }) {
  const at = (t: number) => fmtRelative(new Date(t).toISOString(), now);
  if (attack.kind === 'free') return <Chip tone="good">◌ Free: attack any time</Chip>;
  if (attack.kind === 'open') return <Chip tone="bad">⚠ Open to attack{attack.until ? ` · closes ${at(attack.until)}` : ''}</Chip>;
  if (attack.kind === 'shielded') return <Chip tone="info">🛡 Protected · ends {at(attack.until)}</Chip>;
  return <Chip>🕒 Attack time {at(attack.opens)}</Chip>;
}

export default function CityScreen({ id }: { id: string }) {
  const { res, note, reload } = useWorld(worldOf(id));
  const act = useAction();
  const [fund, setFund] = useState<{ type: WonderType; progress: number } | null>(null);
  const [points, setPoints] = useState('');
  const crumbs = [{ label: 'World', href: '/world' }];
  if (res.status !== 'ready') return <HubPage featureId="city" crumbs={[...crumbs, { label: '…' }]}>{res.status === 'loading' ? <Loading /> : <ErrorNote {...res} from={`/world/city/${id}`} />}</HubPage>;
  const d = res.data;
  const city = d.found ? viewCity(d, id) : null;
  if (!city) {
    return (
      <HubPage featureId="city" title="City not found" crumbs={[...crumbs, { label: 'Unknown' }]}>
        <Empty title="There is no such city, or it is in a private world you are not a member of."><Link href="/world">Back to the world map</Link></Empty>
      </HubPage>
    );
  }
  const { def, control, controller } = city;
  const e = d.economy;
  const prime = worldOf(id) === 'prime';
  const governs = !!d.me && control.controllerId === d.me.faction && rankOf(d.me.role) >= 4;
  const lab = city.wonders.some((w) => w.type === 'research-lab' && w.built_at);

  return (
    <HubPage
      featureId="city" title={def.name} icon={def.isCapital ? '🏛' : '🏙'}
      lead={`${city.region.name} · ${def.isCapital ? 'Regional capital · ' : ''}10 buildings`}
      crumbs={[...crumbs, { label: city.region.name, href: '/world' }, { label: def.name }]}
      actions={<ControlChip control={control} />}
    >
      <div className="hub-stack" style={{ marginBottom: 16 }}>
        <ResultLine result={act.result} onClose={act.clear} />
        {note && <div className="notice" role="note">{note}</div>}
      </div>
      <div className="hub-grid hub-grid-main">
        <Panel title="Who holds the city" icon="⚑">
          <div className="hub-row spread" style={{ marginBottom: 12 }}>
            <div><div className="muted small">Governed by</div>{controller ? <FactionBadge faction={controller} full /> : <span className="muted">Nobody yet</span>}</div>
            <div className="hub-stats" style={{ flex: 1, maxWidth: 320 }}>
              <Stat label="Held" value={`${10 - (control.counts[''] ?? 0)}/10`} />
              <Stat label="Teams" value={Object.keys(control.counts).filter(Boolean).length} />
            </div>
          </div>
          <ControlBar control={control} factions={d.factions} />
          <div className="hub-chips hub-mt">
            {Object.entries(control.counts).filter(([fid]) => fid).map(([fid, n]) => <Chip key={fid}><FactionBadge faction={d.factions.find((f) => f.id === fid)} /> {n}</Chip>)}
            {control.counts[''] ? <Chip>◌ Free {control.counts['']}</Chip> : null}
          </div>
        </Panel>
        <Panel title="What the city is worth" icon="✨">
          {prime ? (
            <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
              <li>Each building: {e.buildingIncome} points a day for the team</li>
              <li>Six or more: +{e.governPct}% on top</li>
              <li>All ten: another {e.fullBonus} points a day</li>
              {lab && <li>Research laboratory: +{e.labPct}%</li>}
            </ul>
          ) : <p className="muted small">Buildings in private worlds earn no points.</p>}
          <p className="muted small" style={{ marginTop: 8 }}>Income goes to the team treasury every day (UTC).</p>
        </Panel>
      </div>

      <div className="hub-section-title"><h2>Buildings</h2></div>
      <div className="hub-buildings">
        {city.buildings.map((b) => {
          const arch = BUILDING_ARCHETYPES[b.def.archetype];
          return (
            <Link key={b.def.id} href={`/world/building/${encodeURIComponent(b.def.id)}`} className="hub-card hub-building" style={{ '--fc': b.owner?.color ?? '#475569' } as CSSProperties}>
              <span className="hub-building-art"><BuildingArt kind={b.def.archetype} floors={b.def.floors} color={b.owner?.color ?? null} emblem={b.owner?.emblem} fight={!!b.siege} /></span>
              <span className="hub-card-title">{b.def.name}</span>
              <span className="muted small">{arch.label} · {b.def.floors} floors</span>
              {b.owner && <FactionBadge faction={b.owner} full />}
              <Meter label="Defence" value={b.rating} tone={b.rating > 60 ? 'good' : 'accent'} />
              {b.siege ? <Chip tone="bad">⚔ Siege {b.siege.status === 'playing' ? 'running' : 'starting'}</Chip> : <AttackChip attack={b.attack} now={d.now} />}
            </Link>
          );
        })}
      </div>

      <div className="hub-section-title"><h2>Wonders</h2><span className="muted small">{def.isCapital ? 'Paid by the team that governs this capital' : 'Only regional capitals have wonders'}</span></div>
      {def.isCapital && (
        <div className="hub-auto-grid">
          {city.wonders.map((w) => (
            <div key={w.type} className="hub-card hub-wonder">
              <span className="hub-card-title">
                <span><span aria-hidden="true">{WONDERS[w.type].icon}</span> {WONDERS[w.type].name}</span>
                {w.built_at ? <Chip tone="good">Built</Chip> : w.progress > 0 ? <Chip tone="warn">Building</Chip> : null}
              </span>
              <span className="muted">{WONDERS[w.type].effect}</span>
              {!w.built_at && <Meter label="Paid" value={w.progress} max={e.wonderCost} showValue={`${fmtNum(w.progress)} / ${fmtNum(e.wonderCost)}`} tone="info" />}
              {!w.built_at && governs && <button className="btn small" onClick={() => { setPoints(''); setFund(w); }}>Pay from the treasury</button>}
            </div>
          ))}
        </div>
      )}
      {fund && (
        <ConfirmDialog title={WONDERS[fund.type].name} confirmLabel="Pay" effect={<><p>{WONDERS[fund.type].effect}.</p><p>{fmtNum(e.wonderCost - fund.progress)} points are still missing. The treasury holds {fmtNum(d.me?.treasury ?? 0)}. Whoever takes over the city keeps the wonder.</p></>}
          onConfirm={async () => {
            const n = Number(points);
            if (!Number.isInteger(n) || n < 1) return 'Enter a whole number of points.';
            const err = await services.fundWonder(id, fund.type, n).then(() => null, (x: Error) => x.message);
            if (!err) reload();
            return err;
          }} onClose={() => setFund(null)}>
          <div className="field"><label htmlFor="wonder-points">Points</label><input id="wonder-points" className="input" inputMode="numeric" value={points} onChange={(x) => setPoints(x.target.value)} autoFocus /></div>
        </ConfirmDialog>
      )}
    </HubPage>
  );
}
