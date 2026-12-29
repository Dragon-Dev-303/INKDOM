'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { FEATURE_ICON, GameIcon, type IconName } from '@/components/fx/GameIcon';
import { HighlightBadge, useHighlights } from '@/components/Highlight';
import { featureHref, featuresByGroup, getFeature, navFeatureForPath, type FeatureGroup } from '@/features/registry';
import { useAccount } from '@/lib/account/AccountContext';
import { DISCORD_URL } from '@/lib/brand';

const GROUPS = featuresByGroup();

/** The menu: four columns of about the same length, with a word on what waits behind every entry. */
const MENU: readonly { title: string; tone: string; items: readonly (readonly [id: string, hint: string])[] }[] = [
  { title: 'Play', tone: 'play', items: [['hub', 'Your boss and today’s reward'], ['play', 'Story and 15 battle modes'], ['online', 'Fight real players'], ['tutorial', 'Learn it in five lessons'], ['moves', 'Every punch, kick and combo']] },
  { title: 'World & army', tone: 'world', items: [['world', 'Conquer the city'], ['events', 'What is on this week'], ['boss', 'Build your fighter'], ['hangar', 'Pick your squad of bots'], ['commander', 'Lead a siege from above']] },
  { title: 'Community', tone: 'community', items: [['team', 'Your team and its treasury'], ['friends', 'Bring friends, earn points'], ['leaderboard', 'The best of the season'], ['inbox', 'Messages and news'], ['profile', 'Your stats and battles']] },
  { title: 'Shop & more', tone: 'store', items: [['shop', 'Points, weapons and looks'], ['settings', 'Controls, sound and picture'], ['help', 'Answers, or report a player'], ['account', 'Sign in and password'], ['admin', 'Run the game']] },
];

/** Every screen, and the way to the community (the admin entry only for admins). */
export function NavList({ activeId, onNavigate, isAdmin = false }: { activeId: string | null; onNavigate?: () => void; isAdmin?: boolean }) {
  const marks = useHighlights();
  return (
    <div className="menu-in">
      <div className="menu-cols">
        {MENU.map((g) => (
          <section key={g.tone} className={`menu-col menu-${g.tone}`} aria-labelledby={`nav-${g.tone}`}>
            <h2 id={`nav-${g.tone}`}>{g.title}</h2>
            <ul>
              {g.items.map(([id, hint]) => {
                const f = getFeature(id)!;
                if (f.adminOnly && !isAdmin) return null;
                return (
                  <li key={id}>
                    <Link href={featureHref(f)} className={`menu-link${id === activeId ? ' active' : ''}`} aria-current={id === activeId ? 'page' : undefined} onClick={onNavigate}>
                      <span className="menu-icon"><GameIcon name={FEATURE_ICON[id]} size={34} /></span>
                      <span className="menu-text"><strong>{id === 'hub' ? 'Lobby' : f.title}</strong><small>{hint}</small></span>
                      <HighlightBadge items={marks} kind="menu" id={id} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className="menu-discord">
        <GameIcon name="chat" size={52} />
        <span><strong>Join our Discord</strong><small>Find teammates, hear news first and tell us what to build next.</small></span>
        <b className="btn">Join now</b>
      </a>
    </div>
  );
}

const useActive = () => navFeatureForPath(usePathname() ?? '/');

/** NavList with the current route highlighted (reads the pathname, so it sits under Suspense). */
export function ActiveNav({ onNavigate }: { onNavigate?: () => void }) {
  const { account } = useAccount();
  return <NavList activeId={useActive()?.id ?? null} onNavigate={onNavigate} isAdmin={Boolean(account.isAdmin)} />;
}

const DOCK: readonly { label: string; href: string; icon: IconName; group: FeatureGroup | 'hub'; play?: boolean; wide?: boolean }[] = [
  { label: 'Lobby', href: '/', icon: 'home', group: 'hub' },
  { label: 'Shop', href: '/shop', icon: 'bag', group: 'store', wide: true },
  { label: 'Army', href: '/boss', icon: 'crown', group: 'army' },
  { label: 'Play', href: '/play', icon: 'swords', group: 'play', play: true },
  { label: 'World', href: '/world', icon: 'map', group: 'world' },
  { label: 'Team', href: '/team', icon: 'shield', group: 'community' },
];

export function DockList({ group = null, onMenu, open = false }: { group?: FeatureGroup | 'hub' | null; onMenu: () => void; open?: boolean }) {
  return (
    <>
      {DOCK.map((d) => {
        const on = d.group === group && !d.play;
        return (
          <Link key={d.href} href={d.href} className={`dock-item${d.play ? ' dock-play' : ''}${on ? ' on' : ''}${d.wide ? ' dock-wide' : ''}`} aria-current={on ? 'true' : undefined}>
            <GameIcon name={d.icon} size={d.play ? 44 : 34} /><span>{d.label}</span>
          </Link>
        );
      })}
      <button id="hub-menu-btn" type="button" className={`dock-item${open ? ' on' : ''}`} aria-expanded={open} aria-controls="hub-nav" onClick={onMenu}>
        <GameIcon name={open ? 'close' : 'menu'} size={34} /><span>{open ? 'Close' : 'Menu'}</span>
      </button>
    </>
  );
}

export function ActiveDock(p: { onMenu: () => void; open: boolean }) {
  const f = useActive();
  return <DockList {...p} group={f?.id === 'hub' ? 'hub' : f?.group ?? null} />;
}

/** The other screens of the same part of the game, one tap away. */
/** On a phone the row is wider than the screen: the open page is moved into view. */
function showActive(nav: HTMLElement | null) {
  const on = nav?.querySelector<HTMLElement>('.on');
  if (nav && on) nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;
}

export function SubNav() {
  const f = useActive();
  if (!f || f.id === 'hub' || f.group === 'system') return null;
  const all = GROUPS.find((g) => g.group === f.group)?.features.filter((x) => x.id !== 'hub') ?? [];
  if (all.length < 2) return null;
  return (
    <nav key={f.id} ref={showActive} className="subnav" aria-label="In this part of the game">
      {all.map((x) => (
        <Link key={x.id} href={featureHref(x)} className={x.id === f.id ? 'on' : ''} aria-current={x.id === f.id ? 'page' : undefined}><GameIcon name={FEATURE_ICON[x.id]} size={22} />{x.title}</Link>
      ))}
    </nav>
  );
}

/** Two strokes of ink cross the screen when another page opens. */
export function InkWipe() {
  const path = usePathname();
  const [prev, setPrev] = useState(path);
  const [n, setN] = useState(0);
  if (prev !== path) { setPrev(path); setN(n + 1); }
  return n === 0 ? null : <div key={n} className="ink-wipe" aria-hidden="true"><i /><i /><i /></div>;
}
