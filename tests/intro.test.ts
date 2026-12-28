import { afterEach, describe, expect, it, vi } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { INTRO_SCRIPT } from '@/components/fx/introStore';

/** Runs the script of the layout as a browser would and answers whether the loading screen shows. */
function open(path: string, store: Map<string, string> | null = new Map()) {
  const url = new URL(path, 'https://game.test');
  const html: { dataset: Record<string, string> } = { dataset: {} };
  const sessionStorage = store ? { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } } : { getItem: () => { throw new Error('blocked'); } };
  new Function('location', 'document', 'sessionStorage', INTRO_SCRIPT)(url, { documentElement: html }, sessionStorage);
  return html;
}

describe('loading screen', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('shows when the game is opened, also from an invite link', () => {
    vi.useFakeTimers();
    for (const path of ['/', '/?ref=ABC123', '/play', '/play?mode=story']) expect(open(path).dataset.intro, path).toBe('on');
  });

  it('stays away on direct links to something else', () => {
    vi.useFakeTimers();
    for (const path of ['/shop?paid=1', '/admin', '/account', '/online?siege=1', '/play?lesson=2']) expect(open(path).dataset.intro, path).toBeUndefined();
  });

  it('shows once per visit, and never without storage', () => {
    vi.useFakeTimers();
    const store = new Map<string, string>();
    expect(open('/', store).dataset.intro).toBe('on');
    expect(open('/', store).dataset.intro).toBeUndefined();
    expect(open('/', null).dataset.intro).toBeUndefined();
  });

  it('gives way when the page itself never starts', () => {
    vi.useFakeTimers();
    const html = open('/');
    vi.advanceTimersByTime(16_000);
    expect(html.dataset.intro).toBeUndefined();
  });

  it('has all its pictures and a film of reasonable size', () => {
    for (const shape of ['wide', 'tall']) for (const part of ['back', 'dragon', 'front']) expect(existsSync(`public/intro/${shape}-${part}.webp`)).toBe(true);
    expect(statSync('public/intro/intro.mp4').size).toBeLessThan(8_000_000);
  });
});
