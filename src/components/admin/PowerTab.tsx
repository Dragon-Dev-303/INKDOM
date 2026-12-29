'use client';

import { useState } from 'react';
import { BOT_TYPE_DEFS } from '@/game/config/botTypes';
import { CHARACTERS } from '@/game/config/characters';
import { cleanPower, POWER_RANGE, POWER_STATS, type PowerKey, type PowerStat, type PowerTable } from '@/game/config/power';
import { TUNING } from '@/game/config/tuning';
import { ErrorNote, Loading, Panel } from '../hub/ui';
import { adminPost } from './api';
import { ConfirmDialog, fmtWhen, ResultNote, useAdminData } from './shared';

interface Saved { items: PowerTable; updatedAt: string | null; updatedBy: string | null }
interface Row { key: PowerKey; icon: string; name: string; hp: number }

const GROUPS: { title: string; icon: string; hint: string; rows: Row[] }[] = [
  { title: 'Characters', icon: '🥋', hint: 'The fighters players choose.', rows: CHARACTERS.map((c) => ({ key: `fighter:${c.id}`, icon: c.icon, name: c.name, hp: TUNING.fighters.bossHp * c.kit.hp })) },
  { title: 'Bots', icon: '🤖', hint: 'The helpers in a squad, and most enemies in the stories.', rows: BOT_TYPE_DEFS.map((b) => ({ key: `bot:${b.id}`, icon: b.icon, name: b.name, hp: TUNING.fighters.botHp * b.kit.hp })) },
];
const NAMES: Record<PowerStat, string> = { hp: 'Health', damage: 'Damage', speed: 'Speed' };
const ROWS = GROUPS.flatMap((g) => g.rows);
const same = (a: PowerTable, b: PowerTable) => ROWS.every((r) => POWER_STATS.every((s) => (a[r.key]?.[s] ?? 100) === (b[r.key]?.[s] ?? 100)));

/** How strong every character and bot is, in percent of normal. */
export default function PowerTab() {
  const [res, reload] = useAdminData<Saved>('/api/admin/power');
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <ErrorNote error={res.error} />;
  return (
    <div className="hub-grid">
      <ResultNote result={result} onClose={() => setResult(null)} />
      <PowerForm key={res.data.updatedAt ?? 'new'} saved={res.data} onDone={(r) => { setResult(r); reload(); }} />
    </div>
  );
}

export function PowerForm({ saved, onDone }: { saved: Saved; onDone: (r: { ok: boolean; text: string }) => void }) {
  const [draft, setDraft] = useState<PowerTable>(saved.items);
  const [ask, setAsk] = useState(false);
  const set = (key: PowerKey, stat: PowerStat, v: number) => setDraft(cleanPower({ items: { ...draft, [key]: { ...draft[key], [stat]: v } } }));
  const reset = (key: PowerKey) => { const next = { ...draft }; delete next[key]; setDraft(next); };
  const special = ROWS.filter((r) => draft[r.key]);
  const changed = !same(draft, saved.items);
  return (
    <>
      <p className="muted" style={{ margin: 0 }}>100% is normal. Higher is stronger, lower is weaker. Story bosses keep their own health.</p>
      {GROUPS.map((g) => (
        <Panel key={g.title} title={g.title} icon={g.icon}>
          <p className="muted small">{g.hint}</p>
          <div className="adm-power">
            {g.rows.map((r) => (
              <fieldset key={r.key} data-changed={!!draft[r.key]}>
                <legend>{r.icon} {r.name}</legend>
                {POWER_STATS.map((s) => {
                  const v = draft[r.key]?.[s] ?? 100;
                  return (
                    <label key={s}>
                      <span>{NAMES[s]}</span>
                      <input type="range" min={POWER_RANGE[s][0]} max={POWER_RANGE[s][1]} step={5} value={v} aria-label={`${r.name}: ${NAMES[s]}`} onChange={(e) => set(r.key, s, Number(e.target.value))} />
                      <b>{v}%</b>
                    </label>
                  );
                })}
                <div className="adm-power-foot">
                  <span className="muted small">{Math.round((r.hp * (draft[r.key]?.hp ?? 100)) / 100)} HP</span>
                  <button type="button" className="btn small" disabled={!draft[r.key]} onClick={() => reset(r.key)}>Normal</button>
                </div>
              </fieldset>
            ))}
          </div>
        </Panel>
      ))}
      <div className="hub-row">
        <button className="btn primary" disabled={!changed} onClick={() => setAsk(true)}>Save power</button>
        <button className="btn" disabled={!changed} onClick={() => setDraft(saved.items)}>Undo changes</button>
        <button className="btn" disabled={!special.length} onClick={() => setDraft({})}>All back to normal</button>
        <span className="muted small">{saved.updatedAt ? `Last saved ${fmtWhen(saved.updatedAt)} by ${saved.updatedBy ?? 'unknown'}` : 'Everybody is at normal power.'}</span>
      </div>
      {ask && (
        <ConfirmDialog title="Save the power settings?" confirmLabel="Save"
          effect={<p>{special.length ? `Not normal: ${special.map((r) => `${r.name} (${POWER_STATS.filter((s) => draft[r.key]?.[s]).map((s) => `${NAMES[s].toLowerCase()} ${draft[r.key]![s]}%`).join(', ')})`).join('; ')}.` : 'Every character and bot goes back to normal.'}</p>}
          onConfirm={async () => {
            const r = await adminPost('/api/admin/power', { items: draft });
            if (!r.ok) return r.error;
            onDone({ ok: true, text: 'Saved. It counts for new matches, after players open or reload the page.' });
            return null;
          }}
          onClose={() => setAsk(false)} />
      )}
    </>
  );
}
