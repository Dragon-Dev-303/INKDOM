import { CHARACTER_IDS, type CharacterId } from '@/game/config/characters';
import { isAllocation } from '@/game/config/attributes';
import { STYLES } from '@/game/config/styles';
import { isLoadout, type ToolId } from '@/game/config/tools';
import type { BossBuild } from '@/meta/boss';
import { cleanEconomy, incomeRates, workCost, type BuildingWork, type Economy } from '@/meta/economy';
import { cleanMaintenance, cleanNotice, type HubNotices } from '@/meta/notices';
import { cleanSales, currentSale, saleTop } from '@/meta/sale';
import { lookProblem, MAX_ROSTER, ROLES, teamProblem, type TeamForm, type TeamLook } from '@/meta/team';
import type { WelcomeOffer } from '@/meta/welcome';
import type { CalendarData, FriendsData, InboxData, MeData, RankingsData, TeamData, WorldData } from '@/meta/types';
import { findBuilding, findCity, GLOBAL_WORLD, windowAt, WONDER_TYPES, worldDef, worldOf } from '@/meta/world';
import { EMAIL_RE } from '@/lib/account/flow';
import { CODE_MAX } from '@/lib/referral';
import { REPORT_REASONS } from '@/lib/reportReasons';
import { num, oneOf, str, ValidationError } from '../validate';
import { call, RuleError, type Rpc } from './db';

/**
 * What the hub screens can ask and do. Every handler gets the database and the signed-in player's
 * id, checks the request, and leaves the rules that must hold at the same moment to the database.
 */
type Body = Record<string, unknown>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const uuid = (v: unknown, name: string): string => { if (typeof v !== 'string' || !UUID.test(v)) throw new ValidationError(`${name} is not a valid id`); return v; };
const int = (v: unknown, name: string, min: number, max: number) => num(v, name, min, max, { integer: true }) as number;
const need = (v: unknown, name: string, max: number, min = 1) => str(v, name, max, { required: true, min });
const check = (problem: string | null) => { if (problem) throw new ValidationError(problem); };

export const loadEconomy = async (db: Rpc): Promise<Economy> => cleanEconomy(await call(db, 'meta_setting', { p_key: 'economy' }));

/** Never in the way of the rest: before migration 20270101000000_welcome_gift.sql there is no gift. */
const welcomeOffer = (db: Rpc, user: string | null) => call<WelcomeOffer | null>(db, 'welcome_offer', { p_user: user }).catch(() => null);

// ---------------- player ----------------
export async function getMe(db: Rpc, user: string): Promise<MeData> {
  const [me, economy, welcome] = await Promise.all([call<Omit<MeData, 'dailyRewards' | 'welcome'>>(db, 'meta_me', { p_user: user }), loadEconomy(db), welcomeOffer(db, user)]);
  return { ...me, dailyRewards: economy.daily, welcome };
}

export function parseBoss(v: unknown): BossBuild {
  const b = (v ?? {}) as Body;
  const character = oneOf(b.character, 'character', CHARACTER_IDS) as CharacterId;
  const style = oneOf(b.style, 'style', STYLES.map((s) => s.id)) as BossBuild['style'];
  if (!isAllocation(b.allocation)) throw new ValidationError('allocation is not valid');
  if (!isLoadout(b.tools)) throw new ValidationError('tools are not valid');
  return { character, style, allocation: b.allocation, tools: [...(b.tools as ToolId[])] };
}

export async function postMe(db: Rpc, user: string, b: Body): Promise<unknown> {
  switch (oneOf(b.action, 'action', ['daily', 'boss', 'welcome'])) {
    case 'welcome': return call(db, 'claim_welcome', { p_user: user });
    case 'daily': return call(db, 'claim_daily', { p_user: user, p_rewards: (await loadEconomy(db)).daily });
    default: await call(db, 'save_boss', { p_user: user, p_build: parseBoss(b.build) }); return {};
  }
}

// ---------------- calendar and rankings ----------------
export const getCalendar = (db: Rpc, user: string | null) => call<CalendarData>(db, 'meta_calendar', { p_user: user });
export const claimEvent = (db: Rpc, user: string, b: Body) => call(db, 'claim_event', { p_user: user, p_event: uuid(b.event, 'event') });
export const getRankings = (db: Rpc, user: string | null, season: unknown) => call<RankingsData>(db, 'meta_rankings', { p_season: int(Number(season ?? 0), 'season', 0, 9999), p_user: user });

// ---------------- inbox and reports ----------------
export const getInbox = (db: Rpc, user: string) => call<InboxData>(db, 'meta_inbox', { p_user: user });
export const getUnread = async (db: Rpc, user: string) => ({ unread: await call<number>(db, 'inbox_unread', { p_user: user }) });

