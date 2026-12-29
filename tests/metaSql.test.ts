import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_ECONOMY as E, incomeRates } from '@/meta/economy';
import { metaDb, type MetaDb } from './metaDb';

let db: MetaDb;
beforeAll(async () => { db = await metaDb(); });

const RATES = incomeRates(E);
const LOOK = { p_emblem: '✒', p_color: '#e4572e', p_secondary: '#2e86de', p_motto: '' };
let n = 0;
/** A fresh team with a founder who can pay. */
async function team(tag: string) {
  const founder = await db.user(`${tag.toLowerCase()}boss${++n}`, 1000);
  const id = await db.call<string>('team_create', { p_user: founder, p_name: `Team ${tag}`, p_tag: tag, ...LOOK, p_cost: 500 });
  // Old enough that the protection for newcomers is over.
  await db.pg.query(`update public.factions set created_at = now() - interval '30 days' where id = $1`, [id]);
  return { id, founder };
}
async function join(faction: string, founder: string, name: string, role?: string) {
  const id = await db.user(name);
  await db.call('team_invite', { p_user: founder, p_name: name, p_max: 10 });
  await db.call('team_answer', { p_user: id, p_faction: faction, p_accept: true, p_max: 10 });
  if (role) await db.call('team_set_role', { p_user: founder, p_target: id, p_role: role });
  return id;
}
const balance = async (id: string) => (await db.one<{ balance: number }>('select balance from public.profiles where user_id = $1', [id])).balance;
const treasury = async (id: string) => (await db.one<{ treasury: number }>('select treasury from public.factions where id = $1', [id])).treasury;
const declare = (user: string, building: string, extra: Record<string, unknown> = {}) => db.call<string>('siege_declare', {
  p_user: user, p_building: building, p_name: `House ${building}`, p_world: 'prime', p_city: building.replace(/-\d+$/, ''), p_open: true, p_open_minutes: 15, p_muster_seconds: 120, p_newcomer_days: 3, ...extra });
const finish = (siege: string, winner: string) => db.call<boolean>('siege_finish', { p_siege: siege, p_winner: winner, p_seconds: 200, p_attacker_boss: 'A', p_defender_boss: 'D', p_capture: 50, p_defend: 25, p_shield_hours: 24 });
async function capture(user: string, building: string) {
  const s = await declare(user, building);
  await db.call('siege_start', { p_siege: s, p_minutes: 20 });
  expect(await finish(s, 'attacker')).toBe(true);
}
const match = (players: { user: string; team: string; xp?: number; kos?: number }[], winner: string | null, o: { mode?: string; reason?: string } = {}) => db.pg.query(
  `insert into public.online_matches (winner, reason, duration_seconds, build_version, mode, details) values ($1, $2, 120, 'test', $3, $4)`,
  [winner, o.reason ?? 'SCORE', o.mode ?? 'duel', JSON.stringify({ players: players.map((p) => ({ xp: 100, kos: 2, deaths: 1, ...p })) })]);

describe('access', () => {
  it('visitors and signed-in players can neither read the tables nor run the functions', async () => {
    for (const role of ['anon', 'authenticated']) {
      const open = await db.one<{ n: number }>(`select count(*)::int as n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
        where s.nspname = 'public' and p.proname <> 'username_available' and p.prosecdef and has_function_privilege('${role}', p.oid, 'execute')`);
      expect(open.n, role).toBe(0);
      const tables = await db.pg.query<{ t: string }>(`select c.relname as t from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind = 'r'
        and not c.relrowsecurity`);
      expect(tables.rows).toEqual([]);
    }
  });
});

