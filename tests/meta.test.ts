import { beforeAll, describe, expect, it } from 'vitest';
import { allocationTotal, ATTRIBUTE_IDS, ATTRIBUTE_RULES, attributeBudget, attributeEffect, BASE_ATTRIBUTES, fitAllocation, isAllocation, NO_POINTS, traitsOf } from '@/game/config/attributes';
import { cleanCatalog, COSMETICS, priceOf } from '@/game/config/shop';
import { MAPS } from '@/game/level/maps';
import { parseBuildingChange, parseContent, parseEvent, parseSeason, parseTeamAction } from '@/lib/server/admin/metaActions';
import { call, RuleError } from '@/lib/server/meta/db';
import * as h from '@/lib/server/meta/handlers';
import { cleanEconomy, DEFAULT_ECONOMY, ECONOMY_FIELDS, ECONOMY_KEYS, economyProblem, workCost } from '@/meta/economy';
import { cleanMaintenance, cleanNotice, maintenanceRuns } from '@/meta/notices';
import { can, teamProblem } from '@/meta/team';
import { cityMap, MAP_H, MAP_W, neighbours } from '@/meta/cityMap';
import { BUILDING_ARCHETYPES, computeControl, defenceAi, findBuilding, windowAt, worldDef, worldOf } from '@/meta/world';
import { metaDb, type MetaDb } from './metaDb';

describe('world map', () => {
  it('is the same every time: one city with 30 uniquely named buildings', () => {
    const w = worldDef('prime')!;
    expect(w.cities).toHaveLength(1);
    expect(new Set(w.buildings.map((b) => b.id)).size).toBe(30);
    for (const c of w.cities) expect(new Set(w.buildings.filter((b) => b.cityId === c.id).map((b) => b.name)).size).toBe(30);
    expect(findBuilding('quillport-1')).toMatchObject({ archetype: 'command-center', map: 'castle' });
  });
  it('floors on the map are the floors of the battlefield', () => {
    for (const a of Object.values(BUILDING_ARCHETYPES)) expect(MAPS[a.map].floors.length - 1, a.label).toBe(a.floors);
  });
  it('private worlds have their own ids; impossible ids do not exist', () => {
    expect(worldDef('wabc123')!.buildings).toHaveLength(30);
    expect(worldOf('wabc123~linewater-2')).toBe('wabc123');
    expect(findBuilding('wabc123~linewater-2')).toBeTruthy();
    for (const bad of ['', 'nope', 'WABC123', 'prime~quillport-1']) expect(findBuilding(bad)).toBeNull();
    expect(worldDef('nope')).toBeNull();
  });
  it('roads join all buildings, never through a missing bridge, and every building has a block of its own', () => {
    for (const city of ['quillport', 'wabc123~linewater', 'any-later-city', 'another']) {
      const m = cityMap(city);
      expect(m.sites).toHaveLength(30);
      expect(new Set(m.sites.map((s) => s.block)).size).toBe(30);
      for (const s of m.sites) { expect(s.x).toBeGreaterThan(40); expect(s.x).toBeLessThan(MAP_W - 40); expect(s.y).toBeGreaterThan(60); expect(s.y).toBeLessThan(MAP_H - 90); }
      const seen = new Set([0]);
      for (const i of seen) for (const n of neighbours(m, i)) seen.add(n);
      expect(seen.size).toBe(30);
      expect(m.links.length).toBeGreaterThan(30); // more than one way round
      for (const l of m.links) expect(l.path.split('L').length, l.path).toBeGreaterThan(2);
    }
    expect(cityMap('wabc123~linewater')).toBe(cityMap('wzzz999~linewater'));
  });
  it('16 buildings govern, 30 are full control', () => {
    const c = (n: number) => computeControl([...Array(n).fill('a'), ...Array(30 - n).fill(null)]).level;
    expect([c(0), c(15), c(16), c(30)]).toEqual(['free', 'contested', 'governed', 'full']);
  });
  it('attack times open and close every week, also over midnight', () => {
    const w = { weekday: 6, startHourUtc: 23, durationHours: 3 };
    const sat = Date.UTC(2026, 11, 26, 22);
    const H = 3_600_000;
    expect(windowAt(w, sat)).toEqual({ open: false, changesAt: sat + H });
    expect(windowAt(w, sat + 2 * H)).toEqual({ open: true, changesAt: sat + 4 * H });
    expect(windowAt(w, sat + 3.5 * H)).toEqual({ open: true, changesAt: sat + 4 * H });
    expect(windowAt(w, sat + 4 * H)).toEqual({ open: false, changesAt: sat + H + 7 * 24 * H });
  });
  it('better defences mean better computer defenders', () => {
    expect(defenceAi({ defence: 1, repair: 100 }, false)).toBe('EASY');
    expect(defenceAi({ defence: 5, repair: 100 }, true)).toBe('HARD');
    expect(defenceAi({ defence: 5, repair: 20 }, false)).toBe('EASY');
  });
});

