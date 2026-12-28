import type { WeaponId } from '../sim/types';
import { getCharacter, type ArmsRule } from './characters';
import { weaponAllowed, type RoomTypeDef, roomWeapon } from './rooms';
import { getWeapon, WEAPONS } from './weapons';

/**
 * What a fighter type may carry (CharacterDef.arms), in one place for the simulation, the server
 * and the menus. Bare hands are always allowed, and a fighter without a type may carry everything.
 * The house rule of a room comes first: where only guns are allowed, a warrior is lent one.
 * A mage never carries anything.
 */
const fits = (a: ArmsRule, w: WeaponId): boolean => {
  const d = getWeapon(w);
  return !!a.also?.includes(w) || (!!d.cls && a.classes.includes(d.cls) && !a.without?.includes(d.base));
};
const unarmed = (a: ArmsRule) => !a.classes.length && !a.also?.length;

/** By type alone, whatever the room. */
export function typeAllows(character: string | null | undefined, w: WeaponId): boolean {
  const a = getCharacter(character)?.arms;
  return !a || w === 'FISTS' || fits(a, w);
}

export function mayUse(character: string | null | undefined, room: RoomTypeDef, w: WeaponId): boolean {
  if (!weaponAllowed(room, w)) return false;
  if (typeAllows(character, w)) return true;
  const a = getCharacter(character)!.arms;
  return !unarmed(a) && room.weapons !== 'none' && !WEAPONS.some((x) => x.id !== 'FISTS' && weaponAllowed(room, x.id) && fits(a, x.id));
}

/** The weapon somebody brings: their own when room and type allow it, otherwise one of their type. */
export function weaponFor(character: string | null | undefined, room: RoomTypeDef, w: WeaponId): WeaponId {
  const own = roomWeapon(room, w);
  if (mayUse(character, room, own)) return own;
  const a = getCharacter(character)!.arms;
  const kind = getWeapon(own).kind;
  const can = a.first.filter((x) => mayUse(character, room, x));
  return can.find((x) => getWeapon(x).kind === kind) ?? can[0] ?? 'FISTS';
}