describe('statistics', () => {
  it('count wins, losses and draws; the rating moves by the same amount both ways', async () => {
    const [a, b] = [await db.user('stat_a'), await db.user('stat_b')];
    await match([{ user: a, team: 'ATTACKER' }, { user: b, team: 'DEFENDER' }], 'ATTACKER', { mode: 'siege', reason: 'CAPTURE' });
    await match([{ user: a, team: 'ATTACKER' }, { user: b, team: 'DEFENDER' }], 'DEFENDER', { mode: 'siege', reason: 'TIMEOUT' });
    await match([{ user: a, team: 'ATTACKER' }, { user: b, team: 'DEFENDER' }], null);
    const me = await db.call<{ stats: Record<string, number>; season: { rank: number; rating: number }; matches: unknown[] }>('meta_me', { p_user: a });
    expect(me.stats).toMatchObject({ matches: 3, wins: 1, losses: 1, draws: 1, captures: 1, defences: 0, xp: 300, kos: 6, best_streak: 1, streak: 0 });
    expect(me.matches).toHaveLength(3);
    const other = await db.call<{ stats: Record<string, number> }>('meta_me', { p_user: b });
    expect(other.stats.defences).toBe(1);
    expect(me.stats.rating + other.stats.rating).toBe(2000);
    expect(me.season.rating).toBe(me.stats.rating);
  });

  it('custom rooms, guests and matches against the computer do not move the rating', async () => {
    const [a, b] = [await db.user('stat_c'), await db.user('stat_d')];
    await match([{ user: a, team: 'ATTACKER' }, { user: b, team: 'DEFENDER' }], 'ATTACKER', { mode: 'custom' });
    await match([{ user: a, team: 'ATTACKER' }, { user: null as unknown as string, team: 'DEFENDER' }], 'ATTACKER');
    const { stats } = await db.call<{ stats: Record<string, number> }>('meta_me', { p_user: a });
    expect(stats).toMatchObject({ rating: 1000, matches: 2, wins: 2, best_streak: 2 });
  });

  it('events add XP; their reward is paid once and only to people who played', async () => {
    const [a, b] = [await db.user('event_a'), await db.user('event_b')];
    const { id } = await db.one<{ id: string }>(`insert into public.game_events (kind, title, starts_at, ends_at, xp_bonus, reward_points) values ('storm', 'Ink storm', now() - interval '1 hour', now() + interval '1 hour', 50, 40) returning id`);
    await match([{ user: a, team: 'ATTACKER' }], 'ATTACKER');
    expect((await db.call<{ stats: { xp: number } }>('meta_me', { p_user: a })).stats.xp).toBe(150);
    expect(await db.call('claim_event', { p_user: a, p_event: id })).toMatchObject({ points: 40, balance: 40 });
    await expect(db.call('claim_event', { p_user: a, p_event: id })).rejects.toThrow('already_claimed');
    await expect(db.call('claim_event', { p_user: b, p_event: id })).rejects.toThrow('not_played');
    await db.pg.query('delete from public.game_events');
  });

  it('matches from before the migration are counted when it is applied', async () => {
    const old = await metaDb('20261228');
    const [a, b] = [await old.user('old_a'), await old.user('old_b')];
    await old.pg.query(`insert into public.online_matches (attacker_user, defender_user, winner, reason, duration_seconds, build_version) values ($1, $2, 'ATTACKER', 'CAPTURE', 100, 'x')`, [a, b]);
    const fs = await import('node:fs');
    const sql = fs.readFileSync('supabase/migrations/20261228000000_meta_game.sql', 'utf8');
    await old.pg.exec(sql);
    await old.pg.exec(sql); // running it twice does no harm
    const { stats } = await old.call<{ stats: Record<string, number> }>('meta_me', { p_user: a });
    expect(stats).toMatchObject({ matches: 1, wins: 1, captures: 1, rating: 1016 });
  });
});

describe('daily reward', () => {
  it('is paid once a day, grows with the streak, and starts again after a missed day', async () => {
    const a = await db.user('daily');
    const claim = () => db.call<{ points: number; streak: number }>('claim_daily', { p_user: a, p_rewards: [10, 20, 30] });
    expect(await claim()).toMatchObject({ points: 10, streak: 1 });
    await expect(claim()).rejects.toThrow('already_claimed');
    const back = (days: number) => db.pg.query('update public.daily_claims set day = day - $2::int where user_id = $1', [a, days]);
    await back(1);
    expect(await claim()).toMatchObject({ points: 20, streak: 2 });
    await back(2);
    expect(await claim()).toMatchObject({ points: 10, streak: 1 });
    expect(await balance(a)).toBe(40);
  });
});

