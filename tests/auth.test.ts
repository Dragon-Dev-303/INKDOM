import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { SnapshotDecoder } from '@/game/net/binary';
import { supabaseAuthenticator } from '../server/auth';
import { startGameServer, type GameServer } from '../server/gameServer';
import { memoryMatchStore } from '../server/persistence';
import {
  accountHref, authLinkProblem, authProblemMessage, DEFAULT_AFTER_AUTH, friendlyAuthError, interpretSignUp, safeNext, validateSignIn, validateSignUp, withSignedInFlag,
  type SignUpInput,
} from '@/lib/account/flow';
import { PROTOCOL_VERSION, type ServerMsg } from '@/game/net/protocol';
import { normalizeUsername, passwordStrength, usernameProblem } from '@/lib/usernames';

/**
 * Sign-in / sign-up tests (INKDOM_v2_Plan.md §5, manual A-1…A-5 automated):
 * the pure rules, the auth callback, the game server's token check, and the whole
 * "create account → sign in → join a game" path against an in-memory Supabase Auth.
 */

// ---------------------------------------------------------------- fake Supabase Auth

interface FakeUser { id: string; email: string; password: string; confirmed: boolean }
interface FakeProfile { username: string; display_name: string; banned_at: string | null }

/** In-memory stand-in for Supabase Auth + the `profiles` table (what the browser and the game server use). */
class FakeSupabase {
  users = new Map<string, FakeUser>();
  profiles = new Map<string, FakeProfile>();
  tokens = new Map<string, string>();
  session: { access_token: string } | null = null;
  confirmEmail = false;
  lastRedirect: string | null = null;
  private n = 0;

  private issue(userId: string) {
    const token = `tok-${userId}-${++this.n}`;
    this.tokens.set(token, userId);
    this.session = { access_token: token };
    return this.session;
  }

  /** Confirms the email (what clicking the link in the confirmation email does). */
  confirm(email: string) { const u = this.users.get(email); if (u) u.confirmed = true; }

  /** The browser client (`@supabase/ssr` createBrowserClient). */
  browser(): SupabaseClient {
    const auth = {
      signUp: async (p: { email: string; password: string; options?: { emailRedirectTo?: string; data?: { username?: string; display_name?: string } } }) => {
        this.lastRedirect = p.options?.emailRedirectTo ?? null;
        if (p.password.length < 6) return { data: { user: null, session: null }, error: { message: 'Password should be at least 6 characters.' } };
        if (this.users.has(p.email)) return { data: { user: { id: 'obfuscated', identities: [] }, session: null }, error: null };
        const id = `user-${this.users.size + 1}`;
        this.users.set(p.email, { id, email: p.email, password: p.password, confirmed: !this.confirmEmail });
        // The profiles trigger: username from sign-up metadata.
        const username = p.options?.data?.username ?? p.email.split('@')[0];
        this.profiles.set(id, { username, display_name: p.options?.data?.display_name ?? username, banned_at: null });
        const session = this.confirmEmail ? null : this.issue(id);
        return { data: { user: { id, identities: [{ provider: 'email' }] }, session }, error: null };
      },
      signInWithPassword: async (p: { email: string; password: string }) => {
        const u = this.users.get(p.email);
        if (!u || u.password !== p.password) return { data: { user: null, session: null }, error: { message: 'Invalid login credentials' } };
        if (!u.confirmed) return { data: { user: null, session: null }, error: { message: 'Email not confirmed' } };
        return { data: { user: { id: u.id }, session: this.issue(u.id) }, error: null };
      },
      signInWithOtp: async (p: { options?: { emailRedirectTo?: string } }) => { this.lastRedirect = p.options?.emailRedirectTo ?? null; return { error: null }; },
      signInWithOAuth: async (p: { options?: { redirectTo?: string } }) => { this.lastRedirect = p.options?.redirectTo ?? null; return { error: null }; },
      getSession: async () => ({ data: { session: this.session } }),
      signOut: async () => { this.session = null; return { error: null }; },
    };
    return { auth } as unknown as SupabaseClient;
  }

