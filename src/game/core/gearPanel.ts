import { allowedBlades } from '../combat/blades';
import { castsSpells } from '../combat/blades';
import { mayUse } from '../config/limits';
import { getRoomType } from '../config/rooms';
import { getStyle, STYLE_IDS } from '../config/styles';
import { getWeapon, GUN_IDS, MELEE_IDS } from '../config/weapons';
import { gearItem, gearOfStyle, gearOfWeapon } from '../sim/gear';
import type { Fighter, InputFrame, MatchState, WeaponId } from '../sim/types';
import type { BattleShop } from './battleShop';

export type GearRow = 'method' | 'melee' | 'gun' | 'hands';
const ROW_NAMES: Record<GearRow, string> = { method: 'Method', melee: 'Weapon', gun: 'Gun', hands: 'Bare hands' };
/** How long an order is shown as done while the server has not answered yet. */
const MEMORY_TICKS = 60;

/**
 * The gear panel of one player at this screen: fighting method, weapon, gun or bare hands. The
 * battle goes on while it is open: up/down choose a row, punch takes the next item, kick the one
 * before, number keys do both at once. Only the order reaches the simulation (InputFrame.gear).
 */
export class GearPanel {
  open = false;
  cursor = 0;
  private wasDown = false;
  private last: Partial<Record<GearRow, number>> = {};
  /** Asked for, but not seen in the match state yet. */
  private asked: { gear: number; until: number } | null = null;

  static fighter(state: MatchState, player: number): Fighter | undefined {
    return state.fighters.find((f) => f.isBoss && f.playerIndex === player);
  }

  /** Rows on offer in this room. */
  static rows(state: MatchState, f?: Fighter): GearRow[] {
    if (state.config.rules.blades) return ['melee'];
    const room = getRoomType(state.config.rules.room);
    const rows: GearRow[] = f && castsSpells(state.config.rules, f) ? [] : ['method'];
    if (MELEE_IDS.some((w) => mayUse(f?.character, room, w))) rows.push('melee');
    if (GUN_IDS.some((w) => mayUse(f?.character, room, w))) rows.push('gun');
    rows.push('hands');
    return rows;
  }

  private static items(state: MatchState, row: GearRow, f?: Fighter): number[] {
    const { blades } = state.config.rules;
    if (blades) return allowedBlades(blades).map(gearOfWeapon);
    if (row === 'method') return STYLE_IDS.map(gearOfStyle);
    if (row === 'hands') return [gearOfWeapon('FISTS')];
    return (row === 'melee' ? MELEE_IDS : GUN_IDS).filter((w) => mayUse(f?.character, getRoomType(state.config.rules.room), w)).map((w) => gearOfWeapon(w));
  }

  /** What the player holds, counting an order that is still on its way. */
  private held(state: MatchState, f: Fighter): { weapon: WeaponId; style: number } {
    const out = { weapon: f.weapon, style: gearOfStyle(f.style ?? 'street') };
    if (!this.asked) return out;
    const it = gearItem(this.asked.gear);
    const done = !it || (it.weapon !== undefined ? it.weapon === f.weapon : this.asked.gear === out.style);
    if (done || (state.tick > this.asked.until && f.action !== 'DEAD')) { this.asked = null; return out; }
    if (it.weapon !== undefined) out.weapon = it.weapon;
    else out.style = this.asked.gear;
    return out;
  }

  /** The rows as drawn: name, item and whether it is in use. */
  view(state: MatchState, player: number): { row: GearRow; name: string; item: string; icon: string; active: boolean }[] {
    const f = GearPanel.fighter(state, player);
    if (!f) return [];
    const now = this.held(state, f);
    return GearPanel.rows(state, f).map((row) => {
      const kind = getWeapon(now.weapon).kind;
      const active = row === 'method' || (row === 'hands' ? kind === 'unarmed' : row === kind);
      const g = row === 'method' ? now.style : active ? gearOfWeapon(now.weapon) : this.last[row] ?? GearPanel.items(state, row, f)[0];
      const it = gearItem(g)!;
      const def = it.weapon !== undefined ? getWeapon(it.weapon) : getStyle(it.style);
      return { row, name: ROW_NAMES[row], item: row === 'hands' ? 'nothing' : def.name, icon: def.icon, active };
    });
  }

  /** Take the panel's keys out of a frame. `number` = row typed (1 = first), 0 = none. */
  filter(state: MatchState, player: number, frame: InputFrame, toggle: boolean, number: number): InputFrame {
    const f = GearPanel.fighter(state, player);
    if (!f || state.phase !== 'PLAYING') { this.open = false; return frame; }
    if (toggle) this.open = !this.open;
    const downPressed = frame.down && !this.wasDown;
    this.wasDown = frame.down;
    if (!this.open) return frame;
    const rows = GearPanel.rows(state, f);
    const n = rows.length;
    if (frame.jumpPressed) this.cursor = (this.cursor + n - 1) % n;
    if (downPressed) this.cursor = (this.cursor + 1) % n;
    this.cursor = Math.min(this.cursor, n - 1);
    const typed = number >= 1 && number <= n;
    if (typed) this.cursor = number - 1;
    const step = frame.punchPressed || typed ? 1 : frame.kickPressed ? -1 : 0;
    const gear = step ? this.pick(state, f, rows[this.cursor], step) : 0;
    return { ...frame, up: false, down: false, jumpPressed: false, punchPressed: false, kickPressed: false, gear };
  }

  private pick(state: MatchState, f: Fighter, row: GearRow, step: 1 | -1): number {
    const now = this.held(state, f);
    const kind = getWeapon(now.weapon).kind;
    if (kind === 'melee' || kind === 'gun') this.last[kind] = gearOfWeapon(now.weapon);
    const items = GearPanel.items(state, row, f);
    const current = row === 'method' ? now.style : gearOfWeapon(now.weapon);
    const at = items.indexOf(current);
    // Coming from another row: first the item held there before.
    const gear = at < 0 ? this.last[row] ?? items[0] : items[(at + step + items.length) % items.length];
    this.asked = { gear, until: state.tick + MEMORY_TICKS };
    return gear;
  }
}

/** Both panels of a player: opening one closes the other. */
export function filterPanels(
  shop: BattleShop, gear: GearPanel, state: MatchState, player: number, frame: InputFrame,
  tapped: { shop: boolean; gear: boolean }, number: number,
): InputFrame {
  if (tapped.gear) shop.open = false;
  else if (tapped.shop) gear.open = false;
  const out = gear.filter(state, player, frame, tapped.gear, number);
  return shop.filter(state, player, out, tapped.shop && !tapped.gear, gear.open ? 0 : number);
}
