'use client';

import Link from 'next/link';
import { useEffect, type CSSProperties, type ReactNode } from 'react';
import type { Career } from '@/game/career';
import { controlLabels, DEFAULT_BINDINGS, type SchemeId } from '@/game/config/controls';
import { weaponFor } from '@/game/config/limits';
import { getRoomType, type RoomTypeId } from '@/game/config/rooms';
import { getLevel, MAPS } from '@/game/level/maps';
import { buildConfig, fmtDuration, normalizeChoices, OBJECTIVE_INFO, optionsFor, roomsWithout, slotBlade, slotTeams, suggestedTimer, validateChoices } from '@/game/modes/build';
import { AI_FACTOR, ONLINE_BONUS } from '@/game/modes/rewards';
import type { ModeChoices, ModeDef } from '@/game/modes/types';
import { TEAM_COLOR_NAME, TEAM_CSS_VAR, TEAM_SHAPE } from '@/game/sim/teams';
import type { Controller, DummyBehavior, Team, WeaponId } from '@/game/sim/types';
import MapPreview from '../MapPreview';
import { BAND_COLOR, CareerStrip } from './ModeSelect';
import RoomTypePicker from './RoomTypePicker';
import { BladeOptions, bladesHere } from './SkillList';
import { WeaponOptions } from './WeaponPicker';
import SceneBackdrop from '@/components/fx/SceneBackdrop';
import css from './modes.module.css';

/** Default keys of a scheme in one short line. */
function keyLine(scheme: SchemeId): string {
  const L = controlLabels(DEFAULT_BINDINGS[scheme]);
  return `${L.move} move, ${L.punch}/${L.kick}/${L.heavy} attack, ${L.block} block, ${L.command} squad`;
}

const DUMMY_LABEL: Record<DummyBehavior, string> = { IDLE: 'Stand still', BLOCK: 'Guard', FIGHT: 'Fight back' };

