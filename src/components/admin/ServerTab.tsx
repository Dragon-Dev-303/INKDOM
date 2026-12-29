'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { NOTICE_MAX, UUID_RE, type StaffRole } from '@/lib/admin/rules';
import { Chip, Empty, ErrorNote, Loading, Panel, Stat } from '../hub/ui';
import { adminPost, type ServerState } from './api';
import { ConfirmDialog, fmtSince, fmtSpan, ResultNote, useAdminData } from './shared';
import { getMode } from '@/game/modes/registry';
import { MAPS } from '@/game/level/maps';
import type { Team } from '@/game/sim/types';
import { RoomTypeTag } from '../modes/RoomTypePicker';

const TEAM_TAG: Record<Team, string> = { ATTACKER: 'ATK', DEFENDER: 'DEF', EMERALD: 'GRN', AMBER: 'GLD' };

type Pending =
  | { kind: 'close'; code: string }
  | { kind: 'end'; code: string }
  | { kind: 'message'; code?: string; userId?: string; name: string }
  | { kind: 'kick'; userId: string; name: string }
  | { kind: 'broadcast'; message: string; level: 'info' | 'warn' }
  | { kind: 'maintenance'; enabled: boolean; message: string };

const PHASE_TONE = { LOBBY: 'info', PLAYING: 'good', ENDED: 'neutral' } as const;