describe('boss attributes', () => {
  it('every type starts with the same number of points; each further point brings less', () => {
    for (const [id, a] of Object.entries(BASE_ATTRIBUTES)) expect(allocationTotal(a), id).toBe(ATTRIBUTE_RULES.baseTotal);
    for (let p = 0; p < 20; p++) expect(attributeEffect(p + 2) - attributeEffect(p + 1)).toBeLessThanOrEqual(attributeEffect(p + 1) - attributeEffect(p) + 1e-9);
  });
  it('no points = the normal fighter; even a full build stays within 20% on speed, health and damage', () => {
    expect(traitsOf('mage', NO_POINTS)).toEqual({ hp: 1, damage: 1, speed: 1, stamina: 1, energy: 1, counter: 1 });
    for (const id of ATTRIBUTE_IDS) {
      const t = traitsOf('commander', { ...NO_POINTS, [id]: 12 });
      expect(Math.max(...Object.values(t))).toBeGreaterThan(1);
      for (const v of [t.hp, t.damage, t.speed]) expect(v).toBeLessThanOrEqual(1.2);
    }
  });
  it('the budget grows with the level; saved builds are cut to fit', () => {
    expect([attributeBudget(1), attributeBudget(10), attributeBudget(99)]).toEqual([6, 15, 24]);
    const full = { ...NO_POINTS, strength: 12, agility: 12 };
    expect(isAllocation(full)).toBe(true);
    expect(isAllocation({ ...full, magic: 1 })).toBe(false);
    expect(isAllocation({ ...NO_POINTS, strength: 1.5 })).toBe(false);
    expect(fitAllocation(full, 6)).toEqual({ ...NO_POINTS, strength: 6 });
  });
});

