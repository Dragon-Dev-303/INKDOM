'use client';

import { skillsOf } from '@/game/combat/blades';
import { useEffect, useRef } from 'react';
import { getMove, MOVES, moveTotal } from '@/game/combat/moves';
import { getBotType, type BotTypeId } from '@/game/config/botTypes';
import { getCharacter, type CharacterId } from '@/game/config/characters';
import { gunOf } from '@/game/config/weapons';
import { getStyle, type StyleId } from '@/game/config/styles';
import { TUNING } from '@/game/config/tuning';
import { drawFigure } from '@/game/render/figure';
import { drawGripHand, drawWeapon, gripWithBothHands, screenDir, shoulderGun } from '@/game/render/weaponArt';
import { drawBotGear, drawHeadgear, drawShield } from '@/game/render/characterLook';
import { PALETTES, teamColor, teamDark } from '@/game/render/renderer';
import { mixPose, poseFor, solveRig, turnJoints, WEAPON_LENGTH, type Vec } from '@/game/render/rig';
import type { Fighter, Team, WeaponId } from '@/game/sim/types';

/** Ticks of idle stance between two demonstrations of the signature move. */
const REST = 80;
const BLEND = 8;
/** Visible world height in game units. */
const VIEW_H = 3;

/** The fields `poseFor` reads. */
function pose(weapon: WeaponId, move: string | null, t: number, tick: number, style?: StyleId) {
  const f = {
    id: 0, comboHits: 0, style, weapon, action: move ? 'ATTACK' : 'NONE', moveId: move, actionTick: t, actionDuration: 0,
    mode: 'GROUND', crouching: false, vel: { x: 0, y: 0 }, stride: 0, reaction: 'high',
  } satisfies Partial<Fighter>;
  return poseFor(f as unknown as Fighter, tick);
}

/** A fighter or bot type drawn with the in-game rig. `animate` loops its signature move. */
export default function FighterFigure({ id, bot, team, weapon = 'FISTS', style, animate = false, className }: {
  id: CharacterId | null;
  /** Show a squad bot of this type instead of a boss. */
  bot?: BotTypeId; team: Team; weapon?: WeaponId; /** Show this fighting method's signature move. */ style?: StyleId; animate?: boolean; className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const def = getCharacter(id);
    // Armed: show what the weapon does; bare hands: the type's signature move.
    const move = (style && style !== 'street' ? getMove(getStyle(style).showMove) : null) ?? skillsOf(weapon)?.P ?? MOVES.find((m) => m.trigger?.button === 'W' && weapon !== 'FISTS' && m.requires?.weapons?.includes(weapon)) ?? (def ? getMove(def.showMove) : null);
    const total = move ? moveTotal(move) : 0;
    const look = def ?? (bot ? getBotType(bot) : null);
    const front = look ? teamColor(PALETTES.standard, team) : '#4b5563';
    const back = look ? teamDark(PALETTES.standard, team) : '#374151';
    const size = (def ? TUNING.fighters.bossScale : 1.05) * (look?.kit.size ?? 1);

    const draw = (tick: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (!w || !h) return;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.clearRect(0, 0, w, h);
      const px = h / VIEW_H;
      const c = tick % (REST + total + BLEND);
      const idle = pose(weapon, null, 0, tick, style);
      let p = idle;
      let raw = 0; // how much of the pose comes from a move that is not a shot
      let shot = false;
      if (move && c >= REST) {
        const t = c - REST;
        const strike = pose(weapon, move.id, Math.min(t, total - 1), tick, style);
        p = t < 4 ? mixPose(idle, strike, t / 4) : t < total ? strike : mixPose(strike, idle, (t - total) / BLEND);
        shot = !!move.shot;
        if (!shot) raw = t < 4 ? t / 4 : t < total ? 1 : 1 - (t - total) / BLEND;
      }
      let j = solveRig(p, size, true, WEAPON_LENGTH[weapon]);
      gripWithBothHands(j, weapon, size);
      if (gunOf(weapon)) {
        const jerk = shot ? Math.max(0, Math.min(1, j.weaponAngle - Math.PI / 2)) : 0;
        shoulderGun(j, weapon, size, { aim: jerk * 0.3 - (shot ? 0 : 0.03), kick: jerk, weight: 1 - raw });
      }
      j = turnJoints(j, p.turn);
      const X = (v: Vec) => w * (animate ? 0.42 : 0.5) + v.x * px;
      const Y = (v: Vec) => h - (v.y + 0.12) * px;
      const at = (v: Vec) => [X(v), Y(v)] as const;
      drawFigure(ctx, j, at, px, { front, back, band: def ? null : look?.color ?? null, outline: false, weight: 0.1, scale: size, facing: 1, mood: move && c >= REST && c < REST + total ? 'angry' : 'calm', time: tick }, (hx, hy, r) => {
        if (def) drawHeadgear(ctx, hx, hy, r, 1, def.id, def.color);
        else if (bot) drawBotGear(ctx, hx, hy, r, 1, bot, look?.color ?? '#fff');
      }, () => {
        drawWeapon(ctx, weapon, X(j.handF), Y(j.handF), screenDir(at(j.handF), at(j.weaponTip)), px * size);
        if (gunOf(weapon) && raw < 0.5) drawGripHand(ctx, X(j.handB), Y(j.handB), 0.058 * size * px, back);
        if (bot === 'riot') drawShield(ctx, X({ x: 0.45 * size, y: 0 }), Y({ x: 0, y: 0.95 * size }), 1.3 * size * px, 1);
      });
    };

    draw(0);
    if (!animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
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
  }, [id, bot, team, weapon, style, animate]);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
