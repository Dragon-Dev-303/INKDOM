'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { featureHref, featuresByGroup, navFeatureForPath, STATUS_LABELS } from '@/features/registry';
import { HighlightBadge, useHighlights } from '@/components/Highlight';
import { useAccount } from '@/lib/account/AccountContext';

const GROUPS = featuresByGroup();
const ADMIN_GROUPS = featuresByGroup({ includeAdmin: true });

/** Grouped navigation generated from the feature registry (admin entries only for admins). */
export function NavList({ activeId, onNavigate, isAdmin = false }: { activeId: string | null; onNavigate?: () => void; isAdmin?: boolean }) {
  const marks = useHighlights();
  return (
    <div className="hub-nav">
      {(isAdmin ? ADMIN_GROUPS : GROUPS).map((g) => (
        <div key={g.group} className="hub-nav-group">
          <h2 className="hub-nav-heading" id={`nav-${g.group}`}>{g.label}</h2>
          <ul aria-labelledby={`nav-${g.group}`}>
            {g.features.map((f) => {
              const active = f.id === activeId;
              return (
                <li key={f.id}>
                  <Link
                    href={featureHref(f)}
                    className={`hub-nav-link${active ? ' active' : ''}`}
                    aria-current={active ? 'page' : undefined}
                    onClick={onNavigate}
                  >
                    <span className="hub-nav-icon" aria-hidden="true">{f.icon}</span>
                    <span className="hub-nav-title">{f.title}</span>
                    <HighlightBadge items={marks} kind="menu" id={f.id} />
                    {f.status === 'planned' && (
                      <span className={`hub-badge hub-badge-${f.status}`}>{STATUS_LABELS[f.status]}</span>
                    )}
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

/** NavList with the current route highlighted (reads the pathname, so it sits under Suspense). */
export function ActiveNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { account } = useAccount();
  return <NavList activeId={navFeatureForPath(pathname ?? '/')?.id ?? null} onNavigate={onNavigate} isAdmin={Boolean(account.isAdmin)} />;
}
