import { beforeAll, describe, expect, it } from 'vitest';
import { countryName, visitCountry, visitIsNews } from '@/lib/country';
import { metaDb, type MetaDb } from './metaDb';

const from = (c?: string) => visitCountry(new Headers(c === undefined ? {} : { 'x-vercel-ip-country': c }));

describe('country of a visit', () => {
  it('reads what the host reports and ignores anything that is not a country', () => {
    expect([from('DE'), from('us'), from(), from(''), from('XX'), from('T1'), from('Germany')]).toEqual(['DE', 'US', null, null, null, null, null]);
    expect([countryName('KR'), countryName(null)]).toEqual(['South Korea', 'Not known yet']);
  });
  it('is saved once, the visit at most twice a day, and nothing before the database is ready', () => {
    const now = Date.parse('2026-12-28T12:00:00Z');
    const p = (country: string | null, hoursAgo: number | null) => ({ country, seen_at: hoursAgo === null ? null : new Date(now - hoursAgo * 3_600_000).toISOString() });
    expect(visitIsNews({ balance: 0 }, 'DE', now)).toBe(false);
    expect(visitIsNews(null, 'DE', now)).toBe(false);
    expect(visitIsNews(p(null, 1), 'DE', now)).toBe(true);
    expect(visitIsNews(p(null, 1), null, now)).toBe(false);
    expect(visitIsNews(p('DE', 1), 'US', now)).toBe(false);
    expect(visitIsNews(p('DE', 13), 'US', now)).toBe(true);
  });
});

describe('countries in the database', () => {
  let db: MetaDb;
  beforeAll(async () => { db = await metaDb(); });

  it('keeps the first country, counts players, buyers and money per country', async () => {
    const [ann, bob, cat] = [await db.user('ann'), await db.user('bob'), await db.user('cat')];
    await db.user('old'); await db.user('older'); await db.user('oldest');
    for (const [u, c] of [[ann, 'DE'], [ann, 'US'], [bob, 'DE'], [cat, 'KR'], [cat, 'nonsense']]) await db.call('note_visit', { p_user: u, p_country: c });
    const pay = (u: string, cents: number, status: string) => db.pg.query(`insert into public.payments (user_id, provider, pack_id, points, amount_cents, status) values ($1, 'stripe', 'pack_550', 550, $2, $3)`, [u, cents, status]);
    await pay(cat, 499, 'paid'); await pay(cat, 999, 'paid'); await pay(ann, 499, 'pending');
    const rows = await db.call<Record<string, unknown>[]>('admin_countries');
    expect(rows).toEqual([
      { country: 'DE', players: 2, new_30d: 2, active_30d: 2, buyers: 0, revenue_cents: 0 },
      { country: 'KR', players: 1, new_30d: 1, active_30d: 1, buyers: 1, revenue_cents: 1498 },
      { country: null, players: 3, new_30d: 3, active_30d: 0, buyers: 0, revenue_cents: 0 },
    ]);
  });
  it('is closed to players', async () => {
    const r = await db.one<{ a: boolean; b: boolean }>(`select has_function_privilege('authenticated', 'public.admin_countries()', 'execute') as a, has_function_privilege('authenticated', 'public.note_visit(uuid, text)', 'execute') as b`);
    expect(r).toEqual({ a: false, b: false });
  });
});
