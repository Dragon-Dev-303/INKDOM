'use client';

import ModeArt from '@/components/fx/ModeArt';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { recordMatch } from '@/game/career';
import { CommanderBattle } from '@/game/commander';
import { BOT_TYPE_DEFS, getBotType, type BotTypeId } from '@/game/config/botTypes';
import { getCharacter } from '@/game/config/characters';
import { getLevel, MAPS, SIEGE_MAPS } from '@/game/level/maps';
import { getMode } from '@/game/modes/registry';
import { computeRewards } from '@/game/modes/rewards';
import { SUPPORT } from '@/game/sim/support';
import { isAlive } from '@/game/sim/combat';
import type { AiLevel, MapId, SquadCommand } from '@/game/sim/types';
import { fmtDuration } from './format';
import { Chip, HubPage, Meter, Panel } from './ui';

const ORDERS: { id: SquadCommand; icon: string; name: string; text: string }[] = [
  { id: 'ATTACK', icon: '⚔', name: 'Attack', text: 'Push on towards the goal' },
  { id: 'HOLD', icon: '🛡', name: 'Defend', text: 'Hold the place where the boss is' },
  { id: 'FOLLOW', icon: '👣', name: 'Follow', text: 'Stay with the boss' },
  { id: 'RETREAT', icon: '↩', name: 'Retreat', text: 'Fall back and gather' },
  { id: 'SUPPORT', icon: '➕', name: 'Support', text: 'Protect whoever is hurt' },
  { id: 'PATROL', icon: '🔭', name: 'Patrol', text: 'Look around every open floor' },
];
const NAMES = ['Alpha', 'Bravo'];
const LEVELS: { id: AiLevel; name: string }[] = [{ id: 'EASY', name: 'Easy' }, { id: 'NORMAL', name: 'Normal' }, { id: 'HARD', name: 'Hard' }];

