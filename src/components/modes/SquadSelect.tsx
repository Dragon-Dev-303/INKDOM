'use client';

import { useState, type CSSProperties } from 'react';
import { DEFAULT_SQUAD, getBotType, type BotTypeId } from '@/game/config/botTypes';
import { TUNING } from '@/game/config/tuning';
import { buildConfig, slotTeams } from '@/game/modes/build';
import type { ModeChoices, ModeDef } from '@/game/modes/types';
import { TEAM_CSS_VAR } from '@/game/sim/teams';
import { BAND_COLOR, useCardGrid } from './ModeSelect';
import SquadPicker from './SquadPicker';
import SceneBackdrop from '@/components/fx/SceneBackdrop';
import css from './modes.module.css';

/** Does any boss in this setup lead bots whose type can be chosen? */
export const hasSquads = (mode: ModeDef, c: ModeChoices): boolean =>
  c.objective !== 'TRAINING' && buildConfig(mode, c).players.some((p) => p.bots > 0);

/** Bot types for every boss with a squad (between fighter selection and the battle). */
export default function SquadSelect({ mode, choices, onPick, nextLabel, onStart, onBack }: {
  mode: ModeDef; choices: ModeChoices;
  onPick: (slot: number, squad: BotTypeId[] | undefined) => void; nextLabel: string; onStart: () => void; onBack: () => void;
}) {
  const players = buildConfig(mode, choices).players;
  const teams = slotTeams(choices.teamCount, choices.slotsPerTeam);
  const humans = choices.slots.flatMap((s, i) => (s.controller === 'HUMAN' ? [i] : []));
  const withBots = players.flatMap((p, i) => (p.bots > 0 ? [i] : []));
  const [active, setActive] = useState(humans.find((i) => withBots.includes(i)) ?? withBots[0]);
  const gridRef = useCardGrid(onBack);
  const slot = choices.slots[active];
  const cpu = slot.controller === 'CPU';
  const name = (i: number) => (choices.slots[i].controller === 'HUMAN' ? `P${humans.indexOf(i) + 1}` : `CPU ${choices.slots.slice(0, i + 1).filter((s) => s.controller === 'CPU').length}`);

  return (
    <div className={css.stage} style={{ '--band': BAND_COLOR[mode.category] } as CSSProperties}>
      <SceneBackdrop />
      <div className={css.inner} ref={gridRef}>
        <header className={css.header}>
          <button className={css.back} onClick={onBack}>← FIGHTERS</button>
          <span className={css.wordmark}><span className={css.atk}>STIKA</span><span className={css.def}>BOOM</span></span>
          <span className={css.spacer} />
          <span className={css.kicker}>{mode.title}</span>
        </header>
        <h1 className={css.pickTitle} style={{ '--team': TEAM_CSS_VAR[teams[active]] } as CSSProperties} aria-live="polite"><span>{name(active)}</span> choose your bots</h1>
        {withBots.length > 1 && (
          <div className={css.slotStrip} role="group" aria-label="Squad leaders">
            {withBots.map((i) => (
              <button
                key={i} type="button" className={css.slotBtn} aria-pressed={i === active}
                style={{ '--team': TEAM_CSS_VAR[teams[i]] } as CSSProperties} onClick={() => setActive(i)}
              >
                <span className={css.slotWho}>{name(i)}</span>
                <span>{choices.slots[i].squad?.slice(0, players[i].bots).map((b) => getBotType(b).icon).join(' ') ?? (choices.slots[i].controller === 'CPU' ? '? Random' : DEFAULT_SQUAD.slice(0, players[i].bots).map((b) => getBotType(b).icon).join(' '))}</span>
              </button>
            ))}
          </div>
        )}
        {cpu && !slot.squad ? (
          <div className={`${css.panel} ${css.randomSquad}`}>
            <p>This CPU boss gets a random squad when the battle starts.</p>
            <button type="button" className="btn" onClick={() => onPick(active, [...DEFAULT_SQUAD])}>Choose its bots</button>
          </div>
        ) : (
          <SquadPicker key={active} squad={slot.squad ?? DEFAULT_SQUAD} team={teams[active]} starters={players[active].bots} onChange={(s) => onPick(active, s)} />
        )}
        <div className={css.actions}>
          {cpu && slot.squad && <button type="button" className="btn" onClick={() => onPick(active, undefined)}>Random squad</button>}
          <span className={css.hint}>During the battle you can call {choices.slotsPerTeam >= 3 ? "1 more bot" : `${TUNING.reinforcements.perMatch} more bots`}, starting with the “Joins later” type.</span>
          <button className={css.start} onClick={onStart}>{nextLabel}</button>
        </div>
      </div>
    </div>
  );
}
