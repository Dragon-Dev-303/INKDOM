import { beforeAll, describe, expect, it } from 'vitest';
import { POINT_PACKS } from '@/game/config/shop';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadOffer } from '@/lib/server/catalog';
import { parseContent } from '@/lib/server/admin/metaActions';
import { getFriends, getNotices } from '@/lib/server/meta/handlers';
import { cleanEconomy, DEFAULT_ECONOMY } from '@/meta/economy';
import { cleanSale, cleanSales, currentSale, holidays, packPrice, pricesAt, saleProblem, salesProblem, saleRuns, saleTop, type Sale } from '@/meta/sale';
import { metaDb, type MetaDb } from './metaDb';

const SALE: Sale = { title: 'New Year sale', startsAt: '2026-12-31T00:00:00.000Z', endsAt: '2027-01-03T00:00:00.000Z', prices: { pack_1200: 699 } };
const pack = (id: string) => POINT_PACKS.find((p) => p.id === id)!;

describe('sale of point packs', () => {
  it('lowers prices only between start and end, and only for the packs in it', () => {
    const at = (t: string, id = 'pack_1200') => packPrice(pack(id), SALE, Date.parse(t));
    expect([at('2026-12-30T23:59:59Z'), at('2026-12-31T00:00:00Z'), at('2027-01-02T23:59:59Z'), at('2027-01-03T00:00:00Z')]).toEqual([999, 699, 699, 999]);
    expect(at('2027-01-01T00:00:00Z', 'pack_200')).toBe(199);
    expect(packPrice(pack('pack_1200'), null, Date.now())).toBe(999);
    expect(saleTop(SALE)).toBe(30);
  });
  it('can never raise a price, give packs away or run without end', () => {
    const bad = (x: Partial<Sale>) => saleProblem({ ...SALE, ...x });
    expect(bad({})).toBeNull();
    for (const cents of [999, 1500, 0, 49, 5.5, NaN, -1]) expect(bad({ prices: { pack_1200: cents } }), String(cents)).toMatch(/Sale prices/);
    expect(bad({ prices: {} })).toMatch(/at least one/);
    expect(bad({ prices: { nope: 100 } })).toMatch(/Unknown pack/);
    expect(bad({ endsAt: SALE.startsAt })).toMatch(/after the start/);
    expect(bad({ endsAt: '2027-06-01T00:00:00Z' })).toMatch(/at most 60 days/);
    expect(cleanSale({ ...SALE, prices: { pack_1200: 5000 } })).toBeNull();
    expect(saleRuns(null, 0)).toBe(false);
    expect(parseContent({ key: 'sale', value: { sales: [SALE] } })).toEqual({ key: 'sale', value: { sales: [SALE] } });
    expect(() => parseContent({ key: 'sale', value: { sales: [{ ...SALE, prices: { pack_1200: 2000 } }] } })).toThrow(/lower than/);
  });
});

describe('holiday planner', () => {
  const EASTER: Sale = { ...SALE, title: 'Spring sale', startsAt: '2027-03-01T00:00:00.000Z', endsAt: '2027-03-04T00:00:00.000Z' };
  it('keeps several sales, reads the single sale of before, and finds the one that runs', () => {
    expect(cleanSales(SALE)).toEqual([SALE]);
    expect(cleanSales({ sales: [EASTER, { title: 'broken' }, SALE] })).toEqual([SALE, EASTER]);
    expect([cleanSales({}), cleanSales(null), cleanSales({ sales: [] })]).toEqual([[], [], []]);
    const at = (t: string) => currentSale([SALE, EASTER], Date.parse(t))?.title ?? null;
    expect([at('2027-01-01T00:00:00Z'), at('2027-02-01T00:00:00Z'), at('2027-03-02T00:00:00Z')]).toEqual(['New Year sale', null, 'Spring sale']);
  });
  it('refuses two sales at the same time, but one may follow the other', () => {
    expect(salesProblem([SALE, EASTER])).toBeNull();
    expect(salesProblem([EASTER, { ...SALE, title: 'Late', startsAt: '2027-01-02T00:00:00.000Z', endsAt: '2027-01-05T00:00:00.000Z' }, SALE])).toMatch(/same time/);
    expect(salesProblem([SALE, { ...EASTER, startsAt: SALE.endsAt }])).toBeNull();
    expect(salesProblem(Array.from({ length: 21 }, () => SALE))).toMatch(/At most/);
    expect(() => parseContent({ key: 'sale', value: SALE })).toThrow(/list/);
  });
  it('fills in 10, 30 and 50 percent', () => {
    expect(POINT_PACKS.map((p) => pricesAt(50)[p.id])).toEqual([100, 250, 500, 1000]);
    for (const n of [10, 30, 50, 90]) expect(saleProblem({ ...SALE, prices: pricesAt(n) }), String(n)).toBeNull();
  });
  it('knows the next holidays, also in the middle of one', () => {
    const of = (today: string, name: string) => { const h = holidays(today).find((x) => x.name === name)!; return `${h.from} ${h.to}`; };
    expect(of('2026-12-28', 'New Year')).toBe('2026-12-31 2027-01-03');
    expect(of('2027-01-01', 'New Year')).toBe('2026-12-31 2027-01-03');
    expect(of('2027-01-03', 'New Year')).toBe('2027-12-31 2028-01-03');
    expect(of('2026-12-28', 'Lunar New Year')).toBe('2027-02-05 2027-02-09');
    expect(of('2026-12-28', 'Black Friday')).toBe('2027-11-26 2027-11-30');
    expect([of('2026-12-28', 'Weekend'), of('2027-01-02', 'Weekend'), of('2027-01-03', 'Weekend')]).toEqual(['2027-01-02 2027-01-04', '2027-01-02 2027-01-04', '2027-01-02 2027-01-04']);
    expect(holidays('2026-12-28')[0].name).toBe('New Year');
    for (const h of holidays('2026-12-28')) expect(saleProblem({ title: h.title, startsAt: h.from, endsAt: h.to, prices: pricesAt(h.pct) }), h.name).toBeNull();
  });
});

