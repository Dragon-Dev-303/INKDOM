/**
 * The world map (GDD §7, §9, §12): World → Region → City (10 buildings) → Building. The map itself
 * is fixed data made here (no level data: hub pages load it too); who holds what is stored in the database (`buildings`, `sieges`,
 * `city_wonders`). Pure: used by the web app, the game server and the tests.
 *
 * Private worlds use their own small map. Their city and building ids start with "<world id>~".
 */
import type { AiLevel, MapId } from '@/game/sim/types';

export const BUILDINGS_PER_CITY = 10;
export const GOVERNANCE_THRESHOLD = 6;
export const FULL_CONTROL_THRESHOLD = 10;
export const GLOBAL_WORLD = 'prime';

export type BuildingArchetype =
  | 'apartment' | 'office' | 'factory' | 'hospital' | 'police-station' | 'laboratory' | 'tower' | 'command-center';

/** `map` = the battlefield a siege of this building is fought in. */
export const BUILDING_ARCHETYPES: Record<BuildingArchetype, { label: string; icon: string; trait: string; map: MapId; /** Fighting floors of that map (checked by tests). */ floors: number }> = {
  apartment: { label: 'Apartment', icon: '🏠', trait: 'Six floors of small rooms: close-quarters fights', map: 'hotel', floors: 6 },
  office: { label: 'Office', icon: '🏢', trait: 'Wide open floors and glass; long sight lines', map: 'office', floors: 5 },
  factory: { label: 'Factory', icon: '🏭', trait: 'Three very wide floors: bring a gun', map: 'warehouse', floors: 3 },
  hospital: { label: 'Hospital', icon: '🏥', trait: 'Long corridors on open floors', map: 'office', floors: 5 },
  'police-station': { label: 'Police station', icon: '🚓', trait: 'Compact floors with a ladder at the back', map: 'tower', floors: 4 },
  laboratory: { label: 'Laboratory', icon: '🧪', trait: 'Bedroom-sized labs over a wide lobby', map: 'hotel', floors: 6 },
  tower: { label: 'Tower', icon: '🗼', trait: 'Eight floors, tall and narrow; the roof is hard to reach', map: 'skyscraper', floors: 8 },
  'command-center': { label: 'Command center', icon: '🛰', trait: 'Thick walls and heavy doors', map: 'castle', floors: 4 },
};

export type WonderType = 'command-tower' | 'research-lab' | 'shield-generator' | 'transport-hub';
export const WONDER_TYPES: readonly WonderType[] = ['command-tower', 'research-lab', 'shield-generator', 'transport-hub'];
export const WONDERS: Record<WonderType, { name: string; icon: string; effect: string }> = {
  'command-tower': { name: 'Command tower', icon: '📡', effect: 'Computer defenders in this city fight one level better' },
  'research-lab': { name: 'Research laboratory', icon: '🔬', effect: 'Buildings in this city earn 15% more' },
  'shield-generator': { name: 'Shield generator', icon: '🛡', effect: 'Once a week: protect one building in this city for 24 hours' },
  'transport-hub': { name: 'Transport hub', icon: '🚁', effect: 'Upgrades, repairs and garrison bots in this city cost 20% less' },
};

export interface RegionDef { id: string; name: string; box: { x: number; y: number; w: number; h: number }; cityIds: string[] }
export interface CityDef { id: string; regionId: string; name: string; isCapital: boolean; pos: { x: number; y: number }; buildingIds: string[] }
export interface BuildingDef { id: string; cityId: string; name: string; archetype: BuildingArchetype; map: MapId; floors: number; /** Weekly attack time (UTC). */ window: AttackWindow }
export interface AttackWindow { weekday: number; startHourUtc: number; durationHours: number }
export interface WorldDef { regions: RegionDef[]; cities: CityDef[]; buildings: BuildingDef[] }

// ---------------- seeded generator: the same map everywhere, always ----------------
export function hashSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
function seeded(key: string) {
  let a = hashSeed(key);
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)), pick: <T>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length)] };
}

const PRIME_REGIONS = [
  { id: 'northreach', name: 'Northreach', box: { x: 20, y: 20, w: 470, h: 280 }, cities: ['Quillport', 'Inkwell', 'Blotmoor'] },
  { id: 'glass-coast', name: 'Glass Coast', box: { x: 510, y: 20, w: 470, h: 280 }, cities: ['Nibhaven', 'Sketchford', 'Scrawlton'] },
  { id: 'ashmarsh', name: 'Ashmarsh', box: { x: 20, y: 320, w: 470, h: 280 }, cities: ['Penumbra', 'Graphite Ridge', 'Vellum'] },
  { id: 'iron-basin', name: 'Iron Basin', box: { x: 510, y: 320, w: 470, h: 280 }, cities: ['Smudge Hollow', 'Parchment Bay', 'Charcoal Keep'] },
];
const PRIVATE_REGIONS = [{ id: 'quiet-cove', name: 'Quiet Cove', box: { x: 20, y: 20, w: 960, h: 580 }, cities: ['Linewater', 'Stencil Point'] }];
const STREETS = ['Margin', 'Serif', 'Gutter', 'Kerning', 'Folio', 'Ledger', 'Spine', 'Baseline', 'Ascender', 'Ink', 'Draft', 'Cursive'];
const ARCHETYPES = Object.keys(BUILDING_ARCHETYPES) as BuildingArchetype[];

