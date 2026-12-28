'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { GameIcon } from '@/components/fx/GameIcon';
import { useNow, useService } from '@/components/hub/hooks';
import { useAccount } from '@/lib/account/AccountContext';
import { services } from '@/services';

/** Inbox link with the unread count. */
export function InboxBell() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener('inkdom:inbox-changed', bump);
    return () => window.removeEventListener('inkdom:inbox-changed', bump);
  }, []);
  const { account } = useAccount();
  const now = useNow(60_000);
  const [res] = useService(`unread:${account.signedIn}:${version}:${Math.floor(now / 120_000)}`, () => (account.signedIn ? services.unread() : Promise.resolve({ unread: 0 })));
  const n = res.status === 'ready' ? res.data.unread : 0;
  return (
    <Link href="/inbox" className="hub-icon-btn" aria-label={n ? `Inbox, ${n} unread` : 'Inbox'}>
      <GameIcon name="mail" size={28} />
      {n > 0 && <span className="hub-dot-count" aria-hidden="true">{n}</span>}
    </Link>
  );
}
