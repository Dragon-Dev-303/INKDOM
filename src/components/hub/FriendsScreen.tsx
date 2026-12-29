'use client';

import Link from 'next/link';
import { useState } from 'react';
import { cleanRef, CODE_MAX, inviteLink } from '@/lib/referral';
import type { FriendsData } from '@/meta/types';
import { services } from '@/services';
import { fmtDate, fmtNum } from './format';
import { useAction, useMounted, useService } from './hooks';
import { Chip, type ChipTone, Empty, ErrorNote, HubPage, Loading, Panel, ResultLine, Stat } from './ui';

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const STATUS: Record<FriendsData['friends'][number]['status'], { label: string; tone: ChipTone }> = {
  joined: { label: 'Joined, nothing bought yet', tone: 'neutral' }, paid: { label: 'Reward received', tone: 'good' }, owed: { label: 'On its way', tone: 'warn' }, sent: { label: 'Sent', tone: 'good' }, cancelled: { label: 'Cancelled', tone: 'bad' },
};

export default function FriendsScreen() {
  const [res, reload] = useService('friends', () => services.friends());
  return (
    <HubPage featureId="friends">
      {res.status === 'loading' && <Loading />}
      {res.status === 'error' && <ErrorNote {...res} from="/friends" />}
      {res.status === 'ready' && <Friends d={res.data} reload={reload} />}
    </HubPage>
  );
}

function Friends({ d, reload }: { d: FriendsData; reload: () => void }) {
  const mounted = useMounted();
  const act = useAction();
  const [copied, setCopied] = useState(false);
  const [email, setEmail] = useState(d.payout ?? '');
  const [code, setCode] = useState('');
  const link = mounted ? inviteLink(window.location.origin, d.code) : '';
  const copy = () => void act.run(() => navigator.clipboard.writeText(link), 'Link copied. Send it to your friends.').then((ok) => { setCopied(ok); if (ok) window.setTimeout(() => setCopied(false), 1500); });
  const share = mounted && typeof navigator.share === 'function' ? () => void navigator.share({ title: 'Stikaboom', text: 'Play Stikaboom with me!', url: link }).catch(() => {}) : null;
  const money = d.cash || d.cents_owed > 0 || d.cents_sent > 0;
  return (
    <div className="hub-stack">
      <ResultLine result={act.result} onClose={act.clear} />
      <Panel title={d.percent > 0 ? `Invite a friend, get ${d.percent}%` : 'Invite your friends'} icon="🎉">
        <p>{d.percent > 0
          ? <>When somebody joins with your link and buys points for the first time, you get <b>{d.percent}%</b> of {d.cash ? 'what they paid, in money' : 'the points they bought'}. Your friend still gets everything they paid for.</>
          : 'Send them your link. There is no reward for it at the moment.'}</p>
        <div className="hub-row">
          <input className="hub-input" style={{ flex: 1, minWidth: 200 }} readOnly value={link} aria-label="Your invite link" onFocus={(e) => e.target.select()} />
          <button className="btn primary" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
          {share && <button className="btn" onClick={share}>Share</button>}
        </div>
        <p className="muted small">Or tell them your code: <b>{d.code}</b></p>
      </Panel>
      <div className="hub-stats">
        <Stat label="Friends joined" value={fmtNum(d.total)} />
        <Stat label="Points earned" value={`◆ ${fmtNum(d.points)}`} />
        {money && <Stat label="Money received" value={usd(d.cents_sent)} />}
        {money && <Stat label="On its way" value={usd(d.cents_owed)} />}
      </div>
      {money && (
        <Panel title="Where should we send your money?" icon="💵">
          <form className="hub-row" onSubmit={(e) => { e.preventDefault(); void act.run(() => services.setPayout(email.trim()), 'Saved.').then((ok) => ok && reload()); }}>
            <input className="hub-input" style={{ maxWidth: 320 }} type="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} aria-label="PayPal email" placeholder="PayPal email" />
            <button className="btn" disabled={act.busy}>Save</button>
          </form>
          <p className="muted small">Only you and the people who run Stikaboom see it. We pay {d.holdDays} days after the purchase, in case it is refunded.</p>
        </Panel>
      )}
      <Panel title="Your friends" icon="👥">
        {d.friends.length === 0 ? <Empty title="Nobody yet">Send your link to a friend to get started.</Empty> : (
          <div className="hub-table-wrap"><table className="hub-table">
            <thead><tr><th>Friend</th><th>Joined</th><th>Status</th><th className="num">Your reward</th></tr></thead>
            <tbody>{d.friends.map((f, i) => (
              <tr key={`${f.name}-${i}`}><td><strong>{f.name}</strong></td><td>{fmtDate(f.at)}</td>
                <td><Chip tone={STATUS[f.status].tone}>{STATUS[f.status].label}</Chip>{f.status === 'owed' && f.due_at && <span className="muted small"> from {fmtDate(f.due_at)}</span>}</td>
                <td className="num">{f.status === 'joined' || f.status === 'cancelled' ? '—' : f.cents ? usd(f.cents) : `◆ ${fmtNum(f.points)}`}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </Panel>
      {d.invited_by || d.promo ? <p className="muted small">{d.promo ? `You joined with the promo code ${d.promo}.` : `You were invited by ${d.invited_by}.`}</p> : (
        <Panel title="Do you have a code?" icon="📨">
          <form className="hub-row" onSubmit={(e) => { e.preventDefault(); void act.run(() => services.claimRef(code), 'The code is saved. Thank you!').then((ok) => ok && reload()); }}>
            <input className="hub-input" style={{ width: 160 }} maxLength={CODE_MAX} required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} aria-label="Promo code or friend’s code" placeholder="Code" />
            <button className="btn" disabled={act.busy || !cleanRef(code)}>Save</button>
          </form>
          <p className="muted small">A promo code or the code of a friend. Possible in your first 7 days, before your first purchase.</p>
        </Panel>
      )}
      <p className="muted small">One reward per friend, for their first purchase only. If it is refunded, the reward is taken back. Inviting yourself with a second account is not allowed. Points are bought in the <Link href="/shop">shop</Link>.</p>
    </div>
  );
}