  /** The service-role client the game server uses to verify tokens. */
  admin(): SupabaseClient {
    const auth = {
      getUser: async (token: string) => {
        const id = this.tokens.get(token);
        const user = id ? [...this.users.values()].find((u) => u.id === id) : undefined;
        return user ? { data: { user: { id: user.id, email: user.email } }, error: null } : { data: { user: null }, error: { message: 'invalid JWT' } };
      },
    };
    const from = (table: string) => {
      expect(table).toBe('profiles');
      return {
        select: () => ({
          eq: (_col: string, userId: string) => ({
            maybeSingle: async () => ({ data: this.profiles.get(userId) ?? null, error: null }),
          }),
        }),
      };
    };
    return { auth, from } as unknown as SupabaseClient;
  }
}

// The browser Supabase client used by src/lib/account/api.ts is swapped for the fake.
const browser = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/lib/supabase/browser', () => ({ getBrowserSupabase: () => browser.client }));

// The auth callback's server client is swapped for a controllable stub.
const serverSb = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/lib/server/auth', () => ({ getServerSupabase: async () => serverSb.client }));

/** Sign-up goes through our own server: the real route, on the same fake Supabase. */
function serveSignUp(fake: FakeSupabase) {
  browser.client = serverSb.client = fake.browser();
  vi.stubGlobal('window', { location: { origin: 'https://inkdom.test' } });
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    expect(path).toBe('/api/account/signup');
    const { POST } = await import('@/app/api/account/signup/route');
    return POST(new Request(`https://inkdom.test${path}`, { ...init, headers: { ...init.headers, origin: 'https://inkdom.test', 'x-forwarded-for': `198.51.100.${++visitor}` } }));
  });
}
let visitor = 0;

// ---------------------------------------------------------------- protocol client

