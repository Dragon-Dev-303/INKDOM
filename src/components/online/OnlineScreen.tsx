'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sfx } from '@/game/audio/sfx';
import { resolveLoadout, type ResolvedCosmetics } from '@/game/config/shop';
import { OnlineGameController } from '@/game/OnlineGameController';
import { gameServerUrl, OnlineClient, type ConnectionState } from '@/game/net/OnlineClient';
import { recordMatch } from '@/game/career';
import { MAPS } from '@/game/level/maps';
import { fmtDuration, OBJECTIVE_INFO, slotTeams } from '@/game/modes/build';
import { getMode, isModeId, MODES } from '@/game/modes/registry';
import type { ModeChoices, ModeDef, ModeId } from '@/game/modes/types';
import { isRoomCode, type RoomSettings, type RoomView, type ServerMsg } from '@/game/net/protocol';
import { TEAM_CSS_VAR } from '@/game/sim/teams';
import type { WeaponId } from '@/game/sim/types';
import { loadSettings } from '@/game/settings';
import { useAccount } from '@/lib/account/AccountContext';
import { getAccessToken } from '@/lib/account/api';
import { accountHref } from '@/lib/account/flow';
import { layoutLabel } from '../modes/ModeSelect';
import { headline, RewardPanel, Scoreboard, type RewardInfo } from '../modes/ModeResults';
import { ModeOptions, RewardsTable, TeamChip } from '../modes/ModeSetup';
import mcss from '../modes/modes.module.css';
import css from './online.module.css';

type View = 'menu' | 'queue' | 'room' | 'match' | 'results';
type StartMsg = Extract<ServerMsg, { t: 'start' }>;
type QueueMsg = Extract<ServerMsg, { t: 'queue' }>;
const ONLINE_MODES: ModeDef[] = MODES.filter((m) => m.online);
const DEFAULT_MODE: ModeId = 'duel';
const WEAPONS: { id: WeaponId; label: string }[] = [
  { id: 'FISTS', label: 'Fists' }, { id: 'SHORT_SWORD', label: 'Sword' }, { id: 'IRON_BAR', label: 'Iron bar' },
];

/**
 * Online play (INKDOM_v2_Plan.md §4, INKDOM_Game_Modes_Plan.md §5/§8): pick a mode, then quick
 * match (per-mode queue, CPU fill) or a private room (host settings, seat choice, host start),
 * live match, results with server-computed XP, rematch.
 */
