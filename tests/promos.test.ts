import fs from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { cleanRef } from '@/lib/referral';
import { PROMO_START, promoProblem, promoTerms } from '@/lib/promo';
import { parsePromo } from '@/lib/server/admin/metaActions';
import * as h from '@/lib/server/meta/handlers';
import { metaDb, type MetaDb } from './metaDb';

interface Row { id: string; code: string; visits: number; joined: number; gifts: number; buyers: number; revenue: number; commission: number }
let db: MetaDb;
beforeAll(async () => { db = await metaDb(); });
const save = (b: Record<string, unknown>) => db.call<string>('admin_promo_save', parsePromo(b));
const make = async (code: string, more: object = {}) => { await save({ ...PROMO_START, promoter: 'Charlie', code, ...more }); return (await stats(code)).id; };
const stats = async (code: string, days: number | null = null) => (await db.call<Row[]>('admin_promos', { p_days: days })).find((r) => r.code === code)!;
const balance = async (id: string) => (await db.one<{ balance: number }>('select balance from public.profiles where user_id = $1', [id])).balance;
async function buy(user: string, cents = 999, points = 1200) {
  const { id } = await db.one<{ id: string }>(`insert into public.payments (user_id, provider, pack_id, points, amount_cents) values ($1, 'stripe', 'pack_1200', $2, $3) returning id`, [user, points, cents]);
  await db.rpc('credit_payment', { p_payment_id: id, p_provider_status: 'paid' });
  return id;
}
const refund = (id: string) => db.rpc('refund_payment', { p_payment_id: id, p_provider_status: 'refunded' });