class Player {
  ws: WebSocket;
  private snapshots = new SnapshotDecoder();
  msgs: ServerMsg[] = [];
  private opened: Promise<void>;
  private waiters: { pred: (m: ServerMsg) => boolean; done: (m: ServerMsg) => void }[] = [];
  constructor(port: number) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    this.opened = new Promise<void>((r) => this.ws.once('open', () => r()));
    this.ws.on('message', (d, isBinary) => {
      const snap = isBinary ? this.snapshots.decode(d as Buffer) : null;
      const m = snap ? { t: 'snap' as const, ...snap } : (JSON.parse(d.toString()) as ServerMsg);
      this.msgs.push(m);
      this.waiters = this.waiters.filter((w) => (w.pred(m) ? (w.done(m), false) : true));
    });
  }
  send(m: unknown) { this.ws.send(JSON.stringify(m)); }
  wait<T extends ServerMsg['t']>(t: T, pred: (m: Extract<ServerMsg, { t: T }>) => boolean = () => true, ms = 8000): Promise<Extract<ServerMsg, { t: T }>> {
    const found = this.msgs.find((m) => m.t === t && pred(m as Extract<ServerMsg, { t: T }>));
    if (found) return Promise.resolve(found as Extract<ServerMsg, { t: T }>);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout waiting for ${t}`)), ms);
      this.waiters.push({ pred: (m) => m.t === t && pred(m as Extract<ServerMsg, { t: T }>), done: (m) => { clearTimeout(timer); resolve(m as Extract<ServerMsg, { t: T }>); } });
    });
  }
  async hello(token: string | null) {
    await this.opened;
    this.send({ t: 'hello', v: PROTOCOL_VERSION, token });
  }
  closed(): Promise<number> {
    return new Promise((r) => (this.ws.readyState === WebSocket.CLOSED ? r(-1) : this.ws.once('close', (code) => r(code))));
  }
  close() { this.ws.close(); }
}

// ---------------------------------------------------------------- pure rules

describe('usernames and passwords (A-1)', () => {
  it('normalises and validates usernames', () => {
    expect(normalizeUsername('  Ink_Master ')).toBe('ink_master');
    expect(usernameProblem('ab')).toBe('At least 3 characters');
    expect(usernameProblem('a'.repeat(21))).toBe('At most 20 characters');
    expect(usernameProblem('bad name')).toBe('Only letters, numbers and _');
    expect(usernameProblem('héllo')).toBe('Only letters, numbers and _');
    expect(usernameProblem('Admin')).toBe('That name is reserved');
    expect(usernameProblem('ink_master_9')).toBeNull();
  });

  it('scores password strength', () => {
    expect(passwordStrength('').score).toBe(0);
    expect(passwordStrength('Ab1!').score).toBeLessThanOrEqual(1); // too short caps the score
    expect(passwordStrength('abcdefgh').score).toBe(1);
    expect(passwordStrength('Abcdefgh').score).toBe(2);
    expect(passwordStrength('Abcdefg1!').score).toBe(3);
    expect(passwordStrength('Abcdefghij1!').score).toBe(4);
    expect(passwordStrength('Abcdefghij1!').label).toBe('Strong');
  });
});

describe('sign-in / sign-up form validation (A-2)', () => {
  const good: SignUpInput = { username: 'ink_hero', email: 'hero@example.com', password: 'Str0ng!pass', confirm: 'Str0ng!pass', age: true, terms: true, nameAvailable: true };

  it('accepts a complete sign-up form', () => {
    expect(validateSignUp(good)).toBeNull();
  });

  it('rejects each invalid sign-up field with a clear message, in field order', () => {
    expect(validateSignUp({ ...good, username: 'x' })).toBe('Username: At least 3 characters.');
    expect(validateSignUp({ ...good, nameAvailable: false, nameProblem: 'Already taken' })).toBe('Username: Already taken.');
    expect(validateSignUp({ ...good, nameAvailable: false })).toBe('Username: Username unavailable.');
    expect(validateSignUp({ ...good, email: 'not-an-email' })).toBe('Please enter a valid email address.');
    expect(validateSignUp({ ...good, password: 'Ab1!', confirm: 'Ab1!' })).toBe('Password must be at least 8 characters.');
    expect(validateSignUp({ ...good, password: 'abcdefgh', confirm: 'abcdefgh' })).toMatch(/stronger password/);
    expect(validateSignUp({ ...good, confirm: 'different1!' })).toBe('Passwords do not match.');
    expect(validateSignUp({ ...good, age: false })).toMatch(/13 or older/);
    expect(validateSignUp({ ...good, terms: false })).toMatch(/Terms of Service/);
    // The first problem wins.
    expect(validateSignUp({ ...good, email: 'bad', terms: false })).toBe('Please enter a valid email address.');
  });

  it('an unchecked username (no database) does not block sign-up', () => {
    expect(validateSignUp({ ...good, nameAvailable: null })).toBeNull();
  });

  it('validates the sign-in form', () => {
    expect(validateSignIn({ email: 'hero@example.com', password: 'x' })).toBeNull();
    expect(validateSignIn({ email: ' hero@example.com ', password: 'x' })).toBeNull();
    expect(validateSignIn({ email: 'hero', password: 'x' })).toBe('Please enter a valid email address.');
    expect(validateSignIn({ email: 'hero@example.com', password: '' })).toBe('Please enter your password.');
  });

  it('maps Supabase errors to friendly messages', () => {
    expect(friendlyAuthError('Invalid login credentials')).toBe('Wrong email or password.');
    expect(friendlyAuthError('Email not confirmed')).toMatch(/confirm your email/);
    expect(friendlyAuthError('User already registered')).toMatch(/already exists/);
    expect(friendlyAuthError('Email rate limit exceeded')).toMatch(/Too many sign-up emails/);
    expect(friendlyAuthError('Request rate limit reached')).toMatch(/Too many attempts/);
    expect(friendlyAuthError('Email address not authorized')).toMatch(/closed testing/);
    expect(friendlyAuthError('Signups not allowed for this instance')).toMatch(/switched off/);
    expect(friendlyAuthError('Failed to fetch')).toMatch(/Could not reach/);
    expect(friendlyAuthError('Something odd')).toBe('Something odd');
  });

  it('interprets sign-up responses', () => {
    expect(interpretSignUp({ data: { user: { identities: [{}] }, session: { t: 1 } }, error: null })).toEqual({ ok: true, needsConfirmation: false });
    expect(interpretSignUp({ data: { user: { identities: [{}] }, session: null }, error: null })).toEqual({ ok: true, needsConfirmation: true });
    expect(interpretSignUp({ data: { user: { identities: [] }, session: null }, error: null })).toMatchObject({ ok: false, error: expect.stringMatching(/already exists/) });
    expect(interpretSignUp({ data: { user: null, session: null }, error: { message: 'Invalid login credentials' } })).toEqual({ ok: false, error: 'Wrong email or password.' });
  });
});

describe('post-login destination (A-3)', () => {
  it('defaults to the game and only allows same-site paths', () => {
    expect(DEFAULT_AFTER_AUTH).toBe('/online');
    expect(safeNext(null)).toBe('/online');
    expect(safeNext('')).toBe('/online');
    expect(safeNext('/online?room=ABCDEF')).toBe('/online?room=ABCDEF');
    expect(safeNext('/play')).toBe('/play');
    for (const evil of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '/ok\nSet-Cookie:x', 'online']) {
      expect(safeNext(evil)).toBe('/online');
    }
    expect(safeNext('//evil', '/account')).toBe('/account');
  });

  it('builds account links that come back to the game', () => {
    expect(accountHref('signin')).toBe('/account');
    expect(accountHref('signup')).toBe('/account?view=signup');
    expect(accountHref('signin', '/online?room=ABCDEF')).toBe('/account?next=%2Fonline%3Froom%3DABCDEF');
    expect(accountHref('signup', '/online')).toBe('/account?view=signup&next=%2Fonline');
    expect(accountHref('signin', 'https://evil.example')).toBe('/account');
    expect(withSignedInFlag('/online')).toBe('/online?auth=signed-in');
    expect(withSignedInFlag('/online?room=ABCDEF')).toBe('/online?room=ABCDEF&auth=signed-in');
  });
});

// ---------------------------------------------------------------- auth callback route

describe('auth callback /auth/callback (A-4)', () => {
  const exchange = vi.fn();
  const verifyOtp = vi.fn();
  beforeEach(() => {
    verifyOtp.mockReset();
    vi.stubEnv('SITE_URL', 'https://inkdom.test');
    exchange.mockReset();
    serverSb.client = { auth: { exchangeCodeForSession: exchange, verifyOtp } };
  });

  const call = async (qs: string) => {
    const { GET } = await import('@/app/auth/callback/route');
    const res = await GET(new Request(`https://inkdom.test/auth/callback${qs}`));
    return { status: res.status, location: res.headers.get('location') };
  };

  it('signs the player in and sends them into the game', async () => {
    exchange.mockResolvedValue({ error: null });
    expect(await call('?code=abc')).toEqual({ status: 307, location: 'https://inkdom.test/online?auth=signed-in' });
    expect(exchange).toHaveBeenCalledWith('abc');
  });

  it('keeps an invite link through email confirmation / Google', async () => {
    exchange.mockResolvedValue({ error: null });
    const r = await call(`?code=abc&next=${encodeURIComponent('/online?room=ABCDEF')}`);
    expect(r.location).toBe('https://inkdom.test/online?room=ABCDEF&auth=signed-in');
  });

  it('never redirects off-site', async () => {
    exchange.mockResolvedValue({ error: null });
    expect((await call(`?code=abc&next=${encodeURIComponent('//evil.example')}`)).location).toBe('https://inkdom.test/online?auth=signed-in');
  });

  it('a link opened in another browser says the email is confirmed and keeps the invite', async () => {
    exchange.mockResolvedValue({ error: { name: 'AuthPKCECodeVerifierMissingError', code: 'pkce_code_verifier_not_found', message: 'PKCE code verifier not found in storage.' } });
    expect((await call('?code=abc')).location).toBe('https://inkdom.test/account?auth=other-browser');
    expect((await call(`?code=abc&next=${encodeURIComponent('/online?room=ABCDEF')}`)).location)
      .toBe(`https://inkdom.test/account?auth=other-browser&next=${encodeURIComponent('/online?room=ABCDEF')}`);
    expect(authLinkProblem({ code: 'bad_code_verifier', message: 'code challenge does not match previously saved code verifier' })).toBe('other-browser');
    expect(authLinkProblem({ message: 'expired' })).toBe('error');
    expect(authProblemMessage('other-browser', null)).toMatch(/email is confirmed/);
    expect(authProblemMessage('other-browser', '/account/reset')).toMatch(/same browser/);
  });

  it('accepts device-independent links (token_hash)', async () => {
    verifyOtp.mockResolvedValue({ error: null });
    expect((await call('?token_hash=h1&type=email')).location).toBe('https://inkdom.test/online?auth=signed-in');
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: 'h1', type: 'email' });
    expect((await call('?token_hash=h1&type=nonsense')).location).toBe('https://inkdom.test/account?auth=error');
  });

  it('a crash while signing in still lands on a readable page', async () => {
    exchange.mockRejectedValue(new Error('fetch failed'));
    expect((await call('?code=abc')).location).toBe('https://inkdom.test/account?auth=error');
  });

  it('local development returns to the port the page is really on', async () => {
    vi.stubEnv('SITE_URL', 'http://localhost:3000');
    exchange.mockResolvedValue({ error: null });
    const { GET } = await import('@/app/auth/callback/route');
    const res = await GET(new Request('http://localhost:3005/auth/callback?code=abc'));
    expect(res.headers.get('location')).toBe('http://localhost:3005/online?auth=signed-in');
  });

  it('shows an error for a missing, expired or unconfigured link', async () => {
    expect((await call('')).location).toBe('https://inkdom.test/account?auth=error');
    exchange.mockResolvedValue({ error: { message: 'expired' } });
    expect((await call('?code=old')).location).toBe('https://inkdom.test/account?auth=error');
    serverSb.client = null;
    expect((await call('?code=abc')).location).toBe('https://inkdom.test/account?auth=error');
  });
});

