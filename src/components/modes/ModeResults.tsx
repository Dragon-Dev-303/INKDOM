'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { CountUp } from '@/components/fx/CountUp';
import { fx } from '@/components/fx/fx';
import SceneBackdrop from '@/components/fx/SceneBackdrop';
import { levelFor, levelProgress, type Career } from '@/game/career';
import { getCharacter } from '@/game/config/characters';
import { OBJECTIVE_INFO } from '@/game/modes/build';
import type { ModeDef, Reward } from '@/game/modes/types';
import type { MatchResults } from '@/game/sim/match';
import { playerLabel, TEAM_COLOR_NAME, TEAM_CSS_VAR, TEAM_SHAPE } from '@/game/sim/teams';
import type { MatchConfig, Team } from '@/game/sim/types';
import { BAND_COLOR } from './ModeSelect';
import FighterFigure from './FighterFigure';
import css from './modes.module.css';

export interface RewardInfo { reward: Reward; before: Career; after: Career }

function reasonText(r: MatchResults): string {
  if (r.objective === 'TRAINING') return 'Training session complete';
  if (r.objective === 'STORY') return r.winner ? 'The big boss is beaten. The end… for now.' : 'To be continued…';
  if (r.objective === 'SIEGE') return r.reason === 'CAPTURE' ? 'Flag captured' : 'Building held';
  if (r.reason === 'SCORE') return `${OBJECTIVE_INFO[r.objective].label}: score limit reached`;
  return `${OBJECTIVE_INFO[r.objective].label}: time up`;
}

export function teamTitle(r: MatchResults, team: Team, config: Pick<MatchConfig, 'players' | 'rules'>, names?: readonly (string | null)[]): string {
  if (r.objective === 'SIEGE') return team === 'ATTACKER' ? 'ATTACKERS' : 'DEFENDERS';
  const slots = config.players.map((p, i) => ({ p, i })).filter((x) => x.p.team === team);
  if (r.teams.length > 2 && slots.length === 1) return playerLabel({ config: config as MatchConfig }, slots[0].i, names);
  return TEAM_COLOR_NAME[team];
}

/** Headline for the viewer: VICTORY/DEFEAT/DRAW for one human, else the winning team. */
export function headline(r: MatchResults, config: Pick<MatchConfig, 'players' | 'rules'>, me: number | null, names?: readonly (string | null)[]): { word: string; color: string } {
  if (r.objective === 'TRAINING') return { word: 'SESSION OVER', color: 'var(--text)' };
  if (me !== null && config.players[me]) {
    const myTeam = config.players[me].team;
    if (r.winner === myTeam) return { word: 'VICTORY', color: TEAM_CSS_VAR[myTeam] };
    if (r.winner === null) return { word: 'DRAW', color: 'var(--text)' };
    return { word: 'DEFEAT', color: 'var(--muted)' };
  }
  if (!r.winner) return { word: 'DRAW', color: 'var(--text)' };
  const title = teamTitle(r, r.winner, config, names);
  return { word: `${title} ${r.objective === 'SIEGE' ? 'WIN' : 'WINS'}`, color: TEAM_CSS_VAR[r.winner] };
}

const fighterName = (config: Pick<MatchConfig, 'players'>, player: number) => {
  const c = getCharacter(config.players[player]?.character);
  return c ? ` · ${c.name}` : '';
};

