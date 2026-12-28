'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type CSSProperties } from 'react';
import { MAPS } from '@/game/level/maps';
import { services } from '@/services';
import { workCost, type BuildingWork } from '@/meta/economy';
import { rankOf } from '@/meta/team';
import { BUILDING_ARCHETYPES, defenceAi, findBuilding, findCity, worldOf } from '@/meta/world';
import { sideIn, siegeOffer, viewCity } from '@/meta/view';
import { AttackChip } from './CityScreen';
import { BuildingArt } from '@/components/fx/BuildingArt';
import { ConfirmDialog } from './ConfirmDialog';
import { fmtDateTime, fmtDuration, fmtNum, fmtRelative, pad2, WEEKDAYS } from './format';
import { useAction, useService } from './hooks';
import { Chip, Empty, ErrorNote, FactionBadge, HubPage, Loading, Meter, Panel, ResultLine, Stat } from './ui';
import { useWorld } from './WorldScreen';

const AI_WORDS = { EASY: 'easy', NORMAL: 'normal', HARD: 'hard' } as const;
const WORK: Record<BuildingWork, { title: string; text: string; done: string }> = {
  upgrade: { title: 'Raise the defence', text: 'Better computer defenders: from level 4 normal, from level 8 hard.', done: 'The defence is one level better.' },
  repair: { title: 'Repair', text: 'Below 40% the computer defenders fight worse.', done: 'Everything is repaired.' },
  garrison: { title: 'Add a garrison bot', text: 'Each defending boss leads this many bots.', done: 'The garrison is bigger.' },
  shield: { title: 'Switch the shield on', text: 'Nobody can attack for 24 hours. Works once a week per city.', done: 'The building is protected for 24 hours.' },
};

