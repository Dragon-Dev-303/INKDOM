import { cleanCatalog, COSMETICS, isPrice, PRICE_MAX, type Catalog } from '@/game/config/shop';
import { economyProblem, cleanEconomy, type Economy } from '@/meta/economy';
import { EVENT_KIND_IDS, type EventKind } from '@/meta/events';
import { cleanMaintenance, cleanNotice, type MaintenancePlan, type Notice } from '@/meta/notices';
import { MAX_SALES, salesProblem, type Sale } from '@/meta/sale';
import { welcomeProblem, type WelcomeGift } from '@/meta/welcome';
import { teamProblem, EMBLEMS } from '@/meta/team';
import { findBuilding, findCity, worldOf, type BuildingDef } from '@/meta/world';
import { NOTE_MAX, NOTE_MIN, NOTICE_MAX, UUID_RE } from '@/lib/admin/rules';
import { promoProblem, type PromoTerms } from '@/lib/promo';
import { num, oneOf, str, ValidationError } from '../validate';

/** Checked requests of the admin tabs for everything around the matches. Bad input → ValidationError → 400. */
type Body = Record<string, unknown>;
const int = (v: unknown, name: string, min: number, max: number) => num(v, name, min, max, { integer: true }) as number;
const id = (v: unknown, name: string) => { if (typeof v !== 'string' || !UUID_RE.test(v)) throw new ValidationError(`${name} is not a valid id`); return v.toLowerCase(); };
const note = (v: unknown) => str(v, 'note', NOTE_MAX, { required: true, min: NOTE_MIN });
const when = (v: unknown, name: string): string => { if (typeof v !== 'string' || !Number.isFinite(Date.parse(v))) throw new ValidationError(`${name} is not a valid time`); return new Date(v).toISOString(); };
const span = (b: Body) => {
  const starts_at = when(b.startsAt, 'Start');
  const ends_at = when(b.endsAt, 'End');
  if (ends_at <= starts_at) throw new ValidationError('The end must be after the start');
  return { starts_at, ends_at };
};

export const parseReportAction = (b: Body) => ({ id: int(b.id, 'id', 1, Number.MAX_SAFE_INTEGER), status: oneOf(b.status, 'status', ['open', 'resolved', 'dismissed'])!, note: str(b.note, 'note', NOTE_MAX) });

export const parseReferralAction = (b: Body) => ({ member: id(b.member, 'member'), action: oneOf(b.action, 'action', ['sent', 'cancel'])!, note: note(b.note) });

/** New promo code (no id) or new terms, as arguments of `admin_promo_save`. */
export function parsePromo(b: Body): Record<string, unknown> {
  const t: PromoTerms = { code: str(b.code, 'Code', 16).toUpperCase(), promoter: str(b.promoter, 'Promoter', 60), percent: b.percent as number, months: b.months as number, gift: b.gift as number, active: b.active === true };
  const problem = promoProblem(t);
  if (problem) throw new ValidationError(problem);
  return { p_id: b.id ? id(b.id, 'id') : null, p_code: t.code, p_promoter: t.promoter, p_percent: t.percent, p_months: t.months, p_gift: t.gift, p_active: t.active };
}

export type TeamAction = { team: string; action: 'rename'; name: string; tag: string } | { team: string; action: 'treasury'; delta: number; note: string } | { team: string; action: 'disband'; note: string };
export function parseTeamAction(b: Body): TeamAction {
  const team = id(b.team, 'team');
  switch (oneOf(b.action, 'action', ['rename', 'treasury', 'disband'])!) {
    case 'rename': {
      const name = str(b.name, 'name', 24, { required: true }).replace(/\s+/g, ' ');
      const tag = str(b.tag, 'tag', 4, { required: true }).toUpperCase();
      const problem = teamProblem({ name, tag, emblem: EMBLEMS[0], color: '#000000', secondary: '#000000', motto: '' });
      if (problem) throw new ValidationError(problem);
      return { team, action: 'rename', name, tag };
    }
    case 'treasury': {
      const delta = int(b.delta, 'delta', -1_000_000, 1_000_000);
      if (!delta) throw new ValidationError('delta must not be 0');
      return { team, action: 'treasury', delta, note: note(b.note) };
    }
    default: return { team, action: 'disband', note: note(b.note) };
  }
}

export interface BuildingChange { building: BuildingDef; world: string; owner: string | null; defence: number; repair: number; garrison: number; shieldHours: number }
export function parseBuildingChange(b: Body): BuildingChange {
  const building = findBuilding(String(b.building));
  if (!building) throw new ValidationError('Unknown building');
  return { building, world: worldOf(building.id), owner: b.owner ? id(b.owner, 'owner') : null, defence: int(b.defence, 'Defence', 1, 10), repair: int(b.repair, 'Repair', 0, 100), garrison: int(b.garrison, 'Garrison', 0, 3), shieldHours: int(b.shieldHours ?? 0, 'Protection', 0, 720) };
}