describe('promo codes', () => {
  it('counts visitors, new players and the commission of the first purchase only', async () => {
    await make('CHARLIE');
    expect(await db.call('promo_look', { p_code: 'charlie', p_visit: true })).toEqual({ kind: 'promo', gift: 0 });
    await db.call('promo_look', { p_code: 'CHARLIE', p_visit: true });
    await db.call('promo_look', { p_code: 'CHARLIE', p_visit: false });
    const a = await db.user('p_first', 0, 'charlie');
    await db.user('p_free', 0, 'CHARLIE');
    const pay = await buy(a);
    await db.rpc('credit_payment', { p_payment_id: pay, p_provider_status: 'again' }); // repeated webhook
    await buy(a, 1999, 2600);
    expect(await balance(a)).toBe(3800); // the player gets everything
    expect(await stats('CHARLIE')).toMatchObject({ visits: 2, joined: 2, buyers: 1, revenue: 2998, commission: 499 });
    expect(await h.getFriends(db, a)).toMatchObject({ promo: 'CHARLIE', invited_by: null });
    expect((await db.one<{ n: number }>('select count(*)::int n from public.referrals where user_id = $1', [a])).n).toBe(0);
  });

  it('can pay for every purchase in the first months', async () => {
    await make('EVERY', { months: 2, percent: 30 });
    const a = await db.user('p_every', 0, 'EVERY');
    await buy(a); await buy(a);
    expect((await stats('EVERY')).commission).toBe(598);
    await db.pg.query(`update public.promo_members set created_at = now() - interval '3 months' where user_id = $1`, [a]);
    await buy(a);
    expect((await stats('EVERY')).commission).toBe(598);
  });

  it('periods: older results only count in the longer ones', async () => {
    await make('PERIOD');
    await db.call('promo_look', { p_code: 'PERIOD', p_visit: true });
    await buy(await db.user('p_period', 0, 'PERIOD'));
    for (const q of [`update public.promo_visits v set day = day - 10 from public.promo_codes c where c.id = v.code_id and c.code = 'PERIOD'`, `update public.promo_members m set created_at = m.created_at - interval '10 days' from public.promo_codes c where c.id = m.code_id and c.code = 'PERIOD'`,
      `update public.promo_commissions m set created_at = m.created_at - interval '10 days' from public.promo_codes c where c.id = m.code_id and c.code = 'PERIOD'`, `update public.payments y set paid_at = paid_at - interval '10 days' from public.profiles p where p.user_id = y.user_id and p.username = 'p_period'`]) await db.pg.query(q);
    expect(await stats('PERIOD', 7)).toMatchObject({ visits: 0, joined: 0, buyers: 0, revenue: 0, commission: 0 });
    expect(await stats('PERIOD', 30)).toMatchObject({ visits: 1, joined: 1, buyers: 1, revenue: 999, commission: 499 });
  });

  it('a refund takes the commission off, and buying again is not a first purchase', async () => {
    const id = await make('REFUND');
    const a = await db.user('p_refund', 0, 'REFUND');
    const pay = await buy(a);
    await refund(pay); await refund(pay);
    await buy(a);
    expect(await stats('REFUND')).toMatchObject({ commission: 0, buyers: 1, revenue: 999 });
    expect(await db.call('admin_promo', { p_id: id })).toMatchObject({ purchases: [{ name: 'p_refund', cents: 499, refunded: true }], players: [{ name: 'p_refund', spent: 999 }] });
  });

  it('free points arrive once, only after the email is confirmed', async () => {
    await make('GIFT', { gift: 300, percent: 0 });
    const now = await db.user('p_gift_now', 0, 'GIFT');
    expect(await balance(now)).toBe(300);
    const { id } = await db.one<{ id: string }>(`insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ('later@example.com', null, '{"username": "p_gift_later", "ref": "GIFT"}') returning id`);
    expect(await balance(id)).toBe(0);
    await db.pg.query('update auth.users set email_confirmed_at = now() where id = $1', [id]);
    await db.pg.query('update auth.users set email_confirmed_at = null where id = $1', [id]);
    await db.pg.query('update auth.users set email_confirmed_at = now() where id = $1', [id]);
    expect(await balance(id)).toBe(300);
    await buy(id);
    expect(await stats('GIFT')).toMatchObject({ gifts: 600, buyers: 1, commission: 0 }); // 0% = a code without a promoter's share
    expect((await db.one<{ n: number }>('select count(*)::int n from public.wallet_audit where not consistent')).n).toBe(0);
  });

  it('who can use a code: new players, one code, not when it is off', async () => {
    const id = await make('RULES');
    const claim = (u: string, code: string) => h.postFriends(db, u, { action: 'claim', code });
    const a = await db.user('p_rules_a');
    expect(await claim(a, 'rules')).toEqual({ linked: true });
    expect(await claim(a, 'CHARLIE')).toEqual({ linked: false });
    const friend = (await h.getFriends(db, a)).code;
    expect(await claim(a, friend)).toEqual({ linked: false });
    expect(await db.call('promo_look', { p_code: friend, p_visit: true })).toEqual({ kind: 'friend', gift: 0 });
    expect(await db.call('promo_look', { p_code: 'NOBODY', p_visit: true })).toEqual({ kind: null, gift: 0 });
    const old = await db.user('p_rules_old');
    await db.pg.query(`update auth.users set created_at = now() - interval '8 days' where id = $1`, [old]);
    await expect(claim(old, 'RULES')).rejects.toThrow('new members');
    await save({ ...PROMO_START, id, code: 'RULES', promoter: 'Charlie', active: false });
    await expect(claim(await db.user('p_rules_off'), 'RULES')).rejects.toThrow('no such invite code');
    await buy(a);
    expect((await stats('RULES')).commission).toBe(499); // joined before it was switched off
  });

  it('codes are unique, also against friends’ codes, and survive a deleted player', async () => {
    await make('UNIQUE');
    await expect(make('UNIQUE')).rejects.toThrow('code_taken');
    const a = await db.user('p_unique', 0, 'UNIQUE');
    await expect(make((await h.getFriends(db, a)).code)).rejects.toThrow('code_taken');
    await buy(a);
    await db.pg.query('delete from auth.users where id = $1', [a]);
    expect((await stats('UNIQUE')).commission).toBe(499);
  });

  it('the migration can run again without losing anything', async () => {
    const before = await db.call<Row[]>('admin_promos', { p_days: null });
    await db.pg.exec(fs.readFileSync('supabase/migrations/20270103000000_promo_codes.sql', 'utf8'));
    expect(await db.call<Row[]>('admin_promos', { p_days: null })).toEqual(before);
  });

  it('only the server can read or change anything', async () => {
    await db.pg.exec('set role authenticated');
    try {
      for (const t of ['promo_codes', 'promo_members', 'promo_commissions', 'promo_visits']) await expect(db.pg.query(`select * from public.${t}`)).rejects.toThrow('permission denied');
      for (const f of [`admin_promos(null)`, `promo_look('X', true)`, `promo_gift(gen_random_uuid())`, `admin_promo(gen_random_uuid())`]) await expect(db.pg.query(`select public.${f}`)).rejects.toThrow('permission denied');
    } finally { await db.pg.exec('reset role'); }
  });

  it('checks what the admin types', () => {
    const t = { ...PROMO_START, code: 'CHARLIE', promoter: 'Charlie' };
    expect(promoProblem(t)).toBeNull();
    for (const bad of [{ code: 'AB' }, { code: 'A-B-C' }, { promoter: '' }, { percent: 101 }, { percent: 12.5 }, { percent: NaN }, { months: -1 }, { gift: 5001 }]) expect(promoProblem({ ...t, ...bad }), JSON.stringify(bad)).not.toBeNull();
    expect(() => parsePromo({ ...t, percent: '50' })).toThrow('Commission');
    expect(() => parsePromo({ ...t, id: 'x' })).toThrow('valid id');
    expect([promoTerms(50, 0), promoTerms(30, 12), promoTerms(0, 0)]).toEqual(['50% of each player’s first purchase', '30% of every purchase in the first 12 months after joining', 'no commission']);
    expect([cleanRef(' charlie '), cleanRef('AB'), cleanRef('A B C')]).toEqual(['CHARLIE', null, null]);
  });
});
