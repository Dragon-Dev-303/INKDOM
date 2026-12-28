import { allowedBlades } from '../combat/blades';
import { mayUse } from '../config/limits';
import { getRoomType } from '../config/rooms';
import { STYLE_IDS, type StyleId } from '../config/styles';
import { GUN_IDS, getWeapon, gunOf, magOf, MELEE_IDS } from '../config/weapons';
import { inRounds } from './arms';
import { isAlive } from './combat';
import { orderWeapon } from './rounds';
import { WEAPON_IDS, type Fighter, type GameEvent, type MatchState, type WeaponId } from './types';

/**
 * Changing gear during the battle: every player can take another weapon or gun, put it away
 * (bare hands), or switch the fighting method. An order is one small number (InputFrame.gear):
 * WEAPON_IDS first, then STYLE_IDS. It waits until the fighter has a hand free. Runs on the
 * server only; online clients see the result in the snapshots.
 */
export const gearOfWeapon = (w: WeaponId): number => 1 + WEAPON_IDS.indexOf(w);
export const gearOfStyle = (s: StyleId): number => 1 + WEAPON_IDS.length + STYLE_IDS.indexOf(s);
export const GEAR_MAX = WEAPON_IDS.length + STYLE_IDS.length;

export type GearItem = { weapon: WeaponId; style?: undefined } | { style: StyleId; weapon?: undefined };
export function gearItem(n: number): GearItem | null {
  if (!Number.isInteger(n) || n < 1 || n > GEAR_MAX) return null;
  return n <= WEAPON_IDS.length ? { weapon: WEAPON_IDS[n - 1] } : { style: STYLE_IDS[n - 1 - WEAPON_IDS.length] };
}

/** Is this item offered in the room of this match, and to this type of fighter? */
export function gearAllowed(state: MatchState, n: number, f?: Fighter): boolean {
  // Stories hand out the weapons.
  if (state.config.rules.objective === 'STORY') return false;
  const it = gearItem(n);
  const { blades } = state.config.rules;
  if (blades) return it?.weapon !== undefined && allowedBlades(blades).includes(it.weapon);
  return !!it && (it.style !== undefined || mayUse(f?.character, getRoomType(state.config.rules.room), it.weapon));
}

/** An order is forgotten when it could not be carried out for this long. */
const PATIENCE_TICKS = 90;

function draw(f: Fighter, weapon: WeaponId, tick: number): void {
  // A gun remembers its rounds; an empty one starts reloading when it is in the hand again.
  if (gunOf(f.weapon)) f.rounds[f.weapon] = f.ammo;
  f.weapon = weapon;
  const gun = gunOf(weapon);
  f.ammo = f.rounds[weapon] ?? magOf(weapon);
  f.reloadAt = gun && f.ammo < gun.mag ? tick + gun.reloadTicks : 0;
  f.aim = 0;
}

/** Take new orders and carry out the ones whose fighter is free. `orders[fighter id]` = InputFrame.gear. */
export function tickGear(state: MatchState, orders: readonly number[], events: GameEvent[]): void {
  for (const f of state.fighters) {
    if (!f.isBoss) continue;
    const order = orders[f.id] ?? 0;
    const wanted = order > 0 ? gearItem(order)?.weapon : undefined;
    // Round matches: only what you own, or can pay for now.
    const mine = !wanted || !inRounds(state) || (gearAllowed(state, order, f) && orderWeapon(state, f.playerIndex, wanted, events));
    if (order > 0 && mine && gearAllowed(state, order, f)) { f.wantGear = order; f.wantUntil = state.tick + PATIENCE_TICKS; }
    if (!f.wantGear) continue;
    // Somebody who is down gets it when back on their feet.
    if (!isAlive(f)) { f.wantUntil = state.tick + PATIENCE_TICKS; continue; }
    if (state.tick > f.wantUntil) { f.wantGear = 0; continue; }
    if (f.action !== 'NONE' || f.carry >= 0 || f.hitstop > 0) continue;
    const it = gearItem(f.wantGear)!;
    f.wantGear = 0;
    if (it.weapon !== undefined ? it.weapon === f.weapon : it.style === (f.style ?? 'street')) continue;
    if (it.weapon !== undefined) draw(f, it.weapon, state.tick);
    else f.style = it.style;
    events.push({ type: 'GEAR', fighter: f.id, gear: it.weapon !== undefined ? gearOfWeapon(it.weapon) : gearOfStyle(it.style) });
  }
}

const CPU_EVERY = 45;
const LONG_GUNS = GUN_IDS.filter((g) => ['pistol', 'smg', 'rifle', 'shotgun', 'sniper'].includes(getWeapon(g).cls!));

/** Computer bosses change too: a gun for distance, something heavy (or a loaded magazine) up close. */
export function cpuGear(state: MatchState): number[] {
  const orders: number[] = [];
  if (state.config.rules.objective === 'TRAINING' || state.config.rules.objective === 'STORY' || state.config.rules.blades) return orders;
  const room = getRoomType(state.config.rules.room);
  if (room.weapons !== 'all' && room.weapons !== 'gun') return orders;
  for (const f of state.fighters) {
    if (!f.isBoss || !isAlive(f) || state.config.players[f.playerIndex]?.controller !== 'CPU') continue;
    if ((state.playTicks + f.id * 11) % CPU_EVERY !== 0) continue;
    let near = Infinity;
    for (const o of state.fighters) if (o.team !== f.team && isAlive(o) && o.floor === f.floor) near = Math.min(near, Math.abs(o.pos.x - f.pos.x));
    if (near === Infinity) continue;
    const kind = getWeapon(f.weapon).kind;
    const can = (w: WeaponId) => mayUse(f.character, room, w);
    const turn = f.stats.kos + f.stats.deaths + f.playerIndex;
    if (kind === 'gun' && f.ammo === 0 && near < 3) {
      const loaded = GUN_IDS.filter((g) => g !== f.weapon && getWeapon(g).base !== 'ROCKET' && f.rounds[g] !== 0 && can(g));
      const melee = MELEE_IDS.filter(can);
      const pool = melee.length ? melee : loaded;
      const pick = pool[turn % Math.max(1, pool.length)];
      if (pick) orders[f.id] = gearOfWeapon(pick);
    } else if (kind !== 'gun' && near > 6 && near < 12) {
      const guns = LONG_GUNS.filter(can);
      if (guns.length) orders[f.id] = gearOfWeapon(guns[turn % guns.length]);
    }
  }
  return orders;
}
