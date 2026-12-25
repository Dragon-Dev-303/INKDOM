'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WEAPONS } from '@/game/config/weapons';
import { getBotType, type BotTypeId } from '@/game/config/botTypes';
import { TOOLS, toolIndex, type ToolId } from '@/game/config/tools';
import { ToolPicker } from '../modes/ToolSelect';
import { getStyle, STYLES, type StyleId } from '@/game/config/styles';
import { CHARACTERS, getCharacter, type CharacterId } from '@/game/config/characters';
import { Sfx } from '@/game/audio/sfx';
import { resolveLoadout, type ResolvedCosmetics } from '@/game/config/shop';
import { OnlineGameController } from '@/game/OnlineGameController';
import { guestId, loadNickname, saveNickname } from '@/game/net/guest';
import { gameServerUrl, isLanHost, OnlineClient, type ConnectionState } from '@/game/net/OnlineClient';
import { levelFor, loadCareer, recordMatch } from '@/game/career';
import { loadFighter, loadSquad, loadStyle, saveFighter, saveSquad, saveStyle, loadTools, saveTools } from '@/game/fighterPref';
import { MAPS } from '@/game/level/maps';
import { defaultChoices, fmtDuration, OBJECTIVE_INFO, optionsFor, siegeBots } from '@/game/modes/build';
import { getMode, isModeId, MODES } from '@/game/modes/registry';
import type { ModeChoices, ModeDef, ModeId } from '@/game/modes/types';
import { cleanName, isRoomCode, type RoomSettings, type RoomView, type ServerMsg } from '@/game/net/protocol';
import { TEAM_CSS_VAR } from '@/game/sim/teams';
import type { WeaponId } from '@/game/sim/types';
import { loadSettings } from '@/game/settings';
import { useAccount } from '@/lib/account/AccountContext';
import { getAccessToken } from '@/lib/account/api';
import { accountHref } from '@/lib/account/flow';
import { layoutLabel } from '../modes/ModeSelect';
import { headline, RewardPanel, Scoreboard, type RewardInfo } from '../modes/ModeResults';
import AvatarBar, { Avatar } from '../modes/Avatars';
import { EmoteBoard } from '@/game/presentation/EmoteBoard';
import { EMOTES, type EmoteId } from '@/game/config/emotes';
import { ModeOptions, RewardsTable, TeamChip } from '../modes/ModeSetup';
import SquadPicker from '../modes/SquadPicker';
import mcss from '../modes/modes.module.css';
import RoomBrowser, { sizeLabel } from './RoomBrowser';
import css from './online.module.css';

type View = 'menu' | 'queue' | 'room' | 'match' | 'results';
type StartMsg = Extract<ServerMsg, { t: 'start' }>;
type QueueMsg = Extract<ServerMsg, { t: 'queue' }>;
const ONLINE_MODES: ModeDef[] = MODES.filter((m) => m.online);
const DEFAULT_MODE: ModeId = 'siege';

/**
 * Online and home-network play (docs/ONLINE.md): pick a mode and size, then create a room, join one
 * from the list, or use quick match (per-mode queue, CPU fill); lobby, live match, results with
 * server-computed XP, rematch.
 */
