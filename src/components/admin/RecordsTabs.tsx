'use client';

import Link from 'next/link';
import { Fragment, useState } from 'react';
import { MAPS } from '@/game/level/maps';
import { getMode, MODES } from '@/game/modes/registry';
import { UUID_RE } from '@/lib/admin/rules';
import { fmtDuration, fmtNum } from '../hub/format';
import { RoomTypeTag } from '../modes/RoomTypePicker';
import { Chip, Empty, ErrorNote, Loading, Pips } from '../hub/ui';
import { adminUrl, type AuditRow, type FeedbackRow, type OnlineMatchRow, type Paged, type PlaytestMatchRow } from './api';
import { ExportLink, fmtWhen, Pager, shortId, useAdminData } from './shared';

const TEAM_LABEL: Record<string, string> = { ATTACKER: 'Attacker', DEFENDER: 'Defender', EMERALD: 'Green', AMBER: 'Gold' };
const Side = ({ team }: { team: string | null }) => (team
  ? <Chip tone={team === 'ATTACKER' ? 'attacker' : team === 'DEFENDER' ? 'defender' : undefined}>{TEAM_LABEL[team] ?? team}</Chip>
  : <Chip>Draw</Chip>);
const REASON: Record<string, string> = { CAPTURE: 'flag capture', TIMEOUT: 'timeout', SCORE: 'score limit' };

const PlayerLink = ({ id, name }: { id: string | null; name: string | null }) =>
  id ? <Link href={`/admin/players/${id}`}>{name ?? shortId(id)}</Link> : <span className="muted">{name ?? 'guest'}</span>;

