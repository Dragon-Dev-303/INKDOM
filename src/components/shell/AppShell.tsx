'use client';

import Link from 'next/link';
import { Suspense, useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { GameIcon } from '@/components/fx/GameIcon';
import SceneBackdrop from '@/components/fx/SceneBackdrop';
import { DISCORD_URL } from '@/lib/brand';
import { useSettings } from '../hub/hooks';
import { InboxBell } from './InboxBell';
import { ActiveDock, ActiveNav, DockList, InkWipe, NavList, SubNav } from './Nav';
import { NoticeBar } from './NoticeBar';
import { PlayerPlate, Wallet } from './PlayerPlate';

/** STIKABOOM sticker: STIKA in attacker red, BOOM in defender blue. */
export function Logo() {
  return (
    <Link href="/" className="hub-logo" aria-label="Stikaboom lobby">
      <span className="hub-logo-atk">STIKA</span><span className="hub-logo-def">BOOM</span>
    </Link>
  );
}

/**
 * Frame of every screen outside the battle: player and points on top, the dock below, the night city
 * behind. The menu button opens all screens. Battle screens live outside the (hub) group.
 */
export default function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const toggle = useCallback(() => setOpen((o) => !o), []);
  const { uiScale } = useSettings();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      document.getElementById('hub-menu-btn')?.focus();
    };
    window.addEventListener('keydown', onKey);
    document.querySelector<HTMLElement>('#hub-nav a')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className="hub-app" data-menu={open ? 'open' : 'closed'} style={uiScale === 1 ? undefined : ({ '--ui-scale': uiScale } as CSSProperties)}>
      <SceneBackdrop />
      <a href="#hub-main" className="hub-skip">Skip to content</a>
      <header className="hub-topbar" inert={open}>
        <PlayerPlate />
        <Logo />
        <div className="hub-top-right">
          <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className="discord-btn" aria-label="Join our Discord (opens in a new tab)"><GameIcon name="chat" size={28} /><span>Join Discord</span></a>
          <Wallet />
          <InboxBell />
          <Link href="/settings" className="hub-icon-btn hub-hide-sm" aria-label="Settings"><GameIcon name="gear" size={28} /></Link>
        </div>
      </header>

      <main id="hub-main" className="hub-main" tabIndex={-1} inert={open}>
        <NoticeBar />
        <Suspense fallback={null}><SubNav /></Suspense>
        {children}
      </main>

      <nav id="hub-nav" className="hub-menu" aria-label="All screens">
        <Suspense fallback={<NavList activeId={null} onNavigate={close} />}><ActiveNav onNavigate={close} /></Suspense>
      </nav>
      <nav className="dock" aria-label="Main">
        <Suspense fallback={<DockList onMenu={toggle} />}><ActiveDock onMenu={toggle} open={open} /></Suspense>
      </nav>
      <Suspense fallback={null}><InkWipe /></Suspense>
    </div>
  );
}