export default function OnlineScreen() {
  const { account, loading } = useAccount();
  const [guest, setGuest] = useState(false);
  const [conn, setConn] = useState<ConnectionState>('idle');
  const [me, setMe] = useState<{ userId: string; name: string; guest: boolean; lan?: string } | null>(null);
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

  const [nick, setNick] = useState('');
  const [size, setSize] = useState(1);
  const [roomName, setRoomName] = useState('');
  const [open, setOpen] = useState(true);

  const host = typeof window === 'undefined' ? '' : window.location.hostname;
  const lan = host !== '' && isLanHost(host);
  const url = host ? gameServerUrl(host) : null;
  const client = useMemo(() => (url ? new OnlineClient(url, getAccessToken, () => ({ guest: guestId(), name: loadNickname(), level: levelFor(loadCareer().xp) })) : null), [url]);
  const canConnect = account.signedIn || guest;

  /** This page (with any invite code) so sign-in / sign-up brings the player straight back here. */
  const [returnTo, setReturnTo] = useState('/online');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get('room');
    const wanted = params.get('mode');
    /* eslint-disable react-hooks/set-state-in-effect -- reads the URL once after mount */
    setNick(loadNickname());
    if (q && isRoomCode(q.toUpperCase())) {
      pendingJoin.current = q.toUpperCase();
      setCode(q.toUpperCase()); // prefill from invite link
      setReturnTo(`/online?room=${q.toUpperCase()}`);
    }
    if (wanted && isModeId(wanted) && getMode(wanted)?.online) setModeId(wanted);
    if (params.get('auth') === 'signed-in') {
      setNotice({ message: 'You are signed in. Create a room or join one to start playing.', level: 'info' });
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
          setMe({ userId: m.userId, name: m.name, guest: m.guest, lan: m.lan });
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
          if (m.reason === 'kicked') setError('The host removed you from the room.');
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

  const send = useCallback<OnlineClient['send']>((m) => client?.send(m), [client]);
  const mySeat = room && me ? room.seats.findIndex((s) => s?.userId === me.userId) : -1;
  const site = typeof window === 'undefined' ? '' : me?.lan ?? window.location.origin;
  const invite = room ? `${site}/online?room=${room.code}` : '';
  const mode = getMode(modeId) ?? ONLINE_MODES[0];
  const base = defaultChoices(mode);
  const sizes = optionsFor(mode, base).slotsPerTeam;
  const slots = sizes.includes(size) ? size : sizes[0];
  const startSize = base.slotsPerTeam;

  if (loading) return <div className={css.wrap}><div className={css.card}><p className="muted">Loading…</p></div></div>;

  if (!client) {
    return (
      <div className={css.wrap}>
        <div className={css.card}>
          <h1 className={css.title}>Play online</h1>
          <p className={css.sub}>Internet matches are not open yet. You can already fight the computer, share one keyboard, or play over your home network.</p>
          <div className={css.actions} style={{ justifyContent: 'flex-start' }}><Link className="btn primary" href="/play">Play now</Link></div>
        </div>
      </div>
    );
  }

  if (!canConnect) {
    return (
      <div className={css.wrap}>
        <div className={css.card}>
          <h1 className={css.title}>Play online</h1>
          <p className={css.sub}>{lan ? 'Fight the other players on this network. Type a name and join: no account needed.' : `Fight other players over the internet in ${ONLINE_MODES.length} game modes, up to 4 against 4.`}</p>
          {lan && (
            <form className={css.codeRow} style={{ maxWidth: 380, marginBottom: 14 }} onSubmit={(e) => { e.preventDefault(); saveNickname(nick); setGuest(true); }}>
              <input className="input" style={{ textTransform: 'none', letterSpacing: 0 }} maxLength={16} value={nick} onChange={(e) => setNick(e.target.value)} aria-label="Your name" placeholder="Your name" autoFocus />
              <button className="btn primary" type="submit">Play</button>
            </form>
          )}
          <div className={css.actions} style={{ justifyContent: 'flex-start' }}>
            <Link className={lan ? 'btn' : 'btn primary'} href={accountHref('signin', returnTo)}>Sign in</Link>
            <Link className="btn" href={accountHref('signup', returnTo)}>Create an account</Link>
          </div>
        </div>
      </div>
    );
  }

  if (view === 'match' && start) {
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
          <p className={css.sub}>Choose a game mode and size, then join a room or create your own.</p>
          {me?.lan && <div className="notice info">Players on this network open <b>{me.lan}/online</b> in their browser.</div>}
          <div className={css.modes} role="radiogroup" aria-label="Game mode">
            {ONLINE_MODES.map((m) => (
              <button key={m.id} type="button" role="radio" aria-checked={m.id === mode.id} className={css.modeBtn} onClick={() => setModeId(m.id)}>
                <span className={css.modeGlyph} aria-hidden>{m.glyph}</span>
                <span><b>{m.title}</b><br /><span className="small muted">{layoutLabel(m)}</span></span>
              </button>
            ))}
          </div>
          <details className={css.settings}>
          <summary>{mode.title}: rules and rewards</summary>
          <div className={css.brief}>
            <div>
              <b>{mode.title}</b> · <span className="muted">{mode.tagline}</span>
              <ul className={css.rules}>{mode.rules.map((r) => <li key={r}>{r}</li>)}</ul>
              <p className="small"><b>Victory:</b> {mode.victory}</p>
            </div>
            <div><RewardsTable mode={mode} online /></div>
          </div>
          </details>
          <div className={css.sizes} role="group" aria-label="Room size">
            <b>Room size</b>
            {sizes.map((n) => (
              <button key={n} type="button" className={mcss.segBtn} aria-pressed={n === slots} onClick={() => setSize(n)}>{sizeLabel(base.teamCount, n)} · {base.teamCount * n} players</button>
            ))}
          </div>
          <div className={css.grid}>
            <form className={css.option} onSubmit={(e) => {
              e.preventDefault(); setError(null);
              send({ t: 'room.create', mode: mode.id, open, name: cleanName(roomName, 28), settings: slots === startSize ? {} : { slotsPerTeam: slots } });
            }}>
              <h3>🏠 Create a room</h3>
              <p>{mode.title}, {sizeLabel(base.teamCount, slots)}. You choose the settings inside. {mode.playersOnly ? 'Only real players: empty seats stay empty.' : 'The CPU plays empty seats.'}</p>
              <input className="input" maxLength={28} value={roomName} onChange={(e) => setRoomName(e.target.value)} aria-label="Room name" placeholder={me ? `${me.name}'s room` : 'Room name'} />
              <label className={css.check}><input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} /> Show it in the room list</label>
              <button className="btn primary" type="submit" disabled={conn !== 'open'}>Create room</button>
            </form>
            <div className={css.option}>
              <h3>⚡ Quick match</h3>
              <p>{mode.online?.quick
                ? `Get paired with players queuing for ${mode.title} (${sizeLabel(base.teamCount, startSize)}). Teams are random${mode.playersOnly ? '.' : '; after 30 s with two or more players waiting, the CPU fills the empty seats.'}`
                : `${mode.title} has no quick match: create a room instead.`}</p>
              <button className="btn" disabled={conn !== 'open' || !mode.online?.quick} onClick={() => { setError(null); send({ t: 'queue.join', mode: mode.id }); }}>Find a match</button>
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
          <div className={css.listHead}><h2>Join a room</h2></div>
          <RoomBrowser client={client} mode={mode} slotsPerTeam={slots} ready={conn === 'open'} onJoin={(c) => { setError(null); send({ t: 'room.join', code: c }); }} />
        </div>
      )}

      {view === 'queue' && (
        <QueueCard queue={queue} mode={queue ? getMode(queue.mode) ?? mode : mode} onCancel={() => { send({ t: 'queue.leave' }); setQueue(null); setView('menu'); }} />
      )}

      {view === 'room' && room && (
        <RoomCard key={room.code} room={room} client={client} me={me?.userId ?? null} mySeat={mySeat} invite={invite} send={send}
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
          : 'Waiting for a second player. Or create a room and invite a friend.'}
      </p>
      <div className={css.queueBar}><div style={{ width: `${Math.round((Math.min(waiting, needed) / needed) * 100)}%` }} /></div>
      <button className="btn" onClick={onCancel}>Cancel</button>
    </div>
  );
}

