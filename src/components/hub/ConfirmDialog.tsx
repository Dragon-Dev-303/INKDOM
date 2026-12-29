'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

export interface ConfirmProps {
  title: string;
  /** What will happen, in plain words. */
  effect: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** Ask for a note or reason. */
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