/** Every seat of a match, its score and settings. */
function MatchDetail({ m }: { m: OnlineMatchRow }) {
  const d = m.details ?? {};
  return (
    <div className="adm-match small">
      <div><RoomTypeTag id={d.room} /> {d.map && <>Battlefield: {MAPS[d.map as keyof typeof MAPS]?.name ?? d.map} · </>}build {m.build_version} · ended by {REASON[m.reason] ?? m.reason}
        {d.score && d.teams && <> · score {d.teams.map((t) => `${TEAM_LABEL[t]} ${d.score?.[t] ?? 0}`).join(' : ')}</>}</div>
      {d.players?.length ? (
        <table className="hub-table">
          <thead><tr><th>Team</th><th>Player</th><th className="num">KOs</th><th className="num">Deaths</th><th className="num">Damage</th><th className="num">XP</th></tr></thead>
          <tbody>
            {d.players.map((p) => (
              <tr key={p.seat}>
                <td>{p.team ? <Side team={p.team} /> : '—'}</td>
                <td>{p.human ? <PlayerLink id={p.user} name={p.name} /> : <span className="muted">CPU</span>}</td>
                <td className="num">{p.kos}</td><td className="num">{p.deaths}</td><td className="num">{fmtNum(p.damage)}</td><td className="num">{p.xp || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <span className="muted">No player details were saved for this match.</span>}
    </div>
  );
}

export function OnlineMatchTable({ rows }: { rows: OnlineMatchRow[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="hub-table-wrap">
      <table className="hub-table">
        <thead><tr><th>When</th><th>Mode</th><th>Team 1</th><th>Team 2</th><th>Winner</th><th className="hub-hide-sm">Ended by</th><th className="num">Length</th><th className="num hub-hide-sm">KOs 1–2</th><th className="num hub-hide-sm">Drops</th><th /></tr></thead>
        <tbody>
          {rows.map((m) => (
            <Fragment key={m.id}>
            <tr>
              <td className="small">{fmtWhen(m.created_at)}{m.room_code && <div className="muted adm-mono">{m.room_code}</div>}</td>
              <td className="small">{getMode(m.mode ?? 'siege')?.title ?? m.mode}</td>
              <td><PlayerLink id={m.attacker_user} name={m.attacker_name} /></td>
              <td><PlayerLink id={m.defender_user} name={m.defender_name} /></td>
              <td><Side team={m.winner} /></td>
              <td className="hub-hide-sm small">{REASON[m.reason] ?? m.reason}</td>
              <td className="num">{fmtDuration(Number(m.duration_seconds))}</td>
              <td className="num hub-hide-sm">{m.attacker_kos}–{m.defender_kos}</td>
              <td className="num hub-hide-sm">{m.disconnects || ''}</td>
              <td><button className="btn small" aria-expanded={open === m.id} onClick={() => setOpen(open === m.id ? null : m.id)}>{open === m.id ? 'Hide' : 'Details'}</button></td>
            </tr>
            {open === m.id && <tr><td colSpan={10}><MatchDetail m={m} /></td></tr>}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MatchesTab() {
  const [kind, setKind] = useState<'online' | 'playtest'>('online');
  const [mode, setMode] = useState('');
  const [page, setPage] = useState(0);
  const [res] = useAdminData<Paged & { kind: string; matches: (OnlineMatchRow | PlaytestMatchRow)[] }>(adminUrl('/api/admin/matches', { kind, mode: kind === 'online' ? mode : '', page }));
  return (
    <div className="hub-grid">
      <div className="hub-row adm-toolbar" role="group" aria-label="Match source">
        <button className={`btn small ${kind === 'online' ? 'primary' : ''}`} aria-pressed={kind === 'online'} onClick={() => { setKind('online'); setPage(0); }}>Online matches</button>
        <button className={`btn small ${kind === 'playtest' ? 'primary' : ''}`} aria-pressed={kind === 'playtest'} onClick={() => { setKind('playtest'); setPage(0); }}>Local playtest logs</button>
        {kind === 'online' && (
          <>
            <select className="input" aria-label="Game mode" value={mode} onChange={(e) => { setMode(e.target.value); setPage(0); }}>
              <option value="">All modes</option>
              {MODES.filter((m) => m.online).map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
            </select>
            <ExportLink what="matches" />
          </>
        )}
      </div>
      {res.status === 'loading' && <Loading />}
      {res.status === 'error' && <ErrorNote error={res.error} />}
      {res.status === 'ready' && res.data.kind === kind && (res.data.matches.length === 0 ? <Empty title="No matches recorded yet" /> : (
        <>
          {kind === 'online' ? <OnlineMatchTable rows={res.data.matches as OnlineMatchRow[]} /> : (
            <div className="hub-table-wrap">
              <table className="hub-table">
                <thead><tr><th>When</th><th>Build</th><th>P1 side</th><th>P2</th><th>Winner</th><th className="hub-hide-sm">Ended by</th><th className="num">Length</th><th className="num hub-hide-sm">Peak capture</th><th className="num hub-hide-sm">Stuck</th></tr></thead>
                <tbody>
                  {(res.data.matches as PlaytestMatchRow[]).map((m) => (
                    <tr key={m.id}>
                      <td className="small">{fmtWhen(m.created_at)}<div className="muted adm-mono" title={m.session_id}>{shortId(m.session_id)}</div></td>
                      <td className="small">{m.build_version}</td>
                      <td><Side team={m.p1_team} /></td>
                      <td className="small">{m.p2_controller === 'CPU' ? 'CPU' : 'Human'}</td>
                      <td><Side team={m.winner} /></td>
                      <td className="hub-hide-sm small">{m.end_reason === 'CAPTURE' ? 'flag capture' : 'timeout'}</td>
                      <td className="num">{fmtDuration(Number(m.duration_seconds))}</td>
                      <td className="num hub-hide-sm">{Math.round(Number(m.peak_capture) * 100)}%</td>
                      <td className="num hub-hide-sm">{m.stuck_events || ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager page={res.data.page} total={res.data.total} onPage={setPage} />
        </>
      ))}
    </div>
  );
}

const Answer = ({ label, text }: { label: string; text: string }) =>
  text ? <div className="adm-answer"><dt>{label}</dt><dd>{text}</dd></div> : null;

export function FeedbackTab() {
  const [page, setPage] = useState(0);
  const [build, setBuild] = useState('');
  const [input, setInput] = useState('');
  const [res] = useAdminData<Paged & { feedback: FeedbackRow[] }>(adminUrl('/api/admin/feedback', { build, page }));
  return (
    <div className="hub-grid">
      <form className="adm-toolbar hub-row" onSubmit={(e) => { e.preventDefault(); setBuild(input.trim()); setPage(0); }}>
        <input className="input" placeholder="Build version, e.g. 0.11.0-alpha" aria-label="Filter by build" value={input} onChange={(e) => setInput(e.target.value)} />
        <button className="btn" type="submit">Filter</button>
        {build && <button type="button" className="btn small" onClick={() => { setInput(''); setBuild(''); }}>Clear</button>}
      </form>
      {res.status === 'loading' && <Loading />}
      {res.status === 'error' && <ErrorNote error={res.error} />}
      {res.status === 'ready' && (res.data.feedback.length === 0 ? <Empty title="No feedback yet" /> : (
        <>
          {res.data.feedback.map((f) => (
            <article key={f.id} className="hub-panel adm-feedback">
              <div className="hub-row spread">
                <strong className="small">{fmtWhen(f.created_at)} · build {f.build_version}</strong>
                <div className="hub-chips">
                  {f.preferred_side && <Chip>prefers {f.preferred_side.toLowerCase()}</Chip>}
                  {f.play_online && <Chip tone={f.play_online === 'YES' ? 'good' : f.play_online === 'NO' ? 'bad' : 'neutral'}>online: {f.play_online.toLowerCase()}</Chip>}
                </div>
              </div>
              <div className="hub-row small">
                {f.fun_rating && <span>Fun <Pips value={f.fun_rating} label="Fun" /></span>}
                {f.controls_rating && <span>Controls <Pips value={f.controls_rating} label="Controls" /></span>}
                {f.bots_rating && <span>Bots <Pips value={f.bots_rating} label="Bots" /></span>}
              </div>
              <dl className="adm-answers">
                <Answer label="Bugs" text={f.bugs} />
                <Answer label="Unfair" text={f.unfair} />
                <Answer label="Confusing" text={f.confusing} />
                <Answer label="Awkward actions" text={f.awkward_actions} />
                <Answer label="Objective (in their words)" text={f.objective_answer} />
                <Answer label="Used commands" text={f.used_commands} />
                <Answer label="Other" text={f.other} />
              </dl>
            </article>
          ))}
          <Pager page={res.data.page} total={res.data.total} onPage={setPage} />
        </>
      ))}
    </div>
  );
}

export const ACTION_LABELS: Record<string, string> = {
  adjust_points: 'Adjusted points', grant_item: 'Granted item', revoke_item: 'Revoked item', ban: 'Suspended', unban: 'Lifted suspension',
  rename: 'Renamed', kick: 'Kicked', payment_refund: 'Refunded payment', payment_credit: 'Credited payment', payment_failed: 'Marked payment failed',
  payment_expired: 'Marked payment expired', server_close_room: 'Closed room', server_kick: 'Kicked from server', server_broadcast: 'Broadcast notice',
  server_maintenance: 'Maintenance mode', server_end_match: 'Ended match', server_message: 'Sent message', game_settings: 'Changed game settings', export: 'Exported data',
};

function detailText(d: Record<string, unknown>): string {
  return Object.entries(d)
    .filter(([k, v]) => v !== undefined && v !== null && k !== 'result')
    .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    .join(' · ');
}

export function AuditTable({ rows, showTarget = true }: { rows: AuditRow[]; showTarget?: boolean }) {
  return (
    <div className="hub-table-wrap">
      <table className="hub-table">
        <thead><tr><th>When</th><th>Admin</th><th>Action</th>{showTarget && <th>Target</th>}<th>Details</th></tr></thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id}>
              <td className="small">{fmtWhen(a.created_at)}</td>
              <td className="small">{a.admin_email ?? '—'}</td>
              <td>{ACTION_LABELS[a.action] ?? a.action}</td>
              {showTarget && (
                <td className="small">
                  {a.target_type === 'player' && a.target_id && UUID_RE.test(a.target_id)
                    ? <Link href={`/admin/players/${a.target_id}`}>player {shortId(a.target_id)}</Link>
                    : `${a.target_type} ${a.target_id ? shortId(a.target_id) : ''}`}
                </td>
              )}
              <td className="small adm-details">{detailText(a.details)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AuditTab() {
  const [target, setTarget] = useState('');
  const [page, setPage] = useState(0);
  const [res] = useAdminData<Paged & { entries: AuditRow[] }>(adminUrl('/api/admin/audit', { target, page }));
  return (
    <div className="hub-grid">
      <div className="adm-toolbar hub-row">
        <select className="input" aria-label="Target" value={target} onChange={(e) => { setTarget(e.target.value); setPage(0); }}>
          <option value="">Everything</option>
          <option value="player">Players</option>
          <option value="payment">Payments</option>
          <option value="room">Rooms</option>
          <option value="server">Server</option>
          <option value="team">Teams</option>
          <option value="world">World</option>
          <option value="event">Events and seasons</option>
          <option value="shop">Shop</option>
          <option value="report">Reports</option>
        </select>
        <ExportLink what="audit" />
        <span className="muted small">Every admin action is recorded here. Entries cannot be edited or deleted from the panel.</span>
      </div>
      {res.status === 'loading' && <Loading />}
      {res.status === 'error' && <ErrorNote error={res.error} />}
      {res.status === 'ready' && (res.data.entries.length === 0 ? <Empty title="No admin actions yet" /> : (
        <>
          <AuditTable rows={res.data.entries} />
          <Pager page={res.data.page} total={res.data.total} onPage={setPage} />
        </>
      ))}
    </div>
  );
}
