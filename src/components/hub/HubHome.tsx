'use client';

import Link from 'next/link';
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { GameIcon, type IconName } from '@/components/fx/GameIcon';
import { useIntro } from '@/components/fx/Intro';
import LobbyStage from '@/components/fx/LobbyStage';
import ModeArt from '@/components/fx/ModeArt';
import { HighlightBadge, useHighlights } from '@/components/Highlight';
import { levelFor, loadCareer } from '@/game/career';
import { DEFAULT_SQUAD } from '@/game/config/botTypes';
import { getCharacter } from '@/game/config/characters';
import { resolveLoadout } from '@/game/config/shop';
import { DEFAULT_FIGHTER, loadFighter, loadSquad, loadStyle } from '@/game/fighterPref';
import { useAccount } from '@/lib/account/AccountContext';
import { DISCORD_URL } from '@/lib/brand';
import { eventKind } from '@/meta/events';
import { services } from '@/services';
import { currentSeason, effects, phaseOf } from './EventsScreen';
import { fmtRelative } from './format';
import { useAction, useMounted, useNow, useService } from './hooks';
import { RewardDialog } from './RewardDialog';
import { WelcomeDialog } from './WelcomeDialog';

/** Day the reward window was closed without collecting: it opens by itself once per visit. */
let reminded = '';
/** The same for the welcome gift. */
let welcomed = false;

function RailButton({ icon, label, alert = false, ...to }: { icon: IconName; label: ReactNode; alert?: boolean } & ({ href: string } | { onClick: () => void })) {
  const inside = <><GameIcon name={icon} size={40} />{alert && <span className="rail-alert" aria-hidden="true">!</span>}<span>{label}</span></>;
  const cls = `rail-btn${alert ? ' alert' : ''}`;
  return 'href' in to ? <Link href={to.href} className={cls}>{inside}</Link> : <button type="button" className={cls} onClick={to.onClick}>{inside}</button>;
}

/** The lobby (GDD §16): your boss on the roof, the ways to play, today's reward, season and events. */
export default function HubHome() {
  const { account, refresh } = useAccount();
  const marks = useHighlights();
  const [me, reloadMe] = useService(`me:${account.signedIn}`, () => services.me());
  const [cal] = useService('calendar', () => services.calendar());
  const now = useNow();
  const mounted = useMounted();
  const act = useAction();
  const gift = useAction();
  const [giftClosed, setGiftClosed] = useState(false);
  const [asked, setAsked] = useState<boolean | null>(null);
  const data = me.status === 'ready' ? me.data : null;
  const id = data?.boss?.character ?? (mounted ? loadFighter() : DEFAULT_FIGHTER);
  const boss = getCharacter(id)!;
  const level = mounted ? Math.max(levelFor(loadCareer().xp), levelFor(data?.stats?.xp ?? 0)) : 1;
  const squad = useMemo(() => (mounted ? loadSquad() : [...DEFAULT_SQUAD]), [mounted]);
  const look = account.signedIn ? account.loadout : null;
  const cosmetics = useMemo(() => resolveLoadout(look), [look]);
  const season = cal.status === 'ready' && now ? currentSeason(cal.data.seasons, now) : null;
  const live = cal.status === 'ready' && now ? cal.data.events.filter((e) => phaseOf(e, now) === 'live') : [];
  const due = !!data && !data.daily.claimed;
  // A dialog lies over everything: it waits until the loading screen and the film are over.
  const intro = useIntro();
  const welcome = !intro && !giftClosed && !welcomed ? data?.welcome ?? null : null;
  const rewardOpen = !intro && !welcome && (asked ?? (due && reminded !== data.daily.today));
  const claim = () => act.run(() => services.claimDaily(), (r) => `◆ ${r.points} collected. Come back tomorrow for the next one.`).then((ok) => { if (ok) { setAsked(true); reloadMe(); void refresh(); } return ok; });
  const claimGift = () => gift.run(() => services.claimWelcome(), (r) => `◆ ${r.points}`).then((ok) => { if (ok) { reloadMe(); void refresh(); } return ok; });

  return (
    <div className="lobby">
      <LobbyStage id={id} style={data?.boss?.style ?? (mounted ? loadStyle() : undefined)} squad={squad} cosmetics={cosmetics} label={boss.name} />
      <div className="lobby-shade" aria-hidden="true" />

      <div className="lobby-head">
        <h1>Take the <em>roof</em>.<br />Hold the <i>flag</i>.</h1>
      </div>

      <nav className="lobby-rail" aria-label="Today">
        <RailButton icon="gift" label="Reward" alert={due} onClick={() => setAsked(true)} />
        <RailButton icon="calendar" label="Events" alert={live.length > 0} href="/events" />
        <RailButton icon="trophy" label="Ranking" href="/leaderboard" />
        <RailButton icon="friends" label="Invite" href="/friends" />
        <RailButton icon="cap" label="Training" href="/tutorial" />
        <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className="rail-btn discord" aria-label="Join our Discord (opens in a new tab)"><GameIcon name="chat" size={40} /><span>Discord</span></a>
      </nav>

      <div className="lobby-boss" style={{ '--who': boss.color } as CSSProperties}>
        <strong>{boss.name}</strong>
        <span>Level {level}{data?.stats ? ` · ${data.stats.rating} rating` : ''}{data?.team ? ` · [${data.team.tag}]` : ''}</span>
        <span className="lobby-boss-links"><Link href="/boss" className="btn small">Edit boss</Link><Link href="/hangar" className="btn small">Squad</Link></span>
      </div>

      <div className="lobby-play">
        {season && (
          <Link href="/leaderboard" className="lobby-season">
            <GameIcon name="trophy" size={34} />
            <span><strong>Season {season.number}: {season.name}</strong><small>ends {fmtRelative(season.ends_at, now)}{data?.season ? ` · you are number ${data.season.rank}` : ''}</small></span>
          </Link>
        )}
        {live.slice(0, 1).map((e) => (
          <Link key={e.id} href="/events" className="lobby-season event">
            <span aria-hidden="true" style={{ fontSize: 26 }}>{eventKind(e.kind).icon}</span>
            <span><strong>{e.title}</strong><small>{effects(e)[0] ?? e.description} · ends {fmtRelative(e.ends_at, now)}</small></span>
          </Link>
        ))}
        <Link href="/play" className="play-card play-now">
          <ModeArt scene="duel" />
          <span className="play-card-text"><strong>Battle</strong><small>15 modes, alone or with friends</small></span>
          <HighlightBadge items={marks} kind="menu" id="play" />
        </Link>
        <Link href="/play?mode=story" className="play-card story">
          <ModeArt scene="story" />
          <span className="play-card-text"><strong>Story</strong><small>20 funny adventures</small></span>
        </Link>
        <Link href="/online" className="play-card online">
          <ModeArt scene="online" />
          <span className="play-card-text"><strong>Online</strong><small>Real opponents</small></span>
          <HighlightBadge items={marks} kind="menu" id="online" />
        </Link>
      </div>

      {welcome && data && <WelcomeDialog offer={welcome} name={data.name} busy={gift.busy} error={gift.result && !gift.result.ok ? gift.result.text : null} onClaim={claimGift} onClose={() => { welcomed = true; setGiftClosed(true); }} />}
      {rewardOpen && <RewardDialog me={data} signedOut={me.status === 'error' && me.code === 'signed_out'} busy={act.busy} result={act.result ?? (me.status === 'error' && me.code !== 'signed_out' ? { ok: false, text: me.error } : null)} onClaim={claim} onClose={() => { reminded = data?.daily.today ?? ''; setAsked(false); }} />}
    </div>
  );
}
