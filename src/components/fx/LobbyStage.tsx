'use client';

import { useEffect, useRef } from 'react';
import { getMove, moveTotal } from '@/game/combat/moves';
import type { MoveDef } from '@/game/combat/types';
import { BOT_TYPE_IDS, type BotTypeId } from '@/game/config/botTypes';
import { getCharacter, type CharacterId } from '@/game/config/characters';
import type { ResolvedCosmetics } from '@/game/config/shop';
import type { StyleId } from '@/game/config/styles';
import { drawMenuFighter, MOVE_BLEND, signatureMove } from '@/game/render/menuFigure';
import { loadSettings } from '@/game/settings';
import type { WeaponId } from '@/game/sim/types';
import { fx } from './fx';
import { introCovers } from './introStore';
import { drawBurst, drawFlag, drawRoof } from './stageArt';
import { useMotion } from './useMotion';

const TRICKS = ['rear_uppercut', 'spin_backfist', 'roundhouse', 'side_kick', 'front_kick', 'lead_hook', 'overhand', 'flying_kick', 'knee'];
const WORDS = ['POW!', 'WHAM!', 'BAM!', 'KAPOW!', 'SMACK!', 'BONK!'];
const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

interface Rival { bot: BotTypeId; x: number; y: number; vx: number; vy: number; turn: number; state: 'run' | 'wait' | 'fly' }
interface Pop { x: number; y: number; word: string; age: number; tilt: number }

/**
 * The roof of the lobby: the player's own boss with squad and cosmetics, drawn by the renderer of
 * the battle. Every few seconds somebody comes for the flag and regrets it. A tap makes the boss strike.
 */
