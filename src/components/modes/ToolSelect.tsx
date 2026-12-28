'use client';

import { useState, type CSSProperties } from 'react';
import { isLoadout, loadoutCost, LOADOUT_MAX, SHOP, TOOLS, toolIndex, toolSold, type ToolId } from '@/game/config/tools';
import { bindingLabel, DEFAULT_BINDINGS } from '@/game/config/controls';
import { buildConfig, slotTeams } from '@/game/modes/build';
import type { ModeChoices, ModeDef } from '@/game/modes/types';
import { TEAM_CSS_VAR } from '@/game/sim/teams';
import type { ObjectiveKind, Team } from '@/game/sim/types';
import { BAND_COLOR, useCardGrid } from './ModeSelect';
import SceneBackdrop from '@/components/fx/SceneBackdrop';
import css from './modes.module.css';

/** Shelf of battle tools for one player, paid from the starting coins. */
export function ToolPicker({ tools, objective, team, bots, onChange }: {
  tools: readonly ToolId[]; objective: ObjectiveKind; team: Team; bots: number; onChange: (tools: ToolId[]) => void;
}) {
  const left = SHOP.startCoins - loadoutCost(tools);
  const shelf = TOOLS.filter((t) => toolSold(t, objective, team, bots));
  const remove = (id: ToolId) => {
    const i = tools.lastIndexOf(id);
    if (i >= 0) onChange(tools.filter((_, n) => n !== i));
  };
  return (
    <div style={{ '--team': TEAM_CSS_VAR[team] } as CSSProperties}>
      <div className={css.slotStrip}>
        <span className={css.budget} style={{ marginLeft: 0 }} aria-live="polite">🪙 {left} coins left</span>
        {tools.map((id, i) => {
          const t = TOOLS[toolIndex(id)];
          return <button key={`${id}${i}`} type="button" className={css.slotBtn} onClick={() => onChange(tools.filter((_, n) => n !== i))} aria-label={`Give back ${t.name}`}>{t.icon} {t.name} ✕</button>;
        })}
        {!tools.length && <span className={css.hint}>Nothing bought yet. Coins you keep can be spent during the battle.</span>}
      </div>
      <div className={css.fighters}>
        {shelf.map((t) => {
          const have = tools.filter((id) => id === t.id).length;
          const can = isLoadout([...tools, t.id]);
          const why = can ? '' : have >= t.max ? 'Maximum reached' : tools.length >= LOADOUT_MAX ? 'Bag is full' : `Needs ${t.cost - left} more coins`;
          return (
            <div key={t.id} className={css.tool}>
              <button
                type="button" data-card className={css.fighter} aria-disabled={!can} onClick={() => { if (can) onChange([...tools, t.id]); }}
                aria-label={`Buy ${t.name} for ${t.cost} coins. ${t.text} ${why}`}
              >
                <span className={css.toolIcon} aria-hidden="true">{t.icon}</span>
                <span className={css.fighterName}>{t.name}{have ? ` ×${have}` : ''}</span>
                <span className={css.fighterRole}>{t.text}</span>
                <strong>{why || `🪙 ${t.cost}`}</strong>
              </button>
              {have > 0 && <button type="button" className="btn small" onClick={() => remove(t.id)}>Give one back</button>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The shop before the battle, one shelf per human player. */
export default function ToolSelect({ mode, choices, onPick, onStart, onBack }: {
  mode: ModeDef; choices: ModeChoices; onPick: (slot: number, tools: ToolId[]) => void; onStart: () => void; onBack: () => void;
}) {
  const players = buildConfig(mode, choices).players;
  const teams = slotTeams(choices.teamCount, choices.slotsPerTeam);
  const humans = choices.slots.flatMap((s, i) => (s.controller === 'HUMAN' ? [i] : []));
  const [active, setActive] = useState(humans[0] ?? 0);
  const gridRef = useCardGrid(onBack);
  const keys = DEFAULT_BINDINGS[humans.length > 1 ? (humans.indexOf(active) === 1 ? 'localP2' : 'localP1') : 'solo'];
  return (
    <div className={css.stage} style={{ '--band': BAND_COLOR[mode.category] } as CSSProperties}>
      <SceneBackdrop />
      <div className={css.inner} ref={gridRef}>
        <header className={css.header}>
          <button className={css.back} onClick={onBack}>← BACK</button>
          <span className={css.wordmark}><span className={css.atk}>STIKA</span><span className={css.def}>BOOM</span></span>
          <span className={css.spacer} />
          <span className={css.kicker}>{mode.title}</span>
        </header>
        <h1 className={css.pickTitle} style={{ '--team': TEAM_CSS_VAR[teams[active]] } as CSSProperties} aria-live="polite"><span>P{humans.indexOf(active) + 1}</span> battle shop</h1>
        {humans.length > 1 && (
          <div className={css.slotStrip} role="group" aria-label="Players">
            {humans.map((i, n) => (
              <button key={i} type="button" className={css.slotBtn} aria-pressed={i === active} style={{ '--team': TEAM_CSS_VAR[teams[i]] } as CSSProperties} onClick={() => setActive(i)}>
                <span className={css.slotWho}>P{n + 1}</span>
                <span>{(choices.slots[i].tools ?? []).map((id) => TOOLS[toolIndex(id)].icon).join(' ') || 'No tools'}</span>
              </button>
            ))}
          </div>
        )}
        <ToolPicker tools={choices.slots[active].tools ?? []} objective={choices.objective} team={teams[active]} bots={players[active].bots} onChange={(t) => onPick(active, t)} />
        <div className={css.actions}>
          <span className={css.hint}>
            In the battle: {bindingLabel(keys, 'shop')} opens the shop, {bindingLabel(keys, 'useTool')} uses a tool, {bindingLabel(keys, 'nextTool')} picks the next one.
            KOs and broken doors earn coins.
          </span>
          <button className={css.start} onClick={onStart}>START BATTLE</button>
        </div>
      </div>
    </div>
  );
}