export function Seg<T extends string | number>({ value, options, label, onChange, disabled }: {
  value: T; options: { v: T; label: ReactNode }[]; label: string; onChange: (v: T) => void; disabled?: boolean;
}) {
  return (
    <div className={css.optRow} role="group" aria-label={label}>
      <span className={css.optLabel}>{label}</span>
      <div className={css.seg}>
        {options.map((o) => (
          <button key={String(o.v)} type="button" className={css.segBtn} aria-pressed={o.v === value} disabled={disabled} onClick={() => onChange(o.v)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function teamName(team: Team, objective: string): string {
  if (objective === 'SIEGE') return team === 'ATTACKER' ? 'ATTACK' : 'DEFEND';
  return TEAM_COLOR_NAME[team];
}

export function TeamChip({ team, objective }: { team: Team; objective: string }) {
  return (
    <span className={css.teamChip} style={{ background: TEAM_CSS_VAR[team], color: team === 'AMBER' ? '#111' : '#fff' }}>
      {TEAM_SHAPE[team]} {teamName(team, objective)}
    </span>
  );
}

/** Rewards table for the briefing. */
export function RewardsTable({ mode, online }: { mode: ModeDef; online?: boolean }) {
  const r = mode.rewards;
  if (!mode.ranked) return <p className={css.hint}>Custom battles are unranked: results are shown, no XP is awarded.</p>;
  const rows: [string, string][] = [];
  if (r.win) rows.push([mode.teamCounts[0] === 4 ? '1st place' : 'Victory', `${r.win} XP`]);
  if (r.draw) rows.push([mode.teamCounts[0] === 4 ? '2nd place' : 'Draw', `${r.draw} XP`]);
  if (r.loss) rows.push(['Defeat', `${r.loss} XP`]);
  if (r.perKo) rows.push(['Per KO (you + squad)', `${r.perKo} XP`]);
  if (r.perScore) rows.push([`Per team ${OBJECTIVE_INFO[mode.objectives[0]].unit.replace(/s$/, '')}`, `${r.perScore} XP`]);
  if (r.perMinute) rows.push(['Per minute in battle', `${r.perMinute} XP`]);
  rows.push(['Match cap', `${r.maxPerMatch} XP`]);
  if (mode.id === 'vs-ai') rows.push(['AI difficulty', `×${AI_FACTOR.EASY} / ×${AI_FACTOR.NORMAL} / ×${AI_FACTOR.HARD}`]);
  if (online && mode.online) rows.push(['Online bonus', `+${Math.round(ONLINE_BONUS * 100)}%`]);
  return (
    <table className={css.rewardTable}>
      <tbody>{rows.map(([a, b]) => <tr key={a}><td>{a}</td><td>{b}</td></tr>)}</tbody>
    </table>
  );
}

/** The mode's options (shared by local setup and the online room host). */
export function ModeOptions({ mode, choices, onChange, disabled, online, closedRooms }: {
  mode: ModeDef; choices: ModeChoices; onChange: (c: ModeChoices) => void; disabled?: boolean; online?: boolean; closedRooms?: readonly RoomTypeId[];
}) {
  const o = optionsFor(mode, choices);
  const set = (patch: Partial<ModeChoices>) => onChange(normalizeChoices(mode, { ...choices, ...patch }, online ? 99 : mode.humans.max));
  const level = getLevel(choices.map);
  const teams = [...new Set(slotTeams(choices.teamCount, choices.slotsPerTeam))];
  return (
    <>
      <div className={css.optRow}>
        <span className={css.optLabel}>Room type</span>
        <RoomTypePicker value={choices.room} onPick={(room) => set({ room })} disabled={disabled} closed={[...(closedRooms ?? []), ...roomsWithout(mode)]} />
      </div>
      {o.objectives.length > 1 && (
        <Seg label="Objective" value={choices.objective} disabled={disabled} onChange={(v) => set({ objective: v })}
          options={o.objectives.map((v) => ({ v, label: OBJECTIVE_INFO[v].label }))} />
      )}
      {o.teamCounts.length > 1 && (
        <Seg label="Teams" value={choices.teamCount} disabled={disabled} onChange={(v) => set({ teamCount: v })}
          options={o.teamCounts.map((v) => ({ v, label: v === 4 ? '4 teams (free-for-all)' : '2 teams' }))} />
      )}
      {o.slotsPerTeam.length > 1 && !(mode.playersOnly && !online) && (
        <Seg label={mode.playersOnly ? 'Players per team' : 'Bosses per team'} value={choices.slotsPerTeam} disabled={disabled} onChange={(v) => set({ slotsPerTeam: v })}
          options={o.slotsPerTeam.map((v) => ({ v, label: String(v) }))} />
      )}
      {online && !mode.playersOnly && (
        <Seg label="Bots" value={choices.noBots ? 'off' : 'on'} disabled={disabled} onChange={(v) => set({ noBots: v === 'off' })}
          options={[{ v: 'on', label: '🤖 With bots' }, { v: 'off', label: '👤 No bots, real players only' }]} />
      )}
      {o.bots.length > 1 && !choices.noBots && (
        <Seg label={mode.id === 'training' ? 'Training dummies' : 'Bots per boss'} value={choices.bots} disabled={disabled} onChange={(v) => set({ bots: v })}
          options={[...o.bots].sort((a, b) => a - b).map((v) => ({ v, label: String(v) }))} />
      )}
      <div className={css.optRow}>
        <span className={css.optLabel}>{choices.objective === 'SIEGE' ? 'Building' : 'Battlefield'}</span>
        <div className={css.maps}>
          {o.maps.map((id) => (
            <button key={id} type="button" className={css.mapBtn} aria-pressed={choices.map === id} disabled={disabled} onClick={() => set({ map: id, timerSeconds: suggestedTimer(mode, id, choices.objective) })}>
              <span className={css.mapName}>{MAPS[id].name}</span>
              {choices.objective === 'SIEGE' && MAPS[id].gates && (
                <span className={css.mapSize}>{MAPS[id].floors.length - 1} floors · {MAPS[id].building.x1} m wide</span>
              )}
              <span className={css.mapBlurb}>{MAPS[id].blurb}</span>
            </button>
          ))}
        </div>
        <div className={css.preview}><MapPreview level={level} objective={choices.objective} teams={teams} /></div>
      </div>
      {o.durations.length > 1 && (
        <Seg label={choices.objective === 'ROUNDS' ? 'Round length' : 'Battle duration'} value={choices.timerSeconds} disabled={disabled} onChange={(v) => set({ timerSeconds: v })}
          options={o.durations.map((v) => ({ v, label: v > 0 ? fmtDuration(v) : 'No timer' }))} />
      )}
      {choices.objective === 'ROUNDS' && (
        <Seg label="Weapons" value={choices.arms} disabled={disabled} onChange={(v) => set({ arms: v })}
          options={[{ v: 'BUY', label: '💰 Buy them every round' }, { v: 'RANDOM', label: '🎲 Random every round' }]} />
      )}
      {o.scoreLimits.length > 0 && (
        <Seg label={`Score limit (${o.scoreUnit})`} value={choices.scoreLimit} disabled={disabled} onChange={(v) => set({ scoreLimit: v })}
          options={o.scoreLimits.map((v) => ({ v, label: String(v) }))} />
      )}
      {mode.aiLevels.length > 0 && (
        <Seg label="AI difficulty" value={choices.ai} disabled={disabled} onChange={(v) => set({ ai: v })}
          options={mode.aiLevels.map((v) => ({ v, label: v[0] + v.slice(1).toLowerCase() }))} />
      )}
      {mode.dummies && (
        <Seg label="Dummy behaviour" value={choices.dummy} disabled={disabled} onChange={(v) => set({ dummy: v })}
          options={mode.dummies.map((v) => ({ v, label: DUMMY_LABEL[v] }))} />
      )}
    </>
  );
}

/** Local roster: who plays each slot and with which weapon. */
function Roster({ mode, choices, onChange }: { mode: ModeDef; choices: ModeChoices; onChange: (c: ModeChoices) => void }) {
  const teams = slotTeams(choices.teamCount, choices.slotsPerTeam);
  const humans = choices.slots.filter((s) => s.controller === 'HUMAN').length;
  const setSlot = (i: number, controller: Controller | null, weapon: WeaponId | null) => {
    const slots = choices.slots.map((s) => ({ ...s }));
    if (weapon) slots[i].weapon = weapon;
    if (controller) {
      if (controller === 'HUMAN' && slots[i].controller !== 'HUMAN' && humans >= mode.humans.max) {
        // Keyboard is full: the earliest other human hands over to this slot.
        const j = slots.findIndex((s, k) => k !== i && s.controller === 'HUMAN');
        if (j >= 0) slots[j].controller = 'CPU';
      }
      slots[i].controller = controller;
    }
    onChange(normalizeChoices(mode, { ...choices, slots }));
  };
  const room = getRoomType(choices.room);
  let ordinal = 0;
  const twoHumans = humans >= 2;
  return (
    <table className={css.roster}>
      <thead><tr><th>Team</th><th>Player</th><th>Weapon</th><th>Squad</th></tr></thead>
      <tbody>
        {choices.slots.map((s, i) => {
          const human = s.controller === 'HUMAN';
          if (human) ordinal++;
          const keys = !human ? '' : !twoHumans ? 'solo keys' : ordinal === 1 ? 'WASD' : 'arrows';
          const bots = choices.objective === 'SIEGE' ? 3 : choices.objective === 'TRAINING' && human ? 0 : choices.bots;
          const lastHuman = human && humans <= mode.humans.min;
          return (
            <tr key={i}>
              <td><TeamChip team={teams[i]} objective={choices.objective} /></td>
              <td>
                <div className={css.mini}>
                  <button type="button" className={css.miniBtn} aria-pressed={human} onClick={() => setSlot(i, 'HUMAN', null)}>
                    {human ? `P${ordinal}${keys ? ` · ${keys}` : ''}` : 'Human'}
                  </button>
                  {!mode.playersOnly && <button type="button" className={css.miniBtn} aria-pressed={!human} disabled={lastHuman} onClick={() => setSlot(i, 'CPU', null)}>CPU</button>}
                </div>
              </td>
              <td>
                <div className={css.mini}>
                  <select className={css.miniBtn} aria-label={`Weapon of slot ${i + 1}`} value={mode.blades ? slotBlade(bladesHere(), s, i) : weaponFor(s.character, room, s.weapon)} onChange={(e) => setSlot(i, null, e.target.value as WeaponId)}>
                    {mode.blades ? <BladeOptions rule={bladesHere()} /> : <WeaponOptions room={room} character={s.character} />}
                  </select>
                </div>
              </td>
              <td className={css.hint}>{bots ? `${bots} bot${bots === 1 ? '' : 's'}` : '—'}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Briefing + setup for one mode (INKDOM_Game_Modes_Plan.md §6). */
export default function ModeSetup({ mode, choices, career, onChange, onNext, onBack }: {
  mode: ModeDef; choices: ModeChoices; career: Career;
  onChange: (c: ModeChoices) => void; onNext: () => void; onBack: () => void;
}) {
  const errors = validateChoices(mode, choices);
  const band = BAND_COLOR[mode.category];
  const config = buildConfig(mode, choices);
  const fighters = config.players.reduce((n, p) => n + 1 + p.bots, 0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onBack(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);
  return (
    <div className={css.stage} style={{ '--band': band } as CSSProperties}>
      <SceneBackdrop />
      <div className={css.inner}>
        <header className={css.header}>
          <button className={css.back} onClick={onBack}>← MODES</button>
          <span className={css.wordmark}><span className={css.atk}>STIKA</span><span className={css.def}>BOOM</span></span>
          <span className={css.spacer} />
          <CareerStrip career={career} />
        </header>
        <div className={css.setup}>
          <aside className={`${css.panel} ${css.briefing}`}>
            <div className={css.briefTitle}>
              <span className={css.briefGlyph} aria-hidden="true">{mode.glyph}</span>
              <div>
                <div className={css.kicker} style={{ color: band }}>{mode.category === 'QUICK' ? 'Quick Play' : mode.category === 'STRATEGIC' ? 'Strategic Warfare' : 'Practice & Custom'}</div>
                <h1>{mode.title}</h1>
              </div>
            </div>
            <p className={css.briefDesc}>{mode.description}</p>
            <div className={css.sectionLabel}>Rules</div>
            <ul className={css.rules}>{mode.rules.map((r) => <li key={r}>{r}</li>)}</ul>
            <div className={css.sectionLabel}>Victory</div>
            <div className={css.victory}>{mode.victory}</div>
            <div className={css.sectionLabel}>Rewards</div>
            <RewardsTable mode={mode} />
          </aside>
          <section className={css.panel} aria-label="Battle setup">
            <ModeOptions mode={mode} choices={choices} onChange={onChange} />
            <div className={css.optRow}>
              <span className={css.optLabel}>Roster · {fighters} fighters</span>
              <Roster mode={mode} choices={choices} onChange={onChange} />
              <p className={css.hint}>
                {!mode.playersOnly && <>One human: {keyLine('solo')}. </>}Two humans share the keyboard: P1 {keyLine('localP1')}; P2 {keyLine('localP2')}.
                {mode.playersOnly ? ' For up to 16 against 16, play it on your home network or online: every player on their own computer.' : ' Empty slots are played by the CPU.'} Remap keys in Settings → Controls.
              </p>
            </div>
            {errors.length > 0 && <p className={css.error} role="alert">{errors.join(' · ')}</p>}
            <div className={css.actions}>
              {mode.online && (
                <Link className="btn" href={`/online?mode=${mode.id}`}>{mode.playersOnly ? 'Home network or online →' : 'Play online →'}</Link>
              )}
              <button className={css.start} onClick={onNext} disabled={errors.length > 0} autoFocus>CHOOSE FIGHTERS</button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