describe('inbox', () => {
  it('direct messages can be answered; blocked players do not get through', async () => {
    const [a, b] = [await db.user('mail_a'), await db.user('mail_b')];
    await db.call('send_direct', { p_user: a, p_to: 'Mail_B', p_reply: null, p_subject: 'Hi', p_body: 'Rematch?' });
    type Inbox = { unread: number; messages: { id: number; subject: string; can_reply: boolean; from_name: string }[]; blocked: { name: string }[] };
    let box = await db.call<Inbox>('meta_inbox', { p_user: b });
    expect(box).toMatchObject({ unread: 1, messages: [{ subject: 'Hi', can_reply: true, from_name: 'mail_a' }] });
    await db.call('send_direct', { p_user: b, p_to: null, p_reply: box.messages[0].id, p_subject: 'Re: Hi', p_body: 'Yes' });
    expect(await db.call('inbox_unread', { p_user: a })).toBe(1);
    await db.call('set_block', { p_user: b, p_name: null, p_message: box.messages[0].id, p_on: true });
    await db.call('send_direct', { p_user: a, p_to: 'mail_b', p_reply: null, p_subject: 'Again', p_body: '' });
    await db.call('inbox_update', { p_user: b, p_action: 'read' });
    box = await db.call<Inbox>('meta_inbox', { p_user: b });
    expect(box).toMatchObject({ unread: 0, blocked: [{ name: 'mail_a' }] });
    expect(box.messages).toHaveLength(1);
    // Nobody can answer somebody else's message.
    await expect(db.call('send_direct', { p_user: a, p_to: null, p_reply: box.messages[0].id, p_subject: 'x', p_body: '' })).rejects.toThrow('player_not_found');
  });

  it('reports are filed with the account behind the name and listed for the admin', async () => {
    const [a, b] = [await db.user('rep_a'), await db.user('rep_b')];
    await db.call('file_report', { p_user: a, p_name: 'rep_b', p_reason: 'Other', p_details: 'x' });
    await db.call('file_report', { p_user: a, p_name: 'Nobody Known', p_reason: 'Other', p_details: '' });
    await expect(db.call('file_report', { p_user: a, p_name: 'rep_a', p_reason: 'Other', p_details: '' })).rejects.toThrow('not_yourself');
    const list = await db.call<{ total: number; open: number; reports: { target_user: string | null; reporter_name: string }[] }>('admin_reports', { p_status: 'open', p_from: 0, p_limit: 25 });
    expect(list).toMatchObject({ total: 2, open: 2 });
    expect(list.reports.map((r) => r.target_user)).toEqual([null, b]);
    expect(list.reports[0].reporter_name).toBe('rep_a');
  });
});

