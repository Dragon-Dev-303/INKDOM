'use client';

import { useState, type CSSProperties } from 'react';
import { BOT_TYPE_DEFS, getBotType, SQUAD_BUDGET, SQUAD_SLOTS, squadCost, type BotTypeDef, type BotTypeId } from '@/game/config/botTypes';
import { getWeapon } from '@/game/config/weapons';
import { TUNING } from '@/game/config/tuning';
import { TEAM_CSS_VAR } from '@/game/sim/teams';
import type { Team } from '@/game/sim/types';
import FighterFigure from './FighterFigure';
import css from './modes.module.css';

/** Real simulation values; the bar range covers every type. */
const STATS: { label: string; value: (b: BotTypeDef) => number; text: (b: BotTypeDef) => string; min: number; max: number }[] = [
  { label: 'Health', value: (b) => b.kit.hp, text: (b) => `${Math.round(TUNING.fighters.botHp * b.kit.hp)} HP`, min: 0.5, max: 1.6 },
  { label: 'Speed', value: (b) => b.kit.speed, text: (b) => `${Math.round(b.kit.speed * 100)}%`, min: 0.6, max: 1.35 },
  { label: 'Damage', value: (b) => b.kit.damage, text: (b) => `${Math.round(b.kit.damage * 100)}%`, min: 0.4, max: 1.35 },
  { label: 'Reach', value: (b) => b.kit.reach * b.kit.size, text: (b) => `${Math.round(b.kit.reach * b.kit.size * 100)}%`, min: 0.7, max: 1.4 },
];
const RESERVE = SQUAD_SLOTS - 1;

/** Pick a bot type for each squad slot, within the squad budget. */
export default function SquadPicker({ squad, team, starters = 3, onChange }: {
  squad: readonly BotTypeId[]; team: Team;
  /** Bots that start the battle; the last slot is always the first reinforcement. */
  starters?: number; onChange: (squad: BotTypeId[]) => void;
}) {
  const [active, setActive] = useState(0);
  const [hover, setHover] = useState<BotTypeId | null>(null);
  const cost = squadCost(squad);
  const shown = getBotType(hover ?? squad[active]);
  const slots = squad.map((_, i) => i).filter((i) => i < starters || i === RESERVE);
  /** Budget left if `id` replaced the active slot (negative = too expensive). */
  const leftWith = (id: BotTypeId) => SQUAD_BUDGET - cost + getBotType(squad[active]).cost - getBotType(id).cost;

  const choose = (id: BotTypeId) => {
    if (leftWith(id) < 0) return;
    onChange(squad.map((s, i) => (i === active ? id : s)));
    const next = slots[slots.indexOf(active) + 1];
    if (next !== undefined) setActive(next);
  };

  return (
    <div style={{ '--team': TEAM_CSS_VAR[team] } as CSSProperties}>
      <div className={css.slotStrip} role="group" aria-label="Squad slots">
        {slots.map((i) => (
          <button key={i} type="button" className={css.slotBtn} aria-pressed={i === active} onClick={() => setActive(i)}>
            <span className={css.slotWho}>{i === RESERVE ? 'Joins later' : `Bot ${i + 1}`}</span>
            <span>{getBotType(squad[i]).icon} {getBotType(squad[i]).name}</span>
          </button>
        ))}
        <span className={css.budget} aria-live="polite">Squad points {cost} / {SQUAD_BUDGET}</span>
      </div>
      <div className={css.pick}>
        <section className={`${css.panel} ${css.pickInfo}`} aria-label="Bot details">
          <div className={css.pickStage}>
            <FighterFigure key={shown.id} id={null} bot={shown.id} team={team} weapon={shown.weapon ?? 'SHORT_SWORD'} animate className={css.pickFigure} />
          </div>
          <div className={css.pickHead}><h2>{shown.name}</h2><span className={css.hint}>{shown.role}</span></div>
          <p className={css.pickTag}>{shown.description}</p>
          <dl className={css.stats}>
            {STATS.map((s) => (
              <div key={s.label}>
                <dt>{s.label}</dt>
                <dd className={css.statBar}><span style={{ width: `${Math.max(5, Math.min(100, ((s.value(shown) - s.min) / (s.max - s.min)) * 100))}%` }} /></dd>
                <dd>{s.text(shown)}</dd>
              </div>
            ))}
          </dl>
          <div className={css.victory}>{shown.ability}</div>
          <p className={css.hint}>Weapon: {shown.weapon ? getWeapon(shown.weapon).name : 'varies by slot'}. Costs {shown.cost} squad point{shown.cost === 1 ? '' : 's'}.</p>
        </section>
        <section aria-label="Bot types">
          <div className={css.fighters} onMouseLeave={() => setHover(null)}>
            {BOT_TYPE_DEFS.map((b) => {
              const over = leftWith(b.id) < 0;
              return (
                <button
                  key={b.id} type="button" data-card className={css.fighter} aria-pressed={squad[active] === b.id} aria-disabled={over}
                  aria-label={`${b.name}: ${b.role}. ${b.ability} Costs ${b.cost}.${over ? ' Not enough squad points.' : ''}`}
                  onClick={() => choose(b.id)} onMouseEnter={() => setHover(b.id)} onFocus={() => setHover(b.id)} onBlur={() => setHover(null)}
                >
                  <FighterFigure id={null} bot={b.id} team={team} weapon={b.weapon ?? 'SHORT_SWORD'} className={css.fighterFigure} />
                  <span className={css.fighterName}>{b.icon} {b.name}</span>
                  <span className={css.fighterRole}>{over ? `Needs ${-leftWith(b.id)} more` : `${b.cost} pt${b.cost === 1 ? '' : 's'}`}</span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
