import { mayUse } from '../config/limits';
import { getRoomType } from '../config/rooms';
import { SLOT_NAMES } from '../config/rounds';
import { STYLES } from '../config/styles';
import { TOOLS } from '../config/tools';
import { getWeapon, WEAPON_GROUPS } from '../config/weapons';
import { gearOfStyle, gearOfWeapon } from '../sim/gear';
import { buying, canBuyWeapon } from '../sim/rounds';
import { canBuy, toolCost } from '../sim/tools';
import type { InputFrame, MatchState, WeaponId } from '../sim/types';
import { BattleShop } from './battleShop';
import type { MouseInput } from './mouse';

/** `item` -1 = the tab itself. */
export interface MenuHit { x: number; y: number; w: number; h: number; page: number; item: number }
export interface MenuItem {
  name: string; icon: string; price: number;
  state: 'yes' | 'coins' | 'own' | 'no';
  text?: string; weapon?: WeaponId;
  /** What goes into the input frame. */
  gear: number; buy: number;
}
export interface MenuPage { name: string; icon: string }

const inside = (h: MenuHit, x: number, y: number) => x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h;

/**
 * Weapons of one player in a round match. Before the round: the buy menu, by keyboard (left/right a
 * class, up/down an item, punch buys; or two number keys) or mouse. During it: number keys, gear key
 * or mouse wheel change between the weapons the player has.
 */
export class BuyMenu {
  open = false;
  page = 0;
  item = 0;
  /** A class was typed: the next number buys. */
  typed = false;
  /** Clickable areas of the last drawn frame (canvas pixels). */
  hits: MenuHit[] = [];
  private round = 0;
  private was: InputFrame | null = null;

  private static groups(state: MatchState, player: number) {
    const room = getRoomType(state.config.rules.room);
    const who = state.config.players[player]?.character;
    return WEAPON_GROUPS.map((g) => ({ ...g, weapons: g.weapons.filter((w) => mayUse(who, room, w.id)) })).filter((g) => g.weapons.length);
  }

  static pages(state: MatchState, player: number): MenuPage[] {
    return [...BuyMenu.groups(state, player).map((g) => ({ name: g.name, icon: g.icon })), { name: 'Equipment', icon: '🦺' }, { name: 'Fighting method', icon: '🥋' }];
  }

  static items(state: MatchState, player: number, page: number): MenuItem[] {
    const groups = BuyMenu.groups(state, player);
    if (page < groups.length) {
      return groups[page].weapons.map((w) => ({
        name: w.name, icon: w.icon, price: w.price, weapon: w.id, state: canBuyWeapon(state, player, w.id), gear: gearOfWeapon(w.id), buy: 0,
      }));
    }
    if (page === groups.length) {
      return BattleShop.items(state, player).map((i) => {
        const can = canBuy(state, player, i);
        return { name: TOOLS[i].name, icon: TOOLS[i].icon, text: TOOLS[i].text, price: toolCost(state, i), state: can === 'full' ? 'own' as const : can, gear: 0, buy: i + 1 };
      });
    }
    const style = state.fighters.find((f) => f.isBoss && f.playerIndex === player)?.style ?? 'street';
    return STYLES.map((s) => ({ name: s.name, icon: s.icon, price: 0, state: s.id === style ? 'own' as const : 'yes' as const, gear: gearOfStyle(s.id), buy: 0 }));
  }

  filter(state: MatchState, player: number, frame: InputFrame, tapped: { shop: boolean; gear: boolean }, number: number, mouse: MouseInput | null): InputFrame {
    const before = this.was;
    this.was = frame;
    const n = state.rounds?.n ?? 0;
    if (!buying(state) || state.phase !== 'PLAYING') this.open = false;
    else if (this.round !== n) { this.round = n; this.open = true; this.typed = false; }
    else if (tapped.shop) this.open = !this.open;
    if (!this.open) return this.change(state, player, frame, tapped.gear, number, mouse);

    const pages = BuyMenu.pages(state, player).length;
    const turn = (frame.right && !before?.right ? 1 : 0) - (frame.left && !before?.left ? 1 : 0);
    if (turn) { this.page = (this.page + turn + pages) % pages; this.item = 0; this.typed = false; }
    this.page = Math.min(this.page, pages - 1);
    let items = BuyMenu.items(state, player, this.page);
    const count = Math.max(1, items.length);
    if (frame.jumpPressed) this.item = (this.item + count - 1) % count;
    if (frame.down && !before?.down) this.item = (this.item + 1) % count;
    let buy = frame.punchPressed;
    if (number > 0 && !this.typed) {
      if (number <= pages) { this.page = number - 1; this.item = 0; this.typed = true; buy = false; }
    } else if (number > 0) {
      this.typed = false;
      if (number <= items.length) { this.item = number - 1; buy = true; }
    }
    const over = mouse ? this.hits.find((h) => inside(h, mouse.x, mouse.y)) : undefined;
    if (over && mouse!.takeClick()) {
      this.page = over.page;
      this.item = Math.max(0, over.item);
      this.typed = false;
      buy = over.item >= 0;
    }
    items = BuyMenu.items(state, player, this.page);
    this.item = Math.max(0, Math.min(this.item, items.length - 1));
    const chosen = buy ? items[this.item] : undefined;
    return { ...frame, left: false, right: false, up: false, down: false, jumpPressed: false, punchPressed: false, gear: chosen?.gear ?? 0, buy: chosen?.buy ?? 0 };
  }

  /** Is the mouse on something that can be clicked? */
  hovers(mouse: { x: number; y: number }): boolean { return this.open && this.hits.some((h) => inside(h, mouse.x, mouse.y)); }

  /** Take another of the player's weapons. */
  private change(state: MatchState, player: number, frame: InputFrame, next: boolean, number: number, mouse: MouseInput | null): InputFrame {
    const own = state.rounds?.own[player] ?? [];
    const f = state.fighters.find((o) => o.isBoss && o.playerIndex === player);
    const typed = number === SLOT_NAMES.length + 1 ? 'FISTS' : own[number - 1];
    if (!f) return frame;
    if (typed) return { ...frame, gear: gearOfWeapon(typed) };
    const step = next ? 1 : mouse?.wheel ?? 0;
    const have = own.filter((w) => w !== null);
    if (!step || !have.length) return frame;
    const at = have.indexOf(f.weapon);
    const to = at < 0 ? 0 : (at + step + have.length) % have.length;
    return { ...frame, gear: gearOfWeapon(getWeapon(have[to]).id) };
  }
}
