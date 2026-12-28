import { beforeAll, describe, expect, it } from 'vitest';
import { cleanRef, inviteLink } from '@/lib/referral';
import * as h from '@/lib/server/meta/handlers';
import { DEFAULT_ECONOMY } from '@/meta/economy';
import { metaDb, type MetaDb } from './metaDb';

let db: MetaDb;
beforeAll(async () => { db = await metaDb(); });
const balance = async (id: string) => (await db.one<{ balance: number }>('select balance from public.profiles where user_id = $1', [id])).balance;
const code = async (id: string) => (await h.getFriends(db, id)).code;
/** Same way as every provider: a pending payment, then credit_payment. */
async function buy(user: string, points = 550, cents = 499) {
  const { id } = await db.one<{ id: string }>(`insert into public.payments (user_id, provider, pack_id, points, amount_cents) values ($1, 'stripe', 'pack_550', $2, $3) returning id`, [user, points, cents]);
  await db.rpc('credit_payment', { p_payment_id: id, p_provider_status: 'paid' });
  return id;
}
const settings = (v: object) => db.pg.query(`insert into public.game_settings (key, value) values ('economy', $1) on conflict (key) do update set value = excluded.value`, [JSON.stringify(v)]);
/** A moment later, so the friend is older than the new member. */
const pair = async (n: string) => { const a = await db.user(`${n}_old`); await db.pg.query(`update auth.users set created_at = created_at - interval '1 hour' where id = $1`, [a]); return { a, b: await db.user(`${n}_new`, 0, await code(a)) }; };

describe('inviting friends', () => {
  it('the first purchase pays the friend 50% in points; the buyer gets everything; later purchases pay nothing', async () => {
    expect(DEFAULT_ECONOMY.referralPct).toBe(50); // the database uses the same number before anything is saved
    const { a, b } = await pair('first');
    expect(await h.getFriends(db, a)).toMatchObject({ total: 1, percent: 50, cash: false, friends: [{ name: 'first_new', status: 'joined' }] });
    const pay = await buy(b);
    expect([await balance(a), await balance(b)]).toEqual([275, 550]);
    await db.rpc('credit_payment', { p_payment_id: pay, p_provider_status: 'again' }); // repeated webhook
    await buy(b, 2600, 1999);
    expect([await balance(a), await balance(b)]).toEqual([275, 3150]);
    expect(await h.getFriends(db, a)).toMatchObject({ points: 275, friends: [{ status: 'paid', points: 275 }] });
    expect((await h.getInbox(db, a)).messages[0].subject).toMatch(/275 points/);
  });

  it('a refund takes the reward back once, and buying again brings nothing', async () => {
    const { a, b } = await pair('refund');
    const pay = await buy(b);
    await db.rpc('refund_payment', { p_payment_id: pay, p_provider_status: 'refunded' });
    await db.rpc('refund_payment', { p_payment_id: pay, p_provider_status: 'refunded' });
    await buy(b);
    expect(await balance(a)).toBe(0);
    expect((await h.getFriends(db, a)).friends[0].status).toBe('cancelled');
    expect((await db.one<{ n: number }>('select count(*)::int n from public.wallet_audit where not consistent')).n).toBe(0);
  });

  it('codes are for new members only, once, and not for yourself; a wrong code never stops a sign-up', async () => {
    const { a, b } = await pair('rules');
    const c = await db.user('rules_wrong', 0, 'ZZZZZZZZ');
    const claim = async (u: string, x: string) => h.postFriends(db, u, { action: 'claim', code: x });
    await expect(claim(c, 'ZZZZZZZZ')).rejects.toThrow('no such invite code');
    await expect(claim(a, await code(a))).rejects.toThrow('cannot invite yourself');
    await expect(claim(a, await code(b))).rejects.toThrow('new members'); // older than the friend
    expect(await claim(b, await code(c))).toEqual({ linked: false }); // already invited
    expect(await claim(c, (await code(a)).toLowerCase())).toEqual({ linked: true }); // typed in later
    const old = await db.user('rules_late');
    await db.pg.query(`update auth.users set created_at = now() - interval '8 days' where id = $1`, [old]);
    await expect(claim(old, await code(a))).rejects.toThrow('new members');
    const buyer = await db.user('rules_buyer');
    await buy(buyer);
    await expect(claim(buyer, await code(a))).rejects.toThrow('new members');
  });

  it('in money: owed first, sent by the admin only after the waiting time, cancelled by a refund', async () => {
    await settings({ referralCash: 1 });
    const { a, b } = await pair('cash');
    await buy(b);
    expect(await balance(a)).toBe(0);
    expect(await h.getFriends(db, a)).toMatchObject({ cash: true, cents_owed: 249, friends: [{ status: 'owed', cents: 249 }] });
    await expect(h.postFriends(db, a, { action: 'payout', email: 'nonsense' })).rejects.toThrow('valid email');
    await h.postFriends(db, a, { action: 'payout', email: 'me@example.com' });
    const sent = () => db.call('admin_referral', { p_member: b, p_action: 'sent', p_note: 'PP-1' });
    await expect(sent()).rejects.toThrow('too_early');
    await db.pg.query(`update public.referrals set due_at = now() where user_id = $1`, [b]);
    await sent();
    await expect(sent()).rejects.toThrow('changed');
    expect(await db.call('admin_referrals', { p_status: 'sent', p_from: 0, p_limit: 25 })).toMatchObject({ total: 1, sums: { sent: 249, owed: 0 }, rows: [{ payout: 'me@example.com', spent: 499, percent: 50 }] });
    const next = await pair('cash2');
    const pay = await buy(next.b);
    await db.rpc('refund_payment', { p_payment_id: pay, p_provider_status: 'refunded' });
    expect(await h.getFriends(db, next.a)).toMatchObject({ cents_owed: 0, friends: [{ status: 'cancelled' }] });
  });

  it('0% and suspended friends pay nothing; the buyer always gets their points', async () => {
    await settings({ referralPct: 0 });
    const off = await pair('off');
    await buy(off.b);
    expect([await balance(off.a), await balance(off.b)]).toEqual([0, 550]);
    await settings({ referralPct: 20 });
    const bad = await pair('banned');
    await db.pg.query('update public.profiles set banned_at = now() where user_id = $1', [bad.a]);
    await buy(bad.b);
    expect([await balance(bad.a), await balance(bad.b)]).toEqual([0, 550]);
    // Even if the reward itself breaks.
    const broken = await pair('broken');
    await settings({ referralPct: 'x' });
    await buy(broken.b);
    expect(await balance(broken.b)).toBe(550);
    await settings({});
  });

  it('links and codes', () => {
    expect(inviteLink('https://inkdom.app/', 'ABCDEFGH')).toBe('https://inkdom.app/?ref=ABCDEFGH');
    expect([cleanRef(' abcdefgh '), cleanRef('ABC'), cleanRef('ABCDEFG1'), cleanRef(null)]).toEqual(['ABCDEFGH', null, null, null]);
  });
});
