'use client';

import { useState } from 'react';
import { HIGHLIGHT_LABELS, type HighlightLabel, type Highlights } from '@/lib/highlights';
import { HIGHLIGHT_GROUPS } from '@/lib/highlightTargets';
import { ErrorNote, Loading, Panel } from '../hub/ui';
import { adminPost } from './api';
import { ConfirmDialog, fmtWhen, ResultNote, useAdminData } from './shared';

interface Saved { items: Highlights; updatedAt: string | null; updatedBy: string | null }

/** Choose which menu tabs, modes and stories carry a badge such as NEW. */
export default function HighlightsTab() {
  const [res, reload] = useAdminData<Saved>('/api/admin/highlights');
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <ErrorNote error={res.error} />;
  return (
    <div className="hub-grid">
      <ResultNote result={result} onClose={() => setResult(null)} />
      <Form key={res.data.updatedAt ?? 'new'} saved={res.data} onDone={(r) => { setResult(r); reload(); }} />
    </div>
  );
}

const same = (a: Highlights, b: Highlights) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => b[k] === v);

function Form({ saved, onDone }: { saved: Saved; onDone: (r: { ok: boolean; text: string }) => void }) {
  const [draft, setDraft] = useState<Highlights>(saved.items);
  const [ask, setAsk] = useState(false);
  const set = (key: string, label: string) => {
    const next = { ...draft };
    if (label) next[key] = label as HighlightLabel; else delete next[key];
    setDraft(next);
  };
  const chosen = HIGHLIGHT_GROUPS.flatMap((g) => g.targets).filter((t) => draft[t.key]);
  const changed = !same(draft, saved.items);
  return (
    <>
      <p className="muted" style={{ margin: 0 }}>Choose a badge for anything you want players to notice. &ldquo;No badge&rdquo; removes it.</p>
      {HIGHLIGHT_GROUPS.map((g) => (
        <Panel key={g.kind} title={g.title} icon={g.icon}>
          <p className="muted small">{g.hint}</p>
          <div className="adm-highlights">
            {g.targets.map((t) => (
              <label key={t.key}>
                <span>{t.icon} {t.title} {draft[t.key] && <span className={`hl-badge hl-${draft[t.key].toLowerCase()}`}>{draft[t.key]}</span>}</span>
                <select className="input" value={draft[t.key] ?? ''} onChange={(e) => set(t.key, e.target.value)}>
                  <option value="">No badge</option>
                  {HIGHLIGHT_LABELS.map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              </label>
            ))}
          </div>
        </Panel>
      ))}
      <div className="hub-row">
        <button className="btn primary" disabled={!changed} onClick={() => setAsk(true)}>Save highlights</button>
        <button className="btn" disabled={!changed} onClick={() => setDraft(saved.items)}>Undo changes</button>
        <button className="btn" disabled={!chosen.length} onClick={() => setDraft({})}>Clear all</button>
        <span className="muted small">{saved.updatedAt ? `Last saved ${fmtWhen(saved.updatedAt)} by ${saved.updatedBy ?? 'unknown'}` : 'No badges yet.'}</span>
      </div>
      {ask && (
        <ConfirmDialog title="Save the highlights?" confirmLabel="Save"
          effect={<p>{chosen.length ? `Players will see: ${chosen.map((t) => `${t.title} (${draft[t.key]})`).join(', ')}.` : 'No badges will be shown.'}</p>}
          onConfirm={async () => {
            const r = await adminPost('/api/admin/highlights', { items: draft });
            if (!r.ok) return r.error;
            onDone({ ok: true, text: 'Saved. Players see it when they next open or reload the page.' });
            return null;
          }}
          onClose={() => setAsk(false)} />
      )}
    </>
  );
}
