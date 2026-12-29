import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VPN_MESSAGE } from '@/lib/account/flow';

/** Country at sign-up and the VPN check: the real routes on small fakes of Supabase and proxycheck.io. */

const fakes = vi.hoisted(() => ({ profile: {} as Record<string, unknown>, email: 'ann@example.com', signUp: null as unknown, saved: [] as unknown[], visits: [] as unknown[] }));
vi.mock('@/lib/server/auth', () => ({
  authConfigured: () => true,
  getServerSupabase: async () => ({ auth: { signUp: fakes.signUp } }),
  getSessionUser: async () => ({ id: 'u1', email: fakes.email, emailConfirmed: true }),
}));
vi.mock('@/lib/server/catalog', () => ({ loadCatalog: async () => [], loadOffer: async () => ({ sale: null, firstBuyPct: 0 }) }));
vi.mock('@/lib/server/supabaseAdmin', () => ({
  supabaseUrl: () => '', supabasePublishableKey: () => '',
  getSupabaseAdmin: () => ({
    rpc: async (name: string, args: unknown) => { if (name === 'note_visit') fakes.visits.push(args); return { data: null, error: null }; },
    from: (table: string) => {
      const rows = { data: table === 'profiles' ? fakes.profile : [], error: null };
      const q = {
        select: () => q, eq: () => q, order: () => q, limit: () => q, maybeSingle: async () => rows,
        is: () => q, update: (v: unknown) => { fakes.saved.push(v); return q; },
        then: (done: (r: typeof rows) => unknown) => Promise.resolve(rows).then(done),
      };
      return q;
    },
  }),
}));

let n = 0;
const newIp = () => `203.0.113.${++n}`;
const headers = (ip: string, country?: string) => ({ 'content-type': 'application/json', origin: 'https://game.test', 'x-forwarded-for': ip, ...(country ? { 'x-vercel-ip-country': country } : {}) });
const answer = (ip: string, found: object, isocode = 'DE') => ({ status: 'ok', [ip]: { location: { isocode }, detections: { vpn: false, proxy: false, tor: false, hosting: false, ...found } } });
/** proxycheck.io says this about every address. */
const service = (make: (ip: string) => unknown) => {
  const f = vi.fn(async (url: string) => new Response(JSON.stringify(make(decodeURIComponent(new URL(url).pathname.split('/')[2])))));
  vi.stubGlobal('fetch', f);
  return f;
};
const signup = async (ip = newIp(), country: string | undefined = 'NG') => {
  const { POST } = await import('@/app/api/account/signup/route');
  const res = await POST(new Request('https://game.test/api/account/signup', { method: 'POST', headers: headers(ip, country), body: JSON.stringify({ email: 'ann@example.com', password: ' Str0ng!pass ', username: 'Ann_1', next: '/online?room=ABCDEF' }) }));
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};
const account = async (ip = newIp(), country: string | undefined = 'NG') => {
  const { GET } = await import('@/app/api/account/route');
  return (await (await GET(new Request('https://game.test/api/account', { headers: headers(ip, country) }))).json()) as Record<string, unknown>;
};

beforeEach(() => {
  vi.unstubAllGlobals(); vi.unstubAllEnvs();
  vi.stubEnv('PROXYCHECK_KEY', 'key'); vi.stubEnv('ADMIN_EMAILS', 'boss@example.com');
  Object.assign(fakes, {
    profile: { balance: 0, country: null, seen_at: null }, email: 'ann@example.com', saved: [], visits: [],
    signUp: vi.fn(async () => ({ data: { user: { id: 'u1', identities: [{}] }, session: null }, error: null })),
  });
});

describe('creating an account', () => {
  it('saves the country before the email is confirmed', async () => {
    const f = service((ip) => answer(ip, { hosting: true }));
    expect(await signup()).toEqual({ status: 200, body: { ok: true, needsConfirmation: true } });
    expect(fakes.saved).toEqual([{ country: 'NG' }]);
    expect(fakes.signUp).toHaveBeenCalledWith({
      email: 'ann@example.com', password: ' Str0ng!pass ',
      options: { emailRedirectTo: `https://game.test/auth/callback?next=${encodeURIComponent('/online?room=ABCDEF')}`, data: { username: 'ann_1', display_name: 'ann_1' } },
    });
    expect(f.mock.calls[0][0]).toMatch(/^https:\/\/proxycheck\.io\/v3\/203\.0\.113\.\d+\?key=key&tag=0&p=0$/);
  });
  it.each(['vpn', 'proxy', 'tor'])('is refused through a %s, and nothing is created', async (kind) => {
    service((ip) => answer(ip, { [kind]: true }));
    expect(await signup()).toEqual({ status: 403, body: { error: VPN_MESSAGE } });
    expect(fakes.signUp).not.toHaveBeenCalled();
    expect(fakes.saved).toEqual([]);
  });
  it('goes on when the check has no answer, and asks nobody without a key', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    service(() => ({ status: 'denied', message: '1,000 Free queries exhausted.' }));
    expect((await signup()).status).toBe(200);
    vi.stubGlobal('fetch', async () => { throw new Error('timeout'); });
    expect((await signup()).status).toBe(200);
    vi.stubEnv('PROXYCHECK_KEY', '');
    const f = service((ip) => answer(ip, { vpn: true }));
    expect((await signup()).status).toBe(200);
    expect(f).not.toHaveBeenCalled();
    expect(fakes.saved).toEqual([{ country: 'NG' }, { country: 'NG' }, { country: 'NG' }]);
  });
  it('an email that is taken saves nothing', async () => {
    service((ip) => answer(ip, {}));
    fakes.signUp = async () => ({ data: { user: { id: 'made-up', identities: [] }, session: null }, error: null });
    expect(await signup()).toMatchObject({ status: 400, body: { error: expect.stringMatching(/already exists/) } });
    expect(fakes.saved).toEqual([]);
  });
});

describe('the first signed-in visit', () => {
  it('saves the country, also when only the service knows it, and asks once per address', async () => {
    const f = service((ip) => answer(ip, {}, 'IN'));
    const ip = newIp();
    expect(await account(ip, '')).toMatchObject({ signedIn: true });
    await account(ip, '');
    expect(fakes.visits).toEqual([{ p_user: 'u1', p_country: 'IN' }, { p_user: 'u1', p_country: 'IN' }]);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('waits until the VPN is off', async () => {
    service((ip) => answer(ip, { vpn: true }));
    expect(await account()).toMatchObject({ signedIn: false, vpn: true });
    expect(fakes.visits).toEqual([]);
  });
  it('never keeps out staff or players whose country is known', async () => {
    const f = service((ip) => answer(ip, { vpn: true }));
    fakes.email = 'boss@example.com';
    expect(await account()).toMatchObject({ signedIn: true, isAdmin: true });
    expect(fakes.visits).toEqual([{ p_user: 'u1', p_country: null }]); // the country of the VPN is not saved
    fakes.email = 'ann@example.com';
    fakes.profile = { balance: 0, country: 'NG', seen_at: null };
    expect(await account()).toMatchObject({ signedIn: true });
    expect(f).toHaveBeenCalledTimes(1);
  });
});