export default function CommanderScreen() {
  const [map, setMap] = useState<MapId>('office');
  const [side, setSide] = useState<'ATTACKER' | 'DEFENDER'>('ATTACKER');
  const [ai, setAi] = useState<AiLevel>('NORMAL');
  const [battle, setBattle] = useState<CommanderBattle | null>(null);
  return (
    <HubPage featureId="commander">
      {battle ? <Battle battle={battle} onLeave={() => setBattle(null)} /> : (
        <Panel title="New battle" icon="🗺">
          <div className={`hub-warroom ${side === 'ATTACKER' ? 'attack' : 'defend'}`}><ModeArt key={side} scene={side === 'ATTACKER' ? 'siege' : 'alliance'} /></div>
          <p>You do not fight yourself: two bosses with three bots each follow your orders. You see the enemies they see.</p>
          <div className="hub-row" style={{ alignItems: 'flex-end' }}>
            <div className="hub-field"><label htmlFor="cmd-map">Building</label><select id="cmd-map" className="hub-select" value={map} onChange={(e) => setMap(e.target.value as MapId)}>{SIEGE_MAPS.map((m) => <option key={m} value={m}>{MAPS[m].name}</option>)}</select></div>
            <div className="hub-field"><label htmlFor="cmd-side">Side</label><select id="cmd-side" className="hub-select" value={side} onChange={(e) => setSide(e.target.value as typeof side)}><option value="ATTACKER">Attack</option><option value="DEFENDER">Defend</option></select></div>
            <div className="hub-field"><label htmlFor="cmd-ai">Difficulty</label><select id="cmd-ai" className="hub-select" value={ai} onChange={(e) => setAi(e.target.value as AiLevel)}>{LEVELS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
            <div className="hub-field"><button className="btn primary" onClick={() => setBattle(new CommanderBattle(map, side, ai))}>Start</button></div>
          </div>
        </Panel>
      )}
    </HubPage>
  );
}

const W = 1000;
const FLOOR = 74;

function Battle({ battle, onLeave }: { battle: CommanderBattle; onLeave: () => void }) {
  const [, draw] = useState(0);
  const [paused, setPaused] = useState(false);
  const [selected, setSelected] = useState(battle.squads[0]);
  const [bot, setBot] = useState<BotTypeId>('basic');
  const [xp, setXp] = useState<number | null>(null);

  useEffect(() => {
    if (paused || battle.over) return;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let shown = 0;
    const loop = (now: number) => {
      acc += Math.min(now - last, 250);
      last = now;
      for (let n = 0; acc >= 1000 / 60 && n < 20 && !battle.over; n++) { battle.step(); acc -= 1000 / 60; }
      if (now - shown > 60) { shown = now; draw((x) => x + 1); }
      if (!battle.over) { raf = requestAnimationFrame(loop); return; }
      const reward = computeRewards(battle.results(), getMode('vs-ai')!, battle.squads[0], { ai: battle.state.config.rules.ai });
      recordMatch('vs-ai', reward);
      setXp(reward.xp);
    };
    raf = requestAnimationFrame(loop);
    const hide = () => { if (document.hidden) setPaused(true); };
    document.addEventListener('visibilitychange', hide);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', hide); };
  }, [battle, paused]);

  const s = battle.state;
  const level = getLevel(s.config.map);
  const floors = level.floors;
  const [x0, x1] = [Math.min(...floors.map((f) => f.x0)), Math.max(...floors.map((f) => f.x1))];
  const px = (x: number) => 96 + ((Math.max(x0, Math.min(x1, x)) - x0) / (x1 - x0)) * (W - 116);
  const height = floors.length * FLOOR + 20;
  const py = (y: number) => height - 18 - (y / 4) * FLOOR;
  const side = battle.side === 'ATTACKER' ? 'var(--attacker)' : 'var(--defender)';
  const foe = battle.side === 'ATTACKER' ? 'var(--defender)' : 'var(--attacker)';
  const over = battle.over;
  const won = s.winner === battle.side;
  const squadOf = (p: number) => s.fighters.filter((f) => f.owner === p);

  return (
    <div className="hub-stack">
      {over && (
        <div className={`notice ${won ? 'success' : 'error'} hub-row spread`} role="status">
          <strong>{won ? 'Victory!' : 'Defeat.'} {s.endReason === 'CAPTURE' ? 'The flag was taken.' : 'The roof was held.'}{xp ? ` +${xp} XP` : ''}</strong>
          <button className="btn small primary" onClick={onLeave}>New battle</button>
        </div>
      )}
      <div className="hub-tactical">
        <Panel title={MAPS[s.config.map].name} icon="🗺" actions={
          <div className="hub-row">
            <Chip tone={battle.side === 'ATTACKER' ? 'attacker' : 'defender'}>{battle.side === 'ATTACKER' ? 'You attack' : 'You defend'}</Chip>
            <Chip>⏱ {fmtDuration(Math.ceil(s.timeLeftTicks / 60))}</Chip>
            {!over && <button className="btn small" onClick={() => setPaused(!paused)}>{paused ? 'Continue' : 'Pause'}</button>}
            {!over && <button className="btn small" onClick={onLeave}>Give up</button>}
          </div>}>
          <svg className="hub-floorplan" viewBox={`0 0 ${W} ${height}`} role="group" aria-label="Floor plan">
            {floors.map((f) => (
              <g key={f.id}>
                <rect className={`room${f.id === floors.length - 1 ? ' roof' : ''}`} x={px(f.x0)} y={py(f.y) - FLOOR + 10} width={px(f.x1) - px(f.x0)} height={FLOOR - 8} rx={4} />
                <text className="floor-label" x={8} y={py(f.y) - FLOOR / 2 + 8}>{f.id === floors.length - 1 ? 'Roof' : f.id === 0 ? 'Ground' : `Floor ${f.id + 1}`}</text>
              </g>
            ))}
            {level.stairs.map((st) => <line key={st.id} x1={px(st.foot.x)} y1={py(st.foot.y)} x2={px(st.top.x)} y2={py(st.top.y)} stroke="#475569" strokeWidth={5} strokeDasharray="6 4" />)}
            {level.gates?.map((g, i) => s.doors[i] && s.doors[i].state !== 'BROKEN' && (
              <rect key={g.name} x={px(g.rect.x0) - 4} y={py(g.rect.y1)} width={8} height={py(g.rect.y0) - py(g.rect.y1)} rx={2} fill={s.doors[i].state === 'LOCKED' ? '#94a3b8' : 'var(--accent)'}><title>{g.name}: {s.doors[i].state === 'LOCKED' ? 'locked' : 'can be broken'}</title></rect>
            ))}
            <text x={px(level.flagPoleX ?? 0)} y={py(floors[floors.length - 1].y) - 26} textAnchor="middle" fontSize={24}>🚩</text>
            {battle.sightings().map((e) => (
              <path key={e.id} d={`M${px(e.x)} ${py(e.y) - 26} l${e.boss ? 13 : 9} ${e.boss ? 24 : 18} h-${e.boss ? 26 : 18} z`} fill={foe} opacity={1 - e.age * 0.7}><title>{e.boss ? 'Enemy boss' : 'Enemy bot'}{e.age > 0.1 ? ' (last seen here)' : ''}</title></path>
            ))}
            {battle.squads.map((p, n) => squadOf(p).filter(isAlive).map((f) => (
              <g key={f.id} className={`squad${p === selected ? ' selected' : ''}`} onClick={() => setSelected(p)}>
                <circle cx={px(f.pos.x)} cy={py(f.pos.y) - 14} r={f.isBoss ? 14 : 9} fill={side} stroke="#0e1320" strokeWidth={2} />
                <text x={px(f.pos.x)} y={py(f.pos.y) - 9} textAnchor="middle" fill="#fff" fontSize={f.isBoss ? 13 : 9} fontWeight={900}>{NAMES[n][0]}</text>
              </g>
            )))}
          </svg>
          <div className="hub-legend">
            <span><span aria-hidden="true" style={{ color: side }}>●</span> Your squads, large = boss</span>
            <span><span aria-hidden="true" style={{ color: foe }}>▲</span> Enemies in sight, fading when out of sight</span>
            <span>Grey bar = locked door</span>
          </div>
          <Meter label="Flag" value={Math.round(s.capture.progress * 100)} tone={battle.side === 'ATTACKER' ? 'good' : 'bad'} />
        </Panel>

        <div className="hub-stack">
          <Panel title="Squads" icon="🪖">
            <div className="hub-stack" style={{ gap: 8 }}>
              {battle.squads.map((p, n) => {
                const all = squadOf(p);
                const boss = all.find((f) => f.isBoss)!;
                return (
                  <button key={p} className={`hub-card${p === selected ? ' selected' : ''}`} onClick={() => setSelected(p)} aria-pressed={p === selected}>
                    <span className="hub-card-title"><span>{NAMES[n]}</span><Chip>{ORDERS.find((o) => o.id === s.squads[p].command)?.name}</Chip></span>
                    <span className="muted small">{getCharacter(boss.character)?.name ?? 'Boss'}: {isAlive(boss) ? `${Math.round((boss.hp / boss.maxHp) * 100)}% health` : 'down'} · {all.filter((f) => !f.isBoss && isAlive(f)).length} of {all.length - 1} bots up</span>
                  </button>
                );
              })}
            </div>
          </Panel>
          <Panel title={`Orders for ${NAMES[battle.squads.indexOf(selected)]}`} icon="📣">
            <div className="hub-orders">
              {ORDERS.map((o) => (
                <button key={o.id} className={`btn${s.squads[selected].command === o.id ? ' active' : ''}`} disabled={over || s.phase !== 'PLAYING'} aria-pressed={s.squads[selected].command === o.id} onClick={() => { battle.order(selected, o.id); draw((x) => x + 1); }}>
                  <span><span aria-hidden="true">{o.icon}</span> {o.name}</span><small>{o.text}</small>
                </button>
              ))}
            </div>
            <p className="muted small hub-mt">Orders are for the bots. The bosses fight as they see fit.</p>
          </Panel>
        </div>
      </div>

      <div className="hub-grid hub-grid-main">
        <Panel title="Support" icon="🚁">
          <div className="hub-support">
            {SUPPORT.map((d) => {
              const { left, wait } = battle.support(d.id);
              const reserve = s.reserves[selected];
              const n = d.id === 'insertion' ? reserve.left : left;
              const w = d.id === 'insertion' ? Math.max(wait, Math.ceil((reserve.readyTick - s.tick) / 60)) : wait;
              return (
                <div key={d.id} className="hub-support-row">
                  <span style={{ fontSize: 22 }} aria-hidden="true">{d.icon}</span>
                  <div className="grow">
                    <strong>{d.name}</strong> <span className="muted small">{n} left</span>
                    <div className="muted small">{d.effect}. {d.limit}.</div>
                    {d.id === 'insertion' && <select className="hub-select" aria-label="Bot type" value={bot} onChange={(e) => setBot(e.target.value as BotTypeId)}>{BOT_TYPE_DEFS.map((t) => <option key={t.id} value={t.id}>{t.icon} {getBotType(t.id).name}</option>)}</select>}
                  </div>
                  <button className="btn small" disabled={over || paused || s.phase !== 'PLAYING' || n <= 0 || w > 0} onClick={() => { if (!battle.call(selected, d.id, bot)) battle.note(d.id === 'medevac' ? 'Nobody is down' : `${d.name} is not possible now`); draw((x) => x + 1); }}>{n <= 0 ? 'Used up' : w > 0 ? `${w} s` : 'Call'}</button>
                </div>
              );
            })}
          </div>
        </Panel>
        <Panel title="Reports" icon="📝">
          <ul className="hub-notes" aria-live="polite">
            {battle.log.length === 0 && <li className="muted small">Choose a squad and give it an order.</li>}
            {battle.log.map((l, i) => <li key={`${l.at}-${i}`} className="hub-note-item"><span className="small">{fmtDuration(Math.floor(l.at / 60))} {l.text}</span></li>)}
          </ul>
          {over && <Link className="btn small" href="/play?mode=siege">Fight a siege yourself</Link>}
        </Panel>
      </div>
    </div>
  );
}
