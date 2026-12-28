import { senderName } from '@/lib/brand';
import { usernameProblem } from '@/lib/usernames';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FEATURES, featureForPath, featuresByGroup, getFeature, navFeatureForPath } from '@/features/registry';
import { configureServices, resetServices, services } from '@/services';
import { LESSONS, LessonCoach, lessonConfig } from '@/game/tutorial/lessons';
import { createMatch, stepMatch } from '@/game/sim/match';
import { EMPTY_INPUT, type GameEvent, type InputFrame } from '@/game/sim/types';
import { rankOf } from '@/meta/team';
import { emptyWorld, siegeOffer, viewCity } from '@/meta/view';

const APP = path.resolve(__dirname, '..', 'src', 'app');
/** Routes created by other parts of the app; skipped (not failed) while they don't exist yet. */
const OWNED_ELSEWHERE = new Set(['/online', '/shop', '/account']);

/** Map every page file under src/app to its URL, dropping route groups like "(hub)". */
function collectRoutes(dir: string, segs: string[] = [], out = new Map<string, string>()): Map<string, string> {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name.startsWith('_') || e.name === 'api') continue;
      const isGroup = e.name.startsWith('(') && e.name.endsWith(')');
      collectRoutes(full, isGroup ? segs : [...segs, e.name], out);
    } else if (/^page\.(tsx|ts|jsx|js)$/.test(e.name)) {
      out.set(`/${segs.join('/')}`, full);
    }
  }
  return out;
}

const routes = collectRoutes(APP);

describe('feature registry', () => {
  it('has unique ids and routes', () => {
    expect(new Set(FEATURES.map((f) => f.id)).size).toBe(FEATURES.length);
    expect(new Set(FEATURES.map((f) => f.route)).size).toBe(FEATURES.length);
  });

  for (const f of FEATURES.filter((x) => x.status !== 'planned')) {
    const exists = routes.has(f.route);
    it.skipIf(!exists && OWNED_ELSEWHERE.has(f.route))(`${f.status} feature "${f.id}" has a page at ${f.route}`, () => {
      expect(exists, `missing page for ${f.route}`).toBe(true);
    });
  }

  it('sub-screens reference an existing parent and stay out of nav', () => {
    for (const f of FEATURES.filter((x) => x.parent)) expect(getFeature(f.parent!)).toBeDefined();
    const navIds = featuresByGroup().flatMap((g) => g.features.map((f) => f.id));
    expect(navIds).not.toContain('city');
    expect(navIds).toContain('world');
  });

  it('resolves paths to features', () => {
    expect(featureForPath('/')?.id).toBe('hub');
    expect(featureForPath('/world/city/quillport')?.id).toBe('city');
    expect(navFeatureForPath('/world/building/quillport-1')?.id).toBe('world');
    expect(navFeatureForPath('/settings')?.id).toBe('settings');
  });

  it('every feature has the required fields', () => {
    for (const f of FEATURES) {
      expect(f.title && f.icon && f.description && f.gdd, f.id).toBeTruthy();
      expect(f.route.startsWith('/'), f.id).toBe(true);
    }
  });
});

describe('services', () => {
  it('failures say what is wrong and keep the code for the screen', async () => {
    const real = globalThis.fetch;
    try {
      globalThis.fetch = (async () => new Response(JSON.stringify({ error: 'Sign in to see this.', code: 'signed_out' }), { status: 401 })) as typeof fetch;
      await expect(services.me()).rejects.toMatchObject({ message: 'Sign in to see this.', code: 'signed_out' });
      globalThis.fetch = (async () => { throw new TypeError('failed'); }) as typeof fetch;
      await expect(services.team()).rejects.toMatchObject({ code: 'offline' });
    } finally {
      globalThis.fetch = real;
    }
  });
  it('can be replaced one by one', async () => {
    configureServices({ unread: async () => ({ unread: 3 }) });
    expect(await services.unread()).toEqual({ unread: 3 });
    resetServices();
  });
});