export function Scoreboard({ results, config, me, names }: {
  results: MatchResults; config: Pick<MatchConfig, 'players' | 'rules'>; me: number | null; names?: readonly (string | null)[];
}) {
  const unit = results.objective === 'SIEGE' ? 'KOs' : OBJECTIVE_INFO[results.objective].unit;
  const teams = [...results.teams].sort((a, b) => results.score[b] - results.score[a]);
  return (
    <>
      {teams.map((t) => (
        <div key={t} className={css.teamBlock}>
          <div className={css.teamHead} style={{ color: TEAM_CSS_VAR[t] }}>
            <span>{TEAM_SHAPE[t]} {teamTitle(results, t, config, names)}{results.winner === t ? ' · WINNER' : ''}</span>
            <span className={css.teamScore}>{Math.floor(results.score[t])} <span className="small muted">{unit}</span></span>
          </div>
          <table className={css.board}>
            <thead><tr><th>Boss</th><th>KOs</th><th>Deaths</th><th>Damage</th><th>Squad KOs</th></tr></thead>
            <tbody>
              {results.players.filter((p) => p.team === t).map((p) => (
                <tr key={p.player} className={p.player === me ? css.you : undefined}>
                  <td>{playerLabel({ config: config as MatchConfig }, p.player, names)}{p.player === me ? ' (you)' : ''}{fighterName(config, p.player)}</td>
                  <td>{p.kos}</td><td>{p.deaths}</td><td>{p.damage}</td><td>{p.squadKos}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}

export function RewardPanel({ mode, info }: { mode: ModeDef; info: RewardInfo | null }) {
  if (!mode.ranked) return <p className="muted small">Custom battles are unranked: no XP.</p>;
  if (!info) return <p className="muted small">No human player in this battle: no XP.</p>;
  return <Earned info={info} />;
}

/** The XP of this battle: the number runs up and the bar grows from where it was. */
function Earned({ info }: { info: RewardInfo }) {
  const { reward, before, after } = info;
  const lp = levelProgress(after.xp);
  const old = levelProgress(before.xp);
  const [grown, setGrown] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setGrown(true), 500); return () => window.clearTimeout(t); }, []);
  const part = (l: { into: number; needed: number }) => Math.round((l.into / l.needed) * 100);
  const width = grown ? part(lp) : lp.level > old.level ? 0 : part(old);
  const levelUp = levelFor(after.xp) > levelFor(before.xp);
  return (
    <>
      <div className={css.xpTotal}><CountUp value={reward.xp} prefix="+" ms={1300} /> XP</div>
      {levelUp && <div className={css.levelUp}>LEVEL UP · {lp.level}</div>}
      <table className={css.rewardTable}>
        <tbody>
          {reward.lines.map((l, i) => <tr key={i}><td>{l.label}</td><td>{l.xp >= 0 ? '+' : ''}{l.xp}</td></tr>)}
        </tbody>
      </table>
      <div style={{ marginTop: 12 }}>
        <span className={css.xpLabel}>Level {lp.level} · {lp.into}/{lp.needed} XP to next</span>
        <div className={css.xpBar}><div className={css.xpFill} style={{ width: `${width}%` }} /></div>
      </div>
    </>
  );
}

/** Generic end-of-battle screen for every mode. */
export default function ModeResults(props: {
  results: MatchResults; config: MatchConfig; mode: ModeDef; reward: RewardInfo | null; me: number | null;
  session: { played: number; wins: number }; uploadStatus: string;
  onRematch: () => void; onSwap: (() => void) | null; onFighters: () => void; onModes: () => void; onHome: () => void; onFeedback: () => void; onDownload: (() => void) | null;
}) {
  const { results: r, config, mode } = props;
  const h = headline(r, config, props.me);
  const mins = Math.floor(r.durationSeconds / 60);
  const secs = Math.floor(r.durationSeconds % 60);
  const { onModes } = props;
  const mine = props.me === null ? null : config.players[props.me];
  const won = !!r.winner && (!mine || mine.team === r.winner);
  useEffect(() => { if (won) fx.confetti(); }, [won]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onModes(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onModes]);
  return (
    <div className={css.stage} style={{ '--band': BAND_COLOR[mode.category], '--win': h.color } as CSSProperties}>
      <SceneBackdrop />
      <div className={css.inner}>
        <div className={css.resultHead}>
          <div className={css.kicker}>{mode.title} · {mins}:{String(secs).padStart(2, '0')}</div>
          {won && <FighterFigure className={css.resultFigure} id={(mine ?? config.players.find((p) => p.team === r.winner))?.character ?? 'commander'} team={r.winner!} animate cheer />}
          <p className={css.resultWord} style={{ color: h.color }}>{h.word}</p>
          <p className={css.resultReason}>{reasonText(r)}{r.objective === 'SIEGE' ? ` · peak capture ${Math.round(r.peakCapture * 100)}%` : ''}</p>
        </div>
        <div className={css.resultGrid}>
          <section className={css.panel} aria-label="Scoreboard"><Scoreboard results={r} config={config} me={props.me} /></section>
          <aside className={css.panel} aria-label="Rewards">
            <div className={css.sectionLabel}>Rewards</div>
            <RewardPanel mode={mode} info={props.reward} />
            <p className="muted small" style={{ marginTop: 12 }}>This session: {props.session.played} battle{props.session.played === 1 ? '' : 's'}, {props.session.wins} won.</p>
          </aside>
        </div>
        <div className={css.actions} style={{ justifyContent: 'center' }}>
          <button className={css.start} onClick={props.onRematch} autoFocus>{r.objective === 'TRAINING' ? 'TRAIN AGAIN' : r.objective === 'STORY' ? 'PLAY AGAIN' : 'REMATCH'}</button>
          {props.onSwap && <button className="btn" onClick={props.onSwap}>SWAP SIDES</button>}
          <button className="btn" onClick={props.onFighters}>{r.objective === 'STORY' ? 'ALL STORIES' : 'CHANGE FIGHTERS'}</button>
          <button className="btn" onClick={props.onModes}>CHANGE MODE</button>
          <button className="btn" onClick={props.onHome}>LOBBY</button>
        </div>
        <div className="row">
          <button className="link" onClick={props.onFeedback}>Give feedback</button>
          {props.onDownload && <button className="link" onClick={props.onDownload}>Download match log</button>}
        </div>
        <p className="status-line">{props.uploadStatus}</p>
      </div>
    </div>
  );
}