describe('teams', () => {
  it('cost points; a failed creation costs nothing', async () => {
    const poor = await db.user('poor', 100);
    await expect(db.call('team_create', { p_user: poor, p_name: 'Poor', p_tag: 'POR', ...LOOK, p_cost: 500 })).rejects.toThrow('insufficient_points');
    const { founder } = await team('AAA');
    expect(await balance(founder)).toBe(500);
    const rich = await db.user('rich', 1000);
    await expect(db.call('team_create', { p_user: rich, p_name: 'team aaa', p_tag: 'XYZ', ...LOOK, p_cost: 500 })).rejects.toThrow('name_taken');
    expect(await balance(rich)).toBe(1000);
  });

  it('ranks decide who may do what', async () => {
    const { id, founder } = await team('BBB');
    const officer = await join(id, founder, 'b_officer', 'officer');
    const recruit = await join(id, founder, 'b_recruit');
    await db.user('b_outside');
    await expect(db.call('team_invite', { p_user: recruit, p_name: 'b_outside', p_max: 10 })).rejects.toThrow('no_permission');
    await db.call('team_invite', { p_user: officer, p_name: 'b_outside', p_max: 10 });
    await expect(db.call('team_set_role', { p_user: officer, p_target: recruit, p_role: 'member' })).rejects.toThrow('no_permission');
    await db.call('team_set_role', { p_user: founder, p_target: officer, p_role: 'co-leader' });
    // A co-leader cannot make co-leaders, touch the founder, or take over.
    await expect(db.call('team_set_role', { p_user: officer, p_target: recruit, p_role: 'co-leader' })).rejects.toThrow('no_permission');
    await expect(db.call('team_remove', { p_user: officer, p_target: founder })).rejects.toThrow('no_permission');
    await expect(db.call('team_set_role', { p_user: officer, p_target: recruit, p_role: 'founder' })).rejects.toThrow('no_permission');
    await expect(db.call('team_leave', { p_user: founder })).rejects.toThrow('founder_must_hand_over');
    await db.call('team_set_role', { p_user: founder, p_target: officer, p_role: 'founder' });
    await db.call('team_remove', { p_user: officer, p_target: founder });
    const t = await db.call<{ team: { roster: { name: string; role: string }[]; invited: unknown[] } }>('meta_team', { p_user: officer, p_rates: RATES });
    expect(t.team.roster.map((m) => [m.name, m.role])).toEqual([['b_officer', 'founder'], ['b_recruit', 'recruit']]);
    expect(t.team.invited).toHaveLength(1);
  });

  it('never grow past ten', async () => {
    const { id, founder } = await team('FUL');
    for (let i = 0; i < 9; i++) await join(id, founder, `ful_${i}`);
    await db.user('ful_late');
    await expect(db.call('team_invite', { p_user: founder, p_name: 'ful_late', p_max: 10 })).rejects.toThrow('team_full');
  });

  it('treasury: gifts move points, never more than the member has', async () => {
    const { id, founder } = await team('TRE');
    expect(await db.call('team_deposit', { p_user: founder, p_points: 200 })).toEqual({ balance: 300, treasury: 200 });
    await expect(db.call('team_deposit', { p_user: founder, p_points: 301 })).rejects.toThrow('insufficient_points');
    expect(await treasury(id)).toBe(200);
    const audit = await db.one<{ bad: number }>('select count(*)::int as bad from public.wallet_audit where not consistent');
    expect(audit.bad).toBe(0);
  });

  it('alliances need both sides; breaking one starts a cooldown', async () => {
    const [x, y] = [await team('DXX'), await team('DYY')];
    const act = (who: { founder: string }, other: { id: string }, action: string) => db.call('team_diplomacy', { p_user: who.founder, p_other: other.id, p_action: action, p_ceasefire_days: 7, p_cooldown_hours: 72 });
    const now = () => db.call('meta_relation', { p_x: x.id, p_y: y.id });
    await act(x, y, 'offer-alliance');
    await expect(act(x, y, 'accept')).rejects.toThrow('no_offer');
    expect(await now()).toBeNull();
    await act(y, x, 'accept');
    expect(await now()).toBe('alliance');
    await expect(act(x, y, 'war')).rejects.toThrow('end_agreement_first');
    await act(x, y, 'peace');
    expect(await now()).toBe('cooldown');
    await expect(act(y, x, 'offer-alliance')).rejects.toThrow('cooldown');
    await db.pg.query(`update public.faction_relations set expires_at = now() - interval '1 minute' where $1 in (a, b)`, [x.id]);
    await act(y, x, 'war');
    expect(await now()).toBe('war');
  });
});

