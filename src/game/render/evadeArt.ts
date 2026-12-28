import { evadeOf } from '../config/evades';
import { getCharacter } from '../config/characters';
import type { Fighter } from '../sim/types';

interface Brush { ctx: CanvasRenderingContext2D; sx: (x: number) => number; sy: (y: number) => number; scale: number }
const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** Where the dodge began, worked out from its speed. */
export const evadeStart = (f: Fighter, x: number): number => x - (f.vel.x * f.actionTick) / 60;

/** 0 = gone, 1 = solid. */
export function evadeAlpha(f: Fighter): number {
  if (f.action === 'ATTACK' && f.moveId === 'mg_blink') return hide(f.actionTick, 4, 14);
  const h = f.action === 'DODGE' ? evadeOf(f.character).hidden : undefined;
  return h ? hide(f.actionTick, h[0], h[1]) : 1;
}
const hide = (t: number, from: number, to: number) => Math.max(1 - clamp(t / from), clamp((t - to) / 3));

function ring(b: Brush, x: number, y: number, r: number, color: string, alpha: number, width: number) {
  const { ctx } = b;
  if (alpha <= 0 || r <= 0) return;
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.32, 0, 0, Math.PI * 2);
  ctx.stroke();
}

/** The effect of a dodge, in the colour of the type. `x`, `y` = feet, in metres. */
export function drawEvade(b: Brush, f: Fighter, x: number, y: number): void {
  if (f.action !== 'DODGE') return;
  const type = getCharacter(f.character);
  if (!type) return;
  const d = evadeOf(f.character);
  const { ctx } = b;
  const s = b.scale * f.scale;
  const t = f.actionTick;
  const u = clamp(t / d.ticks);
  const px = b.sx(x);
  const py = b.sy(y);
  const from = b.sx(evadeStart(f, x));
  const way = Math.sign(px - from) || f.facing;
  ctx.save();
  ctx.lineCap = 'round';
  switch (d.style) {
    case 'vanish': {
      // One gate closes, the other opens.
      const out = 1 - clamp(t / 12);
      const back = clamp((t - 9) / 8);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        ring(b, from, py - (0.2 + i * 0.5) * s, 0.65 * out * s, i % 2 ? '#f5d0fe' : '#a78bfa', out, 0.06 * s);
        ring(b, px, py - (0.2 + i * 0.5) * s, 0.65 * Math.sin(back * Math.PI * 0.8) * s, i % 2 ? '#f5d0fe' : '#a78bfa', back * (1 - u * 0.4), 0.06 * s);
      }
      ctx.fillStyle = '#f5d0fe';
      for (let i = 0; i < 12; i++) {
        const k = i / 11;
        ctx.globalAlpha = Math.sin(u * Math.PI) * 0.9;
        ctx.beginPath();
        ctx.arc(from + (px - from) * k, py - (1 + Math.sin(k * 9 + t * 0.5) * 0.45) * s, 0.05 * s, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'dome': {
      const r = 1.35 * s * clamp(t / 4);
      const cy = py - 0.95 * s;
      const show = 1 - clamp((t - d.safe) / (d.ticks - d.safe));
      const g = ctx.createRadialGradient(px, cy, r * 0.5, px, cy, Math.max(1, r));
      g.addColorStop(0, 'rgba(103,232,249,0)');
      g.addColorStop(1, 'rgba(103,232,249,0.55)');
      ctx.globalAlpha = show;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, cy, r, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 6; i++) {
        const a = i * 1.05 + Math.floor(t / 2) * 0.7;
        ctx.strokeStyle = i % 2 ? '#ffffff' : '#22d3ee';
        ctx.lineWidth = 0.045 * s;
        ctx.beginPath();
        for (let k = 0; k < 5; k++) {
          const q = r * (k % 2 ? 0.84 : 1.02);
          const p = a + k * 0.17;
          if (k) ctx.lineTo(px + Math.cos(p) * q, cy + Math.sin(p) * q); else ctx.moveTo(px + Math.cos(p) * q, cy + Math.sin(p) * q);
        }
        ctx.stroke();
      }
      break;
    }
    case 'jet':
      for (const side of [-0.13, 0.13]) {
        const len = (0.7 + 0.25 * Math.sin(t * 2.3 + side * 9)) * (1 - u * 0.5) * s;
        for (const [w, color, k] of [[0.13, '#f97316', 1], [0.07, '#fef08a', 0.65]] as const) {
          ctx.fillStyle = color;
          ctx.globalAlpha = 0.9;
          ctx.beginPath();
          ctx.moveTo(px + (side - f.facing * 0.2 - w) * s, py - 0.95 * s);
          ctx.lineTo(px + (side - f.facing * 0.2 + w) * s, py - 0.95 * s);
          ctx.lineTo(px + (side - f.facing * 0.2) * s, py - 0.95 * s + len * k);
          ctx.fill();
        }
      }
      break;
    case 'whirl':
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = Math.sin(u * Math.PI) * 0.85;
        ctx.strokeStyle = i % 2 ? '#fee2e2' : type.color;
        ctx.lineWidth = 0.07 * s;
        ctx.beginPath();
        ctx.ellipse(px, py - (0.5 + i * 0.45) * s, (0.8 - i * 0.08) * s, 0.2 * s, 0, t * 0.7 + i * 2, t * 0.7 + i * 2 + 3.6);
        ctx.stroke();
      }
      break;
    case 'plow':
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = (1 - u) * (0.9 - i * 0.25);
        ctx.strokeStyle = i ? type.color : '#ffffff';
        ctx.lineWidth = (0.12 - i * 0.03) * s;
        ctx.beginPath();
        ctx.arc(px + way * (0.1 - i * 0.22) * s, py - 0.95 * s, 0.95 * s, way > 0 ? -1.1 : Math.PI - 1.1, way > 0 ? 1.1 : Math.PI + 1.1);
        ctx.stroke();
      }
      break;
    default:
      // Speed lines from where it began.
      ctx.strokeStyle = type.color;
      ctx.lineWidth = 0.05 * s;
      for (let i = 0; i < 4; i++) {
        const h = py - (0.3 + i * 0.4) * s;
        ctx.globalAlpha = (1 - u) * 0.7;
        ctx.beginPath();
        ctx.moveTo(from + way * i * 0.12 * s, h);
        ctx.lineTo(px - way * (0.35 + (i % 2) * 0.25) * s, h);
        ctx.stroke();
      }
      if (d.style === 'slide') {
        const cy = py - (1.9 + u * 0.7) * s;
        const q = 0.15 * s;
        ctx.globalAlpha = 1 - u * u;
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(px - q * 1.5, cy - q / 2, q * 3, q);
        ctx.fillRect(px - q / 2, cy - q * 1.5, q, q * 3);
      }
  }
  ctx.restore();
}