export default function OnlineScreen() {
  const { account, loading } = useAccount();
  const [guest, setGuest] = useState(false);
  const [conn, setConn] = useState<ConnectionState>('idle');
  const [me, setMe] = useState<{ userId: string; name: string; guest: boolean } | null>(null);
  const [view, setView] = useState<View>('menu');
  const [room, setRoom] = useState<RoomView | null>(null);
  const [start, setStart] = useState<StartMsg | null>(null);
  const [ended, setEnded] = useState<{ end: Extract<ServerMsg, { t: 'end' }>; start: StartMsg; reward: RewardInfo | null } | null>(null);
  const [queue, setQueue] = useState<(QueueMsg & { at: number }) | null>(null);
  const [modeId, setModeId] = useState<ModeId>(DEFAULT_MODE);
  const startRef = useRef<StartMsg | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ message: string; level: 'info' | 'warn' } | null>(null);
  const [code, setCode] = useState('');
  const [rtt, setRtt] = useState(0);
  const pendingJoin = useRef<string | null>(null);

  const client = useMemo(() => (typeof window === 'undefined' ? null : new OnlineClient(gameServerUrl(), getAccessToken)), []);
  const canConnect = account.signedIn || guest;

  /** This page (with any invite code) so sign-in / sign-up brings the player straight back here. */
  const [returnTo, setReturnTo] = useState('/online');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get('room');
    const wanted = params.get('mode');
    /* eslint-disable react-hooks/set-state-in-effect -- reads the URL once after mount */
    if (q && isRoomCode(q.toUpperCase())) {
      pendingJoin.current = q.toUpperCase();
      setCode(q.toUpperCase()); // prefill from invite link
      setReturnTo(`/online?room=${q.toUpperCase()}`);
    }
    if (wanted && isModeId(wanted) && getMode(wanted)?.online) setModeId(wanted);
    if (params.get('auth') === 'signed-in') {
      setNotice({ message: 'You are signed in. Pick quick match or a private room to start playing.', level: 'info' });
      params.delete('auth');
      const rest = params.toString();
      window.history.replaceState(null, '', rest ? `/online?${rest}` : '/online');
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  useEffect(() => {
    if (!client || !canConnect) return;
    const offState = client.onState(setConn);
    const off = client.on((m) => {
      switch (m.t) {
        case 'welcome':
          setMe({ userId: m.userId, name: m.name, guest: m.guest });
          setError(null);
          if (pendingJoin.current) { client.send({ t: 'room.join', code: pendingJoin.current }); pendingJoin.current = null; }
          break;
        case 'error': setError(m.message); if (m.code === 'room_not_found' || m.code === 'room_full') setView('menu'); break;
        case 'queue': setQueue({ ...m, at: Date.now() }); setView((v) => (v === 'room' || v === 'match' ? v : 'queue')); break;
        case 'room':
          setRoom(m.room);
          setView((v) => (m.room.phase === 'PLAYING' ? (v === 'match' ? v : v) : m.room.phase === 'ENDED' ? 'results' : 'room'));
          break;
        case 'room.closed':
          setRoom(null); setStart(null); startRef.current = null; setView('menu');
          if (m.reason === 'closed_by_admin') setError('An administrator closed this room.');
          break;
        case 'notice': setNotice({ message: m.message, level: m.level }); break;
        case 'start': startRef.current = m; setStart(m); setEnded(null); setQueue(null); setView('match'); break;
        case 'end': {
          const st = startRef.current;
          if (!st) break;
          // XP is computed by the server; the client only stores it in the local career.
          const reward = m.rewards[st.you] ?? null;
          const mode = getMode(m.results.mode);
          const info = reward && mode?.ranked ? { reward, ...recordMatch(mode.id, reward) } : null;
          setEnded({ end: m, start: st, reward: info });
          window.setTimeout(() => setView('results'), 2500);
          break;
        }
        default: break;
      }
    });
    client.connect();
    const t = window.setInterval(() => setRtt(Math.round(client.rtt)), 1000);
    return () => { off(); offState(); window.clearInterval(t); client.close(); };
  }, [client, canConnect]);

  const send = client ? client.send.bind(client) : () => {};
  const mySeat = room && me ? room.seats.findIndex((s) => s?.userId === me.userId) : -1;
  const invite = room && typeof window !== 'undefined' ? `${window.location.origin}/online?room=${room.code}` : '';
  const mode = getMode(modeId) ?? ONLINE_MODES[0];

  if (loading) return <div className={css.wrap}><div className={css.card}><p className="muted">Loading…</p></div></div>;

  if (!canConnect) {
    return (
      <div className={css.wrap}>
        <div className={css.card}>
          <h1 className={css.title}>Play online</h1>
          <p className={css.sub}>Fight other players over the internet in {ONLINE_MODES.length} game modes: quick match or a private room with friends. Matches run on the Inkdom game server.</p>
          <div className={css.actions} style={{ justifyContent: 'flex-start' }}>
            <Link className="btn primary" href={accountHref('signin', returnTo)}>Sign in</Link>
            <Link className="btn" href={accountHref('signup', returnTo)}>Create an account</Link>
            <button className="btn" onClick={() => setGuest(true)} title="Works when the server allows guests (local testing)">Try as guest</button>
          </div>
        </div>
      </div>
    );
  }

  if (view === 'match' && start && client) {
    return <MatchView client={client} start={start} rtt={rtt} conn={conn} myLook={account.signedIn ? resolveLoadout(account.loadout) : null}
      onLeave={() => { send({ t: 'room.leave' }); setView('menu'); setStart(null); }} />;
  }

  return (
    <div className={css.wrap}>
      <div className={css.status}>
        <span className={`${css.dot} ${conn === 'open' ? css.dotOk : conn === 'closed' ? css.dotBad : css.dotWarn}`} />
        {conn === 'open' ? `Connected as ${me?.name ?? '…'}${me?.guest ? ' (guest)' : ''} · ${rtt} ms` : conn === 'reconnecting' ? 'Reconnecting…' : conn === 'closed' ? 'Disconnected from the game server' : 'Connecting to the game server…'}
        {conn === 'closed' && <button className="btn small" onClick={() => client?.connect()}>Retry</button>}
      </div>
      {notice && (
        <div className={`notice ${notice.level === 'warn' ? '' : 'info'}`} role="status" style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
          <span>📣 {notice.message}</span>
          <button className="btn small" onClick={() => setNotice(null)} aria-label="Dismiss notice">✕</button>
        </div>
      )}
      {error && <div className="notice error" role="alert">{error}</div>}

      {view === 'menu' && (
        <div className={css.card}>
          <h1 className={css.title}>Play online</h1>
          <p className={css.sub}>Choose a game mode, then find a match or open a private room. Your keys: change them in Settings → Controls.</p>
          <div className={css.modes} role="radiogroup" aria-label="Game mode">
            {ONLINE_MODES.map((m) => (
              <button key={m.id} type="button" role="radio" aria-checked={m.id === mode.id} className={css.modeBtn} onClick={() => setModeId(m.id)}>
                <span className={css.modeGlyph} aria-hidden>{m.glyph}</span>
                <span><b>{m.title}</b><br /><span className="small muted">{layoutLabel(m)}</span></span>
              </button>
            ))}
          </div>
          <div className={css.brief}>
            <div>
              <b>{mode.title}</b> · <span className="muted">{mode.tagline}</span>
              <ul className={css.rules}>{mode.rules.map((r) => <li key={r}>{r}</li>)}</ul>
              <p className="small"><b>Victory:</b> {mode.victory}</p>
            </div>
            <div><RewardsTable mode={mode} online /></div>
          </div>
          <div className={css.grid}>
            <div className={css.option}>
              <h3>⚡ Quick match</h3>
              <p>{mode.online?.quick
                ? `Get paired with players queuing for ${mode.title}. Teams are random; after 30 s with two or more players waiting, the CPU fills the empty seats.`
                : `${mode.title} has no quick match: open a private room instead.`}</p>
              <button className="btn primary" disabled={conn !== 'open' || !mode.online?.quick} onClick={() => { setError(null); send({ t: 'queue.join', mode: mode.id }); }}>Find a match</button>
            </div>
            <div className={css.option}>
              <h3>🔒 Private room</h3>
              <p>Create a {mode.title} room, pick the settings and send the invite link or code. Empty seats are played by the CPU.</p>
              <button className="btn" disabled={conn !== 'open'} onClick={() => { setError(null); send({ t: 'room.create', mode: mode.id }); }}>Create room</button>
            </div>
            <div className={css.option}>
              <h3>🔑 Join with code</h3>
              <p>Enter the 6-character code your friend shared. The room decides the mode.</p>
              <form className={css.codeRow} onSubmit={(e) => { e.preventDefault(); setError(null); if (isRoomCode(code)) send({ t: 'room.join', code }); else setError('Room codes are 6 characters (letters and numbers).'); }}>
                <input className="input" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} aria-label="Room code" placeholder="ABC234" />
                <button className="btn" type="submit" disabled={conn !== 'open'}>Join</button>
              </form>
            </div>
          </div>
        </div>
      )}

      {view === 'queue' && (
        <QueueCard queue={queue} mode={queue ? getMode(queue.mode) ?? mode : mode} onCancel={() => { send({ t: 'queue.leave' }); setQueue(null); setView('menu'); }} />
      )}

      {view === 'room' && room && (
        <RoomCard room={room} me={me?.userId ?? null} mySeat={mySeat} invite={invite} send={send}
          onLeave={() => { send({ t: 'room.leave' }); setRoom(null); setView('menu'); }} />
      )}

      {view === 'results' && ended && room && (
        <ResultsCard ended={ended} room={room} mySeat={mySeat}
          onRematch={() => send({ t: 'rematch' })}
          onLeave={() => { send({ t: 'room.leave' }); setRoom(null); setView('menu'); }} />
      )}
    </div>
  );
}