/** Lobby of a room: settings (host edits, others read), seats by team, weapon / ready, host start. */
function RoomCard({ room, client, me, mySeat, invite, send, onLeave }: {
  room: RoomView; client: OnlineClient; me: string | null; mySeat: number; invite: string; send: OnlineClient['send']; onLeave: () => void;
}) {
  const mode = getMode(room.mode)!;
  // The fighter and squad picked last time come along into every room.
  const [squad, setSquad] = useState<BotTypeId[]>(() => loadSquad());
  useEffect(() => { send({ t: 'room.update', character: loadFighter(), style: loadStyle(), squad: loadSquad(), tools: loadTools() }); }, [send]);
  const [tools, setTools] = useState<ToolId[]>(() => loadTools());
  // Emotions work in the lobby too. Here they belong to seats.
  const [board] = useState(() => new EmoteBoard());
  const [emoting, setEmoting] = useState(false);
  useEffect(() => client.on((m) => { if (m.t === 'emote' && EMOTES[m.e]) board.show(m.seat, EMOTES[m.e].id); }), [client, board]);
  const emote = (id: EmoteId) => { setEmoting(false); send({ t: 'emote', e: EMOTES.findIndex((x) => x.id === id) }); };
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
  const emptySide = !!mode.playersOnly && teams.some((t) => !room.seats.some((s, i) => s && room.seatTeams[i] === t));
  const info = OBJECTIVE_INFO[room.settings.objective];
  return (
    <div className={css.card}>
      <h1 className={css.title}>{room.quick ? 'Match found' : room.name}</h1>
      <p className={css.sub}>
        {mode.title} · {getModeSummary(room.settings)}{room.settings.scoreLimit ? ` · first to ${room.settings.scoreLimit} ${info.unit}` : ''}
      </p>
      {!room.quick && (
        <>
          <div className={css.code} aria-label="Room code">{room.code}</div>
          <div className={css.actions} style={{ justifyContent: 'flex-start', marginTop: 0 }}>
            <CopyButton text={invite} label="Copy invite link" />
            <CopyButton text={room.code} label="Copy code" />
            <span className="muted small">{room.open ? 'Shown in the room list.' : 'Private: only the link or code gets in.'}</span>
          </div>
        </>
      )}

      <div className={`${css.teams} ${room.seats.length > 4 ? css.big : ''}`} style={{ gridTemplateColumns: `repeat(${Math.min(teams.length, 4)}, minmax(0, 1fr))` }}>
        {teams.map((team) => (
          <div key={team} className={css.teamCol}>
            <TeamChip team={team} objective={room.settings.objective} />
            {room.seats.map((s, i) => (room.seatTeams[i] !== team ? null : (
              <div key={i} className={css.seat} style={{ borderColor: s ? TEAM_CSS_VAR[team] : undefined }}>
                {!s ? (
                  <div className={css.empty}>
                    {mode.playersOnly ? 'Open seat · waiting for a player' : 'Open seat · CPU plays it'}
                    {mySeat >= 0 && <><br /><button className="btn small" onClick={() => send({ t: 'room.update', seat: i })}>Take this seat</button></>}
                  </div>
                ) : (
                  <>
                    <h4 className={css.who}>
                      <Avatar board={board} size={48} side="below" open={i === mySeat && emoting} onToggle={() => setEmoting((o) => !o)} onPick={emote}
                        player={{ slot: i, name: '', team, character: s.character, mine: i === mySeat }} />
                      <span>{s.name}{i === mySeat ? ' (you)' : ''}{s.userId === room.hostId ? ' ★' : ''}</span>
                    </h4>
                    {i === mySeat ? (
                      <>
                        <select className="btn small" aria-label="Your weapon" value={s.weapon} onChange={(e) => send({ t: 'room.update', weapon: e.target.value as WeaponId })}>
                          {WEAPONS.map((w) => <option key={w.id} value={w.id}>{w.icon} {w.name}</option>)}
                        </select>
                        <select className="btn small" aria-label="Your fighter" value={s.character ?? ''} onChange={(e) => {
                          const id = (e.target.value || null) as CharacterId | null;
                          if (id) saveFighter(id);
                          send({ t: 'room.update', character: id });
                        }}>
                          <option value="">? Random fighter</option>
                          {CHARACTERS.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}: {c.role}</option>)}
                        </select>
                        <select className="btn small" aria-label="Your fighting method" title={getStyle(s.style).blurb} value={s.style} onChange={(e) => {
                          const id = e.target.value as StyleId;
                          saveStyle(id);
                          send({ t: 'room.update', style: id });
                        }}>
                          {STYLES.map((x) => <option key={x.id} value={x.id}>{x.icon} {x.name}</option>)}
                        </select>
                        <button className={`btn${s.ready ? '' : ' primary'}`} onClick={() => send({ t: 'room.update', ready: !s.ready })}>{s.ready ? 'Not ready' : 'Ready'}</button>
                      </>
                    ) : (
                      <div className="muted small">
                        Level {s.level} · {getCharacter(s.character)?.name ?? 'Random'} · {getStyle(s.style).name} · {WEAPONS.find((w) => w.id === s.weapon)?.name}{s.connected ? '' : ' · disconnected'}
                        {room.seats.length === 2 && mySeat >= 0 && <> · <button className="link" onClick={() => send({ t: 'room.update', seat: i })}>swap sides</button></>}
                        {editable && <> · <button className="link" onClick={() => send({ t: 'room.kick', seat: i })}>remove</button></>}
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

      {mySeat >= 0 && botsOf(room.settings) > 0 && (
        <details className={css.settings}>
          <summary>Your bots: {squad.slice(0, botsOf(room.settings)).map((b) => getBotType(b).name).join(', ')}</summary>
          <SquadPicker squad={squad} team={room.seatTeams[mySeat]} starters={botsOf(room.settings)} onChange={(s) => { setSquad(s); saveSquad(s); send({ t: 'room.update', squad: s }); }} />
        </details>
      )}

      {mySeat >= 0 && (
        <details className={css.settings}>
          <summary>Battle shop: {tools.map((id) => TOOLS[toolIndex(id)].icon).join(' ') || 'nothing bought yet'}</summary>
          <ToolPicker tools={tools} objective={room.settings.objective} team={room.seatTeams[mySeat]} bots={botsOf(room.settings)} onChange={(t) => { setTools(t); saveTools(t); send({ t: 'room.update', tools: t }); }} />
        </details>
      )}

      <details className={css.settings} open={editable}>
        <summary>{editable ? 'Room settings (you are the host)' : 'Room settings'}</summary>
        <div className={mcss.setup} style={{ display: 'block' }}>
          <ModeOptions mode={mode} choices={choices} onChange={onSettings} disabled={!editable} online />
        </div>
        {!editable && <p className="muted small">{room.quick ? 'Quick matches use the standard settings.' : 'Only the host (★) can change the settings.'}</p>}
      </details>

      <p className="muted small">
        {full ? 'The match starts when every player is ready.' : room.quick ? 'The match starts when every player is ready; empty seats are played by the CPU.' : `The match starts when every seat is taken and ready, or when the host starts it (at least 2 players, all ready). ${mode.playersOnly ? 'Each side needs at least one player; empty seats stay empty.' : 'Empty seats are played by the CPU.'}`}
        {' '}{mode.victory}
      </p>
      <div className={css.actions} style={{ justifyContent: 'flex-start' }}>
        {host && !room.quick && !full && (
          <button className="btn primary" disabled={humans < 2 || !allReady || emptySide} onClick={() => send({ t: 'room.start' })}
            title={humans < 2 ? 'Waiting for at least one more player' : emptySide ? 'Each side needs at least one player' : !allReady ? 'Every seated player must be ready' : 'Start with CPU bosses in the open seats'}>
            Start now {mode.playersOnly ? `(${humans} players)` : `(${room.seats.length - humans} CPU)`}
          </button>
        )}
        <button className="btn" onClick={onLeave}>Leave room</button>
      </div>
    </div>
  );
}

const botsOf = (s: RoomSettings): number => (s.objective === 'SIEGE' ? siegeBots(s.slotsPerTeam) : s.bots);

/** Home-network pages are plain http, where browsers block the clipboard API: fall back to a selection. */
function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement('textarea');
      el.value = text;
      document.body.append(el);
      el.select();
      document.execCommand('copy');
      el.remove();
    }
    setDone(true);
    window.setTimeout(() => setDone(false), 1500);
  };
  return <button className="btn small" onClick={() => void copy()}>{done ? 'Copied' : label}</button>;
}

function getModeSummary(s: RoomSettings): string {
  const bots = botsOf(s);
  return `${sizeLabel(s.teamCount, s.slotsPerTeam)}${bots ? ` · ${bots} bot${bots === 1 ? '' : 's'} per boss` : ''} · ${s.timerSeconds > 0 ? fmtDuration(s.timerSeconds) : 'no timer'} · ${MAPS[s.map].name}`;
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
  const [game, setGame] = useState<OnlineGameController | null>(null);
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
    setGame(ctrl);
    return () => { ctrl.destroy(); window.removeEventListener('keydown', unlock); window.removeEventListener('pointerdown', unlock); };
    // One controller per match start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start]);

  return (
    <div className={css.overlay}>
      <canvas ref={canvasRef} aria-label="Online battle" />
      {game && (
        <AvatarBar board={game.emotes} isDown={(slot) => game.isDown(slot)} onEmote={(_, id) => client.send({ t: 'emote', e: EMOTES.findIndex((x) => x.id === id) })}
          players={start.config.players.map((p, slot) => ({ slot, name: start.names[slot] ?? 'CPU', team: p.team, character: p.character, mine: slot === start.you }))} />
      )}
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
