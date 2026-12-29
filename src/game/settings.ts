/** Local settings (plan §4.13). Every storage access is wrapped: private windows may throw. */
export interface Settings {
  masterVolume: number;
  sfxVolume: number;
  muted: boolean;
  showHints: boolean;
  screenShake: boolean;
  /** Camera follows the player instead of showing the whole level. */
  closeCamera: boolean;
  /** Clicking in the battle turns mouse aiming on. */
  mouseAim: boolean;
  colorScheme: 'standard' | 'highContrast';
  showFps: boolean;
  shareStats: boolean;
  /** No white flashes: hits, muzzles, explosions and lightning. */
  reducedFlashes: boolean;
  /** Captions for sounds that tell you something. */
  subtitles: boolean;
  /** Ping in online matches. */
  showLatency: boolean;
  /** Size of menus and of the display in the battle, 0.8 to 1.5. */
  uiScale: number;
  /** Moving menus: the lobby, page changes, bursts. Off shows everything still. */
  menuMotion: boolean;
  /** The short film after the loading screen. */
  introVideo: boolean;
}

/** Fired on `window` after every save, so open pages follow. */
export const SETTINGS_EVENT = 'inkdom:settings';

export const DEFAULT_SETTINGS: Settings = {
  masterVolume: 0.8,
  sfxVolume: 0.9,
  muted: false,
  showHints: true,
  screenShake: true,
  closeCamera: true,
  mouseAim: true,
  colorScheme: 'standard',
  showFps: false,
  shareStats: true,
  reducedFlashes: false,
  subtitles: false,
  showLatency: true,
  uiScale: 1,
  menuMotion: true,
  introVideo: true,
};

const KEY = 'inkdom.settings.v1';
const SESSION_KEY = 'inkdom.session.v1';

export function loadSettings(): Settings {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: settings last for this visit only */
  }
  window.dispatchEvent(new Event(SETTINGS_EVENT));
}

/** Anonymous random id grouping one browser's matches; no personal data. */
export function getSessionId(): string {
  const make = () =>
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  try {
    let id = window.sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = make();
      window.sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return make();
  }
}