// ---------------------------------------------------------------- client API + game server

describe('account API against Supabase Auth (A-5)', () => {
  let fake: FakeSupabase;
  beforeEach(() => {
    fake = new FakeSupabase();
    serveSignUp(fake);
  });

  it('signs up, signs out and signs back in with a password', async () => {
    const api = await import('@/lib/account/api');
    const r = await api.signUp({ email: 'hero@example.com', password: 'Str0ng!pass', username: 'ink_hero' });
    expect(r).toEqual({ ok: true, needsConfirmation: false });
    expect(fake.profiles.get('user-1')?.username).toBe('ink_hero');
    expect(await api.getAccessToken()).toMatch(/^tok-user-1-/);

    await api.signOut();
    expect(await api.getAccessToken()).toBeNull();

    expect(await api.signInWithPassword('hero@example.com', 'wrong')).toEqual({ ok: false, error: 'Wrong email or password.' });
    expect(await api.signInWithPassword('hero@example.com', 'Str0ng!pass')).toEqual({ ok: true });
    expect(await api.getAccessToken()).toMatch(/^tok-user-1-/);
  });

  it('refuses a second account with the same email', async () => {
    const api = await import('@/lib/account/api');
    await api.signUp({ email: 'hero@example.com', password: 'Str0ng!pass', username: 'ink_hero' });
    const again = await api.signUp({ email: 'hero@example.com', password: 'An0ther!pass', username: 'other' });
    expect(again).toMatchObject({ ok: false, error: expect.stringMatching(/already exists/) });
  });

  it('with email confirmation on, sign-in waits for the link, which leads into the game', async () => {
    fake.confirmEmail = true;
    const api = await import('@/lib/account/api');
    const r = await api.signUp({ email: 'hero@example.com', password: 'Str0ng!pass', username: 'ink_hero', next: '/online?room=ABCDEF' });
    expect(r).toEqual({ ok: true, needsConfirmation: true });
    expect(fake.lastRedirect).toBe(`https://inkdom.test/auth/callback?next=${encodeURIComponent('/online?room=ABCDEF')}`);
    expect(await api.signInWithPassword('hero@example.com', 'Str0ng!pass')).toMatchObject({ ok: false, unconfirmed: true, error: expect.stringMatching(/confirm your email/) });
    fake.confirm('hero@example.com');
    expect(await api.signInWithPassword('hero@example.com', 'Str0ng!pass')).toEqual({ ok: true });
  });

  it('Google and magic-link sign-in return to the game (never off-site)', async () => {
    const api = await import('@/lib/account/api');
    await api.signInWithGoogle();
    expect(fake.lastRedirect).toBe('https://inkdom.test/auth/callback?next=%2Fonline');
    await api.signInWithEmail('hero@example.com', 'https://evil.example');
    expect(fake.lastRedirect).toBe('https://inkdom.test/auth/callback?next=%2Fonline');
  });

  it('a dropped connection becomes a message, never a crash', async () => {
    const boom = async () => { throw new TypeError('Failed to fetch'); };
    browser.client = { auth: { signInWithPassword: boom, resetPasswordForEmail: boom, signInWithOtp: boom, resend: boom, updateUser: boom, signOut: boom } };
    const api = await import('@/lib/account/api');
    const offline = { ok: false, error: expect.stringMatching(/Could not reach/) };
    expect(await api.signInWithPassword('a@b.co', 'x')).toEqual(offline);
    expect(await api.sendPasswordReset('a@b.co')).toEqual(offline);
    expect(await api.signInWithEmail('a@b.co')).toEqual(offline);
    expect(await api.resendConfirmation('a@b.co')).toEqual(offline);
    expect(await api.updatePassword('x')).toEqual(offline);
    await expect(api.signOut()).resolves.toBeUndefined();
  });

  it('a username check that could not run never claims the name is free or taken', async () => {
    const api = await import('@/lib/account/api');
    const reply = (status: number, body: unknown) => vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status }));
    reply(200, { available: true, problem: null, unchecked: true });
    expect(await api.checkUsername('ink_hero')).toEqual({ available: null, problem: null });
    reply(429, { error: 'Too many requests' });
    expect(await api.checkUsername('ink_hero')).toEqual({ available: null, problem: null });
    reply(200, { available: false, problem: 'Already taken' });
    expect(await api.checkUsername('ink_hero')).toEqual({ available: false, problem: 'Already taken' });
    vi.unstubAllGlobals();
  });

  it('reports a missing Supabase configuration', async () => {
    browser.client = null;
    const api = await import('@/lib/account/api');
    expect(await api.signInWithPassword('a@b.co', 'x')).toMatchObject({ ok: false, error: expect.stringMatching(/not configured/) });
    expect(await api.signUp({ email: 'a@b.co', password: 'x', username: 'abc' })).toMatchObject({ ok: false });
    expect(await api.getAccessToken()).toBeNull();
  });
});