describe('the map as the screens see it', () => {
  const now = Date.UTC(2026, 11, 28, 12);
  const card = (id: string) => ({ id, name: id, tag: id.toUpperCase(), emblem: '✒', color: '#e4572e', secondary: '#e4572e', motto: '' });
  const held = (id: string, owner: string, shield: string | null = null) => ({ id, owner, captured_by: null, captured_at: null, defence: 5, repair: 100, garrison: 2, shield_until: shield });
  it('without a database every building is free', () => {
    const c = viewCity(emptyWorld(now), 'quillport')!;
    expect(c.control.level).toBe('free');
    expect(c.buildings.every((b) => b.attack.kind === 'free')).toBe(true);
    expect(siegeOffer(emptyWorld(now), c.buildings[0], rankOf)).toMatchObject({ ok: false });
  });
  it('offers an attack only when the server would accept it', () => {
    const d = { ...emptyWorld(now), online: true, factions: [card('aa'), card('bb')], buildings: [held('quillport-1', 'bb'), held('quillport-2', 'bb', '2026-12-29T00:00:00Z'), held('quillport-3', 'aa')], me: { faction: 'aa', role: 'officer' as const, treasury: 0, allies: [] as string[] } };
    const offer = (i: number, w = d) => siegeOffer(w, viewCity(w, 'quillport')!.buildings[i], rankOf).ok;
    expect(offer(3)).toBe(true); // free
    expect(offer(1)).toBe(false); // protected
    expect(offer(2)).toBe(false); // own
    const always = { ...d, economy: { ...d.economy, attackWindows: 0 } };
    expect(offer(0, always)).toBe(true);
    expect(offer(0, { ...always, me: { ...d.me, role: 'member' as never } })).toBe(false);
    expect(offer(0, { ...always, me: { ...d.me, allies: ['bb'] } })).toBe(false);
  });
});

describe('guided lessons', () => {
  it('every lesson starts a valid match with the player in slot 0', () => {
    for (const l of LESSONS) {
      const s = createMatch(lessonConfig(l.id, 'commander'), 3);
      expect(s.config.players[0].controller, l.id).toBe('HUMAN');
      expect(s.config.players.slice(1).every((p) => p.controller === 'CPU')).toBe(true);
    }
  });
  it('the squad lesson can be finished with the keys it names', () => {
    const coach = new LessonCoach('squad');
    const s = createMatch(lessonConfig('squad', 'commander'), 3);
    const step = (input: Partial<InputFrame>) => { const ev: GameEvent[] = []; const inputs = [{ ...EMPTY_INPUT, ...input }, EMPTY_INPUT]; stepMatch(s, inputs, ev); coach.tick(s, ev, inputs); };
    for (let i = 0; i < 300; i++) step({});
    for (let n = 0; n < 3; n++) { step({ commandPressed: true }); step({}); }
    step({ addBotPressed: true });
    expect(coach.finished).toBe(true);
  });
  it('the movement lesson ticks off what the player really does', () => {
    const coach = new LessonCoach('move');
    const s = createMatch(lessonConfig('move', 'commander'), 3);
    const play = (seconds: number, input: Partial<InputFrame>) => {
      for (let i = 0; i < seconds * 60; i++) { const ev: GameEvent[] = []; const inputs = [{ ...EMPTY_INPUT, ...input }, EMPTY_INPUT]; stepMatch(s, inputs, ev); coach.tick(s, ev, inputs); }
    };
    play(5, {});
    expect(coach.snapshot).toEqual([]);
    play(1.5, { right: true });
    expect(coach.snapshot).toEqual(['run']);
    play(1, { jumpPressed: true });
    play(1, {});
    play(1, { down: true });
    expect(coach.snapshot).toEqual(['run', 'jump', 'crouch']);
    expect(coach.finished).toBe(false);
  });
});

describe('brand', () => {
  it('shows the current name for messages the database signed with the first one', () => {
    expect(senderName('Inkdom')).toBe('Stikaboom');
    expect(senderName('Ann')).toBe('Ann');
  });
  it('keeps both names reserved, so nobody can pose as the game', () => {
    expect(usernameProblem('Stikaboom')).toBe('That name is reserved');
    expect(usernameProblem('inkdom')).toBe('That name is reserved');
  });
});
