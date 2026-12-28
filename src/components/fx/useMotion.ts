'use client';

import { useSyncExternalStore } from 'react';
import { loadSettings, SETTINGS_EVENT } from '@/game/settings';

const QUERY = '(prefers-reduced-motion: reduce)';

/** Whether menus may move: the player's switch in the settings, and the wish of the operating system. */
export const motionNow = (): boolean => loadSettings().menuMotion && !window.matchMedia(QUERY).matches;

const subscribe = (cb: () => void) => {
  const media = window.matchMedia(QUERY);
  media.addEventListener('change', cb);
  window.addEventListener(SETTINGS_EVENT, cb);
  return () => { media.removeEventListener('change', cb); window.removeEventListener(SETTINGS_EVENT, cb); };
};

export const useMotion = (): boolean => useSyncExternalStore(subscribe, motionNow, () => true);
