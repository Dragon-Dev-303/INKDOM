/**
 * Numbers of the economy around the matches. The admin panel can change every one of them
 * (`game_settings` key "economy"); these are the start values. The database functions get them as
 * arguments, so they live in one place only.
 */
export interface Economy {
  /** Points to create a team, and for a private world. */
  teamCost: number;
  worldCost: number;
  /** Daily rewards for day 1, 2, 3 … in a row; starts again after the last one. */
  daily: number[];
  /** Per building and day; bonus for governing (6+) and for all ten buildings of a city. */
  buildingIncome: number;
  governPct: number;
  fullBonus: number;
  labPct: number;
  /** Per defence level above 1 and day. */
  upkeep: number;
  captureReward: number;
  defendReward: number;
  /** Defence level n → n+1 costs n × this. */
  upgradeCost: number;
  /** Per missing percent. */
  repairCost: number;
  /** Garrison bot n → n+1 costs (n+1) × this. */
  garrisonCost: number;
  wonderCost: number;
  /** Protection after a capture. */
  shieldHours: number;
  /** Time the defenders get to take their places. */
  musterSeconds: number;
  /** A siege nobody plays is called off after this. */
  siegeOpenMinutes: number;
  /** Small new teams cannot be attacked for this long. */
  newcomerDays: number;
  ceasefireDays: number;
  cooldownHours: number;
  /** 1 = owned buildings can only be attacked in their weekly attack time; 0 = always. */
  attackWindows: number;
  /** Extra points on a player's first purchase, in % of the pack; 0 = none. */
  firstBuyPct: number;
  /** Inviting friends: share of the friend's first purchase; 0 = no reward. The database starts with the same numbers. */
  referralPct: number;
  /** 0 = in points, right away; 1 = in money, sent by an admin after `referralHoldDays`. */
  referralCash: number;
  referralHoldDays: number;
}

export const DEFAULT_ECONOMY: Readonly<Economy> = {
  teamCost: 500, worldCost: 300, daily: [10, 10, 15, 15, 20, 20, 60],
  buildingIncome: 20, governPct: 10, fullBonus: 180, labPct: 15, upkeep: 2, captureReward: 50, defendReward: 25,
  upgradeCost: 40, repairCost: 1, garrisonCost: 30, wonderCost: 1500,
  shieldHours: 24, musterSeconds: 120, siegeOpenMinutes: 15, newcomerDays: 3, ceasefireDays: 7, cooldownHours: 72, attackWindows: 1,
  firstBuyPct: 50, referralPct: 50, referralCash: 0, referralHoldDays: 14,
};