describe('settings of the admin panel', () => {
  it('economy: start values are allowed; damaged values fall back, unknown ones are refused', () => {
    expect(economyProblem({ ...DEFAULT_ECONOMY })).toBeNull();
    expect(ECONOMY_KEYS.length).toBe(Object.keys(DEFAULT_ECONOMY).length - 1);
    for (const k of ECONOMY_KEYS) expect(ECONOMY_FIELDS[k].min).toBeLessThan(ECONOMY_FIELDS[k].max);
    expect(cleanEconomy({ teamCost: 700, upkeep: -4, daily: [1, 'x'] })).toEqual({ ...DEFAULT_ECONOMY, teamCost: 700 });
    expect(economyProblem({ toString: 1 })).toMatch(/Unknown/);
    expect(() => parseContent({ key: 'economy', value: { teamCost: 1.5 } })).toThrow(/whole number/);
  });
  it('prices: only known items; a transport hub makes work cheaper', () => {
    const item = COSMETICS[0];
    const c = cleanCatalog({ prices: { [item.id]: 99, nonsense: 5 }, hidden: [COSMETICS[1].id, 'x'] });
    expect(c).toEqual({ prices: { [item.id]: 99 }, hidden: [COSMETICS[1].id] });
    expect(priceOf(item, c)).toBe(99);
    expect(() => parseContent({ key: 'catalog', value: { prices: { nonsense: 5 } } })).toThrow(/Unknown item/);
    const b = { defence: 3, repair: 50, garrison: 1 };
    expect(workCost(DEFAULT_ECONOMY, 'upgrade', b, false)).toBe(120);
    expect(workCost(DEFAULT_ECONOMY, 'upgrade', b, true)).toBe(96);
  });
  it('banner and maintenance', () => {
    expect(cleanNotice({ text: '  ' })).toBeNull();
    const m = cleanMaintenance({ startsAt: '2026-12-28T10:00:00Z', endsAt: '2026-12-28T11:00:00Z' });
    expect(maintenanceRuns(m, Date.parse('2026-12-28T10:30:00Z'))).toBe(true);
    expect(maintenanceRuns(m, Date.parse('2026-12-28T11:00:00Z'))).toBe(false);
    expect(() => parseContent({ key: 'maintenance', value: { startsAt: '2026-12-28T10:00:00Z', endsAt: '2026-12-28T09:00:00Z' } })).toThrow(/after the start/);
    expect(parseContent({ key: 'announcement', value: null })).toEqual({ key: 'announcement', value: null });
  });
  it('events, seasons, teams and buildings are checked', () => {
    const time = { startsAt: '2026-12-28T10:00:00Z', endsAt: '2026-12-29T10:00:00Z' };
    const e = { kind: 'storm', title: 'Ink storm', ...time, xpBonus: 50, rewardPoints: 20 };
    expect(parseEvent(e)).toMatchObject({ xp_bonus: 50, truce: false, city_id: null });
    expect(() => parseEvent({ ...e, city: 'atlantis' })).toThrow('Unknown city');
    expect(() => parseEvent({ ...e, xpBonus: 500 })).toThrow('out of range');
    expect(parseSeason({ number: 2, name: 'Smudge War', ...time, rewards: [{ top: 10, points: 5 }, { top: 1, points: 50 }] }).rewards[0].top).toBe(1);
    expect(() => parseTeamAction({ team: 'x', action: 'disband', note: 'abc' })).toThrow('valid id');
    expect(() => parseBuildingChange({ building: 'quillport-1', defence: 11, repair: 1, garrison: 1 })).toThrow('out of range');
    expect(teamProblem({ name: 'Crimson Quill', tag: 'CRQ', emblem: '✒', color: '#e4572e', secondary: '#f4d35e', motto: '' })).toBeNull();
    expect(teamProblem({ name: '<b>', tag: 'CRQ', emblem: '✒', color: '#e4572e', secondary: '#f4d35e', motto: '' })).toMatch(/Name/);
    expect([can('officer', 'invite'), can('member', 'invite'), can(null, 'deposit')]).toEqual([true, false, false]);
  });
});

