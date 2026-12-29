'use client';

import Link from 'next/link';
import { useEffect, useRef, type ReactNode } from 'react';
import { fx } from '@/components/fx/fx';
import { GameIcon } from '@/components/fx/GameIcon';
import { accountHref } from '@/lib/account/flow';
import type { MeData } from '@/meta/types';

/** A window of the game (native <dialog>: focus stays inside, Esc closes). */
export function GameDialog({ title, onClose, children, className = '' }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog ref={ref} className={`game-dialog ${className}`} aria-label={title} onClose={() => { if (!ref.current?.open) onClose(); }} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div className="game-dialog-in">
        <h2 className="game-dialog-title">{title}</h2>
        <button type="button" className="game-dialog-x" onClick={() => ref.current?.close()} aria-label="Close"><GameIcon name="close" size={26} /></button>
        {children}
      </div>
    </dialog>
  );
}

/** The seven days of the daily reward. A missed day starts again. */
export function RewardDialog({ me, signedOut, busy, result, onClaim, onClose }: {
  me: MeData | null; signedOut: boolean; busy: boolean; result: { ok: boolean; text: string } | null; onClaim: () => Promise<boolean>; onClose: () => void;
}) {
  const today = useRef<HTMLDivElement>(null);
  const claim = async () => {
    const from = today.current?.getBoundingClientRect();
    if (!(await onClaim())) return;
    fx.sound('captured');
    fx.confetti();
    if (from) fx.coins(from, 18);
  };
  const n = me?.dailyRewards.length ?? 7;
  const got = me ? (me.daily.claimed ? ((me.daily.streak - 1) % n) + 1 : me.daily.streak % n) : 0;
  return (
    <GameDialog title="Daily reward" onClose={onClose} className="reward-dialog">
      {signedOut ? (
        <>
          <p>Free points every day. They are kept in your account.</p>
          <div className="hub-row" style={{ justifyContent: 'center' }}><Link className="btn primary" href={accountHref('signup', '/')}>Create an account</Link><Link className="btn" href={accountHref('signin', '/')}>Sign in</Link></div>
        </>
      ) : me && (
        <>
          <div className="reward-days">
            {me.dailyRewards.map((points, i) => {
              const state = i < got ? 'claimed' : i === got && !me.daily.claimed ? 'today' : 'locked';
              return (
                <div key={i} ref={state === 'today' ? today : undefined} className={`reward-day ${state}${i === n - 1 ? ' big' : ''}`}>
                  <span>Day {i + 1}</span>
                  <GameIcon name={i === n - 1 ? 'gift' : 'gem'} size={i === n - 1 ? 56 : 38} />
                  <b>{points}</b>
                  {state === 'claimed' && <span className="reward-stamp"><GameIcon name="check" size={40} /><span className="sr-unread">collected</span></span>}
                </div>
              );
            })}
          </div>
          <button className="btn primary big" disabled={me.daily.claimed || busy} onClick={() => void claim()}>{me.daily.claimed ? 'Collected today' : 'Collect'}</button>
          {result && <p className={result.ok ? 'reward-ok' : 'reward-bad'} role={result.ok ? 'status' : 'alert'}>{result.text}</p>}
          <p className="muted small">{me.daily.streak > 0 ? `${me.daily.streak} ${me.daily.streak === 1 ? 'day' : 'days'} in a row. ` : ''}A new day starts at midnight UTC.</p>
        </>
      )}
    </GameDialog>
  );
}
