import { cleanName } from './protocol';

/**
 * Playing without an account (home network, local testing): a nickname, and a random id kept for
 * this browser tab so a dropped connection or a page reload gets the same seat back.
 */
const ID_KEY = 'inkdom.guest.id';
const NAME_KEY = 'inkdom.guest.name';

export function guestId(): string {
  try {
    const old = window.sessionStorage.getItem(ID_KEY);
    if (old) return old;
    // crypto.randomUUID needs https; a home-network page is plain http.
    const id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    window.sessionStorage.setItem(ID_KEY, id);
    return id;
  } catch {
    return `${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`.padEnd(16, '0');
  }
}

export function loadNickname(): string {
  try { return cleanName(window.localStorage.getItem(NAME_KEY), 16); } catch { return ''; }
}

export function saveNickname(name: string): void {
  try { window.localStorage.setItem(NAME_KEY, cleanName(name, 16)); } catch { /* storage blocked: keep it for this visit */ }
}
