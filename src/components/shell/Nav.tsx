'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { FEATURE_ICON, GameIcon, type IconName } from '@/components/fx/GameIcon';
import { HighlightBadge, useHighlights } from '@/components/Highlight';
import { featureHref, featuresByGroup, navFeatureForPath, STATUS_LABELS, type FeatureGroup } from '@/features/registry';
import { useAccount } from '@/lib/account/AccountContext';

const GROUPS = featuresByGroup();
const ADMIN_GROUPS = featuresByGroup({ includeAdmin: true });

/** Every screen, by group, from the feature registry (admin entries only for admins). */
export function NavList({ activeId, onNavigate, isAdmin = false }: { activeId: string | null; onNavigate?: () => void; isAdmin?: boolean }) {
  const marks = useHighlights();
  return (
    <div className="hub-nav">
      {(isAdmin ? ADMIN_GROUPS : GROUPS).map((g) => (
        <div key={g.group} className={`hub-nav-group nav-${g.group}`}>
          <h2 className="hub-nav-heading" id={`nav-${g.group}`}>{g.label}</h2>
          <ul aria-labelledby={`nav-${g.group}`}>
            {g.features.map((f) => {
              const active = f.id === activeId;
              return (
                <li key={f.id}>
                  <Link href={featureHref(f)} className={`hub-nav-link${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined} onClick={onNavigate}>
                    <GameIcon name={FEATURE_ICON[f.id]} size={38} />
                    <span className="hub-nav-title">{f.title}</span>
                    <HighlightBadge items={marks} kind="menu" id={f.id} />
                    {f.status === 'planned' && <span className={`hub-badge hub-badge-${f.status}`}>{STATUS_LABELS[f.status]}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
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
