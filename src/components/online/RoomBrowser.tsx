'use client';

import { useEffect, useState } from 'react';
import { loadCareer, levelFor } from '@/game/career';
import { MAPS } from '@/game/level/maps';
import { getMode } from '@/game/modes/registry';
import type { ModeDef } from '@/game/modes/types';
import type { OnlineClient } from '@/game/net/OnlineClient';
import { ROOM_LIST_ALL, ROOM_PAGE, type RoomSummary, type ServerMsg } from '@/game/net/protocol';
import { TEAM_CSS_VAR, TEAM_SHAPE } from '@/game/sim/teams';
import { RoomTypeTag } from '../modes/RoomTypePicker';
import css from './online.module.css';

/** "4 v 4", or "4 teams" for free-for-alls. */
export const sizeLabel = (teamCount: number, slotsPerTeam: number): string =>
  (teamCount > 2 ? Array.from({ length: teamCount }, () => slotsPerTeam).join(' v ') : `${slotsPerTeam} v ${slotsPerTeam}`);

const POLL_MS = 2000;

/** Matches going on right now with their score, then open rooms, best fit first; past 100 rooms only similar ones until the player asks for more. */
export default function RoomBrowser({ client, mode, slotsPerTeam, ready, onJoin, onWatch }: {
  client: OnlineClient; mode: ModeDef; slotsPerTeam: number; ready: boolean; onJoin: (code: string) => void; onWatch: (code: string) => void;
}) {
  const [list, setList] = useState<Extract<ServerMsg, { t: 'rooms' }> | null>(null);
  const [limit, setLimit] = useState(ROOM_PAGE);
  const [level] = useState(() => levelFor(loadCareer().xp));

  useEffect(() => client.on((m) => { if (m.t === 'rooms') setList(m); }), [client]);
  useEffect(() => {
    if (!ready) return;
    const ask = () => { if (!document.hidden) client.send({ t: 'rooms.list', mode: mode.id, slotsPerTeam, limit }); };
    ask();
    const t = window.setInterval(ask, POLL_MS);
    return () => window.clearInterval(t);
  }, [client, ready, mode.id, slotsPerTeam, limit]);

  if (!list) return <p className="muted small">{ready ? 'Looking for rooms…' : 'The room list appears once you are connected.'}</p>;
  if (!list.total && !list.playing.length) return <p className="muted small">No rooms right now. Create one below: it appears here for everyone else.</p>;
  const similar = list.rooms.filter((r) => r.match > 0);
  const other = list.rooms.filter((r) => r.match === 0);
  const hidden = list.total - list.rooms.length;
  return (
    <>
      {list.playing.length > 0 && <Playing rooms={list.playing} onJoin={onJoin} onWatch={onWatch} />}
      <p className="muted small" role="status">
        {list.total} open room{list.total === 1 ? '' : 's'}{hidden > 0 ? `, showing the ${list.rooms.length} closest to your choice and level ${level}` : ''}.
      </p>
      {similar.length > 0 && <Rooms title="Same or similar rooms" rooms={similar} onJoin={onJoin} />}
      {other.length > 0 && <Rooms title="Other rooms" rooms={other} onJoin={onJoin} />}
      {hidden > 0 && (
        <button className="btn" onClick={() => setLimit(Math.max(limit, list.rooms.length) + ROOM_PAGE)}>
          Show more rooms ({hidden} more)
        </button>
      )}
      {list.total > ROOM_LIST_ALL && limit > ROOM_PAGE && <button className="btn" style={{ marginLeft: 8 }} onClick={() => setLimit(ROOM_PAGE)}>Only similar rooms</button>}
    </>
  );
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Running matches: how they stand, a place in them, or just a look. */
function Playing({ rooms, onJoin, onWatch }: { rooms: RoomSummary[]; onJoin: (code: string) => void; onWatch: (code: string) => void }) {
  return (
    <section aria-label="Playing now">
      <h4 className={css.listTitle}><span className={css.liveDot} aria-hidden /> Playing now</h4>
      <ul className={css.rooms}>
        {rooms.map((r) => {
          const mode = getMode(r.mode);
          const live = r.live;
          return (
            <li key={r.code} className={`${css.roomRow} ${css.liveRow}`}>
              <span className={css.modeGlyph} aria-hidden>{mode?.glyph}</span>
              <span className={css.roomName}>
                <span><b>{r.name}</b> <RoomTypeTag id={r.room} />{r.noBots && <span className={css.noBots}>No bots</span>}</span>
                <span className="small muted">{mode?.title} · {sizeLabel(r.teamCount, r.slotsPerTeam)} · {MAPS[r.map].name} · {r.players} playing{live?.watching ? ` · ${live.watching} watching` : ''}</span>
              </span>
              {live && (
                <span className={css.liveScore}>
                  {live.capture !== null ? <b>Flag {Math.round(live.capture * 100)} %</b> : live.score.map((s) => (
                    <b key={s.team} style={{ color: TEAM_CSS_VAR[s.team] }}>{TEAM_SHAPE[s.team]} {s.points}</b>
                  ))}
                  <span className="small muted">{live.round !== null ? `Round ${live.round}` : live.left !== null ? `${clock(live.left)} left` : 'No time limit'}</span>
                </span>
              )}
              <span className={css.liveActions}>
                {live && live.open > 0
                  ? <button className="btn small primary" onClick={() => onJoin(r.code)} aria-label={`Join ${r.name}`}>Join ({live.open} free)</button>
                  : <span className="small muted">Full</span>}
                <button className="btn small" onClick={() => onWatch(r.code)} aria-label={`Watch ${r.name}`}>Watch</button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Rooms({ title, rooms, onJoin }: { title: string; rooms: RoomSummary[]; onJoin: (code: string) => void }) {
  return (
    <section aria-label={title}>
      <h4 className={css.listTitle}>{title}</h4>
      <ul className={css.rooms}>
        {rooms.map((r) => {
          const mode = getMode(r.mode);
          return (
            <li key={r.code} className={css.roomRow}>
              <span className={css.modeGlyph} aria-hidden>{mode?.glyph}</span>
              <span className={css.roomName}>
                <span><b>{r.name}</b> <RoomTypeTag id={r.room} />{r.noBots && <span className={css.noBots}>No bots</span>}</span>
                <span className="small muted">{mode?.title} · {MAPS[r.map].name} · host {r.host}</span>
              </span>
              <span className={css.roomSize}>{sizeLabel(r.teamCount, r.slotsPerTeam)}</span>
              <span className="small">{r.players} / {r.seats} players</span>
              <span className="small muted">Level {r.level}</span>
              <button className="btn small primary" onClick={() => onJoin(r.code)} aria-label={`Join ${r.name}`}>Join</button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