describe('sieges', () => {
  it('only the game server result changes the owner, exactly once', async () => {
    const [a, d] = [await team('SAA'), await team('SDD')];
    await capture(d.founder, 'quillport-1');
    await db.pg.query(`update public.buildings set shield_until = null, defence = 5, repair = 100, garrison = 3 where id = 'quillport-1'`);
    const s = await declare(a.founder, 'quillport-1');
    await expect(declare(a.founder, 'quillport-2')).rejects.toThrow('siege_running'); // one attack at a time
    expect(await finish(s, 'attacker')).toBe(false); // not started
    expect(await db.call('siege_start', { p_siege: s, p_minutes: 20 })).toBe(true);
    expect(await db.call('siege_start', { p_siege: s, p_minutes: 20 })).toBe(false);
    expect(await finish(s, 'attacker')).toBe(true);
    expect(await finish(s, 'defender')).toBe(false);
    const b = await db.one(`select owner, defence, repair, garrison, shield_until > now() as shielded from public.buildings where id = 'quillport-1'`);
    expect(b).toEqual({ owner: a.id, defence: 2, repair: 70, garrison: 1, shielded: true });
    expect(await treasury(a.id)).toBe(50);
    await expect(declare(d.founder, 'quillport-1')).rejects.toThrow('shielded');
    const history = await db.call<unknown[]>('meta_history', { p_user: a.founder, p_world: 'prime', p_building: 'quillport-1' });
    expect(history).toHaveLength(2);
  });

  it('respect attack times, agreements, truces, newcomers and the pause after a failed attack', async () => {
    const [a, d] = [await team('RAA'), await team('RDD')];
    await capture(d.founder, 'inkwell-1');
    await db.pg.query(`update public.buildings set shield_until = null where id = 'inkwell-1'`);
    await expect(declare(a.founder, 'inkwell-1', { p_open: false })).rejects.toThrow('window_closed');
    await db.pg.query(`update public.factions set created_at = now() where id = $1`, [d.id]);
    await expect(declare(a.founder, 'inkwell-1')).rejects.toThrow('newcomers');
    await db.pg.query(`update public.factions set created_at = now() - interval '9 days' where id = $1`, [d.id]);
    await db.pg.query(`insert into public.game_events (kind, title, city_id, starts_at, ends_at, truce) values ('rogue-ai', 'Truce', 'inkwell', now() - interval '1 hour', now() + interval '1 hour', true)`);
    await expect(declare(a.founder, 'inkwell-1')).rejects.toThrow('truce');
    await db.pg.query('delete from public.game_events');
    const act = (who: string, other: string, action: string) => db.call('team_diplomacy', { p_user: who, p_other: other, p_action: action, p_ceasefire_days: 7, p_cooldown_hours: 0 });
    await act(a.founder, d.id, 'offer-ceasefire'); await act(d.founder, a.id, 'accept');
    await expect(declare(a.founder, 'inkwell-1')).rejects.toThrow('agreement');
    await act(a.founder, d.id, 'peace');
    const s = await declare(a.founder, 'inkwell-1');
    await db.call('siege_start', { p_siege: s, p_minutes: 20 });
    await finish(s, 'defender');
    expect(await treasury(d.id)).toBe(25);
    await expect(declare(a.founder, 'inkwell-1')).rejects.toThrow('too_soon');
    await expect(declare(d.founder, 'inkwell-1')).rejects.toThrow('own_building');
  });

  it('seats go to both teams and their allies, not to strangers; unplayed sieges run out', async () => {
    const [a, d, ally, other] = [await team('TAA'), await team('TDD'), await team('TLL'), await team('TOO')];
    await capture(d.founder, 'blotmoor-1');
    await db.pg.query(`update public.buildings set shield_until = null where id = 'blotmoor-1'`);
    for (const [who, o, action] of [[ally.founder, d.id, 'offer-alliance'], [d.founder, ally.id, 'accept']]) await db.call('team_diplomacy', { p_user: who, p_other: o, p_action: action, p_ceasefire_days: 7, p_cooldown_hours: 72 });
    const s = await declare(a.founder, 'blotmoor-1');
    const side = async (u: string) => (await db.call<{ side: string }>('siege_ticket', { p_siege: s, p_user: u })).side;
    expect([await side(a.founder), await side(d.founder), await side(ally.founder)]).toEqual(['ATTACKER', 'DEFENDER', 'DEFENDER']);
    await expect(side(other.founder)).rejects.toThrow('not_your_siege');
    await db.pg.query(`update public.sieges set expires_at = now() - interval '1 second' where id = $1`, [s]);
    await expect(side(a.founder)).rejects.toThrow('siege_over');
    await declare(a.founder, 'blotmoor-2'); // free for the next attack
  });

  it('income: paid once per day, governing and full control add up, private worlds pay nothing', async () => {
    const { id, founder } = await team('INC');
    const hold = (from: number, to: number) => db.pg.query(`insert into public.buildings (id, world_id, city_id, owner, captured_at, defence) select 'vellum-' || i, 'prime', 'vellum', $1, now() - interval '3 days', 2 from generate_series($2::int, $3::int) i`, [id, from, to]);
    const income = async () => (await db.call<{ team: { income: number; upkeep: number; cities: number } }>('meta_team', { p_user: founder, p_rates: RATES })).team;
    await hold(1, 5);
    expect(await income()).toMatchObject({ income: 100, upkeep: 10, cities: 0 });
    await hold(6, 15);
    expect(await income()).toMatchObject({ cities: 0 });
    await hold(16, 16);
    expect((await income()).cities).toBe(1);
    await hold(17, 30);
    expect(await income()).toMatchObject({ income: 630, upkeep: 60 });
    await db.pg.query('delete from public.territory_days');
    expect(await db.call<number>('settle_territory', { p_rates: RATES })).toBeGreaterThan(0);
    expect(await treasury(id)).toBe(570);
    expect(await db.call('settle_territory', { p_rates: RATES })).toBe(0);
    expect(await treasury(id)).toBe(570);
    // Two days missed: both are paid.
    await db.pg.query(`update public.territory_days set day = day - 2`);
    await db.call('settle_territory', { p_rates: RATES });
    expect(await treasury(id)).toBe(570 * 3);
  });

  it('work on buildings costs treasury and needs the price to be up to date', async () => {
    const { id, founder } = await team('WRK');
    await capture(founder, 'penumbra-1');
    const work = (action: string, cost: number, expect_: number | null) => db.call('building_work', { p_user: founder, p_building: 'penumbra-1', p_action: action, p_cost: cost, p_expect: expect_ });
    await expect(work('upgrade', 40, 1)).rejects.toThrow('treasury_empty');
    await db.call('team_deposit', { p_user: founder, p_points: 300 });
    expect(await work('upgrade', 40, 1)).toEqual({ treasury: 260 });
    await expect(work('upgrade', 40, 1)).rejects.toThrow('changed');
    await expect(work('shield', 0, null)).rejects.toThrow('shield_not_ready');
    const fund = (points: number) => db.call('wonder_fund', { p_user: founder, p_city: 'penumbra', p_type: 'shield-generator', p_points: points, p_goal: 100 });
    await expect(fund(50)).rejects.toThrow('not_governing');
    await db.pg.query(`insert into public.buildings (id, world_id, city_id, owner, captured_at) select 'penumbra-' || i, 'prime', 'penumbra', $1, now() from generate_series(2, 16) i`, [id]);
    expect(await fund(60)).toEqual({ treasury: 200, progress: 60, built: false });
    expect(await fund(60)).toEqual({ treasury: 160, progress: 100, built: true });
    expect(await work('shield', 0, null)).toEqual({ treasury: 160 });
    await expect(work('shield', 0, null)).rejects.toThrow('shield_not_ready');
  });

  it('private worlds are only open to members and end with their owner', async () => {
    const { founder } = await team('PRV');
    const guest = await db.user('prv_guest');
    const w = await db.call<{ id: string; code: string }>('world_create', { p_user: founder, p_name: 'Friends', p_cost: 300 });
    expect(w.id).toMatch(/^w[a-z0-9]{6}$/);
    const see = async (u: string) => db.call<{ found: boolean; worlds: unknown[] }>('meta_world', { p_user: u, p_world: w.id });
    expect((await see(guest)).found).toBe(false);
    expect(await db.call('world_join', { p_user: guest, p_code: w.code.toLowerCase() })).toBe(w.id);
    expect((await see(guest)).worlds).toHaveLength(1);
    const s = await declare(founder, `${w.id}~linewater-1`, { p_world: w.id, p_city: `${w.id}~linewater` });
    await db.call('siege_start', { p_siege: s, p_minutes: 20 });
    await finish(s, 'attacker');
    expect((await db.call<{ team: { income: number } }>('meta_team', { p_user: founder, p_rates: RATES })).team.income).toBe(0);
    await db.call('world_leave', { p_user: founder, p_world: w.id });
    expect((await see(guest)).worlds).toHaveLength(0);
  });

  it('closing a team frees its buildings', async () => {
    const { founder } = await team('END');
    await capture(founder, 'nibhaven-1');
    await db.call('team_leave', { p_user: founder });
    expect(await db.one(`select owner from public.buildings where id = 'nibhaven-1'`)).toEqual({ owner: null });
    await db.call('team_create', { p_user: await db.user('end_again', 500), p_name: 'Team END', p_tag: 'END', ...LOOK, p_cost: 500 });
  });
});

