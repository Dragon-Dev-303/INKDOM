import type { AttackWindow } from './world';
import { computeControl, defenceRating, findBuilding, findCity, GLOBAL_WORLD, windowAt, worldDef, worldOf, WONDER_TYPES, type BuildingDef, type CityControl, type CityDef, type RegionDef, type WonderType } from './world';
import { DEFAULT_ECONOMY } from './economy';
import type { BuildingState, FactionCard, LiveSiege, WonderState, WorldData } from './types';

/** The fixed map joined with what the database knows, ready for the screens. */
export interface BuildingView { def: BuildingDef; state: BuildingState; owner: FactionCard | null; rating: number; siege: LiveSiege | null; attack: AttackState }
export type AttackState =
  | { kind: 'free' } | { kind: 'open'; until: number | null } | { kind: 'closed'; opens: number } | { kind: 'shielded'; until: number };
export interface CityView { def: CityDef; region: RegionDef; buildings: BuildingView[]; control: CityControl; controller: FactionCard | null; wonders: (WonderState & { type: WonderType })[] }

const FRESH = { owner: null, captured_by: null, captured_at: null, defence: 1, repair: 100, garrison: 1, shield_until: null };
/** The map while there is no database: nobody holds anything. */
export const emptyWorld = (now: number): WorldData => ({ worlds: [], found: true, factions: [], buildings: [], wonders: [], sieges: [], me: null, economy: { ...DEFAULT_ECONOMY }, now, online: false });

/** Private worlds have no attack times, and the admin can switch them off everywhere. */
const always = (d: WorldData, id: string) => worldOf(id) !== GLOBAL_WORLD || !d.economy.attackWindows;
function attackState(d: WorldData, id: string, s: BuildingState, w: AttackWindow): AttackState {
  if (s.shield_until && Date.parse(s.shield_until) > d.now) return { kind: 'shielded', until: Date.parse(s.shield_until) };
  if (!s.owner) return { kind: 'free' };
  if (always(d, id)) return { kind: 'open', until: null };
  const t = windowAt(w, d.now);
  return t.open ? { kind: 'open', until: t.changesAt } : { kind: 'closed', opens: t.changesAt };
}

export function viewBuilding(d: WorldData, def: BuildingDef): BuildingView {
  const state = d.buildings.find((b) => b.id === def.id) ?? { id: def.id, ...FRESH };
  return { def, state, owner: d.factions.find((f) => f.id === state.owner) ?? null, rating: defenceRating(state), siege: d.sieges.find((s) => s.building_id === def.id) ?? null, attack: attackState(d, def.id, state, def.window) };
}

export function viewCity(d: WorldData, id: string): CityView | null {
  const def = findCity(id);
  const world = worldDef(worldOf(id));
  if (!def || !world) return null;
  const buildings = def.buildingIds.map((b) => viewBuilding(d, findBuilding(b)!));
  const control = computeControl(buildings.map((b) => b.state.owner));
  return {
    def, region: world.regions.find((r) => r.id === def.regionId)!, buildings, control, controller: d.factions.find((f) => f.id === control.controllerId) ?? null,
    wonders: WONDER_TYPES.map((type) => d.wonders.find((w) => w.city_id === id && w.type === type) ?? { city_id: id, type, progress: 0, built_at: null, used_at: null }),
  };
}

export const viewWorld = (d: WorldData, id: string): { region: RegionDef; cities: CityView[] }[] =>
  (worldDef(id)?.regions ?? []).map((region) => ({ region, cities: region.cityIds.map((c) => viewCity(d, c)!) }));

/** What the player's team may do here, and why not. */
export type SiegeOffer = { ok: true } | { ok: false; why: string };
export function siegeOffer(d: WorldData, b: BuildingView, rankOf: (role: string) => number): SiegeOffer {
  const no = (why: string): SiegeOffer => ({ ok: false, why });
  if (!d.online) return no('This server has no database yet, so buildings cannot change hands.');
  if (!d.me) return no('Join or create a team to attack buildings.');
  if (b.state.owner === d.me.faction) return no('This building belongs to your team.');
  if (b.siege) return no('A siege is already running here.');
  if (rankOf(d.me.role) < 3) return no('Officers and higher ranks start sieges. Ask one of them.');
  if (b.attack.kind === 'shielded') return no('The building is protected right now.');
  if (b.attack.kind === 'closed') return no('Its weekly attack time has not started.');
  if (b.state.owner && d.me.allies.includes(b.state.owner)) return no('The owner is your ally.');
  return { ok: true };
}
/** Side of the player in a running siege, or null. */
export function sideIn(d: WorldData, s: LiveSiege): 'attacker' | 'defender' | null {
  if (!d.me) return null;
  if (s.attacker === d.me.faction) return 'attacker';
  if (s.defender === d.me.faction) return 'defender';
  const [a, b] = [d.me.allies.includes(s.attacker), !!s.defender && d.me.allies.includes(s.defender)];
  return a === b ? null : a ? 'attacker' : 'defender';
}