describe('hub requests on a real database', () => {
  let db: MetaDb;
  beforeAll(async () => { db = await metaDb(); });
  const LOOK = { emblem: '✒', color: '#E4572E', secondary: '#f4d35e', motto: 'Go' };

  it('from an account to a captured building', async () => {
    const me = await db.user('hub_me', 2000);
    expect(await h.getTeam(db, me)).toMatchObject({ team: null, invites: [], teamCost: 500 });
    await h.postTeam(db, me, { action: 'create', name: 'Crimson  Quill', tag: 'crq', ...LOOK });
    const t = await h.getTeam(db, me);
    expect(t.team).toMatchObject({ faction: { name: 'Crimson Quill', tag: 'CRQ', color: '#e4572e' }, treasury: 0, held: 0 });
    const { siege } = (await h.postWorld(db, me, { action: 'siege', building: 'quillport-3' })) as { siege: string };
    const w = await h.getWorld(db, me, 'prime');
    expect(w.sieges).toMatchObject([{ id: siege, building_id: 'quillport-3', status: 'open' }]);
    await db.call('siege_start', { p_siege: siege, p_minutes: 20 });
    await db.call('siege_finish', { p_siege: siege, p_winner: 'attacker', p_seconds: 90, p_attacker_boss: 'hub_me', p_defender_boss: 'Computer', p_capture: 50, p_defend: 25, p_shield_hours: 24 });
    expect((await h.getWorld(db, null, null)).buildings).toMatchObject([{ id: 'quillport-3', captured_by: 'hub_me' }]);
    expect(await h.getHistory(db, null, 'quillport-3')).toHaveLength(1);
    await h.postTeam(db, me, { action: 'deposit', points: 100 });
    // The price is worked out here, whatever the request says.
    expect(await h.postWorld(db, me, { action: 'upgrade', building: 'quillport-3', cost: 0 })).toEqual({ treasury: 60 });
    expect((await h.getInbox(db, me)).messages[0].subject).toMatch(/captured/);
  });

  it('attack times hold for owned buildings only', async () => {
    const other = await db.user('hub_other', 1000);
    await h.postTeam(db, other, { action: 'create', name: 'Azure Ledger', tag: 'AZL', ...LOOK });
    await db.pg.query(`update public.buildings set shield_until = null; update public.factions set created_at = now() - interval '9 days'`.split(';')[0]);
    await db.pg.query(`update public.factions set created_at = now() - interval '9 days'`);
    const { window } = findBuilding('quillport-3')!;
    let closed = Date.now();
    while (windowAt(window, closed).open) closed += 3_600_000;
    await expect(h.postWorld(db, other, { action: 'siege', building: 'quillport-3' }, closed)).rejects.toThrow(/weekly attack time/);
    expect(await h.postWorld(db, other, { action: 'siege', building: 'quillport-3' }, windowAt(window, closed).changesAt)).toHaveProperty('siege');
  });

  it('broken rules come back as readable messages, bad input as validation errors', async () => {
    const a = await db.user('hub_poor');
    const e = await h.postTeam(db, a, { action: 'create', name: 'No Money', tag: 'NOM', ...LOOK }).catch((x) => x);
    expect(e).toBeInstanceOf(RuleError);
    expect(e).toMatchObject({ code: 'insufficient_points', status: 402 });
    await expect(h.postTeam(db, a, { action: 'remove', player: "x'; drop table" })).rejects.toThrow('not a valid id');
    await expect(h.postWorld(db, a, { action: 'siege', building: 'atlantis-1' })).rejects.toThrow('no such building');
    await expect(h.postMe(db, a, { action: 'boss', build: { character: 'mage', style: 'street', tools: [], allocation: {} } })).rejects.toThrow('allocation');
    await expect(call({ rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'no function' } }) }, 'x')).rejects.toThrow('needs supabase/migrations');
  });

  it('profile, daily reward and boss are saved', async () => {
    const a = await db.user('hub_daily');
    const build = { character: 'mage', style: 'street', tools: [], allocation: { ...NO_POINTS, magic: 5 } } as const;
    await h.postMe(db, a, { action: 'boss', build });
    expect(await h.postMe(db, a, { action: 'daily' })).toMatchObject({ points: 10, streak: 1 });
    expect(await h.getMe(db, a)).toMatchObject({ name: 'hub_daily', boss: build, daily: { claimed: true, streak: 1 }, dailyRewards: DEFAULT_ECONOMY.daily });
  });

  it('banner: only while it is meant to be seen', async () => {
    await db.pg.query(`update public.game_settings set value = '{}' where key = 'welcome'`); // the seeded test play depends on today's date
    await db.pg.query(`insert into public.game_settings (key, value) values ('announcement', '{"text": "Hello", "until": "2030-01-01T00:00:00Z"}'), ('maintenance', '{"startsAt": "2029-01-01T00:00:00Z", "endsAt": "2029-01-01T01:00:00Z"}')`);
    expect(await h.getNotices(db)).toMatchObject({ notice: { text: 'Hello' }, maintenance: { message: '' } });
    expect(await h.getNotices(db, Date.parse('2031-01-01T00:00:00Z'))).toEqual({ notice: null, maintenance: null, sale: null, welcome: null });
  });
});
