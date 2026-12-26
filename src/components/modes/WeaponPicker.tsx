import { getRoomType, weaponAllowed } from '@/game/config/rooms';
import { getWeapon, WEAPON_GROUPS } from '@/game/config/weapons';
import type { WeaponId } from '@/game/sim/types';
import css from './modes.module.css';

type RoomType = ReturnType<typeof getRoomType>;
const groupsOf = (room: RoomType) => WEAPON_GROUPS.map((g) => ({ ...g, weapons: g.weapons.filter((w) => weaponAllowed(room, w.id)) })).filter((g) => g.weapons.length);

/** <option>s of a weapon <select>, grouped by class. */
export function WeaponOptions({ room }: { room: RoomType }) {
  return (
    <>
      {weaponAllowed(room, 'FISTS') && <option value="FISTS">{getWeapon('FISTS').icon} {getWeapon('FISTS').name}</option>}
      {groupsOf(room).map((g) => (
        <optgroup key={g.id} label={g.name}>
          {g.weapons.map((w) => <option key={w.id} value={w.id}>{w.icon} {w.name}</option>)}
        </optgroup>
      ))}
    </>
  );
}

/** Weapon buttons: first the class, then the weapons in it. */
export function WeaponButtons({ room, weapon, label, onPick }: { room: RoomType; weapon: WeaponId; label: string; onPick: (w: WeaponId) => void }) {
  const groups = groupsOf(room);
  const def = getWeapon(weapon);
  const open = groups.find((g) => g.id === def.cls);
  return (
    <>
      <div className={css.weapons} role="group" aria-label={`Weapon class for ${label}`}>
        {weaponAllowed(room, 'FISTS') && <button type="button" className={css.miniBtn} aria-pressed={weapon === 'FISTS'} onClick={() => onPick('FISTS')}>{getWeapon('FISTS').icon} {getWeapon('FISTS').name}</button>}
        {groups.map((g) => (
          <button key={g.id} type="button" className={css.miniBtn} aria-pressed={g === open} onClick={() => { if (g !== open) onPick(g.weapons[0].id); }}>{g.icon} {g.name}</button>
        ))}
      </div>
      {open && (
        <div className={css.weapons} role="group" aria-label={`Weapon for ${label}`}>
          {open.weapons.map((w) => (
            <button key={w.id} type="button" className={css.miniBtn} aria-pressed={weapon === w.id} title={w.blurb} onClick={() => onPick(w.id)}>{w.name}</button>
          ))}
        </div>
      )}
      <p className={css.hint}>{def.blurb}</p>
    </>
  );
}