export async function postInbox(db: Rpc, user: string, b: Body): Promise<unknown> {
  const id = b.id === undefined || b.id === null ? null : int(b.id, 'id', 1, Number.MAX_SAFE_INTEGER);
  const action = oneOf(b.action, 'action', ['read', 'delete', 'send', 'block', 'unblock'])!;
  if (action === 'send') {
    await call(db, 'send_direct', { p_user: user, p_to: id ? null : need(b.to, 'to', 40), p_reply: id, p_subject: need(b.subject, 'subject', 100), p_body: need(b.body, 'body', 2000) });
  } else if (action === 'block' || action === 'unblock') {
    await call(db, 'set_block', { p_user: user, p_name: id ? null : need(b.name, 'name', 40), p_message: id, p_on: action === 'block' });
  } else {
    if (action === 'delete' && !id) throw new ValidationError('id is required');
    await call(db, 'inbox_update', { p_user: user, p_action: action, p_id: id });
  }
  return {};
}

export async function postReport(db: Rpc, user: string, b: Body): Promise<unknown> {
  await call(db, 'file_report', { p_user: user, p_name: need(b.name, 'name', 40, 2), p_reason: oneOf(b.reason, 'reason', REPORT_REASONS), p_details: str(b.details, 'details', 1000) });
  return {};
}

// ---------------- inviting friends ----------------
export async function getFriends(db: Rpc, user: string): Promise<FriendsData> {
  const [d, e] = await Promise.all([call<Omit<FriendsData, 'percent' | 'cash' | 'holdDays'>>(db, 'meta_friends', { p_user: user }), loadEconomy(db)]);
  return { ...d, percent: e.referralPct, cash: e.referralCash === 1, holdDays: e.referralHoldDays };
}
export async function postFriends(db: Rpc, user: string, b: Body): Promise<unknown> {
  if (oneOf(b.action, 'action', ['claim', 'payout']) === 'claim') return { linked: await call(db, 'referral_claim', { p_user: user, p_code: need(b.code, 'code', CODE_MAX) }) };
  const email = need(b.email, 'email', 254, 5);
  if (!EMAIL_RE.test(email)) throw new ValidationError('Please enter a valid email address.');
  await call(db, 'referral_payout', { p_user: user, p_email: email });
  return {};
}

// ---------------- teams ----------------
const parseLook = (b: Body): TeamLook => ({ emblem: str(b.emblem, 'emblem', 4), color: str(b.color, 'color', 7).toLowerCase(), secondary: str(b.secondary, 'secondary', 7).toLowerCase(), motto: str(b.motto, 'motto', 80) });
const lookArgs = (t: TeamLook) => ({ p_emblem: t.emblem, p_color: t.color, p_secondary: t.secondary, p_motto: t.motto });

export async function getTeam(db: Rpc, user: string): Promise<TeamData> {
  const economy = await loadEconomy(db);
  await call(db, 'settle_territory', { p_rates: incomeRates(economy) });
  const [team, factions] = await Promise.all([call<Pick<TeamData, 'team' | 'invites'>>(db, 'meta_team', { p_user: user, p_rates: incomeRates(economy) }), call<TeamData['factions']>(db, 'meta_factions')]);
  return { ...team, factions, teamCost: economy.teamCost };
}

const TEAM_ACTIONS = ['create', 'edit', 'invite', 'cancel_invite', 'accept', 'decline', 'leave', 'disband', 'role', 'remove', 'deposit', 'announce', 'diplomacy'] as const;
export async function postTeam(db: Rpc, user: string, b: Body): Promise<unknown> {
  const me = { p_user: user };
  switch (oneOf(b.action, 'action', TEAM_ACTIONS)!) {
    case 'create': {
      const form: TeamForm = { ...parseLook(b), name: str(b.name, 'name', 40).replace(/\s+/g, ' '), tag: str(b.tag, 'tag', 10).toUpperCase() };
      check(teamProblem(form));
      return { id: await call(db, 'team_create', { ...me, p_name: form.name, p_tag: form.tag, ...lookArgs(form), p_cost: (await loadEconomy(db)).teamCost }) };
    }
    case 'edit': { const look = parseLook(b); check(lookProblem(look)); await call(db, 'team_edit', { ...me, ...lookArgs(look) }); break; }
    case 'invite': await call(db, 'team_invite', { ...me, p_name: need(b.name, 'name', 40), p_max: MAX_ROSTER }); break;
    case 'cancel_invite': await call(db, 'team_cancel_invite', { ...me, p_target: uuid(b.player, 'player') }); break;
    case 'accept': case 'decline': await call(db, 'team_answer', { ...me, p_faction: uuid(b.team, 'team'), p_accept: b.action === 'accept', p_max: MAX_ROSTER }); break;
    case 'leave': await call(db, 'team_leave', me); break;
    case 'disband': await call(db, 'team_disband', me); break;
    case 'role': await call(db, 'team_set_role', { ...me, p_target: uuid(b.player, 'player'), p_role: oneOf(b.role, 'role', ROLES.map((r) => r.id)) }); break;
    case 'remove': await call(db, 'team_remove', { ...me, p_target: uuid(b.player, 'player') }); break;
    case 'deposit': return call(db, 'team_deposit', { ...me, p_points: int(b.points, 'points', 1, 1_000_000) });
    case 'announce': await call(db, 'team_announce', { ...me, p_subject: need(b.subject, 'subject', 100), p_body: need(b.body, 'body', 2000) }); break;
    case 'diplomacy': {
      const e = await loadEconomy(db);
      await call(db, 'team_diplomacy', { ...me, p_other: uuid(b.team, 'team'), p_action: oneOf(b.step, 'step', ['offer-alliance', 'offer-ceasefire', 'accept', 'decline', 'war', 'peace']), p_ceasefire_days: e.ceasefireDays, p_cooldown_hours: e.cooldownHours });
    }
  }
  return {};
}

