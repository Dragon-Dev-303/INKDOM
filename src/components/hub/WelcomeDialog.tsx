'use client';

import { useRef } from 'react';
import { fx } from '@/components/fx/fx';
import { GameIcon } from '@/components/fx/GameIcon';
import type { WelcomeOffer } from '@/meta/welcome';
import { fmtNum } from './format';
import { GameDialog } from './RewardDialog';

/** The gift for joining during a campaign, collected once in the lobby. */
export function WelcomeDialog({ offer, name, busy, error, onClaim, onClose }: { offer: WelcomeOffer; name: string; busy: boolean; error: string | null; onClaim: () => Promise<boolean>; onClose: () => void }) {
  const gift = useRef<HTMLDivElement>(null);
  const claim = async () => {
    const from = gift.current?.getBoundingClientRect();
    if (!(await onClaim())) return;
    fx.sound('captured');
    fx.confetti();
    if (from) fx.coins(from, 26);
    onClose();
  };
  return (
    <GameDialog title={`Welcome, ${name}!`} onClose={onClose} className="welcome-dialog">
      <div ref={gift} className="welcome-gift"><GameIcon name="gift" size={104} /><b>◆ {fmtNum(offer.points)}</b></div>
      <p>You joined during the <strong>{offer.title}</strong>. This is our thank-you: spend it on hats and colours in the shop, or start your own team.</p>
      <button className="btn primary big" disabled={busy} onClick={() => void claim()}>Collect {fmtNum(offer.points)} points</button>
      {error && <p className="reward-bad" role="alert">{error}</p>}
    </GameDialog>
  );
}