export default function BuildingScreen({ id }: { id: string }) {
  const router = useRouter();
  const { res, note, reload } = useWorld(worldOf(id));
  const [history, reloadHistory] = useService(`history:${id}`, () => services.history(id));
  const act = useAction();
  const [ask, setAsk] = useState(false);
  const def = findBuilding(id);
  const cityDef = def && findCity(def.cityId);
  const crumbs = [{ label: 'World', href: '/world' }];
  if (res.status !== 'ready') return <HubPage featureId="building" crumbs={[...crumbs, { label: '…' }]}>{res.status === 'loading' ? <Loading /> : <ErrorNote {...res} from={`/world/building/${id}`} />}</HubPage>;
  const d = res.data;
  const city = def && d.found ? viewCity(d, def.cityId) : null;
  const b = city?.buildings.find((x) => x.def.id === id);
  if (!def || !cityDef || !city || !b) {
    return (
      <HubPage featureId="building" title="Building not found" crumbs={[...crumbs, { label: 'Unknown' }]}>
        <Empty title="There is no such building, or it is in a private world you are not a member of."><Link href="/world">Back to the world map</Link></Empty>
      </HubPage>
    );
  }
  const arch = BUILDING_ARCHETYPES[def.archetype];
  const { state, owner } = b;
  const built = (t: string) => city.wonders.find((w) => w.type === t && w.built_at);
  const offer = siegeOffer(d, b, rankOf);
  const side = b.siege ? sideIn(d, b.siege) : null;
  const ours = !!d.me && state.owner === d.me.faction;
  const mayWork = ours && rankOf(d.me!.role) >= 4;
  const ai = defenceAi(state, !!built('command-tower'));
  const fc = { '--fc': owner?.color ?? '#475569' } as CSSProperties;
  const shieldReady = built('shield-generator') && (!built('shield-generator')!.used_at || Date.parse(built('shield-generator')!.used_at!) < d.now - 7 * 86_400_000) && city.control.controllerId === d.me?.faction;
  const jobs: { work: BuildingWork; possible: boolean }[] = [
    { work: 'upgrade', possible: state.defence < 10 }, { work: 'repair', possible: state.repair < 100 }, { work: 'garrison', possible: state.garrison < 3 }, { work: 'shield', possible: !!shieldReady },
  ];
  const attack = async () => {
    const r = await services.siege(id).catch((e: Error) => e);
    if (r instanceof Error) return r.message;
    router.push(`/online?siege=${r.siege}`);
    return null;
  };

  return (
    <HubPage
      featureId="building" title={def.name} icon={arch.icon}
      lead={`${arch.label} in ${cityDef.name} · ${def.floors} floors · battlefield: ${MAPS[def.map].name}`}
      crumbs={[...crumbs, { label: cityDef.name, href: `/world/city/${encodeURIComponent(cityDef.id)}` }, { label: def.name }]}
      actions={b.siege && side ? <Link className="btn primary" href={`/online?siege=${b.siege.id}`}>{side === 'attacker' ? '⚔ Join the attack' : '🛡 Defend it'}</Link>
        : <button className="btn primary" disabled={!offer.ok} onClick={() => setAsk(true)}>⚔ Attack</button>}
    >
      <div className="hub-stack" style={{ marginBottom: 16 }}>
        <ResultLine result={act.result} onClose={act.clear} />
        {note && <div className="notice" role="note">{note}</div>}
      </div>
      {b.siege && (
        <div className="notice error" role="status">
          <FactionBadge faction={d.factions.find((f) => f.id === b.siege!.attacker)} full /> {b.siege.status === 'playing' ? 'are fighting for this building right now.' : `attack this building. The battle has to start ${fmtRelative(b.siege.expires_at, d.now)}.`}
        </div>
      )}
      <div className="hub-grid hub-grid-main">
        <div className="hub-stack">
          <Panel title="Owner" icon="⚑">
            <div className="hub-row spread">
              <div>
                {owner ? <FactionBadge faction={owner} full /> : <strong>Free</strong>}
                <div className="muted small">
                  {owner ? <>{state.captured_by ? <>Captured by <strong>{state.captured_by}</strong></> : 'Held'}{state.captured_at && <> {fmtRelative(state.captured_at, d.now)}</>}</> : 'Whoever takes the roof keeps it.'}
                </div>
              </div>
              <AttackChip attack={b.attack} now={d.now} />
            </div>
            <div className="hub-stats hub-mt">
              <Stat label="Defence level" value={`${state.defence}/10`} />
              <Stat label="Computer defenders" value={AI_WORDS[ai]} />
              <Stat label="Garrison" value={state.garrison} sub="bots per defending boss" />
              {worldOf(id) === 'prime' && <Stat label="Income" value={`◆ ${d.economy.buildingIncome}`} sub="per day" />}
            </div>
            <div className="hub-mt"><Meter label="Condition" value={state.repair} tone={state.repair < 40 ? 'bad' : 'info'} /></div>
          </Panel>

          {ours && (
            <Panel title="Look after it" icon="🔧" actions={<Chip>Treasury ◆ {fmtNum(d.me!.treasury)}</Chip>}>
              {!mayWork && <p className="muted small">The founder and co-leaders spend the treasury.</p>}
              <div className="hub-auto-grid">
                {jobs.map(({ work, possible }) => {
                  const cost = workCost(d.economy, work, state, !!built('transport-hub'));
                  return (
                    <div key={work} className="hub-card">
                      <strong>{WORK[work].title}</strong>
                      <span className="muted small">{WORK[work].text}</span>
                      <button className="btn small" disabled={!mayWork || !possible || act.busy || cost > d.me!.treasury}
                        title={!possible ? (work === 'shield' ? 'Needs a shield generator in this city, six buildings, and a week since the last time' : 'Nothing left to improve') : cost > d.me!.treasury ? 'Not enough in the treasury' : undefined}
                        onClick={() => void act.run(() => services.work(id, work), WORK[work].done).then(reload)}>
                        {!possible ? (work === 'shield' ? 'Not ready' : 'Done') : cost ? `◆ ${fmtNum(cost)}` : 'Free'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </Panel>
          )}

          <Panel title="Past sieges" icon="📜" actions={<button className="btn small" onClick={() => { reload(); reloadHistory(); }}>Refresh</button>}>
            {history.status === 'loading' ? <Loading /> : history.status === 'error' || history.data.length === 0 ? <Empty title="No battles yet" /> : (
              <ul className="hub-timeline">
                {history.data.map((h) => (
                  <li key={h.id} style={{ '--dot': h.winner === 'attacker' ? 'var(--attacker)' : 'var(--defender)' } as CSSProperties}>
                    <div className="hub-row" style={{ gap: 6 }}>
                      <FactionBadge faction={d.factions.find((f) => f.id === h.attacker)} /> <span className="muted">attacked</span> {h.defender ? <FactionBadge faction={d.factions.find((f) => f.id === h.defender)} /> : <span className="muted">the free building</span>}
                      <Chip tone={h.winner === 'attacker' ? 'attacker' : 'defender'}>{h.winner === 'attacker' ? 'Captured' : 'Held'}</Chip>
                    </div>
                    <div className="muted small">{fmtDateTime(h.ended_at)} · {fmtDuration(h.duration)} · {h.attacker_boss} against {h.defender_boss}</div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="hub-stack">
          <Panel title="Floors" icon="🏢">
            <div className="hub-building-big"><BuildingArt big kind={def.archetype} floors={def.floors} color={owner?.color ?? null} emblem={owner?.emblem} fight={b.siege?.status === 'playing'} /></div>
            <div className="hub-tower hub-mt" style={fc}>
              {Array.from({ length: def.floors }, (_, i) => def.floors - i).map((lvl) => (
                <div key={lvl} className="hub-tower-floor" style={fc}><span>{lvl === 1 ? 'Ground floor' : `Floor ${lvl}`}</span><span className="muted small">{lvl === 1 ? 'Front door' : lvl === def.floors ? 'Way to the roof' : 'Locked door'}</span></div>
              ))}
              <div className="hub-tower-ground" />
            </div>
            <p className="muted small hub-mt">{arch.trait}.</p>
          </Panel>
          <Panel title="Attack" icon="⚔">
            {!offer.ok && !b.siege && <p>{offer.why}</p>}
            {owner && worldOf(id) === 'prime' && d.economy.attackWindows === 1 && (
              <p className="muted small">Attack time: {WEEKDAYS[def.window.weekday]} {pad2(def.window.startHourUtc)}:00 to {pad2((def.window.startHourUtc + def.window.durationHours) % 24)}:00 UTC, so nobody has to guard a building around the clock.</p>
            )}
            <Link href={`/play?mode=siege`} className="btn small">Practise sieges</Link>
          </Panel>
        </div>
      </div>
      {ask && (
        <ConfirmDialog title={`Attack ${def.name}?`} confirmLabel="Start the siege"
          effect={<><p>You and one more member of your team (or an ally) storm the building. Hold the roof for 8 seconds to take it.</p>
            <p>{owner ? `${owner.name} are told right away and get ${d.economy.musterSeconds} seconds to come; otherwise the computer defends (${AI_WORDS[ai]}).` : `The computer defends it (${AI_WORDS[ai]}).`} If you lose, wait 30 minutes before the next try here.</p></>}
          onConfirm={attack} onClose={() => setAsk(false)} />
      )}
    </HubPage>
  );
}