function QueueCard({ queue, mode, onCancel }: { queue: (QueueMsg & { at: number }) | null; mode: ModeDef; onCancel: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, []);
  const waiting = queue?.waiting ?? 1;
  const needed = queue?.needed ?? 2;
  const fillIn = queue?.fillInMs != null ? Math.max(0, Math.ceil((queue.fillInMs - (now - queue.at)) / 1000)) : null;
  return (
    <div className={css.card}>
      <h1 className={css.title}>Finding players · {mode.title}</h1>
      <p className={css.sub}>
        {waiting} of {needed} players in the queue.{' '}
        {fillIn !== null
          ? (fillIn > 0 ? `If nobody else joins, the match starts in ${fillIn} s with CPU bosses in the empty seats.` : 'Opening the match with CPU bosses…')
          : 'Waiting for a second player. Invite a friend to a private room for a guaranteed match.'}
      </p>
      <div className={css.queueBar}><div style={{ width: `${Math.round((Math.min(waiting, needed) / needed) * 100)}%` }} /></div>
      <button className="btn" onClick={onCancel}>Cancel</button>
    </div>
  );
}

/** Lobby of a room: settings (host edits, others read), seats by team, weapon / ready, host start. */
function RoomCard({ room, me, mySeat, invite, send, onLeave }: {
  room: RoomView; me: string | null; mySeat: number; invite: string; send: OnlineClient['send']; onLeave: () => void;
}) {
  const mode = getMode(room.mode)!;
  const host = me === room.hostId;
  const editable = host && !room.quick;
  const choices: ModeChoices = { ...room.settings, slots: room.seats.map((s) => ({ controller: s ? 'HUMAN' : 'CPU', weapon: s?.weapon ?? 'FISTS' })) };
  const onSettings = (next: ModeChoices) => {
    const patch: Partial<RoomSettings> = {};
    for (const key of Object.keys(room.settings) as (keyof RoomSettings)[]) {
      if (next[key] !== room.settings[key]) (patch as Record<string, unknown>)[key] = next[key];
    }
    if (Object.keys(patch).length) send({ t: 'room.settings', settings: patch });
  };
  const humans = room.seats.filter((s) => s).length;
  const allReady = room.seats.every((s) => !s || (s.ready && s.connected));
  const full = room.seats.every((s) => s);
  const teams = [...new Set(room.seatTeams)];
  const info = OBJECTIVE_INFO[room.settings.objective];
  return (
    <div className={css.card}>
      <h1 className={css.title}>{room.quick ? 'Match found' : 'Private room'} · {mode.title}</h1>
      <p className={css.sub}>
        {getModeSummary(room.settings)}{room.settings.scoreLimit ? ` · first to ${room.settings.scoreLimit} ${info.unit}` : ''}
      </p>
      {!room.quick && (
        <>
          <div className={css.code} aria-label="Room code">{room.code}</div>
          <div className={css.actions} style={{ justifyContent: 'flex-start', marginTop: 0 }}>
            <button className="btn small" onClick={() => void navigator.clipboard?.writeText(invite)}>Copy invite link</button>
            <button className="btn small" onClick={() => void navigator.clipboard?.writeText(room.code)}>Copy code</button>
          </div>
        </>
      )}

      <div className={css.teams} style={{ gridTemplateColumns: `repeat(${Math.min(teams.length, 4)}, minmax(0, 1fr))` }}>
        {teams.map((team) => (
          <div key={team} className={css.teamCol}>
            <TeamChip team={team} objective={room.settings.objective} />
            {room.seats.map((s, i) => (room.seatTeams[i] !== team ? null : (
              <div key={i} className={css.seat} style={{ borderColor: s ? TEAM_CSS_VAR[team] : undefined }}>
                {!s ? (
                  <div className={css.empty}>
                    Open seat · CPU plays it
                    {mySeat >= 0 && <><br /><button className="btn small" onClick={() => send({ t: 'room.update', seat: i })}>Take this seat</button></>}
                  </div>
                ) : (
                  <>
                    <h4>
                      <span>{s.name}{i === mySeat ? ' (you)' : ''}{s.userId === room.hostId ? ' ★' : ''}</span>
                    </h4>
                    {i === mySeat ? (
                      <>
                        <div className="segmented">
                          {WEAPONS.map((w) => (
                            <button key={w.id} className={`btn small${s.weapon === w.id ? ' active' : ''}`} onClick={() => send({ t: 'room.update', weapon: w.id })}>{w.label}</button>
                          ))}
                        </div>
                        <button className={`btn${s.ready ? '' : ' primary'}`} onClick={() => send({ t: 'room.update', ready: !s.ready })}>{s.ready ? 'Not ready' : 'Ready'}</button>
                      </>
                    ) : (
                      <div className="muted small">
                        {WEAPONS.find((w) => w.id === s.weapon)?.label}{s.connected ? '' : ' · disconnected'}
                        {room.seats.length === 2 && mySeat >= 0 && <> · <button className="link" onClick={() => send({ t: 'room.update', seat: i })}>swap sides</button></>}
                      </div>
                    )}
                    <div className={s.ready ? css.ready : css.notReady}>{s.ready ? '✔ READY' : 'Not ready'}</div>
                  </>
                )}
              </div>
            )))}
          </div>
        ))}
      </div>

      <details className={css.settings} open={editable}>
        <summary>{editable ? 'Room settings (you are the host)' : 'Room settings'}</summary>
        <div className={mcss.setup} style={{ display: 'block' }}>
          <ModeOptions mode={mode} choices={choices} onChange={onSettings} disabled={!editable} online />
        </div>
        {!editable && <p className="muted small">{room.quick ? 'Quick matches use the standard settings.' : 'Only the host (★) can change the settings.'}</p>}
      </details>

      <p className="muted small">
        {full ? 'The match starts when every player is ready.' : room.quick ? 'The match starts when every player is ready; empty seats are played by the CPU.' : `The match starts when every seat is taken and ready, or when the host starts it (at least 2 players, all ready). Empty seats are played by the CPU.`}
        {' '}{mode.victory}
      </p>
      <div className={css.actions} style={{ justifyContent: 'flex-start' }}>
        {host && !room.quick && !full && (
          <button className="btn primary" disabled={humans < 2 || !allReady} onClick={() => send({ t: 'room.start' })}
            title={humans < 2 ? 'Waiting for at least one more player' : !allReady ? 'Every seated player must be ready' : 'Start with CPU bosses in the open seats'}>
            Start now ({room.seats.length - humans} CPU)
          </button>
        )}
        <button className="btn" onClick={onLeave}>Leave room</button>
      </div>
    </div>
  );
}