// ---------------- world ----------------
export async function getWorld(db: Rpc, user: string | null, id: unknown): Promise<WorldData> {
  const world = typeof id === 'string' && id ? id : GLOBAL_WORLD;
  if (!worldDef(world)) throw new RuleError('not_found', 'There is no such world.', 404);
  const economy = await loadEconomy(db);
  await call(db, 'settle_territory', { p_rates: incomeRates(economy) });
  return { ...(await call<Omit<WorldData, 'economy' | 'now' | 'online'>>(db, 'meta_world', { p_user: user, p_world: world })), economy, now: Date.now(), online: true };
}

export async function getHistory(db: Rpc, user: string | null, building: unknown): Promise<WorldData['history']> {
  const b = typeof building === 'string' ? findBuilding(building) : null;
  if (!b) throw new RuleError('not_found', 'There is no such building.', 404);
  return call(db, 'meta_history', { p_user: user, p_world: worldOf(b.id), p_building: b.id });
}

const WORLD_ACTIONS = ['siege', 'upgrade', 'repair', 'garrison', 'shield', 'wonder', 'create_world', 'join_world', 'leave_world'] as const;
export async function postWorld(db: Rpc, user: string, b: Body, now = Date.now()): Promise<unknown> {
  const action = oneOf(b.action, 'action', WORLD_ACTIONS)!;
  const me = { p_user: user };
  switch (action) {
    case 'create_world': return call(db, 'world_create', { ...me, p_name: need(b.name, 'name', 30, 3), p_cost: (await loadEconomy(db)).worldCost });
    case 'join_world': return { id: await call(db, 'world_join', { ...me, p_code: need(b.code, 'code', 12) }) };
    case 'leave_world': await call(db, 'world_leave', { ...me, p_world: need(b.world, 'world', 20) }); return {};
    case 'wonder': {
      const city = findCity(String(b.city));
      if (!city) throw new RuleError('not_found', 'There is no such city.', 404);
      return call(db, 'wonder_fund', { ...me, p_city: city.id, p_type: oneOf(b.type, 'type', WONDER_TYPES), p_points: int(b.points, 'points', 1, 1_000_000), p_goal: (await loadEconomy(db)).wonderCost });
    }
  }
  const def = findBuilding(String(b.building));
  if (!def) throw new RuleError('not_found', 'There is no such building.', 404);
  const world = worldOf(def.id);
  const economy = await loadEconomy(db);
  if (action === 'siege') {
    // Friends in a private world fight whenever they like.
    const open = world !== GLOBAL_WORLD || !economy.attackWindows || windowAt(def.window, now).open;
    return { siege: await call(db, 'siege_declare', {
      ...me, p_building: def.id, p_name: def.name, p_world: world, p_city: def.cityId, p_open: open, p_open_minutes: economy.siegeOpenMinutes, p_muster_seconds: economy.musterSeconds, p_newcomer_days: economy.newcomerDays,
    }) };
  }
  // The price comes from the values in the database, never from the request.
  const state = await call<Pick<WorldData, 'buildings' | 'wonders'>>(db, 'meta_world', { p_user: user, p_world: world });
  const held = state.buildings.find((x) => x.id === def.id);
  if (!held) throw new RuleError('not_your_building', 'This building does not belong to your team.', 403);
  const hub = state.wonders.some((w) => w.city_id === def.cityId && w.type === 'transport-hub' && w.built_at);
  const expected = { upgrade: held.defence, repair: held.repair, garrison: held.garrison, shield: null }[action];
  return call(db, 'building_work', { ...me, p_building: def.id, p_action: action, p_cost: workCost(economy, action as BuildingWork, held, hub), p_expect: expected });
}

// ---------------- banner on every hub page ----------------
export async function getNotices(db: Rpc, now = Date.now()): Promise<HubNotices> {
  const setting = (p_key: string) => call(db, 'meta_setting', { p_key });
  const [notice, maintenance, saved, welcome] = await Promise.all([setting('announcement'), setting('maintenance'), setting('sale'), welcomeOffer(db, null)]);
  const sale = currentSale(cleanSales(saved), now);
  const n = cleanNotice(notice);
  const m = cleanMaintenance(maintenance);
  return { notice: n && (!n.until || Date.parse(n.until) > now) ? n : null, maintenance: m && Date.parse(m.endsAt) > now ? m : null, sale: sale ? { title: sale.title, endsAt: sale.endsAt, top: saleTop(sale) } : null, welcome };
}
