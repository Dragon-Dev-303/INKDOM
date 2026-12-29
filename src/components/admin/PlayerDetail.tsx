'use client';

import { useState } from 'react';
import { COSMETICS, findItem, SLOT_LABELS } from '@/game/config/shop';
import { paymentState } from '@/lib/admin/paymentState';
import { MAX_POINT_ADJUST } from '@/lib/admin/rules';
import { usernameProblem } from '@/lib/usernames';
import { fmtNum } from '../hub/format';
import { useNow } from '../hub/hooks';
import { Chip, Empty, ErrorNote, HubPage, Loading, Panel, RarityChip } from '../hub/ui';
import { adminPost, type PlayerDetail as Detail } from './api';
import { PaymentActions } from './PaymentActions';
import { AuditTable, OnlineMatchTable } from './RecordsTabs';
import { ConfirmDialog, CountryTag, fmtUsd, fmtWhen, KV, PaymentStatusChip, ResultNote, shortId, useAdminData } from './shared';

type Dialog =
  | { kind: 'adjust' }
  | { kind: 'grant'; itemId: string }
  | { kind: 'revoke'; itemId: string; paid: number }
  | { kind: 'ban' }
  | { kind: 'unban' }
  | { kind: 'rename' }
  | { kind: 'mail' }
  | { kind: 'kick' };

const REASON_LABEL: Record<string, string> = { purchase: 'Bought points', spend: 'Bought item', refund: 'Refund', adjust: 'Admin adjustment', reward: 'Reward', team: 'Team' };

