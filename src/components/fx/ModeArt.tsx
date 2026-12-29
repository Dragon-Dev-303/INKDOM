'use client';

import { useEffect, useRef } from 'react';
import { getMove } from '@/game/combat/moves';
import type { BotTypeId } from '@/game/config/botTypes';
import type { CharacterId } from '@/game/config/characters';
import { drawMenuFighter, type MenuAct } from '@/game/render/menuFigure';
import type { Team, WeaponId } from '@/game/sim/types';
import { drawBurst, drawFlag } from './stageArt';
import { motionNow } from './useMotion';

interface Actor {
  id?: CharacterId; bot?: BotTypeId; team: Team; /** Place from the left edge, 0 to 1. */ x: number; /** Height above the floor, in game units. */ y?: number; face?: 1 | -1; scale?: number;
  weapon?: WeaponId; act?: MenuAct; /** Move it is in the middle of. */ move?: string; turn?: number;
}
interface Scene { cast: readonly Actor[]; pow?: readonly [number, number]; flags?: readonly (readonly [number, string])[] }

const A = 'ATTACKER';
const D = 'DEFENDER';
/** One frozen moment per mode; it comes alive under the pointer. */
const SCENES: Record<string, Scene> = {
  story: { cast: [{ bot: 'basic', team: A, x: 0.2, scale: 0.75, act: 'run' }, { id: 'warrior', team: A, x: 0.42, act: 'run' }, { id: 'tank', team: D, x: 0.82, face: -1, scale: 1.35, move: 'overhand' }] },
  duel: { cast: [{ id: 'commander', team: A, x: 0.38, move: 'side_kick' }, { id: 'warrior', team: D, x: 0.72, y: 0.25, face: -1, act: 'fly', turn: 0.35 }], pow: [0.58, 1.2] },
  duo: { cast: [{ id: 'medic', team: A, x: 0.16 }, { id: 'commander', team: A, x: 0.36, move: 'cross' }, { id: 'assassin', team: D, x: 0.66, face: -1, move: 'front_kick' }, { id: 'engineer', team: D, x: 0.86, face: -1 }] },
  tdm: { cast: [{ bot: 'heavy', team: A, x: 0.15 }, { id: 'warrior', team: A, x: 0.37, move: 'roundhouse' }, { bot: 'basic', team: D, x: 0.66, y: 0.5, face: -1, act: 'fly', turn: 0.9 }, { id: 'tank', team: D, x: 0.88, face: -1 }], pow: [0.54, 1.4] },
  ffa: { cast: [{ id: 'mage', team: A, x: 0.14, act: 'run' }, { id: 'assassin', team: D, x: 0.38, face: -1, move: 'spin_backfist' }, { id: 'pilot', team: A, x: 0.62, y: 0.5, act: 'jump' }, { id: 'strategist', team: D, x: 0.88, face: -1, act: 'run' }] },
  showdown: { cast: [{ id: 'sniper', team: A, x: 0.22, weapon: 'PISTOL' }, { id: 'commander', team: D, x: 0.8, face: -1, weapon: 'SHOTGUN' }] },
  blades: { cast: [{ id: 'assassin', team: A, x: 0.3, weapon: 'SHORT_SWORD' }, { id: 'warrior', team: D, x: 0.72, face: -1, weapon: 'SHORT_SWORD' }] },
  siege: { cast: [{ bot: 'heavy', team: A, x: 0.14, act: 'run' }, { id: 'commander', team: A, x: 0.36, act: 'run' }, { id: 'tank', team: D, x: 0.78, face: -1 }], flags: [[0.62, '#3b9bff']] },
  ctf: { cast: [{ id: 'pilot', team: A, x: 0.5, act: 'run' }, { bot: 'basic', team: D, x: 0.2, act: 'run', scale: 0.9 }], flags: [[0.44, '#3b9bff']] },
  bridgewar: { cast: [{ bot: 'basic', team: A, x: 0.14, act: 'run' }, { id: 'warrior', team: A, x: 0.34, weapon: 'SPEAR' }, { id: 'engineer', team: D, x: 0.7, face: -1, move: 'front_kick' }, { bot: 'heavy', team: D, x: 0.9, face: -1, act: 'run' }] },
  flagrun: { cast: [{ id: 'pilot', team: A, x: 0.3, y: 0.7, act: 'jump' }, { id: 'assassin', team: D, x: 0.62, y: 0.35, act: 'jump' }], flags: [[0.8, '#ffd23f']] },
  territory: { cast: [{ id: 'strategist', team: A, x: 0.42, act: 'cheer' }], flags: [[0.12, '#ff5a36'], [0.66, '#3b9bff']] },
  alliance: { cast: [{ id: 'medic', team: A, x: 0.12, act: 'cheer' }, { id: 'commander', team: A, x: 0.33, act: 'cheer' }, { id: 'tank', team: A, x: 0.55, act: 'cheer' }, { bot: 'basic', team: D, x: 0.86, face: 1, act: 'run' }] },
  'vs-ai': { cast: [{ id: 'commander', team: A, x: 0.3, move: 'cross' }, { bot: 'heavy', team: D, x: 0.72, face: -1 }] },
  training: { cast: [{ id: 'commander', team: A, x: 0.38, move: 'spin_backfist' }, { bot: 'basic', team: D, x: 0.7, face: -1 }], pow: [0.57, 1.5] },
  custom: { cast: [{ id: 'mage', team: A, x: 0.12 }, { bot: 'heavy', team: A, x: 0.31 }, { id: 'sniper', team: D, x: 0.52, face: -1 }, { id: 'pilot', team: D, x: 0.71, face: -1 }, { bot: 'medic', team: D, x: 0.89, face: -1 }] },
  online: { cast: [{ id: 'assassin', team: A, x: 0.36, move: 'roundhouse' }, { id: 'pilot', team: D, x: 0.68, face: -1, move: 'cross' }] },
};

