'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { DEFAULT_BINDINGS, type Bindings, type SchemeId } from '@/game/config/controls';
import { loadBindings, onBindingsChange } from '@/game/controlsStore';
import { DEFAULT_SETTINGS, loadSettings, SETTINGS_EVENT, type Settings } from '@/game/settings';
import { ServiceError } from '@/services';

export type Loadable<T> = { status: 'loading' } | { status: 'error'; error: string; code?: string } | { status: 'ready'; data: T };

/**
 * Load data on the client. `key` identifies the request: when it changes the loader runs again.
 * `reload()` asks again and keeps the old data on screen until the new one is here.
 */
export function useService<T>(key: string, load: () => Promise<T>): [Loadable<T>, () => void] {
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<{ key: string; value: Loadable<T> }>({ key: '', value: { status: 'loading' } });
  useEffect(() => {
    let live = true;
    load().then(
      (data) => live && setState({ key, value: { status: 'ready', data } }),
      (e: unknown) => live && setState({ key, value: { status: 'error', error: e instanceof Error ? e.message : String(e), code: e instanceof ServiceError ? e.code : undefined } }),
    );
    return () => {
      live = false;
    };
    // The loader is keyed by `key`; re-running on every new closure would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce]);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return [state.key === key ? state.value : { status: 'loading' }, reload];
}

/** Runs one request at a time and keeps its outcome for a <ResultLine>. `run` answers true when it worked. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const run = useCallback(async <T,>(job: () => Promise<T>, done: string | ((r: T) => string)): Promise<boolean> => {
    setBusy(true);
    try {
      const r = await job();
      setResult({ ok: true, text: typeof done === 'string' ? done : done(r) });
      return true;
    } catch (e) {
      setResult({ ok: false, text: e instanceof Error ? e.message : String(e) });
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, result, run, clear: useCallback(() => setResult(null), []) };
}

/** The clock, read again every `ms` (countdowns). 0 until the page runs in the browser. */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now()); // eslint-disable-line react-hooks/set-state-in-effect -- the server has another clock
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

/** Player settings of this browser; follows every change. */
let settingsCache: { raw: string | null; value: Settings } | null = null;
function readSettings(): Settings {
  let raw: string | null = null;
  try { raw = window.localStorage.getItem('inkdom.settings.v1'); } catch { /* storage blocked */ }
  if (!settingsCache || settingsCache.raw !== raw) settingsCache = { raw, value: loadSettings() };
  return settingsCache.value;
}
const onSettings = (cb: () => void) => { window.addEventListener(SETTINGS_EVENT, cb); return () => window.removeEventListener(SETTINGS_EVENT, cb); };
export const useSettings = (): Settings => useSyncExternalStore(onSettings, readSettings, () => DEFAULT_SETTINGS);

// ---- control bindings (live: Settings → Controls) ----

const bindingsCache = new Map<SchemeId, { json: string; value: Bindings }>();

function snapshotBindings(scheme: SchemeId): Bindings {
  const value = loadBindings(scheme);
  const json = JSON.stringify(value);
  const cached = bindingsCache.get(scheme);
  if (cached && cached.json === json) return cached.value;
  bindingsCache.set(scheme, { json, value });
  return value;
}

/** Current key bindings for a scheme; re-renders when the player remaps a key. */
export function useBindings(scheme: SchemeId): Bindings {
  return useSyncExternalStore(
    onBindingsChange,
    () => snapshotBindings(scheme),
    () => DEFAULT_BINDINGS[scheme],
  );
}

const noopSubscribe = () => () => {};

/** False during server render and hydration, true afterwards (for browser-only state). */
export function useMounted(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}
