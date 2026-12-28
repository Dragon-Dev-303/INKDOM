import { allowedBlades, SKILL_KEYS, skillsOf, SPELLS, type Book, type SkillKey } from '@/game/combat/blades';
import { controlLabels, DEFAULT_BINDINGS } from '@/game/config/controls';
import { getWeapon } from '@/game/config/weapons';
import { isLanHost } from '@/game/net/OnlineClient';
import type { BladeRule, WeaponId } from '@/game/sim/types';
import css from './modes.module.css';

/** Every blade on a test computer or the home network; the standard knife on the internet site. */
export const bladesHere = (): BladeRule => (typeof window !== 'undefined' && isLanHost(window.location.hostname) ? 'ALL' : 'DEFAULT');

const L = controlLabels(DEFAULT_BINDINGS.solo);
const KEY: Record<SkillKey, string> = { P: L.punch, K: L.kick, L: `${L.block} (tap)`, W: L.weapon, H: L.heavy, S: L.special };

/** <option>s with the blades that may be used here. */
export function BladeOptions({ rule }: { rule: BladeRule }) {
  return <>{allowedBlades(rule).map((w) => <option key={w} value={w}>{getWeapon(w).icon} {getWeapon(w).name}</option>)}</>;
}

/** Blade buttons and the six skills of the chosen one. */
export function BladeButtons({ rule, weapon, label, onPick }: { rule: BladeRule; weapon: WeaponId; label: string; onPick: (w: WeaponId) => void }) {
  return (
    <>
      <div className={css.weapons} role="group" aria-label={`Blade for ${label}`}>
        {allowedBlades(rule).map((w) => (
          <button key={w} type="button" className={css.miniBtn} aria-pressed={weapon === w} onClick={() => onPick(w)}>{getWeapon(w).icon} {getWeapon(w).name}</button>
        ))}
      </div>
      <SkillList weapon={weapon} />
    </>
  );
}

export function SkillList({ weapon }: { weapon: WeaponId }) {
  const set = skillsOf(weapon);
  return set && <BookList set={set} />;
}

/** Both spell books of the mage. */
export function SpellList() {
  return (
    <>
      <div className={css.sectionLabel}>✨ Standing</div>
      <BookList set={SPELLS[0]} />
      <div className={css.sectionLabel}>✨ Hold {L.down} (crouch) and press</div>
      <BookList set={SPELLS[1]} />
    </>
  );
}

function BookList({ set }: { set: Book }) {
  return (
    <ul className={css.rules} style={{ marginBottom: 14 }}>
      {SKILL_KEYS.map((k) => {
        const m = set[k];
        const cost = m.cost?.energy ? ` ${m.cost.energy} energy.` : m.cost?.stamina ? ` ${m.cost.stamina} stamina.` : '';
        return <li key={k}><b>{KEY[k]}: {m.name}.</b> {m.description}{cost}</li>;
      })}
    </ul>
  );
}