type NumberKey = Exclude<keyof Economy, 'daily'>;
/** Label and allowed range of every number (admin panel and validation). */
export const ECONOMY_FIELDS: Record<NumberKey, { label: string; unit: string; min: number; max: number; group: 'Prices' | 'Territory income' | 'Sieges' | 'Diplomacy' | 'First purchase' | 'Inviting friends' }> = {
  teamCost: { label: 'Create a team', unit: 'points', min: 0, max: 100_000, group: 'Prices' },
  worldCost: { label: 'Create a private world', unit: 'points', min: 0, max: 100_000, group: 'Prices' },
  upgradeCost: { label: 'Defence upgrade, per level', unit: 'points', min: 0, max: 10_000, group: 'Prices' },
  repairCost: { label: 'Repair, per missing percent', unit: 'points', min: 0, max: 100, group: 'Prices' },
  garrisonCost: { label: 'Garrison bot, per bot', unit: 'points', min: 0, max: 10_000, group: 'Prices' },
  wonderCost: { label: 'City wonder', unit: 'points', min: 1, max: 1_000_000, group: 'Prices' },
  buildingIncome: { label: 'Each building', unit: 'points / day', min: 0, max: 1_000, group: 'Territory income' },
  governPct: { label: 'Bonus for governing a city (6+)', unit: '%', min: 0, max: 200, group: 'Territory income' },
  fullBonus: { label: 'Bonus for all ten buildings', unit: 'points / day', min: 0, max: 10_000, group: 'Territory income' },
  labPct: { label: 'Research laboratory', unit: '%', min: 0, max: 200, group: 'Territory income' },
  upkeep: { label: 'Upkeep per defence level above 1', unit: 'points / day', min: 0, max: 100, group: 'Territory income' },
  captureReward: { label: 'Capture from another team', unit: 'points', min: 0, max: 10_000, group: 'Sieges' },
  defendReward: { label: 'Successful defence', unit: 'points', min: 0, max: 10_000, group: 'Sieges' },
  shieldHours: { label: 'Protection after a capture', unit: 'hours', min: 0, max: 168, group: 'Sieges' },
  musterSeconds: { label: 'Time for defenders to arrive', unit: 'seconds', min: 0, max: 600, group: 'Sieges' },
  siegeOpenMinutes: { label: 'Unplayed siege is called off after', unit: 'minutes', min: 5, max: 60, group: 'Sieges' },
  newcomerDays: { label: 'New small teams are protected for', unit: 'days', min: 0, max: 30, group: 'Sieges' },
  attackWindows: { label: 'Weekly attack times (1 = on, 0 = always open)', unit: '', min: 0, max: 1, group: 'Sieges' },
  firstBuyPct: { label: 'Extra points on the first purchase (0 = none)', unit: '% of the pack', min: 0, max: 100, group: 'First purchase' },
  referralPct: { label: 'Reward for a friend’s first purchase (0 = none)', unit: '% of the purchase', min: 0, max: 100, group: 'Inviting friends' },
  referralCash: { label: 'Pay in (0 = points, 1 = money by PayPal)', unit: '', min: 0, max: 1, group: 'Inviting friends' },
  referralHoldDays: { label: 'Money is sent after', unit: 'days', min: 0, max: 180, group: 'Inviting friends' },
  ceasefireDays: { label: 'Length of a ceasefire', unit: 'days', min: 1, max: 60, group: 'Diplomacy' },
  cooldownHours: { label: 'Pause after breaking an agreement', unit: 'hours', min: 0, max: 720, group: 'Diplomacy' },
};
export const ECONOMY_KEYS = Object.keys(ECONOMY_FIELDS) as NumberKey[];
export const DAILY_MAX = 1000;

const okDaily = (v: unknown): v is number[] => Array.isArray(v) && v.length >= 1 && v.length <= 14 && v.every((n) => Number.isInteger(n) && n >= 0 && n <= DAILY_MAX);

/** First problem in a set of changes, or null. */
export function economyProblem(v: Record<string, unknown>): string | null {
  for (const [k, x] of Object.entries(v)) {
    if (k === 'daily') { if (!okDaily(x)) return `Daily rewards: 1 to 14 whole numbers from 0 to ${DAILY_MAX}`; continue; }
    const f = Object.hasOwn(ECONOMY_FIELDS, k) ? ECONOMY_FIELDS[k as NumberKey] : null;
    if (!f) return `Unknown value: ${k.slice(0, 40)}`;
    if (!Number.isInteger(x) || (x as number) < f.min || (x as number) > f.max) return `${f.label}: a whole number from ${f.min} to ${f.max}`;
  }
  return null;
}

/** Saved values over the start values; anything damaged falls back. */
export function cleanEconomy(v: unknown): Economy {
  const out: Economy = { ...DEFAULT_ECONOMY, daily: [...DEFAULT_ECONOMY.daily] };
  if (!v || typeof v !== 'object') return out;
  for (const [k, x] of Object.entries(v)) if (economyProblem({ [k]: x }) === null) (out as unknown as Record<string, unknown>)[k] = x;
  return out;
}

/** Rates in the shape the database functions expect. */
export const incomeRates = (e: Economy) => ({ building: e.buildingIncome, govern_pct: e.governPct, full_bonus: e.fullBonus, lab_pct: e.labPct, upkeep: e.upkeep });

export type BuildingWork = 'upgrade' | 'repair' | 'garrison' | 'shield';
export function workCost(e: Economy, work: BuildingWork, b: { defence: number; repair: number; garrison: number }, hub: boolean): number {
  const full = work === 'upgrade' ? b.defence * e.upgradeCost : work === 'repair' ? (100 - b.repair) * e.repairCost : work === 'garrison' ? (b.garrison + 1) * e.garrisonCost : 0;
  return Math.ceil(full * (hub ? 0.8 : 1));
}