/** Fighters of a mode, drawn by the game itself. Still until its card is hovered or focused. */
export default function ModeArt({ scene, className }: { scene: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    const s = SCENES[scene];
    if (!canvas || !ctx || !s) return;
    const font = getComputedStyle(document.documentElement).getPropertyValue('--font-display') || 'sans-serif';
    const draw = (tick: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (!w || !h) return;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.clearRect(0, 0, w, h);
      const px = Math.min(h / 2.75, w / 3.7);
      for (const [x, color] of s.flags ?? []) drawFlag(ctx, w * x, h, px, tick, color, 0.86);
      for (const [i, a] of s.cast.entries()) {
        const m = a.move ? getMove(a.move) ?? null : null;
        // Standing still, a strike shows its best frame.
        const hold = m ? m.frames.startup + 1 : -1;
        const x = w * a.x;
        const y = h - (a.y ?? 0) * px;
        ctx.save();
        if (a.turn) { ctx.translate(x, y - 0.9 * px); ctx.rotate(a.turn + (tick ? Math.sin(tick / 14) * 0.18 : 0)); ctx.translate(-x, 0.9 * px - y); }
        drawMenuFighter(ctx, { ...a, x, y, px: px * (a.scale ?? 1), facing: a.face, tick: tick + i * 17, move: m, moveTick: tick && m ? ((tick + hold) % 74) : hold });
        ctx.restore();
      }
      if (s.pow) drawBurst(ctx, w * s.pow[0], h - s.pow[1] * px, 0.34 * px * (1 + Math.sin(tick / 6) * 0.12), '', 0.2, font);
    };
    const ro = new ResizeObserver(() => draw(0));
    ro.observe(canvas);
    const card = canvas.closest('button, a') ?? canvas;
    let raf = 0;
    const play = () => {
      if (raf || !motionNow()) return;
      const t0 = performance.now();
      raf = requestAnimationFrame(function loop(now) { draw(1 + Math.max(0, Math.floor(((now - t0) / 1000) * 60))); raf = requestAnimationFrame(loop); });
    };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; draw(0); };
    card.addEventListener('pointerenter', play);
    card.addEventListener('pointerleave', stop);
    card.addEventListener('focusin', play);
    card.addEventListener('focusout', stop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      card.removeEventListener('pointerenter', play);
      card.removeEventListener('pointerleave', stop);
      card.removeEventListener('focusin', play);
      card.removeEventListener('focusout', stop);
    };
  }, [scene]);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