describe('game server token check', () => {
  it('verifies real accounts, refuses bad tokens and suspended players', async () => {
    const fake = new FakeSupabase();
    serveSignUp(fake);
    const api = await import('@/lib/account/api');
    await api.signUp({ email: 'hero@example.com', password: 'Str0ng!pass', username: 'ink_hero' });
    const token = (await api.getAccessToken())!;

    const strict = supabaseAuthenticator({ allowGuests: false, db: () => fake.admin() });
    expect(await strict.verify(token)).toEqual({ userId: 'user-1', name: 'ink_hero', guest: false });
    expect(await strict.verify('forged')).toBeNull();
    expect(await strict.verify(null)).toBeNull();

    fake.profiles.get('user-1')!.banned_at = '2026-12-08T00:00:00Z';
    expect(await strict.verify(token)).toBe('banned');

    const dev = supabaseAuthenticator({ allowGuests: true, db: () => fake.admin() });
    expect(await dev.verify('forged')).toMatchObject({ guest: true, name: expect.stringMatching(/^Guest\d{4}$/) });
    // Without a database only guests can play (development).
    expect(await supabaseAuthenticator({ allowGuests: false, db: () => null }).verify(token)).toBeNull();
  });
});

describe('after signing in, players join the game (A-6)', () => {
  let server: GameServer;
  const fake = new FakeSupabase();

  beforeAll(async () => {
    server = await startGameServer({
      port: 0, auth: supabaseAuthenticator({ allowGuests: false, db: () => fake.admin() }),
      store: memoryMatchStore(), timerSeconds: 4, speed: 8, log: () => {},
    });
  });
  afterAll(async () => { await server.close(); vi.unstubAllGlobals(); });

  /** Runs the real client API: create the account (or sign in), then hand back the session token. */
  async function signUpAndGetToken(email: string, username: string): Promise<string> {
    serveSignUp(fake);
    const api = await import('@/lib/account/api');
    expect(await api.signUp({ email, password: 'Str0ng!pass', username })).toEqual({ ok: true, needsConfirmation: false });
    await api.signOut();
    expect(await api.signInWithPassword(email, 'Str0ng!pass')).toEqual({ ok: true });
    return (await api.getAccessToken())!;
  }

  it('a signed-out player is refused', async () => {
    const p = new Player(server.port);
    const closed = p.closed();
    await p.hello(null);
    const e = await p.wait('error');
    expect(e.code).toBe('unauthorized');
    expect(e.message).toMatch(/Please sign in/);
    expect(await closed).toBe(4003);
  });

  it('a stale or unverifiable sign-in gets a clear message', async () => {
    const p = new Player(server.port);
    await p.hello('expired-token');
    expect((await p.wait('error')).message).toMatch(/could not be verified/);
  });

  it('two new accounts sign up, sign in, join a private room and start a match', async () => {
    const tokenA = await signUpAndGetToken('alice@example.com', 'alice_ink');
    const tokenB = await signUpAndGetToken('bob@example.com', 'bob_ink');

    const a = new Player(server.port);
    const b = new Player(server.port);
    await a.hello(tokenA);
    await b.hello(tokenB);
    const wa = await a.wait('welcome');
    const wb = await b.wait('welcome');
    expect(wa).toMatchObject({ name: 'alice_ink', guest: false });
    expect(wb).toMatchObject({ name: 'bob_ink', guest: false });

    a.send({ t: 'room.create', mode: 'siege' });
    const room = await a.wait('room');
    b.send({ t: 'room.join', code: room.room.code });
    const full = await a.wait('room', (m) => m.room.seats.every((s) => s));
    expect(full.room.seats.map((s) => s!.userId).sort()).toEqual([wa.userId, wb.userId].sort());

    a.send({ t: 'room.update', ready: true });
    b.send({ t: 'room.update', ready: true });
    await a.wait('start');
    await b.wait('start');
    await b.wait('snap');
    a.close();
    b.close();
  });

  it('a signed-in player can quick-match', async () => {
    const tokenC = await signUpAndGetToken('cara@example.com', 'cara_ink');
    const tokenD = await signUpAndGetToken('dan@example.com', 'dan_ink');
    const c = new Player(server.port);
    const d = new Player(server.port);
    await c.hello(tokenC);
    await d.hello(tokenD);
    await c.wait('welcome');
    await d.wait('welcome');
    c.send({ t: 'queue.join', mode: 'siege' });
    await c.wait('queue');
    d.send({ t: 'queue.join', mode: 'siege' });
    const r = await d.wait('room', (m) => m.room.quick && m.room.seats.every((s) => s));
    expect(r.room.seats.map((s) => s!.name).sort()).toEqual(['cara_ink', 'dan_ink']);
    c.close();
    d.close();
  });
});