function getModeSummary(s: RoomSettings): string {
  const seats = slotTeams(s.teamCount, s.slotsPerTeam).length;
  const layout = s.teamCount === 4 ? `${seats}-way free-for-all` : `${s.slotsPerTeam} v ${s.slotsPerTeam}`;
  const bots = s.objective === 'SIEGE' ? 3 : s.bots;
  return `${layout}${bots ? ` · ${bots} bot${bots === 1 ? '' : 's'} per boss` : ''} · ${s.timerSeconds > 0 ? fmtDuration(s.timerSeconds) : 'no timer'} · ${MAPS[s.map].name}`;
}

function ResultsCard({ ended, room, mySeat, onRematch, onLeave }: {
  ended: { end: Extract<ServerMsg, { t: 'end' }>; start: StartMsg; reward: RewardInfo | null }; room: RoomView; mySeat: number; onRematch: () => void; onLeave: () => void;
}) {
  const { results } = ended.end;
  const config = ended.start.config;
  const names = ended.start.names;
  const mode = getMode(results.mode);
  const me = ended.start.you;
  const h = headline(results, config, me, names);
  const mine = room.seats[mySeat];
  const others = room.seats.filter((s, i) => s && i !== mySeat);
  const othersReady = others.length > 0 && others.every((s) => s!.wantsRematch);
  const othersHere = others.length > 0 && others.every((s) => s!.connected);
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  return (
    <div className={`${css.card} ${css.results}`}>
      <div className="small muted">{mode?.title ?? results.mode} · {fmt(results.durationSeconds)}</div>
      <div className={css.winner} style={{ color: h.color }}>{h.word}</div>
      <div className={css.resultCols}>
        <section aria-label="Scoreboard"><Scoreboard results={results} config={config} me={me} names={names} /></section>
        <aside aria-label="Rewards">
          {mode && <RewardPanel mode={mode} info={ended.reward} />}
          {mode?.ranked && <p className="muted small">Online XP is computed by the game server (+25 % online bonus).</p>}
        </aside>
      </div>
      <p className="muted small">{results.objective === 'SIEGE' ? 'Rematch swaps sides.' : 'Rematch keeps the same seats and settings.'}</p>
      <div className={css.actions}>
        <button className="btn primary" disabled={!othersHere || mine?.wantsRematch} onClick={onRematch}>
          {mine?.wantsRematch ? (othersReady ? 'Starting…' : 'Waiting for the others…') : othersReady ? 'Accept rematch' : 'Rematch'}
        </button>
        <button className="btn" onClick={onLeave}>Leave</button>
      </div>
      {!othersHere && <p className="muted small">{others.length ? 'A player left.' : 'Everyone else left.'} Leave to return to the menu, or wait in the room for new players.</p>}
    </div>
  );
}

