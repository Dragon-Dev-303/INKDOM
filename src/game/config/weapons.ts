import type { WeaponId } from '../sim/types';
import { ARSENAL, CLASSES, type ArsenalRow, type BaseWeapon, type GunLook, type GunSpec, type MeleeLook, type MeleeSpec, type WeaponClass } from './arsenal';

/**
 * Every weapon a fighter or bot can carry, made from config/arsenal.ts. The strikes and shots
 * themselves are moves (combat/moves.ts, `requires.weapons` = base weapons).
 */
export interface GunDef extends GunSpec {
  /** Distance the AI likes to shoot from. */
  idealRange: number;
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  icon: string;
  kind: 'unarmed' | 'melee' | 'gun';
  /** The weapon whose attacks and animations it uses. */
  base: BaseWeapon;
  cls: WeaponClass | null;
  /** Drawn length from the hand, game units at scale 1. */
  length: number;
  /** Price in round matches. */
  price: number;
  /** One line for the menus. */
  blurb: string;
  gun?: GunDef;
  melee?: MeleeSpec;
  /** Own shape; omitted = drawn as the base weapon. */
  look?: GunLook | MeleeLook;
}

/** Distance the AI likes to shoot from, per base weapon. */
const IDEAL: Partial<Record<BaseWeapon, number>> = { PISTOL: 5, SMG: 4, SHOTGUN: 2.2, SNIPER: 9, ROCKET: 6 };

const FISTS: WeaponDef = { id: 'FISTS', name: 'Fists', icon: '👊', kind: 'unarmed', base: 'FISTS', cls: null, length: 0, price: 0, blurb: 'Fast punches, kicks and elbows.' };
const define = (r: ArsenalRow<WeaponId>): WeaponDef => {
  const { gun, ...rest } = r;
  return { ...rest, kind: gun ? 'gun' : 'melee', ...(gun ? { gun: { ...gun, idealRange: (IDEAL[r.base] ?? 4) * Math.max(0.7, Math.min(1.4, gun.range)) } } : {}) };
};
export const WEAPONS: readonly WeaponDef[] = [FISTS, ...ARSENAL.map(define)];

const BY_ID = new Map(WEAPONS.map((w) => [w.id, w]));
export const getWeapon = (id: WeaponId): WeaponDef => BY_ID.get(id) ?? WEAPONS[0];
export const baseOf = (id: WeaponId): BaseWeapon => getWeapon(id).base;
export const gunOf = (id: WeaponId): GunDef | null => getWeapon(id).gun ?? null;
export const magOf = (id: WeaponId): number => gunOf(id)?.mag ?? 0;
export const MELEE_IDS: readonly WeaponId[] = WEAPONS.filter((w) => w.kind === 'melee').map((w) => w.id);
export const GUN_IDS: readonly WeaponId[] = WEAPONS.filter((w) => w.kind === 'gun').map((w) => w.id);
export const weaponsOf = (cls: WeaponClass): readonly WeaponDef[] => WEAPONS.filter((w) => w.cls === cls);
/** For menus: the classes with their weapons, after the bare hands. */
export const WEAPON_GROUPS: readonly { id: WeaponClass; name: string; icon: string; kind: 'gun' | 'melee'; weapons: readonly WeaponDef[] }[] =
  CLASSES.map((c) => ({ ...c, weapons: weaponsOf(c.id) }));
