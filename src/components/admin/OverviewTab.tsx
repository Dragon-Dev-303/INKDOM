'use client';

import { fmtNum } from '../hub/format';
import { Chip, ErrorNote, Loading, Panel, Stat } from '../hub/ui';
import type { StaffRole } from '@/lib/admin/rules';
import type { Overview } from './api';
import { fmtUsd, useAdminData } from './shared';

const Flag = ({ on, label }: { on: boolean; label: string }) => <Chip tone={on ? 'good' : 'bad'}>{on ? '✓' : '✕'} {label}</Chip>;

export default function OverviewTab({ go, role }: { go: (tab: 'players' | 'payments' | 'server' | 'feedback' | 'reports') => void; role: StaffRole }) {
  const [res, reload] = useAdminData<Overview>('/api/admin/overview');
  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <ErrorNote error={res.error} />;
  const { numbers: n, playtest: p, config: c, server: s, warnings } = res.data;

  return (
    <div className="hub-grid">
      {warnings.length > 0 && (
        <div className="notice" role="note">
          {warnings.map((w) => <div key={w}>⚠ {w}</div>)}
        </div>
      )}

      {res.data.openReports > 0 && (
        <div className="notice" role="note">{res.data.openReports} open {res.data.openReports === 1 ? 'report' : 'reports'} about players. <button className="btn small" onClick={() => go('reports')}>Review reports</button></div>
      )}
      {role === 'moderator' && <p className="muted">Look at open reports first, then at the live server.</p>}

      <Panel title="Configuration" icon="🧩" actions={<button className="btn small" onClick={reload}>Refresh</button>}>
        <div className="hub-chips">
          <Chip tone="accent">Build {res.data.version}</Chip>
          <Flag on={c.storage} label="Playtest storage" />
          <Flag on={c.auth} label="Accounts" />
          <Flag on={c.wallet} label="Wallet" />
          <Flag on={c.stripe} label="Stripe" />
          <Flag on={c.crypto} label="Crypto" />
          <Flag on={c.gameServerAdmin} label="Game server admin" />
        </div>
      </Panel>

      {n && (
        <>
          {n.wallet_inconsistent > 0 && (
            <div className="notice error" role="alert">
              {n.wallet_inconsistent} wallet(s) don’t match their ledger. Check <code>select * from wallet_audit where not consistent</code> in the Supabase SQL editor.
            </div>
          )}
          {n.payments_stale > 0 && (
            <div className="notice" role="note">
              {n.payments_stale} payment(s) pending for more than a day.{' '}
              <button className="btn small" onClick={() => go('payments')}>Review payments</button>
            </div>
          )}
          <Panel title="Players" icon="👥" actions={<button className="btn small" onClick={() => go('players')}>Manage</button>}>
            <div className="hub-stats">
              <Stat label="Accounts" value={fmtNum(n.players)} sub={`+${fmtNum(n.players_7d)} in 7 days`} />
              <Stat label="Suspended" value={fmtNum(n.banned)} />
              <Stat label="Points in wallets" value={`◆ ${fmtNum(n.points_outstanding)}`} />
            </div>
          </Panel>
          <Panel title="Revenue" icon="💳" actions={<button className="btn small" onClick={() => go('payments')}>Payments</button>}>
            <div className="hub-stats">
              <Stat label="Revenue (all time)" value={fmtUsd(n.revenue_cents)} sub={`${fmtNum(n.payments_paid)} paid`} />
              <Stat label="Last 30 days" value={fmtUsd(n.revenue_cents_30d)} />
              <Stat label="Refunded" value={fmtUsd(n.refunded_cents)} />
              <Stat label="Pending" value={fmtNum(n.payments_pending)} sub={n.payments_stale ? `${n.payments_stale} older than 1 day` : undefined} />
            </div>
          </Panel>
          <Panel title="Play" icon="⚔️">
            <div className="hub-stats">
              <Stat label="Online matches" value={fmtNum(n.online_matches)} sub={`${fmtNum(n.online_matches_24h)} in 24 h`} />
              <Stat label="Playtest logs" value={fmtNum(n.playtest_matches)} />
              <Stat label="Feedback forms" value={fmtNum(n.feedback)} sub={`${fmtNum(n.feedback_7d)} in 7 days`} />
            </div>
          </Panel>
        </>
      )}

      <Panel title="Live game server" icon="🌐" actions={<button className="btn small" onClick={() => go('server')}>Open</button>}>
        {s ? (
          <div className="hub-stats">
            <Stat label="Connected" value={fmtNum(s.stats.connections)} />
            <Stat label="Rooms" value={fmtNum(s.stats.rooms)} sub={`${s.stats.playing} playing`} />
            <Stat label="In queue" value={fmtNum(s.stats.queued)} />
            <Stat label="Maintenance" value={s.maintenance.enabled ? 'ON' : 'off'} />
          </div>
        ) : (
          <p className="muted small">Not reachable. Set <code>ADMIN_API_TOKEN</code> on both services and <code>GAME_SERVER_ADMIN_URL</code> (or <code>NEXT_PUBLIC_GAME_SERVER_URL</code>) on the web app.</p>
        )}
      </Panel>

      {p && p.matches > 0 && (
        <Panel title="Playtest summary (human vs human, local)" icon="🧪">
          <div className="hub-stats">
            <Stat label="Matches" value={fmtNum(p.matches)} sub={`${fmtNum(p.sessions)} sessions`} />
            <Stat label="Avg length" value={`${p.avg_minutes ?? '—'} min`} sub={`median ${p.median_minutes ?? '—'}`} />
            <Stat label="Attacker wins" value={`${p.attacker_win_pct ?? '—'}%`} />
            <Stat label="Ended by capture" value={`${p.capture_end_pct ?? '—'}%`} />
            <Stat label="Stuck events" value={fmtNum(p.stuck_level3_events ?? 0)} />
          </div>
        </Panel>
      )}
    </div>
  );
}
