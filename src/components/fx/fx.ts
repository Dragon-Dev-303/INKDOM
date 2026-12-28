import type { SfxName } from '@/game/audio/sfx';

/** Effects any screen can ask for. <MenuFx> in the root layout draws and plays them. */
export interface FxHost {
  splat(x: number, y: number, colors?: readonly string[], n?: number): void;
  confetti(): void;
  /** Points that fly from one place to the number at the top. */
  coins(from: DOMRect | { x: number; y: number }, n?: number): void;
  sound(name: SfxName): void;
}

let host: FxHost | null = null;
export const setFxHost = (h: FxHost | null): void => { host = h; };

export const INK_COLORS = ['#ff5a36', '#3b9bff', '#ffd23f'] as const;

export const fx: FxHost = {
  splat: (...a) => host?.splat(...a),
  confetti: () => host?.confetti(),
  coins: (...a) => host?.coins(...a),
  sound: (n) => host?.sound(n),
};