/** The strategist's dummy: a sack on a stick, standing where the fighter was. */
export function drawDecoy(b: Brush, f: Fighter, x: number, y: number): void {
  if (f.action !== 'DODGE' || evadeOf(f.character).style !== 'decoy') return;
  const { ctx } = b;
  const s = b.scale * f.scale;
  const t = f.actionTick;
  ctx.save();
  ctx.globalAlpha = clamp(t / 2) * (1 - clamp((t - 13) / 5));
  ctx.translate(b.sx(evadeStart(f, x)), b.sy(y));
  ctx.rotate(Math.sin(t * 0.8) * 0.1);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 0.08 * s;
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(0, -1.4 * s);
  ctx.moveTo(-0.5 * s, -1.1 * s); ctx.lineTo(0.5 * s, -1.1 * s);
  ctx.stroke();
  ctx.fillStyle = '#d6b67a';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 0.035 * s;
  ctx.beginPath(); ctx.ellipse(0, -0.85 * s, 0.26 * s, 0.38 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, -1.55 * s, 0.24 * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // Crossed-out eyes and a grin.
  ctx.beginPath();
  for (const e of [-0.09, 0.09]) {
    ctx.moveTo((e - 0.04) * s, -1.63 * s); ctx.lineTo((e + 0.04) * s, -1.55 * s);
    ctx.moveTo((e + 0.04) * s, -1.63 * s); ctx.lineTo((e - 0.04) * s, -1.55 * s);
  }
  ctx.moveTo(-0.09 * s, -1.46 * s); ctx.quadraticCurveTo(0, -1.38 * s, 0.09 * s, -1.46 * s);
  ctx.stroke();
  ctx.restore();
}
