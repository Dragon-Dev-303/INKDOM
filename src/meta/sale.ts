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
