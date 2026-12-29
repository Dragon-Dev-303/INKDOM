'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { STATUS_LABEL } from '@/lib/admin/paymentState';
import { countryName } from '@/lib/country';
import { PAGE_SIZE, type PaymentStatus } from '@/lib/admin/rules';
import type { Loadable } from '../hub/hooks';
import { Chip, type ChipTone } from '../hub/ui';
import { adminGet } from './api';

/**
 * Loads an admin endpoint. `reload()` fetches again and keeps showing the previous data until
 * the new response arrives (no spinner flash on refresh). A new `path` shows loading.
 */
export function useAdminData<T>(path: string): [Loadable<T>, () => void] {
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<{ path: string; value: Loadable<T> }>({ path: '', value: { status: 'loading' } });
  useEffect(() => {
    let live = true;
    void adminGet<T>(path).then((r) => {
      if (live) setState({ path, value: r.ok ? { status: 'ready', data: r.data } : { status: 'error', error: r.error } });
    });
    return () => {
      live = false;
    };
  }, [path, nonce]);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return [state.path === path ? state.value : { status: 'loading' }, reload];
}

/** Downloads the newest rows as a CSV file. */
export const ExportLink = ({ what }: { what: 'players' | 'payments' | 'matches' | 'audit' }) =>
  <a className="btn small" href={`/api/admin/export?what=${what}`} download title="The newest 5000 rows, for Excel or Google Sheets">⬇ Export CSV</a>;

export const fmtUsd = (cents: number) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** Country code and name. Windows has no flag pictures, so the code stands in for the flag. */
export const CountryTag = ({ code }: { code: string | null | undefined }) =>
  <span className="adm-country">{code && <abbr aria-hidden="true">{code}</abbr>}<span className={code ? '' : 'muted'}>{countryName(code)}</span></span>;
export const shortId = (id: string | null | undefined) => (id ? `${id.slice(0, 8)}…` : '—');
export const fmtWhen = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) : '—';
/** "42s", "7m", "3h 12m". */
export const fmtSpan = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
};
/** Time from `then` to `now` (both epoch ms; `now` comes from the server response, keeping render pure). */
export const fmtSince = (then: number, now: number) => fmtSpan((now - then) / 1000);

/** ISO time ↔ value of a datetime-local field (the admin's own time zone). */
export const toLocal = (iso: string): string => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
export const fromLocal = (v: string): string => { const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toISOString() : ''; };

const STATUS_TONE: Record<string, ChipTone> = { paid: 'good', pending: 'warn', failed: 'bad', expired: 'neutral', refunded: 'info' };
export const PaymentStatusChip = ({ status }: { status: string }) => <Chip tone={STATUS_TONE[status] ?? 'neutral'}>{STATUS_LABEL[status as PaymentStatus] ?? status}</Chip>;

export function Pager({ page, total, onPage }: { page: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (total <= PAGE_SIZE) return <p className="muted small adm-pager">{total} {total === 1 ? 'row' : 'rows'}</p>;
  return (
    <div className="adm-pager hub-row">
      <button className="btn small" disabled={page <= 0} onClick={() => onPage(page - 1)}>← Newer</button>
      <span className="muted small">Page {page + 1} of {pages} · {total} rows</span>
      <button className="btn small" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}>Older →</button>
    </div>
  );
}

export { ResultLine as ResultNote } from '../hub/ui';
export { ConfirmDialog, type ConfirmProps } from '../hub/ConfirmDialog';

/** Key/value rows for detail panels. */
export function KV({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <dl className="adm-kv">
      {rows.map(([k, v], i) => (
        <div key={i}><dt>{k}</dt><dd>{v}</dd></div>
      ))}
    </dl>
  );
}
