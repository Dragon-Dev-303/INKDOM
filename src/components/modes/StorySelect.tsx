'use client';

import { type CSSProperties } from 'react';
import type { Career } from '@/game/career';
import { AI_LEVELS, type AiLevel, type MapId } from '@/game/sim/types';
import { STORIES } from '@/game/story/catalog';
import { HighlightBadge, useHighlights } from '@/components/Highlight';
import { BAND_COLOR, CareerStrip, useCardGrid } from './ModeSelect';
import css from './modes.module.css';

/** The ten stories: pick one and go. The ones still being written show what they will be about. */
export default function StorySelect({ career, ai, onAi, onPlay, onBack }: {
  career: Career; ai: AiLevel; onAi: (ai: AiLevel) => void; onPlay: (map: MapId) => void; onBack: () => void;
}) {
  const ref = useCardGrid(onBack);
  const marks = useHighlights();
  const band = { '--band': BAND_COLOR.STORY } as CSSProperties;
  return (
    <div className={css.stage} style={band}>
      <div className={css.inner} ref={ref}>
        <header className={css.header}>
          <button className={css.back} onClick={onBack}>← MODES</button>
          <span className={css.wordmark}><span className={css.atk}>INK</span><span className={css.def}>DOM</span></span>
          <span className={css.spacer} />
          <CareerStrip career={career} />
        </header>
        <section className={css.hero}>
          <div className={css.kicker}>Ten funny adventures</div>
          <h1 className={css.heroTitle}>Story Mode</h1>
          <p className={css.heroSub}>One long road: forward, up and down. The world and your weapon change on the way, and a big boss waits at the end.</p>
          <div className={css.actions} style={{ justifyContent: 'flex-start' }} role="group" aria-label="Difficulty">
            <span className="muted small">Difficulty</span>
            {AI_LEVELS.map((l) => <button key={l} className={l === ai ? 'btn primary' : 'btn'} aria-pressed={l === ai} onClick={() => onAi(l)}>{l}</button>)}
          </div>
        </section>
        <div className={css.grid}>
          {STORIES.map((s, i) => (
            <button key={s.id} data-card={s.story ? true : undefined} className={css.card} style={{ ...band, ...(s.story ? {} : { opacity: 0.55, cursor: 'default' }) }}
              disabled={!s.story} onClick={() => s.story && onPlay(s.story.map)} aria-label={`Story ${i + 1}: ${s.title}${s.story ? '' : ' (coming soon)'}`}>
              <span className={css.glyph} aria-hidden="true">{s.icon}</span>
              <span className={css.cardTop}><HighlightBadge items={marks} kind="story" id={s.id} /><span className={`${css.badge} ${s.story ? css.badgeOnline : css.badgeLocal}`}>{s.story ? 'Play now' : 'Coming soon'}</span></span>
              <h3 className={css.cardTitle}>{i + 1}. {s.title}</h3>
              <p className={css.cardTag}>{s.blurb}</p>
              <p className="muted small" style={{ margin: 0, position: 'relative' }}>{s.road}</p>
              <span className={css.chips}><span className={css.chip}>Boss: {s.boss}</span></span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