describe('seasons', () => {
  it('closing pays the best players once and hands out the map again', async () => {
    const before = await db.call<{ players: { id: string; rank: number }[] }>('meta_rankings', { p_season: 1 });
    const first = before.players[0].id;
    const had = await balance(first);
    const r = await db.call<{ players: number; buildings: number }>('close_season', { p_number: 1, p_reset_map: true });
    expect(r.players).toBeGreaterThan(1);
    expect(r.buildings).toBeGreaterThan(0);
    expect(await balance(first)).toBe(had + 500);
    await expect(db.call('close_season', { p_number: 1, p_reset_map: false })).rejects.toThrow('season_closed');
    expect((await db.one<{ n: number }>(`select count(*)::int as n from public.buildings where owner is not null and world_id = 'prime'`)).n).toBe(0);
    expect((await db.one<{ bad: number }>('select count(*)::int as bad from public.wallet_audit where not consistent')).bad).toBe(0);
  });
});

describe('admin', () => {
  it('teams, buildings and messages', async () => {
    const { id } = await team('ADM');
    await db.call('admin_team', { p_faction: id, p_action: 'rename', p_name: 'Renamed', p_tag: 'REN', p_delta: 0, p_note: '' });
    await db.call('admin_team', { p_faction: id, p_action: 'treasury', p_name: '', p_tag: '', p_delta: 75, p_note: 'Compensation' });
    await db.call('admin_building', { p_building: 'vellum-9', p_world: 'prime', p_city: 'vellum', p_owner: id, p_defence: 7, p_repair: 90, p_garrison: 2, p_shield_hours: 5 });
    const list = await db.call<{ total: number; teams: { name: string; treasury: number; buildings: number }[] }>('admin_teams', { p_q: 'renam', p_from: 0, p_limit: 25 });
    expect(list).toMatchObject({ total: 1, teams: [{ name: 'Renamed', treasury: 75, buildings: 1 }] });
    const all = await db.call<number>('admin_message', { p_user: null, p_subject: 'Hello', p_body: 'All' });
    expect(all).toBe((await db.one<{ n: number }>('select count(*)::int as n from public.profiles')).n);
  });

  it('the shared rate limit counts per key', async () => {
    const hit = () => db.call<boolean>('rate_hit', { p_key: 'k', p_limit: 2, p_seconds: 3600 });
    expect([await hit(), await hit(), await hit()]).toEqual([false, false, true]);
    expect(await db.call('rate_hit', { p_key: 'other', p_limit: 2, p_seconds: 3600 })).toBe(false);
  });
});