describe('offer in the shop', () => {
  const db = (error: { code: string; message: string } | null, bought: unknown[] = []) => ({ from: (t: string) => {
    const r = t === 'payments' ? { data: error ? null : bought, error } : { data: [], error: null };
    const q = { select: () => q, eq: () => q, in: () => q, limit: () => q, then: (ok: (v: unknown) => unknown) => Promise.resolve(r).then(ok) };
    return q;
  } }) as unknown as SupabaseClient;
  it('promises the bonus only to first buyers, and never without the database part that pays it', async () => {
    expect((await loadOffer(db(null), 'u')).firstBuyPct).toBe(50);
    expect((await loadOffer(db(null, [{ id: 1 }]), 'u')).firstBuyPct).toBe(0);
    expect((await loadOffer(db({ code: '42703', message: 'column payments.first_bonus_pct does not exist' }), 'u')).firstBuyPct).toBe(0);
    await expect(loadOffer(db({ code: '08006', message: 'gone' }), 'u')).rejects.toThrow('gone');
  });
});

describe('first purchase', () => {
  let db: MetaDb;
  beforeAll(async () => { db = await metaDb(); });
  const balance = async (id: string) => (await db.one<{ balance: number }>('select balance from public.profiles where user_id = $1', [id])).balance;
  const order = async (user: string, pct: number, points = 1200) => (await db.one<{ id: string }>(`insert into public.payments (user_id, provider, pack_id, points, amount_cents, first_bonus_pct) values ($1, 'paypal', 'pack_1200', $2, 999, $3) returning id`, [user, points, pct])).id;
  const paid = (id: string) => db.rpc('credit_payment', { p_payment_id: id, p_provider_status: 'paid' });
  const refund = (id: string) => db.rpc('refund_payment', { p_payment_id: id, p_provider_status: 'refunded' });

  it('brings 50% more points, once, even when several first orders are paid', async () => {
    expect(DEFAULT_ECONOMY.firstBuyPct).toBe(50);
    expect(cleanEconomy({ firstBuyPct: 500 }).firstBuyPct).toBe(50);
    const a = await db.user('fb_a');
    const [one, two] = [await order(a, 50), await order(a, 50)];
    await paid(one); await paid(one);
    expect(await balance(a)).toBe(1800);
    await paid(two);
    expect(await balance(a)).toBe(3000);
    expect(await db.one('select bonus_points from public.payments where id = $1', [one])).toEqual({ bonus_points: 600 });
  });

  it('is taken back with a refund, and a refunded buyer gets no second first purchase', async () => {
    const a = await db.user('fb_b');
    const one = await order(a, 50);
    await paid(one); await refund(one); await refund(one);
    expect(await balance(a)).toBe(0);
    await paid(await order(a, 50));
    expect(await balance(a)).toBe(1200);
    expect((await db.one<{ n: number }>('select count(*)::int n from public.wallet_audit where not consistent')).n).toBe(0);
  });

  it('works together with the invitation: the friend gets their share of the pack, not of the bonus', async () => {
    const f = await db.user('fb_friend');
    await db.pg.query(`update auth.users set created_at = created_at - interval '1 hour' where id = $1`, [f]);
    const a = await db.user('fb_c', 0, (await getFriends(db, f)).code);
    const one = await order(a, 50);
    await paid(one);
    expect([await balance(a), await balance(f)]).toEqual([1800, 600]);
    await refund(one);
    expect([await balance(a), await balance(f)]).toEqual([0, 0]);
    // No promise on the payment, no bonus.
    const b = await db.user('fb_d');
    await paid(await order(b, 0));
    expect(await balance(b)).toBe(1200);
  });

  it('the banner shows the sale only while it runs', async () => {
    await db.pg.query(`insert into public.game_settings (key, value) values ('sale', $1)`, [JSON.stringify(SALE)]);
    expect((await getNotices(db, Date.parse('2027-01-01T00:00:00Z'))).sale).toEqual({ title: 'New Year sale', endsAt: SALE.endsAt, top: 30 });
    expect((await getNotices(db, Date.parse('2027-01-04T00:00:00Z'))).sale).toBeNull();
  });
});