export default function LobbyStage({ id, style, squad, cosmetics, label }: { id: CharacterId; style?: StyleId; squad: readonly BotTypeId[]; cosmetics: ResolvedCosmetics | null; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const strike = useRef<(() => void) | null>(null);
  const motion = useMotion();

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const weapon: WeaponId = cosmetics?.weapon ? 'SHORT_SWORD' : 'FISTS';
    const signature = signatureMove(id, weapon, style);
    const orb = getCharacter(id)?.color ?? '#ffd23f';
    const font = getComputedStyle(document.documentElement).getPropertyValue('--font-display') || 'sans-serif';
    let tick = 0;
    let move: MoveDef | null = null;
    let at = -1;
    let cheer = 0;
    let shake = 0;
    let next = 130;
    let rival: Rival | null = null;
    let pops: Pop[] = [];
    let shot: { x: number } | null = null;
    let trail: { x: number; y: number }[] = [];
    let tapped = false;

    const start = (m: MoveDef | null) => { if (m && at < 0) { move = m; at = 0; cheer = 0; } };
    const reach = () => (move?.shot || (!move && signature?.shot) ? 2.7 : 1.2);
    const hit = () => {
      if (!rival || rival.state === 'fly') return;
      Object.assign(rival, { state: 'fly', vx: 6 + Math.random() * 3, vy: 5.5 + Math.random() * 2 });
      pops.push({ x: rival.x + 0.1, y: 1.3, word: pick(WORDS), age: 0, tilt: (Math.random() - 0.5) * 0.5 });
      if (loadSettings().screenShake) shake = 9;
      cheer = 95;
      if (tapped) fx.sound('hitHeavy');
    };
    strike.current = () => {
      tapped = true;
      if (at >= 0) return;
      fx.sound('swingHeavy');
      start(rival && rival.x < 1.6 ? (signature ?? getMove('cross') ?? null) : Math.random() < 0.35 ? signature : getMove(pick(TRICKS)) ?? signature);
    };

    const step = (edge: number) => {
      tick++;
      if (at >= 0 && move) {
        at++;
        if (at === move.frames.startup + 1) { if (move.shot) shot = { x: 0.6 }; else if (rival && rival.x < 1.75) hit(); }
        if (at >= moveTotal(move) + MOVE_BLEND) { at = -1; move = null; }
      }
      if (cheer > 0 && at < 0) cheer--;
      if (shake > 0) shake--;
      if (shot) { shot.x += 0.16; if (rival && shot.x >= rival.x - 0.2) { hit(); shot = null; } else if (shot.x > edge) shot = null; }
      if (!rival && --next <= 0) rival = { bot: pick(BOT_TYPE_IDS), x: edge + 0.8, y: 0, vx: 0, vy: 0, turn: 0, state: 'run' };
      if (rival) {
        if (rival.state === 'run') { rival.x -= 5 / 60; if (rival.x <= reach()) { rival.state = 'wait'; start(signature ?? getMove('cross') ?? null); } }
        else if (rival.state === 'wait') { if (at < 0 && !shot) start(getMove(pick(TRICKS)) ?? signature); }
        else { rival.x += rival.vx / 60; rival.vy -= 15 / 60; rival.y += rival.vy / 60; rival.turn += 0.13; if (rival.y < -4) { rival = null; next = 260 + Math.random() * 260; } }
      }
      pops = pops.filter((p) => ++p.age < 42);
    };

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (!w || !h) return 4;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      const px = Math.min(h / (w > h * 1.25 ? 3.5 : 4), w / 3.5);
      const ground = h - Math.max(0.5 * px, 46 * dpr);
      // On a wide screen the play cards cover the right side: everybody stands left of them.
      const wide = w > h * 1.25;
      const bx = w * (wide ? 0.47 : 0.5);
      const free = w * (wide ? 0.72 : 1);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (shake > 0) ctx.translate((Math.random() - 0.5) * shake * dpr, (Math.random() - 0.5) * shake * 0.6 * dpr);
      drawFlag(ctx, bx - 2.1 * px, ground, px, tick, '#ff5a36', 0.74);
      drawRoof(ctx, w, h, ground, px);
      // The squad stands behind its boss.
      const mates = squad.slice(0, 3).map((bot, i) => ({ bot, x: bx + [-1.3, 1.25, 2.2][i] * px, s: [0.84, 0.78, 0.74][i], face: (i === 0 ? 1 : -1) as 1 | -1 })).filter((m) => m.x > 0.3 * px && m.x < free - 0.3 * px);
      const shade = (x: number, r: number) => { ctx.fillStyle = 'rgba(5,6,14,.45)'; ctx.beginPath(); ctx.ellipse(x, ground + 2 * dpr, r * px, 0.07 * px, 0, 0, Math.PI * 2); ctx.fill(); };
      for (const [i, m] of mates.entries()) {
        shade(m.x, 0.36);
        // They step aside when somebody storms in from the right.
        const cheers = cheer > 10;
        ctx.save();
        ctx.globalAlpha = i > 0 && rival && rival.state !== 'fly' ? 0.55 : 1;
        drawMenuFighter(ctx, { bot: m.bot, team: 'ATTACKER', x: m.x, y: ground - 0.02 * px, px: px * m.s, facing: m.face, tick: tick + i * 31, act: cheers ? 'cheer' : 'idle' });
        ctx.restore();
      }
      if (rival) {
        const rx = bx + rival.x * px;
        const ry = ground - rival.y * px;
        if (rival.state !== 'fly') shade(rx, 0.4);
        ctx.save();
        if (rival.state === 'fly') { ctx.translate(rx, ry - 0.9 * px); ctx.rotate(rival.turn); ctx.translate(-rx, -(ry - 0.9 * px)); }
        drawMenuFighter(ctx, { bot: rival.bot, team: 'DEFENDER', x: rx, y: ry, px, facing: -1, tick, act: rival.state === 'run' ? 'run' : rival.state === 'fly' ? 'fly' : 'idle', mood: rival.state === 'fly' ? 'dizzy' : 'angry' });
        ctx.restore();
      }
      shade(bx, 0.5);
      const dash = move && at >= 0 && !move.shot ? Math.sin(Math.min(1, at / moveTotal(move)) * Math.PI) * 0.22 : 0;
      const tip = drawMenuFighter(ctx, { id, team: 'ATTACKER', weapon, style, cosmetics, x: bx + dash * px, y: ground, px, tick, act: cheer > 10 && at < 0 ? 'cheer' : 'idle', move, moveTick: at });
      // Attack trail bought in the shop, otherwise a plain swish.
      if (move && at >= move.frames.startup - 3 && at <= move.frames.startup + move.frames.active + 3 && !move.shot) trail.push(tip); else trail = trail.slice(1);
      trail = trail.slice(-9);
      const colors = cosmetics?.trail?.colors ?? ['#fff7e3'];
      trail.forEach((p, i) => { ctx.fillStyle = colors[i % colors.length]; ctx.globalAlpha = (i / trail.length) * 0.7; ctx.beginPath(); ctx.arc(p.x, p.y, (0.02 + 0.055 * (i / trail.length)) * px, 0, Math.PI * 2); ctx.fill(); });
      ctx.globalAlpha = 1;
      if (shot) {
        const sx = bx + shot.x * px;
        const sy = ground - 1.35 * px;
        ctx.fillStyle = '#0b0d12'; ctx.beginPath(); ctx.arc(sx, sy, 0.17 * px, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = orb; ctx.beginPath(); ctx.arc(sx, sy, 0.135 * px, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff7e3'; ctx.beginPath(); ctx.arc(sx - 0.03 * px, sy - 0.03 * px, 0.06 * px, 0, Math.PI * 2); ctx.fill();
      }
      for (const p of pops) drawBurst(ctx, bx + p.x * px, ground - p.y * px - p.age * 0.3 * dpr, 0.5 * px * Math.min(1, 0.45 + p.age / 7) * (p.age > 32 ? (42 - p.age) / 10 : 1), p.word, p.tilt, font);
      return w / 2 / px;
    };

    if (!motion) {
      const ro = new ResizeObserver(() => draw());
      ro.observe(canvas);
      return () => { ro.disconnect(); strike.current = null; };
    }
    let edge = draw();
    let last = performance.now();
    let debt = 0;
    let seen = true;
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
    io.observe(canvas);
    let raf = requestAnimationFrame(function loop(now) {
      raf = requestAnimationFrame(loop);
      // At most a few steps after a pause: coming back to the tab must not fast-forward.
      debt = Math.min(5, debt + ((now - last) / 1000) * 60);
      last = now;
      if (!seen || debt < 1 || introCovers()) return;
      while (debt >= 1) { step(edge); debt--; }
      edge = draw();
    });
    return () => { cancelAnimationFrame(raf); io.disconnect(); strike.current = null; };
  }, [id, style, squad, cosmetics, motion]);

  return (
    <button type="button" className="lobby-stage" onClick={() => strike.current?.()} aria-label={`${label}: tap to strike`}>
      <canvas ref={ref} aria-hidden="true" />
    </button>
  );
}
