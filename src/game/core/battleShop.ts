import { TOOLS } from '../config/tools';
import { canBuy, shopOpen } from '../sim/tools';
import type { InputFrame, MatchState } from '../sim/types';

/**
 * The shop panel of one player at this screen. The battle goes on while it is open: up/down choose,
 * punch buys, number keys buy at once, and left/right still move the fighter. Only the purchase itself
 * reaches the simulation (InputFrame.buy), so it works the same online.
 */
export class BattleShop {
  open = false;
  cursor = 0;
  private wasDown = false;

  /** Tools on sale for this player: indexes into TOOLS. */
  static items(state: MatchState, player: number): number[] {
    return TOOLS.map((_, i) => i).filter((i) => canBuy(state, player, i) !== 'no');
  }

  /** Take the shop's keys out of a frame. `number` = shelf number typed (1 = first), 0 = none. */
  filter(state: MatchState, player: number, frame: InputFrame, toggle: boolean, number: number): InputFrame {
    if (!shopOpen(state) || state.phase === 'ENDED') { this.open = false; return frame; }
    if (toggle) this.open = !this.open;
    const down = frame.down;
    const downPressed = down && !this.wasDown;
    this.wasDown = down;
    if (!this.open) return frame;
    const items = BattleShop.items(state, player);
    if (!items.length) return frame;
    const n = items.length;
    if (frame.jumpPressed) this.cursor = (this.cursor + n - 1) % n;
    if (downPressed) this.cursor = (this.cursor + 1) % n;
    this.cursor = Math.min(this.cursor, n - 1);
    if (number >= 1 && number <= n) this.cursor = number - 1;
    const buy = frame.punchPressed || (number >= 1 && number <= n) ? items[this.cursor] + 1 : 0;
    return { ...frame, up: false, down: false, jumpPressed: false, punchPressed: false, buy };
  }
}
