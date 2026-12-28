'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { CountUp } from '@/components/fx/CountUp';
import { GameIcon } from '@/components/fx/GameIcon';
import { levelFor, levelProgress, loadCareer } from '@/game/career';
import type { CharacterId } from '@/game/config/characters';
import { loadFighter } from '@/game/fighterPref';
import { drawAvatar } from '@/game/render/avatar';
import { useAccount } from '@/lib/account/AccountContext';
import { services } from '@/services';
import { useMounted, useService } from '../hub/hooks';

/** Face of a fighter in its disc. */
export function Face({ id, size }: { id: CharacterId; size: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    c.width = c.height = Math.round(size * Math.min(window.devicePixelRatio || 1, 2));
    drawAvatar(ctx, c.width, { character: id, team: 'ATTACKER' }, 0);
  }, [id, size]);
  return <canvas ref={ref} style={{ width: size, height: size }} aria-hidden="true" />;
}

/** Who plays: face, name, level and the way to the next one. */
export function PlayerPlate() {
  const { account, loading } = useAccount();
  const mounted = useMounted();
  const [me] = useService(`plate:${account.signedIn}`, () => (account.signedIn ? services.me() : Promise.resolve(null)));
  const data = me.status === 'ready' ? me.data : null;
  if (!mounted || loading) return <span className="plate plate-wait" aria-hidden="true" />;
  // Battles against the computer count in this browser, online ones in the account: the better one shows.
  const local = loadCareer().xp;
  const online = data?.stats?.xp ?? 0;
  const lp = levelProgress(levelFor(local) >= levelFor(online) ? local : online);
  const name = account.signedIn ? account.username ?? 'Player' : 'Guest';
  return (
    <Link href={account.signedIn ? '/profile' : '/account'} className="plate" aria-label={`${name}, level ${lp.level}. ${account.signedIn ? 'Profile' : 'Sign in'}`}>
      <span className="plate-face"><Face id={data?.boss?.character ?? loadFighter()} size={46} /><b className="plate-level">{lp.level}</b></span>
      <span className="plate-text">
        <span className="plate-name">{name}</span>
        <span className="plate-xp"><span style={{ width: `${Math.round((lp.into / lp.needed) * 100)}%` }} /></span>
      </span>
    </Link>
  );
}

/** Signed out: "Sign in". Signed in: the points, and the way to get more. */
export function Wallet() {
  const { account, loading } = useAccount();
  if (loading) return <span className="wallet-pill wallet-wait" aria-hidden="true" />;
  if (!account.signedIn) return <Link href="/account" className="btn primary small wallet-signin">Sign in</Link>;
  return (
    <Link href="/shop" className="wallet-pill" aria-label={`${(account.balance ?? 0).toLocaleString('en-US')} points: open the shop`}>
      <GameIcon name="gem" size={26} />
      <span className="hub-points"><CountUp value={account.balance ?? 0} /></span>
      <span className="wallet-plus" aria-hidden="true">+</span>
    </Link>
  );
}
