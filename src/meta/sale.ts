import { POINT_PACKS, type PointPack } from '@/game/config/shop';

/** A sale of point packs, set in the admin panel (`game_settings` key "sale"). It starts and ends by itself. */
export interface Sale { title: string; startsAt: string; endsAt: string; /** Price in US cents by pack id; packs left out keep their price. */ prices: Record<string, number> }

/** Card payments below this are refused by the providers. */
export const MIN_PRICE_CENTS = 50;
export const MAX_SALE_DAYS = 60;

/** First problem, or null. A sale only ever lowers prices. */
export function saleProblem(s: Sale): string | null {
  if (s.title.length < 2 || s.title.length > 60) return 'Name: 2 to 60 characters';
  const [a, b] = [Date.parse(s.startsAt), Date.parse(s.endsAt)];
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 'Choose a start and an end';
  if (b <= a) return 'The end must be after the start';
  if (b - a > MAX_SALE_DAYS * 86_400_000) return `A sale lasts at most ${MAX_SALE_DAYS} days`;
  const entries = Object.entries(s.prices);
  if (!entries.length) return 'Lower the price of at least one pack';
  for (const [id, cents] of entries) {
    const pack = POINT_PACKS.find((p) => p.id === id);
    if (!pack) return `Unknown pack: ${id.slice(0, 40)}`;
    if (!Number.isInteger(cents) || cents < MIN_PRICE_CENTS || cents >= pack.priceCents) return `Sale prices are at least $${(MIN_PRICE_CENTS / 100).toFixed(2)} and lower than the normal price ($${(pack.priceCents / 100).toFixed(2)})`;
  }
  return null;
}

/** The saved sale, or null when there is none or it is damaged. */
export function cleanSale(v: unknown): Sale | null {
  const o = (v ?? {}) as Partial<Record<keyof Sale, unknown>>;
  if (typeof o.title !== 'string' || typeof o.startsAt !== 'string' || typeof o.endsAt !== 'string' || !o.prices || typeof o.prices !== 'object') return null;
  const s: Sale = { title: o.title, startsAt: o.startsAt, endsAt: o.endsAt, prices: { ...(o.prices as Record<string, number>) } };
  return saleProblem(s) ? null : s;
}
export const saleRuns = (s: Sale | null, now: number): s is Sale => !!s && Date.parse(s.startsAt) <= now && now < Date.parse(s.endsAt);
/** What a pack costs at a moment, in cents. */
export const packPrice = (pack: PointPack, sale: Sale | null, now: number): number => (saleRuns(sale, now) ? sale.prices[pack.id] ?? pack.priceCents : pack.priceCents);
/** Biggest discount in the sale, in %. */
export const saleTop = (s: Sale): number => Math.max(...Object.entries(s.prices).map(([id, c]) => { const p = POINT_PACKS.find((x) => x.id === id); return p ? Math.round((1 - c / p.priceCents) * 100) : 0; }));

// ---------------- several sales, planned ahead ----------------
/** `game_settings` key "sale" holds {sales: [...]}; before the holiday planner it held one sale. */
export const MAX_SALES = 20;
export function cleanSales(v: unknown): Sale[] {
  const list = (v as { sales?: unknown } | null)?.sales;
  return (Array.isArray(list) ? list : [v]).map(cleanSale).filter((s): s is Sale => !!s).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)).slice(0, MAX_SALES);
}
export const currentSale = (list: readonly Sale[], now: number): Sale | null => list.find((s) => saleRuns(s, now)) ?? null;
/** First problem of the whole plan, or null. Two sales never run at the same time, so the price is always clear. */
export function salesProblem(list: readonly Sale[]): string | null {
  if (list.length > MAX_SALES) return `At most ${MAX_SALES} planned sales`;
  for (const s of list) { const p = saleProblem(s); if (p) return list.length > 1 ? `${s.title || 'Sale'}: ${p}` : p; }
  const sorted = [...list].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  for (let i = 1; i < sorted.length; i++) if (Date.parse(sorted[i].startsAt) < Date.parse(sorted[i - 1].endsAt)) return `“${sorted[i].title}” and “${sorted[i - 1].title}” would run at the same time`;
  return null;
}
/** All packs cheaper by a share, in cents. */
export const pricesAt = (pct: number): Record<string, number> => Object.fromEntries(POINT_PACKS.map((p) => [p.id, Math.max(MIN_PRICE_CENTS, Math.round(p.priceCents * (1 - pct / 100)))]));

/** A suggestion for the planner: from the start of `from` to the start of `to`. */
export interface Holiday { name: string; title: string; from: string; to: string; pct: number }
const DAY = 86_400_000;
const LUNAR = ['2027-02-06', '2028-01-26', '2029-02-13', '2030-02-03', '2031-01-23'];
/** The next time of every holiday, soonest first. `today` = "2026-12-28". */
export function holidays(today: string): Holiday[] {
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  const at = Date.parse(`${today}T00:00:00Z`);
  const year = Number(today.slice(0, 4));
  const every = (name: string, pct: number, days: (y: number) => [number, number] | null): Holiday[] => {
    for (const y of [year - 1, year, year + 1]) { const d = days(y); if (d && d[1] > at) return [{ name, title: `${name} sale`, from: iso(d[0]), to: iso(d[1]), pct }]; }
    return [];
  };
  const fixed = (month: number, day: number, length: number) => (y: number): [number, number] => { const t = Date.UTC(y, month - 1, day); return [t, t + length * DAY]; };
  const blackFriday = (y: number): [number, number] => { const first = new Date(Date.UTC(y, 10, 1)).getUTCDay(); const t = Date.UTC(y, 10, 1 + ((4 - first + 7) % 7) + 22); return [t, t + 4 * DAY]; };
  const lunar = (y: number): [number, number] | null => { const d = LUNAR.find((x) => x.startsWith(String(y))); if (!d) return null; const t = Date.parse(`${d}T00:00:00Z`); return [t - DAY, t + 3 * DAY]; };
  const week = new Date(at).getUTCDay();
  const saturday = at + (week === 0 ? -1 : 6 - week) * DAY;
  return [
    { name: 'Weekend', title: 'Weekend sale', from: iso(saturday), to: iso(saturday + 2 * DAY), pct: 10 },
    ...every('New Year', 30, fixed(12, 31, 3)), ...every('Lunar New Year', 30, lunar), ...every('Valentine’s Day', 10, fixed(2, 13, 3)),
    ...every('Halloween', 30, fixed(10, 30, 3)), ...every('Black Friday', 50, blackFriday), ...every('Christmas', 30, fixed(12, 24, 3)),
  ].sort((a, b) => a.from.localeCompare(b.from));
}