function MatchView({ client, start, rtt, conn, myLook, onLeave }: {
  client: OnlineClient; start: StartMsg; rtt: number; conn: ConnectionState;
  myLook: ResolvedCosmetics | null; onLeave: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [menu, setMenu] = useState(false);
  const [sfx] = useState(() => new Sfx());
  const toggleMenu = useCallback(() => setMenu((m) => !m), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const looks: (ResolvedCosmetics | null)[] = start.config.players.map(() => null);
    looks[start.you] = myLook;
    const ctrl = new OnlineGameController(canvas, client, start, loadSettings(), sfx, looks, toggleMenu);
    const unlock = () => sfx.unlock();
    window.addEventListener('keydown', unlock);
    window.addEventListener('pointerdown', unlock);
    ctrl.start();
    return () => { ctrl.destroy(); window.removeEventListener('keydown', unlock); window.removeEventListener('pointerdown', unlock); };
    // One controller per match start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start]);

  return (
    <div className={css.overlay}>
      <canvas ref={canvasRef} aria-label="Online battle" />
      <div className={css.hud}>
        <span className={`${css.dot} ${conn === 'open' ? (rtt < 120 ? css.dotOk : css.dotWarn) : css.dotBad}`} />
        <span>{conn === 'open' ? `${rtt} ms` : 'Reconnecting…'}</span>
        <span>· {getMode(start.config.mode)?.title ?? start.config.mode} · You are {start.names[start.you]}</span>
        {start.config.players[start.you] && <TeamChip team={start.config.players[start.you].team} objective={start.config.rules.objective} />}
        <button className="btn small" onClick={toggleMenu}>Menu</button>
      </div>
      {menu && (
        <div className={css.menuOverlay}>
          <div className={css.menuCard}>
            <h2 style={{ margin: 0 }}>Online match</h2>
            <p className="muted small">The match keeps running while this menu is open. Leaving hands your boss to the AI.</p>
            <button className="btn primary" onClick={toggleMenu} autoFocus>Back to the fight</button>
            <button className="btn" onClick={onLeave}>Leave match</button>
          </div>
        </div>
      )}
    </div>
  );
}
