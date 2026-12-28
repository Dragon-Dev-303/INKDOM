'use client';

import { useRef, useState, type CSSProperties } from 'react';
import { CHARACTERS, getCharacter, type CharacterDef, type CharacterId } from '@/game/config/characters';
import { getMove } from '@/game/combat/moves';
import { formatInputs, listMoveDocs } from '@/game/combat/movelist';
import { DEFAULT_BINDINGS } from '@/game/config/controls';
import { getStyle, STYLES, type StyleId } from '@/game/config/styles';
import { getRoomType, roomWeapon } from '@/game/config/rooms';
import { TUNING } from '@/game/config/tuning';
import { slotBlade, slotTeams } from '@/game/modes/build';
import type { ModeChoices, ModeDef } from '@/game/modes/types';
import type { WeaponId } from '@/game/sim/types';
import { TEAM_CSS_VAR } from '@/game/sim/teams';
import FighterFigure from './FighterFigure';
import { BAND_COLOR, useCardGrid } from './ModeSelect';
import { TeamChip } from './ModeSetup';
import { BladeButtons, bladesHere } from './SkillList';
import { WeaponButtons } from './WeaponPicker';
import css from './modes.module.css';

/** Stat rows: the real values the simulation uses, with the bar range covering every type. */
const STATS: { label: string; value: (c: CharacterDef) => number; text: (c: CharacterDef) => string; min: number; max: number }[] = [
  { label: 'Health', value: (c) => c.kit.hp, text: (c) => `${Math.round(TUNING.fighters.bossHp * c.kit.hp)} HP`, min: 0.6, max: 1.2 },
  { label: 'Speed', value: (c) => c.kit.speed, text: (c) => `${Math.round(c.kit.speed * 100)}%`, min: 0.6, max: 1.2 },
  { label: 'Damage', value: (c) => c.kit.damage, text: (c) => `${Math.round(c.kit.damage * 100)}%`, min: 0.7, max: 1.15 },
  { label: 'Reach', value: (c) => c.kit.reach * c.kit.size, text: (c) => `${Math.round(c.kit.reach * c.kit.size * 100)}%`, min: 0.7, max: 1.2 },
];
const DIFFICULTY = ['', 'Easy to play', 'Medium', 'Hard to master'];

/** " Shoulder throw (U), …": the moves a fighting method adds, with their solo keys. */
const styleMoves = (id: StyleId) => {
  const list = listMoveDocs().filter((d) => getMove(d.id)?.requires?.style === id);
  return list.length ? ` ${list.map((d) => `${d.name} (${formatInputs(d.inputs, DEFAULT_BINDINGS.solo)})`).join(', ')}.` : '';
};

