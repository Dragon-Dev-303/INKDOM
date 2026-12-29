import { getWeapon } from '../config/weapons';
import { AIM_STEPS, type InputFrame, type MatchState } from '../sim/types';
import { mountOf } from '../sim/mounts';
import { muzzleY } from '../sim/shots';

/** Mouse over the battle: position in canvas pixels, buttons and wheel. Clicks between two ticks are kept. */
export class MouseInput {
  x = 0;
  y = 0;
  /** The player aims with the mouse: from the first click until the weapon key is pressed. */
  active = false;
  private left = false;
  private clicked = false;
  private second = false;
  private turned = 0;
  private off: (() => void) | null = null;
  private canvas: HTMLCanvasElement | null = null;

  attach(canvas: HTMLCanvasElement): void {
    this.detach();
    this.canvas = canvas;
    const at = (e: MouseEvent) => { const r = canvas.getBoundingClientRect(); this.x = e.clientX - r.left; this.y = e.clientY - r.top; };
    const down = (e: MouseEvent) => {
      at(e);
      if (e.button === 0) { this.left = true; this.clicked = true; }
      if (e.button === 2) this.second = true;
      e.preventDefault();
    };
    const up = (e: MouseEvent) => { if (e.button === 0) this.left = false; };
    const wheel = (e: WheelEvent) => { this.turned = Math.sign(e.deltaY); e.preventDefault(); };
    const menu = (e: Event) => e.preventDefault();
    const clear = () => this.clear();
    canvas.addEventListener('mousedown', down);
    canvas.addEventListener('wheel', wheel, { passive: false });
    canvas.addEventListener('contextmenu', menu);
    window.addEventListener('mousemove', at);
    window.addEventListener('mouseup', up);
    window.addEventListener('blur', clear);
    this.off = () => {
      canvas.removeEventListener('mousedown', down);
      canvas.removeEventListener('wheel', wheel);
      canvas.removeEventListener('contextmenu', menu);
      window.removeEventListener('mousemove', at);
      window.removeEventListener('mouseup', up);
      window.removeEventListener('blur', clear);
      canvas.style.cursor = '';
    };
  }

  /** The crosshair is drawn by the renderer; menus get the arrow. */
  setCursor(arrow: boolean): void { const c = this.active && !arrow ? 'none' : ''; if (this.canvas && this.canvas.style.cursor !== c) this.canvas.style.cursor = c; }

  detach(): void { this.off?.(); this.off = null; this.clear(); }
  clear(): void { this.left = this.clicked = this.second = false; this.turned = 0; }

  /** A click that a menu has used does not fire the gun as well. */
  takeClick(): boolean { const c = this.clicked; if (c) { this.clicked = false; this.left = false; this.active = true; } return c; }
  get wheel(): number { return this.turned; }
  endTick(): void { this.clicked = this.second = false; this.turned = 0; }

  /** Add aim, trigger and clicks to a keyboard frame. `at` = the mouse in game units. */
  apply(frame: InputFrame, state: MatchState, player: number, at: { x: number; y: number }): InputFrame {
    if (frame.weaponPressed) this.active = false;
    if (this.clicked || this.second) this.active = true;
    const f = state.fighters.find((o) => o.isBoss && o.playerIndex === player);
    if (!this.active || !f) return frame;
    const manning = mountOf(state, f) >= 0;
    const gun = manning || !!getWeapon(f.weapon).gun;
    // An empty gun is a club; without a gun the button strikes.
    const strike = this.clicked && !manning && (!gun || f.ammo <= 0);
    return {
      ...frame, aim: aimNumber(at.x - f.pos.x, at.y - muzzleY(f)),
      fire: gun && (this.left || this.clicked), weaponPressed: frame.weaponPressed || strike, heavyPressed: frame.heavyPressed || this.second,
    };
  }
}

/** Direction → InputFrame.aim. */
export const aimNumber = (dx: number, dy: number): number => 1 + (Math.round((Math.atan2(dy, dx) / (Math.PI * 2)) * AIM_STEPS) + AIM_STEPS) % AIM_STEPS;
