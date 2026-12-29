'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { levelProgress, type Career } from '@/game/career';
import { fmtDuration, OBJECTIVE_INFO } from '@/game/modes/build';
import { modesByCategory } from '@/game/modes/registry';
import type { ModeCategory, ModeDef, ModeId } from '@/game/modes/types';
import { HighlightBadge, useHighlights } from '@/components/Highlight';
import ModeArt from '@/components/fx/ModeArt';
import SceneBackdrop from '@/components/fx/SceneBackdrop';
import css from './modes.module.css';

export const BAND_COLOR: Record<ModeCategory, string> = {
  STORY: 'var(--amber)',
  QUICK: 'var(--attacker)',
  STRATEGIC: 'var(--defender)',
  PRACTICE: 'var(--accent)',
};

/** "1v1", "2v2 + 2 bots each", … */
export function layoutLabel(m: ModeDef): string {
  if (m.id === 'story') return '20 stories';
  if (m.id === 'training') return 'Solo vs dummies';
  if (m.id === 'vs-ai') return 'You vs CPU';
  if (m.id === 'custom') return 'Up to 32 players';
  const per = m.slotsPerTeam[0];
  const base = m.teamCounts[0] === 4 ? `${m.teamCounts[0]}-way FFA` : m.slotsPerTeam.length > 1 ? `${per}v${per} to ${m.slotsPerTeam.at(-1)}v${m.slotsPerTeam.at(-1)}` : `${per}v${per}`;
  const bots = Math.max(...m.bots);
  return bots ? `${base} + ${m.bots.length > 1 ? `0–${bots}` : bots} bot${bots === 1 ? '' : 's'} each` : base;
}

export function CareerStrip({ career }: { career: Career }) {
  const lp = levelProgress(career.xp);
  return (
    <div className={css.career} aria-label={`Level ${lp.level}, ${career.xp} XP`}>
      <div className={css.level}>{lp.level}</div>
      <div className={css.xpCol}>
        <span className={css.xpLabel}>Level {lp.level} · {career.xp.toLocaleString('en-US')} XP</span>
        <div className={css.xpBar}><div className={css.xpFill} style={{ width: `${Math.round((lp.into / lp.needed) * 100)}%` }} /></div>
      </div>
      <span className={css.careerStats}><b>{career.matches}</b> battles · <b>{career.wins}</b> wins</span>
    </div>
  );
}

/** Arrow-key navigation over a grid of cards (rows detected from layout). */
export function useCardGrid(onBack: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  // Kept in a ref so a re-render of the parent does not move the focus back to the first card.
  const back = useRef(onBack);
  useEffect(() => { back.current = onBack; });
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    (root.querySelector<HTMLElement>('[data-card][aria-pressed="true"]') ?? root.querySelector<HTMLElement>('[data-card]'))?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); back.current(); return; }
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
      const cards = Array.from(root.querySelectorAll<HTMLElement>('[data-card]'));
      const i = cards.indexOf(document.activeElement as HTMLElement);
      if (i < 0) { cards[0]?.focus(); e.preventDefault(); return; }
      e.preventDefault();
      if (e.key === 'ArrowLeft') { cards[Math.max(0, i - 1)].focus(); return; }
      if (e.key === 'ArrowRight') { cards[Math.min(cards.length - 1, i + 1)].focus(); return; }
      const me = cards[i].getBoundingClientRect();
      const down = e.key === 'ArrowDown';
      const rows = cards.filter((c) => {
        const r = c.getBoundingClientRect();
        return down ? r.top > me.top + 4 : r.top < me.top - 4;
      });
      if (!rows.length) return;
      const rowTop = down ? Math.min(...rows.map((c) => c.getBoundingClientRect().top)) : Math.max(...rows.map((c) => c.getBoundingClientRect().top));
      const row = rows.filter((c) => Math.abs(c.getBoundingClientRect().top - rowTop) < 4);
      const cx = me.left + me.width / 2;
      row.sort((a, b) => Math.abs(a.getBoundingClientRect().left + a.getBoundingClientRect().width / 2 - cx) - Math.abs(b.getBoundingClientRect().left + b.getBoundingClientRect().width / 2 - cx));
      row[0].focus();
      row[0].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return ref;
}

/** Game mode selection (INKDOM_Game_Modes_Plan.md §6). */
export default function ModeSelect({ career, onPick, onBack }: { career: Career; onPick: (id: ModeId) => void; onBack: () => void }) {
  const ref = useCardGrid(onBack);
  const marks = useHighlights();
  return (
    <div className={css.stage}>
      <SceneBackdrop />
      <div className={css.inner} ref={ref}>
        <header className={css.header}>
          <button className={css.back} onClick={onBack}>← LOBBY</button>
          <span className={css.wordmark}><span className={css.atk}>STIKA</span><span className={css.def}>BOOM</span></span>
          <span className={css.spacer} />
          <CareerStrip career={career} />
        </header>
        <section className={css.hero}>
          <div className={css.kicker}>Choose your battle</div>
          <h1 className={css.heroTitle}>Game Modes</h1>
          <p className={css.heroSub}>Same fighters, same combos, fifteen ways to fight and twenty stories. Pick a mode, set the battlefield, and take it.</p>
        </section>
        {modesByCategory().map((band, bi) => (
          <section key={band.category} className={css.band} style={{ '--band': BAND_COLOR[band.category] } as CSSProperties} aria-labelledby={`band-${band.category}`}>
            <div className={css.bandHead}>
              <span className={css.bandIndex}>0{bi + 1}</span>
              <h2 id={`band-${band.category}`} className={css.bandTitle}>{band.title}</h2>
              <span className={css.bandSub}>{band.subtitle}</span>
            </div>
            <div className={css.grid}>
              {band.modes.map((m) => {
                const rec = career.modes[m.id];
                const obj = m.objectives.length > 1 ? 'Choose objective' : OBJECTIVE_INFO[m.objectives[0]].label;
                return (
                  <button
                    key={m.id}
                    data-card
                    className={css.card}
                    style={{ '--band': BAND_COLOR[band.category] } as CSSProperties}
                    onClick={() => onPick(m.id)}
                    aria-label={`${m.title}: ${m.tagline}`}
                  >
                    <span className={css.scene}><ModeArt scene={m.id} /></span>
                    <span className={css.cardTop}>
                      <HighlightBadge items={marks} kind="mode" id={m.id} />
                      {m.online ? <span className={`${css.badge} ${css.badgeOnline}`}>Online{m.online.quick ? '' : ' rooms'}</span> : <span className={`${css.badge} ${css.badgeLocal}`}>Local</span>}
                      {!m.ranked && <span className={`${css.badge} ${css.badgeUnranked}`}>Unranked</span>}
                    </span>
                    <h3 className={css.cardTitle}>{m.title}</h3>
                    <p className={css.cardTag}>{m.tagline}</p>
                    <span className={css.chips}>
                      <span className={css.chip}>{layoutLabel(m)}</span>
                      <span className={css.chip}>{m.defaultDuration > 0 ? fmtDuration(m.defaultDuration) : 'No timer'}</span>
                      <span className={css.chip}>{obj}</span>
                    </span>
                    {rec && <span className={css.record}><b>{rec.played}</b> played · <b>{rec.wins}</b> won · best <b>{rec.bestXp}</b> XP</span>}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
