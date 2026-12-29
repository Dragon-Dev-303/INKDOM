import { beforeAll, describe, expect, it } from 'vitest';
import { parseContent } from '@/lib/server/admin/metaActions';
import { getMe, getNotices, postMe } from '@/lib/server/meta/handlers';
import { cleanWelcome, welcomeDay, welcomePhase, welcomeProblem, type WelcomeGift } from '@/meta/welcome';
import { metaDb, type MetaDb } from './metaDb';

const GIFT: WelcomeGift = { title: 'Test play', points: 1000, firstDay: '2026-12-28', lastDay: '2027-01-15', limit: 1000 };

describe('welcome gift settings', () => {
  it('accepts whole numbers and real days only', () => {
    const bad = (x: Partial<WelcomeGift>) => welcomeProblem({ ...GIFT, ...x });
    expect(bad({})).toBeNull();
    for (const x of [{ title: 'x' }, { points: 0 }, { points: 1.5 }, { points: 5001 }, { points: NaN }, { firstDay: '2027-02-30' }, { lastDay: 'soon' }, { lastDay: '2026-12-27' }, { lastDay: '2028-01-01' }, { limit: -1 }, { limit: NaN }]) expect(bad(x), JSON.stringify(x)).not.toBeNull();
    expect(parseContent({ key: 'welcome', value: { ...GIFT } })).toEqual({ key: 'welcome', value: GIFT });
    expect(parseContent({ key: 'welcome', value: null })).toEqual({ key: 'welcome', value: null });
    expect(() => parseContent({ key: 'welcome', value: { ...GIFT, points: '1000' } })).toThrow(/Points/);
    expect([cleanWelcome({}), cleanWelcome(null), cleanWelcome(GIFT)]).toEqual([null, null, GIFT]);
  });
  it('counts the last day', () => {
    const at = (t: string) => welcomePhase(GIFT, Date.parse(t));
    expect([at('2026-12-27T23:59:59Z'), at('2026-12-28T00:00:00Z'), at('2027-01-15T23:59:59Z'), at('2027-01-16T00:00:00Z')]).toEqual(['planned', 'running', 'running', 'over']);
    expect(welcomeDay('2027-01-15')).toBe('15 January');
  });
});

describe('welcome gift in the database', () => {
  let db: MetaDb;
  /** Days from today. */
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const plan = (x: Partial<WelcomeGift> | null) => db.pg.query(`update public.game_settings set value = $1 where key = 'welcome'`, [JSON.stringify(x ? { ...GIFT, firstDay: day(-3), lastDay: day(3), ...x } : {})]);
  const balance = async (u: string) => (await db.one<{ balance: number }>('select balance from public.profiles where user_id = $1', [u])).balance;
  beforeAll(async () => { db = await metaDb(); });

  it('starts with the test play from 28 December to 15 January', async () => {
    expect(cleanWelcome((await db.one<{ value: unknown }>(`select value from public.game_settings where key = 'welcome'`)).value)).toEqual(GIFT);
  });
  it('gives a new player the points once, with a line in the wallet', async () => {
    await plan({});
    const ann = await db.user('ann');
    expect((await getNotices(db)).welcome).toMatchObject({ points: 1000, title: 'Test play' });
    expect((await getMe(db, ann)).welcome?.points).toBe(1000);
    expect(await postMe(db, ann, { action: 'welcome' })).toEqual({ points: 1000, balance: 1000 });
    await expect(postMe(db, ann, { action: 'welcome' })).rejects.toThrow('no reward to collect');
    expect((await getMe(db, ann)).welcome).toBeNull();
    expect(await balance(ann)).toBe(1000);
    expect(await db.one(`select delta, reason, note from public.point_ledger where user_id = $1`, [ann])).toEqual({ delta: 1000, reason: 'reward', note: 'Welcome gift: Test play' });
    expect(await db.one(`select count(*)::int as n from public.wallet_audit where not consistent`)).toEqual({ n: 0 });
  });
  it('is not for older accounts or unconfirmed emails', async () => {
    const [old, open] = [await db.user('old'), await db.user('open')];
    await db.pg.query(`update auth.users set created_at = now() - interval '5 days' where id = $1`, [old]);
    await db.pg.query(`update auth.users set email_confirmed_at = null where id = $1`, [open]);
    for (const u of [old, open]) { expect((await getMe(db, u)).welcome).toBeNull(); await expect(postMe(db, u, { action: 'welcome' })).rejects.toThrow(); expect(await balance(u)).toBe(0); }
  });
  it('ends by itself, with a week more for players who joined in time', async () => {
    const late = await db.user('late');
    await db.pg.query(`update auth.users set created_at = now() - interval '4 days' where id = $1`, [late]);
    await plan({ firstDay: day(-6), lastDay: day(-2) });
    expect((await getNotices(db)).welcome).toBeNull();
    expect((await getMe(db, late)).welcome?.points).toBe(1000);
    expect((await getMe(db, await db.user('after'))).welcome).toBeNull();
    await plan({ firstDay: day(-20), lastDay: day(-8) });
    expect((await getMe(db, late)).welcome).toBeNull();
    await plan({ firstDay: day(1), lastDay: day(5) });
    expect((await getNotices(db)).welcome).toBeNull();
    await plan(null);
    expect((await getNotices(db)).welcome).toBeNull();
  });
  it('stops at the number of players', async () => {
    const [bob, cat] = [await db.user('bob'), await db.user('cat')];
    await plan({ limit: 2 }); // ann has one already
    await postMe(db, bob, { action: 'welcome' });
    await expect(postMe(db, cat, { action: 'welcome' })).rejects.toThrow();
    expect((await getNotices(db)).welcome).toBeNull();
    await plan({ limit: 0 });
    expect(await postMe(db, cat, { action: 'welcome' })).toMatchObject({ points: 1000 });
  });
  it('is closed to browsers, and missing before the update without breaking the lobby', async () => {
    expect(await db.one(`select has_function_privilege('authenticated', 'public.claim_welcome(uuid)', 'execute') as a, has_function_privilege('anon', 'public.welcome_offer(uuid)', 'execute') as b, has_table_privilege('authenticated', 'public.welcome_gifts', 'select') as c`)).toEqual({ a: false, b: false, c: false });
    const before = await metaDb('20270101');
    const u = await before.user('early');
    expect((await getMe(before, u)).welcome).toBeNull();
    expect((await getNotices(before)).welcome).toBeNull();
  });
});