export interface EventInput { kind: EventKind; title: string; description: string; city_id: string | null; starts_at: string; ends_at: string; xp_bonus: number; reward_points: number; truce: boolean }
export function parseEvent(b: Body): EventInput {
  const city = str(b.city, 'city', 60);
  if (city && !findCity(city)) throw new ValidationError('Unknown city');
  return {
    kind: oneOf(b.kind, 'kind', EVENT_KIND_IDS)!, title: str(b.title, 'Title', 80, { required: true, min: 2 }), description: str(b.description, 'Description', 500), city_id: city || null, ...span(b),
    xp_bonus: int(b.xpBonus, 'XP bonus', 0, 200), reward_points: int(b.rewardPoints, 'Reward', 0, 1000), truce: b.truce === true,
  };
}

export interface SeasonInput { number: number; name: string; theme: string; starts_at: string; ends_at: string; rewards: { top: number; points: number }[] }
export function parseSeason(b: Body): SeasonInput {
  if (!Array.isArray(b.rewards) || b.rewards.length > 10) throw new ValidationError('Rewards: at most ten lines');
  const rewards = b.rewards.map((r: Body) => ({ top: int(r?.top, 'Rank', 1, 1000), points: int(r?.points, 'Points', 1, 100_000) })).sort((x, y) => x.top - y.top);
  if (new Set(rewards.map((r) => r.top)).size !== rewards.length) throw new ValidationError('Rewards: every rank only once');
  return { number: int(b.number, 'Season number', 1, 9999), name: str(b.name, 'Name', 60, { required: true, min: 2 }), theme: str(b.theme, 'Theme', 200), ...span(b), rewards };
}

/** Settings stored whole in `game_settings`. Null clears a notice or a maintenance plan. */
export type Content = { key: 'economy'; value: Economy } | { key: 'catalog'; value: Catalog } | { key: 'announcement'; value: Notice | null } | { key: 'maintenance'; value: MaintenancePlan | null } | { key: 'sale'; value: { sales: Sale[] } | null } | { key: 'welcome'; value: WelcomeGift | null };
export const CONTENT_KEYS = ['economy', 'catalog', 'announcement', 'maintenance', 'sale', 'welcome'] as const;
export function parseContent(b: Body): Content {
  const key = oneOf(b.key, 'key', CONTENT_KEYS)!;
  const v = b.value as Body | null;
  if (v !== null && (typeof v !== 'object' || Array.isArray(v))) throw new ValidationError('value must be an object');
  switch (key) {
    case 'economy': {
      const problem = economyProblem(v ?? {});
      if (problem) throw new ValidationError(problem);
      return { key, value: cleanEconomy(v) };
    }
    case 'catalog': {
      const prices = (v?.prices ?? {}) as Body;
      for (const [k, p] of Object.entries(prices)) {
        if (!COSMETICS.some((c) => c.id === k)) throw new ValidationError(`Unknown item: ${k.slice(0, 40)}`);
        if (!isPrice(p)) throw new ValidationError(`Prices are whole numbers from 0 to ${PRICE_MAX}`);
      }
      return { key, value: cleanCatalog(v) };
    }
    case 'announcement': {
      if (!v) return { key, value: null };
      str(v.text, 'Text', NOTICE_MAX, { required: true });
      return { key, value: cleanNotice({ ...v, until: v.until ? when(v.until, 'End') : null }) };
    }
    case 'sale': {
      if (!v) return { key, value: null };
      if (!Array.isArray(v.sales)) throw new ValidationError('sales must be a list');
      const sales = (v.sales as unknown[]).slice(0, MAX_SALES + 1).map((x): Sale => {
        const o = (x && typeof x === 'object' ? x : {}) as Body;
        const { starts_at, ends_at } = span(o);
        return { title: str(o.title, 'Name', 60, { required: true, min: 2 }), startsAt: starts_at, endsAt: ends_at, prices: { ...((o.prices ?? {}) as Record<string, number>) } };
      });
      const problem = salesProblem(sales);
      if (problem) throw new ValidationError(problem);
      return { key, value: { sales } };
    }
    case 'welcome': {
      if (!v) return { key, value: null };
      const gift: WelcomeGift = { title: str(v.title, 'Name', 40, { required: true, min: 2 }), points: v.points as number, firstDay: String(v.firstDay), lastDay: String(v.lastDay), limit: v.limit as number };
      const problem = welcomeProblem(gift);
      if (problem) throw new ValidationError(problem);
      return { key, value: gift };
    }
    case 'maintenance': {
      if (!v) return { key, value: null };
      const { starts_at, ends_at } = span(v);
      if (Date.parse(ends_at) - Date.parse(starts_at) > 24 * 3_600_000) throw new ValidationError('Maintenance: at most 24 hours');
      return { key, value: cleanMaintenance({ startsAt: starts_at, endsAt: ends_at, message: str(v.message, 'Message', NOTICE_MAX) }) };
    }
  }
}

export const parseMessage = (b: Body) => ({ player: b.player ? id(b.player, 'player') : null, subject: str(b.subject, 'Subject', 100, { required: true, min: 2 }), body: str(b.body, 'Text', 2000, { required: true, min: 2 }) });