/** Fighter type selection: one pick per boss slot, humans first (between setup and the battle). */
export default function FighterSelect({ mode, choices, nextLabel, onPick, onWeapon, onStyle, onStart, onBack }: {
  mode: ModeDef; choices: ModeChoices; nextLabel: string;
  onPick: (slot: number, id: CharacterId | undefined) => void; onWeapon: (slot: number, id: WeaponId) => void; onStyle: (slot: number, id: StyleId) => void; onStart: () => void; onBack: () => void;
}) {
  const teams = slotTeams(choices.teamCount, choices.slotsPerTeam);
  const humans = choices.slots.flatMap((s, i) => (s.controller === 'HUMAN' ? [i] : []));
  const [active, setActive] = useState(humans[0] ?? 0);
  const [locked, setLocked] = useState<readonly number[]>([]);
  /** Card under the pointer or focus; undefined = none, null = the random card. */
  const [hover, setHover] = useState<CharacterId | null | undefined>(undefined);
  const gridRef = useCardGrid(onBack);
  const startRef = useRef<HTMLButtonElement>(null);

  const slot = choices.slots[active];
  const team = teams[active];
  const training = choices.objective === 'TRAINING';
  const blankName = training && slot.controller === 'CPU' ? 'Plain dummy' : 'Random';
  const slotName = (i: number) => (choices.slots[i].controller === 'HUMAN' ? `P${humans.indexOf(i) + 1}` : training ? 'Dummy' : `CPU ${choices.slots.slice(0, i + 1).filter((s) => s.controller === 'CPU').length}`);
  const style = mode.blades ? undefined : slot.style ?? (slot.controller === 'HUMAN' ? 'street' : undefined);
  const shown = getCharacter(hover === undefined ? slot.character : hover);

  const choose = (id: CharacterId | undefined) => {
    onPick(active, id);
    setHover(undefined);
    const done = locked.includes(active) ? locked : [...locked, active];
    setLocked(done);
    if (slot.controller !== 'HUMAN') return;
    const next = humans.find((i) => !done.includes(i));
    if (next !== undefined) setActive(next);
    else startRef.current?.focus();
  };

  const room = getRoomType(choices.room);
  const weapon = mode.blades ? slotBlade(bladesHere(), slot, active) : roomWeapon(room, slot.weapon);
  return (
    <div className={css.stage} style={{ '--band': BAND_COLOR[mode.category], '--team': TEAM_CSS_VAR[team] } as CSSProperties}>
      <div className={css.inner} ref={gridRef}>
        <header className={css.header}>
          <button className={css.back} onClick={onBack}>← SETUP</button>
          <span className={css.wordmark}><span className={css.atk}>INK</span><span className={css.def}>DOM</span></span>
          <span className={css.spacer} />
          <span className={css.kicker}>{mode.title}</span>
        </header>
        <h1 className={css.pickTitle} aria-live="polite"><span>{slotName(active)}</span> choose your fighter</h1>

        <div className={css.slotStrip} role="group" aria-label="Fighter slots">
          {choices.slots.map((s, i) => {
            const c = getCharacter(s.character);
            return (
              <button
                key={i} type="button" className={css.slotBtn} aria-pressed={i === active}
                style={{ '--team': TEAM_CSS_VAR[teams[i]] } as CSSProperties}
                onClick={() => { setActive(i); setHover(undefined); }}
              >
                <span className={css.slotWho}>{slotName(i)}</span>
                <span>{c ? `${c.icon} ${c.name}` : training && s.controller === 'CPU' ? 'Plain' : '? Random'}</span>
              </button>
            );
          })}
        </div>

        <div className={css.pick}>
          <section className={`${css.panel} ${css.pickInfo}`} aria-label="Fighter details">
            <div className={css.pickStage}>
              <FighterFigure key={`${shown?.id ?? 'random'}-${weapon}-${style}`} id={shown?.id ?? null} team={team} weapon={weapon} style={style} animate className={css.pickFigure} />
              <TeamChip team={team} objective={choices.objective} />
            </div>
            <div className={css.pickHead}>
              <h2>{shown ? shown.name : blankName}</h2>
              <span className={css.hint}>{shown ? `${shown.role} · ${DIFFICULTY[shown.difficulty]}` : ''}</span>
            </div>
            {shown ? (
              <>
                <p className={css.pickTag}>{shown.tagline}</p>
                <dl className={css.stats}>
                  {STATS.map((s) => (
                    <div key={s.label}>
                      <dt>{s.label}</dt>
                      <dd className={css.statBar}><span style={{ width: `${Math.max(5, Math.min(100, ((s.value(shown) - s.min) / (s.max - s.min)) * 100))}%` }} /></dd>
                      <dd>{s.text(shown)}</dd>
                    </div>
                  ))}
                </dl>
                <div className={css.victory}><b>{shown.passive.name}.</b> {shown.passive.text}</div>
                <p className={css.hint}>{style && style !== 'street' ? `Shown: ${getMove(getStyle(style).showMove)?.name}. ` : weapon === 'FISTS' ? `Shown: ${getMove(shown.showMove)?.name}. ` : ''}Every fighter has the full move list.</p>
              </>
            ) : (
              <p className={css.pickTag}>
                {blankName === 'Random' ? 'A fighter is drawn when the battle starts.' : 'Standard health and no passive, so damage numbers stay comparable.'}
              </p>
            )}
          </section>

          <section aria-label="Fighters">
            {mode.blades ? <BladeButtons rule={bladesHere()} weapon={weapon} label={slotName(active)} onPick={(w) => onWeapon(active, w)} /> : choices.objective === 'ROUNDS' ? <p className={css.hint}>{choices.arms === 'RANDOM' ? '🎲 Every round hands out random weapons.' : '💰 You buy your weapons before every round.'}</p> : <WeaponButtons room={room} weapon={weapon} label={slotName(active)} onPick={(w) => onWeapon(active, w)} />}
            {!mode.blades && <div className={css.weapons} role="group" aria-label={`Fighting method for ${slotName(active)}`}>
              {STYLES.map((s) => (
                <button key={s.id} type="button" className={css.miniBtn} aria-pressed={style === s.id} title={s.blurb} onClick={() => onStyle(active, s.id)}>{s.icon} {s.name}</button>
              ))}
              <span className={css.hint}>{style ? `${getStyle(style).blurb}${styleMoves(style)}` : 'Fighting method: drawn when the battle starts.'}</span>
            </div>}
            <div className={css.fighters} onMouseLeave={() => setHover(undefined)}>
              {CHARACTERS.map((c) => (
                <button
                  key={c.id} type="button" data-card className={css.fighter} aria-pressed={slot.character === c.id}
                  aria-label={`${c.name}: ${c.role}. ${c.passive.text}`}
                  onClick={() => choose(c.id)} onMouseEnter={() => setHover(c.id)} onFocus={() => setHover(c.id)} onBlur={() => setHover(undefined)}
                >
                  <FighterFigure id={c.id} team={team} weapon={weapon} className={css.fighterFigure} />
                  <span className={css.fighterName}>{c.name}</span>
                  <span className={css.fighterRole}>{c.role}</span>
                </button>
              ))}
              <button
                type="button" data-card className={`${css.fighter} ${css.fighterRandom}`} aria-pressed={!slot.character}
                onClick={() => choose(undefined)} onMouseEnter={() => setHover(null)} onFocus={() => setHover(null)} onBlur={() => setHover(undefined)}
              >
                <span className={css.fighterGlyph} aria-hidden="true">?</span>
                <span className={css.fighterName}>{blankName}</span>
              </button>
            </div>
            <div className={css.actions}>
              <span className={css.hint}>Arrow keys to browse, Enter to pick, Esc to go back.</span>
              <button ref={startRef} className={css.start} onClick={onStart}>{nextLabel}</button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
