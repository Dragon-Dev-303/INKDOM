/**
 * Presentational building blocks for hub screens. No hooks here, so these work in both server
 * and client components.
 */
import FighterFigure from '@/components/modes/FighterFigure';
import type { BotTypeId } from '@/game/config/botTypes';
import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { FEATURE_ICON, GameIcon, Glyph } from '@/components/fx/GameIcon';
import { getFeature, STATUS_LABELS, type FeatureStatus } from '@/features/registry';
import type { Rarity } from '@/game/config/shop';
import type { FactionCard } from '@/meta/types';
import { accountHref } from '@/lib/account/flow';

export function StatusBadge({ status, className = '' }: { status: FeatureStatus; className?: string }) {
  if (status === 'live') return null;
  return <span className={`hub-badge hub-badge-${status} ${className}`}>{STATUS_LABELS[status]}</span>;
}

export interface Crumb {
  label: string;
  href?: string;
}

export function HubPage(props: {
  featureId: string;
  title?: string;
  lead?: ReactNode;
  icon?: string;
  crumbs?: Crumb[];
  actions?: ReactNode;
  children: ReactNode;
}) {
  const f = getFeature(props.featureId);
  const status = f?.status ?? 'planned';
  return (
    <div className="hub-page">
      {props.crumbs && (
        <nav aria-label="Breadcrumb" className="hub-crumbs">
          <ol>
            {props.crumbs.map((c, i) => (
              <li key={i}>{c.href ? <Link href={c.href}>{c.label}</Link> : <span aria-current="page">{c.label}</span>}</li>
            ))}
          </ol>
        </nav>
      )}
      <header className="hub-page-head">
        <div className="hub-page-icon" aria-hidden="true">{props.icon ? <Glyph icon={props.icon} size={46} /> : f && <GameIcon name={FEATURE_ICON[f.id]} size={46} />}</div>
        <div className="hub-page-titles">
          <h1>
            {props.title ?? f?.title} <StatusBadge status={status} />
          </h1>
          <p className="hub-lead">{props.lead ?? f?.description}</p>
        </div>
        {props.actions && <div className="hub-page-actions">{props.actions}</div>}
      </header>
      {props.children}
    </div>
  );
}

export function Panel(props: {
  title?: ReactNode;
  icon?: string;
  actions?: ReactNode;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <section className={`hub-panel ${props.className ?? ''}`} style={props.style}>
      {(props.title || props.actions) && (
        <div className="hub-panel-head">
          {props.title && (
            <h2>
              {props.icon && <Glyph icon={props.icon} />}
              {props.title}
            </h2>
          )}
          {props.actions && <div className="hub-panel-actions">{props.actions}</div>}
        </div>
      )}
      {props.children}
    </section>
  );
}

export type ChipTone = 'neutral' | 'good' | 'warn' | 'bad' | 'info' | 'accent' | 'attacker' | 'defender';

export function Chip({ tone = 'neutral', children, title }: { tone?: ChipTone; children: ReactNode; title?: string }) {
  return <span className={`hub-chip hub-chip-${tone}`} title={title}>{children}</span>;
}

export function RarityChip({ rarity }: { rarity: Rarity }) {
  return <span className={`hub-rarity hub-rarity-${rarity}`}>{rarity}</span>;
}

/** Faction emblem + tag in its colour. Never colour alone: the tag and emblem are always shown. */
export function FactionBadge({ faction, full = false }: { faction: Pick<FactionCard, 'name' | 'tag' | 'emblem' | 'color'> | null | undefined; full?: boolean }) {
  if (!faction) return <span className="hub-faction hub-faction-none">◌ {full ? 'Unclaimed' : '—'}</span>;
  return (
    <span className="hub-faction" style={{ '--fc': faction.color } as CSSProperties} title={faction.name}>
      <span aria-hidden="true">{faction.emblem}</span> {full ? faction.name : `[${faction.tag}]`}
    </span>
  );
}

export function Meter(props: { value: number; max?: number; label: string; tone?: 'accent' | 'good' | 'bad' | 'info'; showValue?: string }) {
  const max = props.max ?? 100;
  const pct = Math.max(0, Math.min(100, (props.value / max) * 100));
  return (
    <div className="hub-meter">
      <div className="hub-meter-label">
        <span>{props.label}</span>
        <span>{props.showValue ?? `${Math.round(props.value)}${max === 100 ? '%' : ` / ${max}`}`}</span>
      </div>
      <div className={`hub-meter-track hub-meter-${props.tone ?? 'accent'}`} role="meter" aria-label={props.label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={props.value}>
        <div className="hub-meter-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** 1–5 pip rating. */
export function Pips({ value, max = 5, label }: { value: number; max?: number; label: string }) {
  return (
    <span className="hub-pips" role="img" aria-label={`${label}: ${value} of ${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={i < value ? 'on' : ''} />
      ))}
    </span>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="hub-stat">
      <div className="hub-stat-value">{value}</div>
      <div className="hub-stat-label">{label}</div>
      {sub && <div className="hub-stat-sub">{sub}</div>}
    </div>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="hub-loading" role="status" aria-live="polite">
      <span className="hub-spinner" aria-hidden="true" /> {label}
    </div>
  );
}

/** Why there is nothing to show, and what helps. Pass `from` (this page) so sign-in leads back here. */
export function ErrorNote({ error, code, from }: { error: string; code?: string; from?: string }) {
  if (code === 'signed_out') {
    return (
      <div className="hub-empty">
        <GameIcon name="lock" size={54} />
        <strong>Sign in to use this page</strong>
        <div className="muted small">Your team, rewards and messages belong to your account. Playing works without one.</div>
        <div className="hub-row hub-mt" style={{ justifyContent: 'center' }}>
          <Link className="btn primary small" href={accountHref('signin', from ?? '/')}>Sign in</Link>
          <Link className="btn small" href={accountHref('signup', from ?? '/')}>Create an account</Link>
        </div>
      </div>
    );
  }
  return <div className="notice error" role="alert">{error}</div>;
}

export function ResultLine({ result, onClose }: { result: { ok: boolean; text: string } | null; onClose: () => void }) {
  if (!result) return null;
  return (
    <div className={`notice ${result.ok ? 'success' : 'error'} adm-result`} role={result.ok ? 'status' : 'alert'}>
      <span>{result.text}</span>
      <button className="btn small" onClick={onClose} aria-label="Dismiss">✕</button>
    </div>
  );
}

/** Somebody shadow-boxes while there is nothing to show. */
const WAITING: readonly BotTypeId[] = ['basic', 'heavy', 'medic', 'engineer'];
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="hub-empty">
      <FighterFigure className="hub-empty-figure" id={null} bot={WAITING[title.length % WAITING.length]} team={title.length % 2 ? 'ATTACKER' : 'DEFENDER'} animate />
      <strong>{title}</strong>
      {children && <div className="muted small">{children}</div>}
    </div>
  );
}