export default function ServerTab({ role }: { role: StaffRole }) {
  const full = role === 'admin';
  const [res, reload] = useAdminData<ServerState>('/api/admin/server');
  const [auto, setAuto] = useState(true);
  const [pending, setPending] = useState<Pending | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [message, setMessage] = useState('');
  const [level, setLevel] = useState<'info' | 'warn'>('info');
  const [mMessage, setMMessage] = useState('');
  const [direct, setDirect] = useState('');

  useEffect(() => {
    if (!auto) return;
    const t = window.setInterval(reload, 5000);
    return () => window.clearInterval(t);
  }, [auto, reload]);

  const run = async (body: Record<string, unknown>, ok: (d: Record<string, unknown>) => string) => {
    const r = await adminPost('/api/admin/server', body);
    if (!r.ok) return r.error;
    setResult({ ok: true, text: ok(r.data) });
    reload();
    return null;
  };

  if (res.status === 'loading') return <Loading label="Contacting the game server…" />;
  if (res.status === 'error') {
    return (
      <div className="hub-grid">
        <ErrorNote error={res.error} />
        <p className="muted small">The web app calls the game server’s <code>/admin</code> API with <code>ADMIN_API_TOKEN</code>. See docs/ADMIN.md §2.</p>
        <div><button className="btn" onClick={reload}>Try again</button></div>
      </div>
    );
  }
  const s = res.data;

  return (
    <div className="hub-grid">
      <ResultNote result={result} onClose={() => setResult(null)} />
      <Panel
        title="Server"
        icon="🖥️"
        actions={
          <div className="hub-row">
            <label className="small"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Auto-refresh (5 s)</label>
            <button className="btn small" onClick={reload}>Refresh</button>
          </div>
        }
      >
        <div className="hub-stats">
          <Stat label="Connected" value={s.stats.connections} />
          <Stat label="Rooms" value={s.stats.rooms} sub={`${s.stats.playing} playing`} />
          <Stat label="In queue" value={s.stats.queued} />
          <Stat label="Uptime" value={fmtSpan(s.uptimeSeconds)} />
        </div>
        {s.base && <p className="muted small">Endpoint: <code>{s.base}</code></p>}
      </Panel>

      {full && <div className="hub-grid hub-grid-2">
        <Panel title="Maintenance mode" icon="🚧">
          <p className="small">
            Status: {s.maintenance.enabled ? <Chip tone="warn">ON for {fmtSince(s.maintenance.since ?? s.now, s.now)}</Chip> : <Chip tone="good">off</Chip>}
          </p>
          <p className="muted small">While on, nobody can create rooms, join rooms or queue. Matches already running finish normally. Use it before a deploy or restart.</p>
          {!s.maintenance.enabled && (
            <div className="field">
              <label htmlFor="adm-mmsg">Message shown to players (optional)</label>
              <input id="adm-mmsg" className="input" maxLength={NOTICE_MAX} value={mMessage} onChange={(e) => setMMessage(e.target.value)} placeholder="Back in 10 minutes: updating the server." />
            </div>
          )}
          <button className={`btn ${s.maintenance.enabled ? 'primary' : 'adm-danger'}`} onClick={() => setPending({ kind: 'maintenance', enabled: !s.maintenance.enabled, message: mMessage })}>
            {s.maintenance.enabled ? 'Turn maintenance off' : 'Turn maintenance on'}
          </button>
        </Panel>

        <Panel title="Broadcast a notice" icon="📣">
          <p className="muted small">Shown as a banner to every connected player ({s.stats.connections} now). Not stored: players who connect later won’t see it.</p>
          <div className="field">
            <label htmlFor="adm-bmsg">Message</label>
            <textarea id="adm-bmsg" className="input" rows={2} maxLength={NOTICE_MAX} value={message} onChange={(e) => setMessage(e.target.value)} />
            <span className="muted small">{message.length}/{NOTICE_MAX}</span>
          </div>
          <div className="hub-row">
            <select className="input" value={level} onChange={(e) => setLevel(e.target.value as 'info' | 'warn')} aria-label="Level">
              <option value="info">Info</option>
              <option value="warn">Warning</option>
            </select>
            <button className="btn primary" disabled={!message.trim()} onClick={() => setPending({ kind: 'broadcast', message: message.trim(), level })}>Send</button>
          </div>
        </Panel>
      </div>}

      <Panel title={`Rooms (${s.rooms.length})`} icon="🚪">
        {s.rooms.length === 0 ? <Empty title="No rooms open" /> : (
          <div className="hub-table-wrap">
            <table className="hub-table">
              <thead><tr><th>Code</th><th>Phase</th><th>Players</th><th className="num">Time left</th><th className="num">Age</th><th /></tr></thead>
              <tbody>
                {s.rooms.map((r) => (
                  <tr key={r.code}>
                    <td><code>{r.code}</code> {r.quick && <Chip>quick</Chip>} <RoomTypeTag id={r.settings.room} />
                      <div className="small">{r.name}</div>
                      <div className="small muted">{getMode(r.mode)?.title ?? r.mode} · {MAPS[r.settings.map as keyof typeof MAPS]?.name ?? r.settings.map}
                        {r.score && r.phase === 'PLAYING' && <> · score {[...new Set(r.seatTeams)].map((t) => r.score?.[t] ?? 0).join(' : ')}</>}</div></td>
                    <td><Chip tone={PHASE_TONE[r.phase]}>{r.phase}</Chip></td>
                    <td>
                      {r.seats.map((seat, i) => seat ? (
                        <div key={i} className="small">
                          <Chip tone={seat.side === 'ATTACKER' ? 'attacker' : seat.side === 'DEFENDER' ? 'defender' : undefined}>{TEAM_TAG[seat.side]}</Chip>{' '}
                          {UUID_RE.test(seat.userId) ? <Link href={`/admin/players/${seat.userId}`}>{seat.name}</Link> : seat.name}
                          {!seat.connected && <span className="muted"> (disconnected)</span>}
                        </div>
                      ) : <div key={i} className="small muted">{TEAM_TAG[r.seatTeams[i]]} · CPU</div>)}
                    </td>
                    <td className="num">{r.timeLeftSeconds === null ? '—' : `${Math.floor(r.timeLeftSeconds / 60)}:${String(r.timeLeftSeconds % 60).padStart(2, '0')}`}</td>
                    <td className="num">{fmtSince(r.createdAt, s.now)}</td>
                    <td>
                      <div className="hub-row adm-actions">
                        <button className="btn small" onClick={() => { setDirect(''); setPending({ kind: 'message', code: r.code, name: `room ${r.code}` }); }}>Message</button>
                        {full && r.phase === 'PLAYING' && <button className="btn small" onClick={() => setPending({ kind: 'end', code: r.code })}>End match</button>}
                        <button className="btn small adm-danger" onClick={() => setPending({ kind: 'close', code: r.code })}>Close</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title={`Connected players (${s.connections.length})`} icon="🟢">
        {s.connections.length === 0 ? <Empty title="Nobody is connected" /> : (
          <div className="hub-table-wrap">
            <table className="hub-table">
              <thead><tr><th>Player</th><th>Room</th><th className="num">Online for</th><th /></tr></thead>
              <tbody>
                {s.connections.map((c) => (
                  <tr key={c.userId}>
                    <td>{UUID_RE.test(c.userId) ? <Link href={`/admin/players/${c.userId}`}>{c.name}</Link> : c.name} {c.guest && <Chip>guest</Chip>}</td>
                    <td>{c.room ? <code>{c.room}</code> : s.queue.some((q) => q.userId === c.userId) ? <Chip tone="info">queued</Chip> : <span className="muted">menu</span>}</td>
                    <td className="num">{fmtSince(c.connectedAt, s.now)}</td>
                    <td>
                      <div className="hub-row adm-actions">
                        <button className="btn small" onClick={() => { setDirect(''); setPending({ kind: 'message', userId: c.userId, name: c.name }); }}>Message</button>
                        <button className="btn small" onClick={() => setPending({ kind: 'kick', userId: c.userId, name: c.name })}>Kick</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {pending?.kind === 'close' && (
        <ConfirmDialog title={`Close room ${pending.code}?`} danger confirmLabel="Close room"
          effect="Both players are sent back to the menu. A match in progress ends without a result being saved."
          onConfirm={() => run({ action: 'close_room', code: pending.code }, () => `Room ${pending.code} closed.`)}
          onClose={() => setPending(null)} />
      )}
      {pending?.kind === 'end' && (
        <ConfirmDialog title={`End the match in ${pending.code} now?`} danger confirmLabel="End match"
          effect="The match stops as if the time had run out: whoever leads wins, the result is saved and players get their XP."
          onConfirm={() => run({ action: 'end_match', code: pending.code }, () => `The match in ${pending.code} was ended.`)}
          onClose={() => setPending(null)} />
      )}
      {pending?.kind === 'message' && (
        <ConfirmDialog title={`Message to ${pending.name}`} confirmLabel="Send"
          effect="Shown to them as a notice, also during a match."
          onConfirm={async () => (direct.trim()
            ? run({ action: 'message', code: pending.code, userId: pending.userId, message: direct.trim(), level: 'info' }, (d) => `Delivered to ${String(d.delivered ?? 0)} player(s).`)
            : 'Write a message first.')}
          onClose={() => setPending(null)}>
          <div className="field">
            <label htmlFor="adm-direct">Message</label>
            <textarea id="adm-direct" className="input" rows={3} maxLength={NOTICE_MAX} value={direct} onChange={(e) => setDirect(e.target.value)} />
          </div>
        </ConfirmDialog>
      )}
      {pending?.kind === 'kick' && (
        <ConfirmDialog title={`Kick ${pending.name}?`} danger confirmLabel="Kick"
          effect="Disconnects the player and frees their seat (the AI takes over a running match). They can reconnect: suspend the account to keep them out."
          onConfirm={() => run({ action: 'kick', userId: pending.userId }, () => `${pending.name} was kicked.`)}
          onClose={() => setPending(null)} />
      )}
      {pending?.kind === 'broadcast' && (
        <ConfirmDialog title="Send this notice?" confirmLabel="Send"
          effect={<blockquote className="adm-quote">{pending.message}</blockquote>}
          onConfirm={() => run({ action: 'broadcast', message: pending.message, level: pending.level }, (d) => { setMessage(''); return `Delivered to ${String(d.delivered ?? 0)} player(s).`; })}
          onClose={() => setPending(null)} />
      )}
      {pending?.kind === 'maintenance' && (
        <ConfirmDialog title={pending.enabled ? 'Turn maintenance on?' : 'Turn maintenance off?'} danger={pending.enabled}
          confirmLabel={pending.enabled ? 'Turn on' : 'Turn off'}
          effect={pending.enabled ? 'New rooms, joins and quick match are blocked until you turn it off. Running matches continue.' : 'Players can create, join and queue again.'}
          onConfirm={() => run({ action: 'maintenance', enabled: pending.enabled, message: pending.message }, () => `Maintenance ${pending.enabled ? 'on' : 'off'}.`)}
          onClose={() => setPending(null)} />
      )}
    </div>
  );
}
