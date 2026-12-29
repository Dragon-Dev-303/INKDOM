import type { Bindings } from '../config/controls';
import type { InputFrame, MatchState } from '../sim/types';
import { BattleShop } from './battleShop';
import { BuyMenu } from './buyMenu';
import { filterPanels, GearPanel } from './gearPanel';
import type { KeyboardInput } from './input';
import type { MouseInput } from './mouse';

/** The panels of one player at this screen. */
export class PlayerPanels {
  readonly shop = new BattleShop();
  readonly gear = new GearPanel();
  readonly menu = new BuyMenu();

  /**
   * One tick of a player's keyboard (and mouse, when the player has it to themselves), after the
   * open panels have taken their share. `at` = the mouse in game units.
   */
  read(keys: KeyboardInput, b: Bindings, state: MatchState, player: number, number: number, mouse: MouseInput | null, at: { x: number; y: number }): InputFrame {
    const tapped = { shop: keys.shopTapped(b), gear: keys.gearTapped(b) };
    const frame = keys.sample(b);
    const out = state.rounds
      ? this.menu.filter(state, player, frame, tapped, number, mouse)
      : filterPanels(this.shop, this.gear, state, player, frame, tapped, number);
    return mouse ? mouse.apply(out, state, player, at) : out;
  }
}
