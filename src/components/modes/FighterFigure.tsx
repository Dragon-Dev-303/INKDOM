'use client';

import { useEffect, useRef } from 'react';
import { moveTotal } from '@/game/combat/moves';
import type { BotTypeId } from '@/game/config/botTypes';
import type { CharacterId } from '@/game/config/characters';
import type { ResolvedCosmetics } from '@/game/config/shop';
import type { StyleId } from '@/game/config/styles';
import { drawMenuFighter, MOVE_BLEND, signatureMove } from '@/game/render/menuFigure';
import type { Team, WeaponId } from '@/game/sim/types';
import { useMotion } from '../fx/useMotion';

/** Ticks of idle stance between two demonstrations of the signature move. */
const REST = 80;
/** Visible world height in game units. */
const VIEW_H = 3;

/** A fighter or bot type drawn with the in-game rig. `animate` loops its signature move. */
export default function FighterFigure({ id, bot, team, weapon = 'FISTS', style, animate = false, cheer = false, cosmetics, className }: {
  id: CharacterId | null;
  /** Show a squad bot of this type instead of a boss. */
  bot?: BotTypeId; team: Team; weapon?: WeaponId; /** Show this fighting method's signature move. */ style?: StyleId; animate?: boolean; /** Arms in the air instead of the move. */ cheer?: boolean; cosmetics?: ResolvedCosmetics | null; className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const motion = useMotion();

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const move = cheer ? null : signatureMove(id, weapon, style);
    const total = move ? moveTotal(move) : 0;
    const draw = (tick: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (!w || !h) return;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.clearRect(0, 0, w, h);
      const c = tick % (REST + total + MOVE_BLEND);
      drawMenuFighter(ctx, { id, bot, team, weapon, style, cosmetics, x: w * (animate && !cheer ? 0.42 : 0.5), y: h, px: h / VIEW_H, tick, act: cheer ? 'cheer' : 'idle', move, moveTick: c - REST });
    };

    draw(0);
    if (!animate || !motion) {
      const ro = new ResizeObserver(() => draw(0));
      ro.observe(canvas);
      return () => ro.disconnect();
    }
    const t0 = performance.now();
    let raf = requestAnimationFrame(function loop(now) {
      // Start shortly before the first strike so a new pick demonstrates its move at once.
      draw(REST - 25 + Math.max(0, Math.floor(((now - t0) / 1000) * 60)));
      raf = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(raf);
  }, [id, bot, team, weapon, style, animate, cheer, cosmetics, motion]);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
