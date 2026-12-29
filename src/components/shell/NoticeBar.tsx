'use client';

import Link from 'next/link';
import { useAccount } from '@/lib/account/AccountContext';
import { accountHref, VPN_MESSAGE } from '@/lib/account/flow';
import { services } from '@/services';
import { maintenanceRuns } from '@/meta/notices';
import { welcomeDay } from '@/meta/welcome';
import { fmtDateTime, fmtNum } from '../hub/format';
import { useNow, useService } from '../hub/hooks';

/** What the operator wants everybody to know, and maintenance in the next 24 hours. Asked again every 5 minutes. */
export function NoticeBar() {
  const now = useNow(60_000);
  const [res] = useService(`notices:${Math.floor(now / 300_000)}`, () => (now ? services.notices() : Promise.resolve({ notice: null, maintenance: null, sale: null, welcome: null })));
  const { account, loading, invite, refresh } = useAccount();
  if (!now) return null;
  const { notice, maintenance: m, sale, welcome } = res.status === 'ready' ? res.data : { notice: null, maintenance: null, sale: null, welcome: null };
  // A code nobody knows is no invitation; without an answer it is taken for a friend's.
  const invited = !loading && !account.signedIn && !account.vpn && invite && invite.info?.kind !== null ? invite : null;
  const promo = invited?.info?.kind === 'promo' ? invited.info : null;
  const soon = m && Date.parse(m.endsAt) > now && Date.parse(m.startsAt) - now < 86_400_000;
  return (
    <>
      {account.vpn && <div className="notice error hub-notice-bar" role="alert">🛡️ {VPN_MESSAGE} <button type="button" className="link" onClick={() => void refresh()}>Try again</button></div>}
      {invited && <div className="notice info hub-notice-bar" role="status">🎉 {!promo ? 'A friend invited you to Stikaboom.' : promo.gift > 0 ? <>Your code <b>{invited.code}</b>: join now and get <b>{fmtNum(promo.gift)} points</b> free.</> : <>You came with the code <b>{invited.code}</b>. Welcome to Stikaboom!</>} <Link href={accountHref('signup', '/')}>Create your account</Link></div>}
      {welcome && !loading && !account.signedIn && !account.vpn && <div className="notice success hub-notice-bar" role="status">🎁 {welcome.title}: join until {welcomeDay(welcome.lastDay)} and get <b>{fmtNum(welcome.points)} points</b> free{welcome.limit > 0 ? `, for the first ${fmtNum(welcome.limit)} players` : ''}. <Link href={accountHref('signup', '/')}>Create your account</Link></div>}
      {sale && Date.parse(sale.endsAt) > now && <div className="notice success hub-notice-bar" role="status">🎉 {sale.title}: points up to {sale.top}% cheaper until {fmtDateTime(sale.endsAt)}. <Link href="/shop">Open the shop</Link></div>}
      {notice && <div className={`notice ${notice.level === 'warn' ? 'error' : 'info'} hub-notice-bar`} role="status">📣 {notice.text}</div>}
      {soon && <div className="notice hub-notice-bar" role="status">🔧 {maintenanceRuns(m, now) ? `Maintenance until ${fmtDateTime(m.endsAt)}: no new online matches.` : `Maintenance from ${fmtDateTime(m.startsAt)} to ${fmtDateTime(m.endsAt)}: no new online matches then.`} {m.message}</div>}
    </>
  );
}