export default function PlayerDetail({ id }: { id: string }) {
  const [res, reload] = useAdminData<Detail>(`/api/admin/players/${encodeURIComponent(id)}`);
  const now = useNow();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [delta, setDelta] = useState('');
  const [mail, setMail] = useState({ subject: '', body: '' });
  const [grantId, setGrantId] = useState('');
  const [refund, setRefund] = useState(false);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');

  const crumbs = [{ label: 'Admin', href: '/admin?tab=players' }, { label: 'Player' }];
  if (res.status === 'loading') return <HubPage featureId="admin-player" crumbs={crumbs}><Loading /></HubPage>;
  if (res.status === 'error') return <HubPage featureId="admin-player" crumbs={crumbs}><ErrorNote error={res.error} /></HubPage>;
  const { player: p, owned, payments, ledger, matches, audit, stripeApi } = res.data;
  const full = res.data.role === 'admin';
  const name = p.username ?? shortId(p.user_id);
  const ownedIds = new Set(owned.map((o) => o.item_id));
  const loadout = Object.values(p.loadout ?? {}).filter(Boolean) as string[];

  /** POST an action; on success show `ok(data)` and reload. Returns an error for the dialog. */
  const act = async (body: Record<string, unknown>, ok: (d: Record<string, unknown>) => string) => {
    const r = await adminPost<Record<string, unknown>>(`/api/admin/players/${p.user_id}`, body);
    if (!r.ok) return r.error;
    const warnings = Array.isArray(r.data.warnings) ? (r.data.warnings as string[]) : [];
    setResult({ ok: warnings.length === 0, text: [ok(r.data), ...warnings].join(' ⚠ ') });
    reload();
    return null;
  };

  const deltaNum = Number(delta);
  const deltaOk = Number.isInteger(deltaNum) && deltaNum !== 0 && Math.abs(deltaNum) <= MAX_POINT_ADJUST;
  const renameProblem = username ? usernameProblem(username) : 'Required';

  return (
    <HubPage
      featureId="admin-player"
      crumbs={[{ label: 'Admin', href: '/admin?tab=players' }, { label: name }]}
      title={name}
      lead={<>{p.display_name && p.display_name !== p.username ? `${p.display_name} · ` : ''}{full ? p.email ?? 'no email' : ''} {p.banned_at ? <Chip tone="bad">suspended</Chip> : <Chip tone="good">active</Chip>}</>}
      actions={<button className="btn small" onClick={reload}>Refresh</button>}
    >
      <div className="hub-grid">
        <ResultNote result={result} onClose={() => setResult(null)} />
        {p.banned_at && (
          <div className="notice error" role="note">
            Suspended {fmtWhen(p.banned_at)}: {p.ban_reason ?? 'no reason given'}. The player can’t sign in, buy, equip or play online.
          </div>
        )}

        <div className="hub-grid hub-grid-main">
          <Panel title="Account" icon="🪪">
            <KV rows={[
              ['User id', <code key="id" className="adm-mono">{p.user_id}</code>],
              ...(full ? [['Email', <>{p.email ?? '—'} {p.email && <Chip tone={p.email_confirmed ? 'good' : 'warn'}>{p.email_confirmed ? 'confirmed' : 'unconfirmed'}</Chip>}</>] as [string, React.ReactNode]] : []),
              ['Sign-in methods', p.providers.length ? p.providers.join(', ') : '—'],
              ['Username', p.username ?? '—'],
              ['Display name', p.display_name ?? '—'],
              ['Country', <CountryTag key="c" code={p.country} />],
              ['Joined', fmtWhen(p.created_at)],
              ['Last sign-in', fmtWhen(p.last_sign_in_at)],
              ['Last visit', fmtWhen(p.seen_at)],
              ...(full ? [['Balance', <strong key="b" className={(p.balance ?? 0) < 0 ? 'hub-down' : ''}>◆ {fmtNum(p.balance ?? 0)}</strong>] as [string, React.ReactNode]] : []),
            ]} />
          </Panel>

          <Panel title="Actions" icon="🛠️">
            <div className="adm-action-list">
              {full && <button className="btn" onClick={() => { setDelta(''); setDialog({ kind: 'adjust' }); }}>◆ Adjust points</button>}
              {full && <button className="btn" onClick={() => { setMail({ subject: '', body: '' }); setDialog({ kind: 'mail' }); }}>📬 Write to the inbox</button>}
              <button className="btn" onClick={() => { setUsername(p.username ?? ''); setDisplayName(p.display_name ?? ''); setDialog({ kind: 'rename' }); }}>✏️ Rename</button>
              <button className="btn" onClick={() => setDialog({ kind: 'kick' })}>👢 Kick from game server</button>
              {p.banned_at
                ? <button className="btn primary" onClick={() => setDialog({ kind: 'unban' })}>✅ Lift suspension</button>
                : <button className="btn adm-danger" onClick={() => setDialog({ kind: 'ban' })}>⛔ Suspend account</button>}
            </div>
          </Panel>
        </div>

        {full && <><Panel title={`Items (${owned.length})`} icon="🎩">
          {owned.length === 0 ? <p className="muted small">Owns no items.</p> : (
            <div className="hub-table-wrap">
              <table className="hub-table">
                <thead><tr><th>Item</th><th className="hub-hide-sm">Slot</th><th className="num">Paid</th><th className="hub-hide-sm">Since</th><th /></tr></thead>
                <tbody>
                  {owned.map((o) => {
                    const it = findItem(o.item_id);
                    return (
                      <tr key={o.item_id}>
                        <td>{it?.name ?? o.item_id} {it && <RarityChip rarity={it.rarity} />} {loadout.includes(o.item_id) && <Chip tone="accent">equipped</Chip>}</td>
                        <td className="hub-hide-sm small">{it ? SLOT_LABELS[it.slot] : '—'}</td>
                        <td className="num">{o.price_paid ? `◆ ${fmtNum(o.price_paid)}` : 'free'}</td>
                        <td className="hub-hide-sm small">{fmtWhen(o.acquired_at)}</td>
                        <td><button className="btn small" onClick={() => { setRefund(false); setDialog({ kind: 'revoke', itemId: o.item_id, paid: o.price_paid }); }}>Revoke</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="hub-row" style={{ marginTop: 12 }}>
            <select className="input" aria-label="Item to grant" value={grantId} onChange={(e) => setGrantId(e.target.value)}>
              <option value="">Grant an item…</option>
              {COSMETICS.filter((c) => !ownedIds.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name} ({c.rarity}, ◆ {c.price})</option>)}
            </select>
            <button className="btn" disabled={!grantId} onClick={() => setDialog({ kind: 'grant', itemId: grantId })}>Grant</button>
          </div>
        </Panel>

        <Panel title="Payments" icon="💳">
          {payments.length === 0 ? <p className="muted small">No payments.</p> : (
            <div className="hub-table-wrap">
              <table className="hub-table">
                <thead><tr><th>Created</th><th className="num">Amount</th><th className="num">Points</th><th className="hub-hide-sm">Provider</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  {payments.map((pay) => (
                    <tr key={pay.id}>
                      <td className="small">{fmtWhen(pay.created_at)}</td>
                      <td className="num">{fmtUsd(pay.amount_cents)}</td>
                      <td className="num">◆ {fmtNum(pay.points)}{pay.bonus_points ? ` + ${fmtNum(pay.bonus_points)}` : ''}</td>
                      <td className="hub-hide-sm small">{pay.provider}</td>
                      <td className="adm-pay-state"><PaymentStatusChip status={pay.status} /><div className="muted small">{paymentState(pay, now).text}</div></td>
                      <td><PaymentActions payment={pay} stripeApi={stripeApi} onDone={(text) => { setResult({ ok: true, text }); reload(); }} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Points ledger (last 50)" icon="📒">
          {ledger.length === 0 ? <p className="muted small">No point movements.</p> : (
            <div className="hub-table-wrap">
              <table className="hub-table">
                <thead><tr><th>When</th><th>What</th><th className="num">Change</th><th className="num">Balance</th><th className="hub-hide-sm">Note</th></tr></thead>
                <tbody>
                  {ledger.map((l) => (
                    <tr key={l.id}>
                      <td className="small">{fmtWhen(l.created_at)}</td>
                      <td className="small">{REASON_LABEL[l.reason] ?? l.reason}{l.item_id ? `: ${findItem(l.item_id)?.name ?? l.item_id}` : ''}</td>
                      <td className={`num ${l.delta < 0 ? 'hub-down' : 'hub-up'}`}>{l.delta > 0 ? '+' : ''}{fmtNum(l.delta)}</td>
                      <td className="num">{fmtNum(l.balance_after)}</td>
                      <td className="hub-hide-sm small muted">{l.note ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel></>}

        <Panel title="Online matches (last 20)" icon="⚔️">
          {matches.length === 0 ? <p className="muted small">No online matches.</p> : <OnlineMatchTable rows={matches} />}
        </Panel>

        <Panel title="Admin history" icon="📜">
          {audit.length === 0 ? <Empty title="No admin actions on this player" /> : <AuditTable rows={audit} showTarget={false} />}
        </Panel>
      </div>

      {dialog?.kind === 'adjust' && (
        <ConfirmDialog title={`Adjust ${name}’s points`} confirmLabel="Apply" danger={deltaNum < 0}
          effect={<p>Current balance ◆ {fmtNum(p.balance ?? 0)}. Use a negative number to remove points. Recorded in the ledger as an admin adjustment.</p>}
          note={{ label: 'Reason', required: true, placeholder: 'Compensation for lost match' }}
          onConfirm={(note) => (deltaOk ? act({ action: 'adjust_points', delta: deltaNum, note }, (d) => `Balance is now ◆ ${fmtNum(Number(d.balance))}.`) : Promise.resolve(`Enter a whole number between -${MAX_POINT_ADJUST} and ${MAX_POINT_ADJUST}, not 0.`))}
          onClose={() => setDialog(null)}>
          <div className="field">
            <label htmlFor="adm-delta">Points (+ add, − remove)</label>
            <input id="adm-delta" className="input" inputMode="numeric" value={delta} onChange={(e) => setDelta(e.target.value.trim())} placeholder="500 or -200" />
            {delta && deltaOk && <span className="muted small">New balance: ◆ {fmtNum((p.balance ?? 0) + deltaNum)}</span>}
          </div>
        </ConfirmDialog>
      )}
      {dialog?.kind === 'mail' && (
        <ConfirmDialog title={`Write to ${name}`} confirmLabel="Send" effect="The message comes from “Stikaboom”. They cannot answer it."
          onConfirm={async () => { const r = await adminPost('/api/admin/message', { player: p.user_id, ...mail }); if (!r.ok) return r.error; setResult({ ok: true, text: 'Message sent.' }); reload(); return null; }}
          onClose={() => setDialog(null)}>
          <div className="field"><label htmlFor="adm-ms">Subject</label><input id="adm-ms" className="input" maxLength={100} value={mail.subject} onChange={(e) => setMail({ ...mail, subject: e.target.value })} /></div>
          <div className="field"><label htmlFor="adm-mb">Text</label><textarea id="adm-mb" className="input" rows={4} maxLength={2000} value={mail.body} onChange={(e) => setMail({ ...mail, body: e.target.value })} /></div>
        </ConfirmDialog>
      )}
      {dialog?.kind === 'grant' && (
        <ConfirmDialog title={`Grant ${findItem(dialog.itemId)?.name}?`} confirmLabel="Grant item"
          effect={`${name} gets the item for free (no points are charged). Recorded in the audit log.`}
          onConfirm={() => act({ action: 'grant_item', itemId: dialog.itemId }, () => { setGrantId(''); return 'Item granted.'; })}
          onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'revoke' && (
        <ConfirmDialog title={`Revoke ${findItem(dialog.itemId)?.name ?? dialog.itemId}?`} confirmLabel="Revoke" danger
          effect="The item is removed from the player and unequipped."
          onConfirm={() => act({ action: 'revoke_item', itemId: dialog.itemId, refund }, (d) => (Number(d.refunded) > 0 ? `Item revoked; ◆ ${fmtNum(Number(d.refunded))} refunded.` : 'Item revoked.'))}
          onClose={() => setDialog(null)}>
          {dialog.paid > 0 && (
            <label className="small"><input type="checkbox" checked={refund} onChange={(e) => setRefund(e.target.checked)} /> Refund the ◆ {fmtNum(dialog.paid)} points paid</label>
          )}
        </ConfirmDialog>
      )}
      {dialog?.kind === 'ban' && (
        <ConfirmDialog title={`Suspend ${name}?`} confirmLabel="Suspend" danger
          effect="Blocks sign-in, purchases, equipping and online play, and removes them from the game server now. Points and items are kept. You can lift it later."
          note={{ label: 'Reason (shown in the audit log)', required: true, placeholder: 'Harassment in online match, report #12' }}
          onConfirm={(note) => act({ action: 'ban', reason: note }, () => `${name} is suspended.`)}
          onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'unban' && (
        <ConfirmDialog title={`Lift ${name}’s suspension?`} confirmLabel="Lift suspension"
          effect="The player can sign in, buy and play online again."
          onConfirm={() => act({ action: 'unban' }, () => 'Suspension lifted.')}
          onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'rename' && (
        <ConfirmDialog title={`Rename ${name}`} confirmLabel="Save"
          effect="Use this for offensive or impersonating names. The player is not notified."
          onConfirm={() => (renameProblem ? Promise.resolve(`Username: ${renameProblem}`) : act({ action: 'rename', username, displayName }, () => 'Name updated.'))}
          onClose={() => setDialog(null)}>
          <div className="field">
            <label htmlFor="adm-username">Username</label>
            <input id="adm-username" className="input" value={username} maxLength={20} onChange={(e) => setUsername(e.target.value.toLowerCase())} />
            {username && renameProblem && <span className="small hub-down">{renameProblem}</span>}
          </div>
          <div className="field">
            <label htmlFor="adm-display">Display name</label>
            <input id="adm-display" className="input" value={displayName} maxLength={32} onChange={(e) => setDisplayName(e.target.value)} />
          </div>
        </ConfirmDialog>
      )}
      {dialog?.kind === 'kick' && (
        <ConfirmDialog title={`Kick ${name} from the game server?`} confirmLabel="Kick" danger
          effect="Disconnects them now and frees their seat (the AI takes over a running match). They can reconnect; suspend the account to keep them out."
          onConfirm={() => act({ action: 'kick' }, (d) => (d.kicked ? `${name} was kicked.` : `${name} was not connected.`))}
          onClose={() => setDialog(null)} />
      )}
    </HubPage>
  );
}
