'use client';

import { useState } from 'react';
import { ROOM_TYPES } from '@/game/config/rooms';
import { MODES } from '@/game/modes/registry';
import type { ServerRules } from '@/game/net/protocol';
import { NOTICE_MAX } from '@/lib/admin/rules';
import { ErrorNote, Loading, Panel } from '../hub/ui';
import { adminPost } from './api';
import { ConfirmDialog, fmtWhen, ResultNote, useAdminData } from './shared';

interface Saved { settings: ServerRules; updatedAt: string | null; updatedBy: string | null }
const ONLINE = MODES.filter((m) => m.online);

export default function SettingsTab() {
  const [res, reload] = useAdminData<Saved>('/api/admin/settings');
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

function Form({ saved, onDone }: { saved: Saved; onDone: (r: { ok: boolean; text: string }) => void }) {
  const [draft, setDraft] = useState<ServerRules>(saved.settings);
  const [ask, setAsk] = useState(false);
  const flip = <T extends string>(list: T[], id: T) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const changed = JSON.stringify(draft) !== JSON.stringify(saved.settings);
  const names = [
    ...ONLINE.filter((m) => draft.closedModes.includes(m.id)).map((m) => m.title),
    ...ROOM_TYPES.filter((r) => draft.closedRooms.includes(r.id)).map((r) => r.name),
  ];
  return (
    <>
      <div className="hub-grid hub-grid-2">
        <Panel title="Game modes online" icon="🎮">
          <p className="muted small">Unticked modes cannot be played in new rooms or quick matches. Rooms that are open already go on.</p>
          <div className="adm-checks">
            {ONLINE.map((m) => (
              <label key={m.id}><input type="checkbox" checked={!draft.closedModes.includes(m.id)} onChange={() => setDraft({ ...draft, closedModes: flip(draft.closedModes, m.id) })} /> {m.glyph} {m.title}</label>
            ))}
          </div>
        </Panel>
        <Panel title="Room types" icon="🚪">
          <p className="muted small">Unticked types cannot be chosen for online rooms.</p>
          <div className="adm-checks">
            {ROOM_TYPES.map((r) => (
              <label key={r.id}><input type="checkbox" checked={!draft.closedRooms.includes(r.id)} onChange={() => setDraft({ ...draft, closedRooms: flip(draft.closedRooms, r.id) })} /> {r.icon} {r.name}</label>
            ))}
          </div>
        </Panel>
      </div>
      <Panel title="Message of the day" icon="💬">
        <div className="field">
          <label htmlFor="adm-motd">Shown on the online page to everybody (empty = none)</label>
          <textarea id="adm-motd" className="input" rows={2} maxLength={NOTICE_MAX} value={draft.motd} onChange={(e) => setDraft({ ...draft, motd: e.target.value })} />
          <span className="muted small">{draft.motd.length}/{NOTICE_MAX}</span>
        </div>
      </Panel>
      <div className="hub-row">
        <button className="btn primary" disabled={!changed} onClick={() => setAsk(true)}>Save settings</button>
        <button className="btn" disabled={!changed} onClick={() => setDraft(saved.settings)}>Undo changes</button>
        <span className="muted small">{saved.updatedAt ? `Last saved ${fmtWhen(saved.updatedAt)} by ${saved.updatedBy ?? 'unknown'}` : 'Never changed: everything is open.'}</span>
      </div>
      {ask && (
        <ConfirmDialog title="Save the game settings?" confirmLabel="Save" danger={names.length > 0}
          effect={<><p>{names.length ? `Closed: ${names.join(', ')}.` : 'Every mode and room type is open.'}</p><p>{draft.motd.trim() ? `Message: ${draft.motd.trim()}` : 'No message of the day.'}</p></>}
          onConfirm={async () => {
            const r = await adminPost<{ live: boolean; liveError?: string }>('/api/admin/settings', { ...draft });
            if (!r.ok) return r.error;
            onDone(r.data.live ? { ok: true, text: 'Saved. The game server uses the new settings now.' }
              : { ok: false, text: `Saved, but the running game server was not told (${r.data.liveError}). It reads the settings when it starts.` });
            return null;
          }}
          onClose={() => setAsk(false)} />
      )}
    </>
  );
}
