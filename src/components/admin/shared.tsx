'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { PAGE_SIZE } from '@/lib/admin/rules';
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

const STATUS_TONE: Record<string, ChipTone> = { paid: 'good', pending: 'warn', failed: 'bad', expired: 'neutral', refunded: 'info' };
export const PaymentStatusChip = ({ status }: { status: string }) => <Chip tone={STATUS_TONE[status] ?? 'neutral'}>{status}</Chip>;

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

export function ResultNote({ result, onClose }: { result: { ok: boolean; text: string } | null; onClose: () => void }) {
  if (!result) return null;
  return (
    <div className={`notice ${result.ok ? 'success' : 'error'} adm-result`} role={result.ok ? 'status' : 'alert'}>
      <span>{result.text}</span>
      <button className="btn small" onClick={onClose} aria-label="Dismiss">✕</button>
    </div>
  );
}

export interface ConfirmProps {
  title: string;
  /** What will happen, in plain words. */
  effect: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** Ask for a note/reason (stored in the audit log). */
  note?: { label: string; required: boolean; placeholder?: string };
  /** Extra form fields rendered above the note. */
  children?: ReactNode;
  /** Return an error string to keep the dialog open, or null when done. */
  onConfirm: (note: string) => Promise<string | null>;
  onClose: () => void;
}

/** Modal confirm step for every state-changing action (native <dialog>: focus trap + Esc). */
export function ConfirmDialog(p: ConfirmProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);

  const noteOk = !p.note?.required || note.trim().length >= 3;
  return (
    <dialog ref={ref} className="adm-dialog" onClose={() => { if (!ref.current?.open) p.onClose(); /* open again = React's development double mount */ }} aria-labelledby="adm-dialog-title">
      <form
        method="dialog"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!noteOk || busy) return;
          setBusy(true);
          setError(null);
          const err = await p.onConfirm(note.trim());
          setBusy(false);
          if (err) setError(err);
          else ref.current?.close();
        }}
      >
        <h2 id="adm-dialog-title">{p.title}</h2>
        <div className="adm-dialog-effect">{p.effect}</div>
        {p.children}
        {p.note && (
          <div className="field">
            <label htmlFor="adm-note">{p.note.label}{p.note.required ? ' (required)' : ''}</label>
            <textarea id="adm-note" className="input" rows={2} maxLength={200} value={note} placeholder={p.note.placeholder} onChange={(e) => setNote(e.target.value)} />
          </div>
        )}
        {error && <div className="notice error" role="alert">{error}</div>}
        <div className="hub-row adm-dialog-actions">
          <button type="button" className="btn" onClick={() => ref.current?.close()} disabled={busy}>Cancel</button>
          <button type="submit" className={`btn ${p.danger ? 'adm-danger' : 'primary'}`} disabled={!noteOk || busy}>
            {busy ? 'Working…' : p.confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}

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