function build(regions: typeof PRIME_REGIONS, prefix: string): WorldDef {
  const out: WorldDef = { regions: [], cities: [], buildings: [] };
  for (const rd of regions) {
    const region: RegionDef = { id: rd.id, name: rd.name, box: rd.box, cityIds: [] };
    rd.cities.forEach((name, c) => {
      const plain = name.toLowerCase().replace(/\s+/g, '-');
      const r = seeded(`city:${plain}`);
      const city: CityDef = {
        id: prefix + plain, regionId: rd.id, name, isCapital: c === 0, buildingIds: [],
        pos: { x: Math.round(rd.box.x + rd.box.w * (0.2 + 0.3 * c) + r.int(-20, 20)), y: Math.round(rd.box.y + rd.box.h * (c % 2 === 0 ? 0.42 : 0.7) + r.int(-15, 15)) },
      };
      const used = new Set<string>();
      for (let b = 1; b <= BUILDINGS_PER_CITY; b++) {
        const br = seeded(`building:${plain}-${b}`);
        const archetype: BuildingArchetype = b === 1 && city.isCapital ? 'command-center' : ARCHETYPES[br.int(0, ARCHETYPES.length - 2)];
        let street = br.pick(STREETS);
        while (used.has(street)) street = STREETS[(STREETS.indexOf(street) + 1) % STREETS.length];
        used.add(street);
        const { label, map, floors } = BUILDING_ARCHETYPES[archetype];
        const id = `${city.id}-${b}`;
        out.buildings.push({
          id, cityId: city.id, name: `${street} St. ${label}`, archetype, map, floors,
          window: { weekday: br.int(0, 6), startHourUtc: br.pick([12, 16, 18, 19, 20]), durationHours: br.pick([2, 2, 3]) },
        });
        city.buildingIds.push(id);
      }
      region.cityIds.push(city.id);
      out.cities.push(city);
    });
    out.regions.push(region);
  }
  return out;
}

let prime: WorldDef | null = null;
const privates = new Map<string, WorldDef>();
export const isPrivateWorldId = (id: string) => /^w[a-z0-9]{6}$/.test(id);

/** The map of a world, or null for an impossible id. Whether the player may see it is up to the database. */
export function worldDef(id: string): WorldDef | null {
  if (id === GLOBAL_WORLD) return (prime ??= build(PRIME_REGIONS, ''));
  if (!isPrivateWorldId(id)) return null;
  let w = privates.get(id);
  if (!w) {
    if (privates.size > 500) privates.clear();
    privates.set(id, (w = build(PRIVATE_REGIONS, `${id}~`)));
  }
  return w;
}

/** World a city or building id belongs to. */
export const worldOf = (id: string): string => (id.includes('~') ? id.slice(0, id.indexOf('~')) : GLOBAL_WORLD);
export const findCity = (id: string): CityDef | null => worldDef(worldOf(id))?.cities.find((c) => c.id === id) ?? null;
export const findBuilding = (id: string): BuildingDef | null => worldDef(worldOf(id))?.buildings.find((b) => b.id === id) ?? null;

// ---------------- control ----------------
export type ControlLevel = 'full' | 'governed' | 'contested' | 'free';
export interface CityControl {
  /** Buildings held per team id ('' = unclaimed). */
  counts: Record<string, number>;
  /** Team holding at least GOVERNANCE_THRESHOLD buildings, if any. */
  controllerId: string | null;
  level: ControlLevel;
}

export function computeControl(owners: (string | null)[]): CityControl {
  const counts: Record<string, number> = {};
  for (const o of owners) counts[o ?? ''] = (counts[o ?? ''] ?? 0) + 1;
  const [best] = Object.entries(counts).filter(([id]) => id).sort((a, b) => b[1] - a[1]);
  if (!best) return { counts, controllerId: null, level: 'free' };
  if (best[1] >= FULL_CONTROL_THRESHOLD) return { counts, controllerId: best[0], level: 'full' };
  if (best[1] >= GOVERNANCE_THRESHOLD) return { counts, controllerId: best[0], level: 'governed' };
  return { counts, controllerId: null, level: 'contested' };
}

// ---------------- attack times ----------------
const HOUR = 3_600_000;
export interface WindowState { open: boolean; /** Closing time when open, next opening otherwise (epoch ms). */ changesAt: number }

/** Is the weekly attack time running, and when does that change? */
export function windowAt(w: AttackWindow, now: number): WindowState {
  const d = new Date(now);
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  // Last week's window may still run past midnight.
  for (const week of [-7, 0, 7]) {
    const start = midnight + (w.weekday - d.getUTCDay() + week) * 24 * HOUR + w.startHourUtc * HOUR;
    const end = start + w.durationHours * HOUR;
    if (now < start) return { open: false, changesAt: start };
    if (now < end) return { open: true, changesAt: end };
  }
  return { open: false, changesAt: now };
}

// ---------------- strength of the defence ----------------
/** Overall rating 0–100 shown on the map. */
export const defenceRating = (b: { defence: number; repair: number; garrison: number }) => Math.round(b.defence * 6 + b.garrison * 6 + b.repair * 0.22);

const AI: readonly AiLevel[] = ['EASY', 'NORMAL', 'HARD'];
/** How well computer defenders fight: defence 1–3 easy, 4–7 normal, 8–10 hard; one less in a ruin, one more with a command tower. */
export function defenceAi(b: { defence: number; repair: number }, tower: boolean): AiLevel {
  const base = b.defence >= 8 ? 2 : b.defence >= 4 ? 1 : 0;
  return AI[Math.max(0, Math.min(2, base + (tower ? 1 : 0) - (b.repair < 40 ? 1 : 0)))];
}
