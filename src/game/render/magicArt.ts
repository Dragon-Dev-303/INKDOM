import type { MoveDef } from '../combat/types';
import type { Fighter } from '../sim/types';

/**
 * Pictures of the spells (combat/magicMoves.ts) and signature moves (combat/signatureMoves.ts):
 * the circle under whoever casts, what flies, what grows out of the ground, and the swirl round a
 * spinning kick. Everything is drawn from the state of the match, so it looks the same online.
 */
interface Brush { ctx: CanvasRenderingContext2D; sx: (x: number) => number; sy: (y: number) => number; scale: number }
type Pair = readonly [light: string, dark: string];

const COLORS: Record<string, Pair> = {
  mg_spark: ['#fef9c3', '#a78bfa'], mg_fire: ['#fde68a', '#f97316'], mg_blink: ['#f5d0fe', '#c026d3'], mg_frost: ['#ecfeff', '#38bdf8'],
  mg_thunder: ['#fefce8', '#facc15'], mg_meteor: ['#fef08a', '#ef4444'], mg_ice: ['#ecfeff', '#38bdf8'], mg_rock: ['#e7e5e4', '#a16207'],
  mg_heal: ['#dcfce7', '#22c55e'], mg_wind: ['#f0fdfa', '#5eead4'], mg_stars: ['#fef9c3', '#f472b6'], mg_hole: ['#ddd6fe', '#6d28d9'],
  sig_rally: ['#fef9c3', '#f4d35e'], sig_whirl: ['#fee2e2', '#dc2626'], sig_shadow: ['#e9d5ff', '#7e22ce'], sig_orb: ['#cffafe', '#f97316'], sig_heal: ['#dcfce7', '#22c55e'],
  sig_deadeye: ['#f7fee7', '#84cc16'], sig_quake: ['#e2e8f0', '#94a3b8'], sig_dive: ['#e0f2fe', '#38bdf8'], sig_mate: ['#ccfbf1', '#14b8a6'],
};
export const magicColors = (move: string | null | undefined): Pair | null => COLORS[move ?? ''] ?? null;

const clamp = (v: number) => Math.max(0, Math.min(1, v));

function glow({ ctx }: Brush, x: number, y: number, r: number, light: string, dark: string, alpha = 1): void {
  if (r <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, light);
  g.addColorStop(0.35, dark);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number, points = 4, inner = 0.32): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = turn + (i * Math.PI) / points;
    const l = i % 2 ? r * inner : r;
    if (i) ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); else ctx.moveTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
  }
  ctx.closePath();
  ctx.fill();
}

/** A crooked line of light. `seed` changes its shape. */
export function lightning(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, width: number, seed: number, [light, dark]: Pair): void {
  const n = 9;
  const pts = Array.from({ length: n + 1 }, (_, i) => {
    const k = i / n;
    const w = i === 0 || i === n ? 0 : Math.sin(i * 12.9 + seed * 7.3) * width * 5;
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    return [x0 + (x1 - x0) * k - ((y1 - y0) / len) * w, y0 + (y1 - y0) * k + ((x1 - x0) / len) * w];
  });
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [w, c, a] of [[4.5, dark, 0.35], [2, dark, 0.9], [0.9, light, 1]] as const) {
    ctx.globalAlpha = a;
    ctx.strokeStyle = c;
    ctx.lineWidth = width * w;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.stroke();
  }
  // Two side branches.
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = width * 0.9;
  for (const i of [3, 6]) {
    const side = Math.sin(seed * 3 + i) > 0 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(pts[i][0], pts[i][1]);
    ctx.lineTo(pts[i][0] + side * width * 9, pts[i][1] + width * 8);
    ctx.lineTo(pts[i][0] + side * width * 12, pts[i][1] + width * 17);
    ctx.stroke();
  }
  ctx.restore();
}

/** Whatever a spell or signature move sends through the air. */
export function drawMagicShot(b: Brush, move: string, wx: number, wy: number, vx: number, vy: number, age: number): void {
  const { ctx, scale: s } = b;
  const [light, dark] = COLORS[move];
  const x = b.sx(wx);
  const y = b.sy(wy);
  const dir = Math.atan2(-vy, vx);
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  /** Fading tail behind the shot. */
  const tail = (len: number, w: number, wave = 0) => {
    for (let i = 8; i > 0; i--) {
      const k = i / 8;
      const side = Math.sin(age * 0.7 + i) * wave * k * s;
      glow(b, x - Math.cos(dir) * len * k * s - Math.sin(dir) * side, y - Math.sin(dir) * len * k * s + Math.cos(dir) * side, w * (1.1 - k) * s, light, dark, 0.55 * (1 - k * 0.7));
    }
  };
  switch (move) {
    case 'mg_spark':
    case 'mg_stars':
      tail(1.1, 0.3, 0.12);
      glow(b, x, y, 0.5 * s, light, dark);
      ctx.fillStyle = '#ffffff';
      star(ctx, x, y, 0.27 * s, age * 0.25);
      break;
    case 'mg_fire':
    case 'mg_meteor': {
      const big = move === 'mg_meteor' ? 1.9 : 1;
      tail(big > 1 ? 3 : 1.4, 0.5 * big, 0.16);
      glow(b, x, y, 0.75 * big * s, light, dark);
      ctx.fillStyle = big > 1 ? '#57250f' : '#fff7d6';
      ctx.beginPath();
      if (big > 1) for (let i = 0; i < 9; i++) { const a = (i * Math.PI * 2) / 9 + age * 0.12; const r = (0.4 + 0.09 * Math.sin(i * 5)) * s; if (i) ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); else ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
      else ctx.arc(x, y, 0.19 * s, 0, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      if (big > 1) { ctx.strokeStyle = '#fb923c'; ctx.lineWidth = 0.06 * s; ctx.stroke(); }
      break;
    }
    case 'mg_thunder':
      lightning(ctx, x + 0.4 * s, y - 9 * s, x, y, 0.07 * s, Math.floor(age), COLORS.mg_thunder);
      break;
    case 'mg_ice': {
      tail(1.2, 0.26);
      ctx.translate(x, y);
      ctx.rotate(dir);
      ctx.fillStyle = dark;
      ctx.beginPath(); ctx.moveTo(0.5 * s, 0); ctx.lineTo(-0.1 * s, -0.16 * s); ctx.lineTo(-0.45 * s, 0); ctx.lineTo(-0.1 * s, 0.16 * s); ctx.fill();
      ctx.fillStyle = light;
      ctx.beginPath(); ctx.moveTo(0.5 * s, 0); ctx.lineTo(-0.1 * s, -0.16 * s); ctx.lineTo(-0.45 * s, 0); ctx.fill();
      break;
    }
    case 'mg_wind':
      for (let i = 0; i < 9; i++) {
        const k = i / 8;
        const r = (0.22 + 0.62 * k) * s;
        const wob = Math.sin(age * 0.18 + k * 5) * 0.13 * s;
        ctx.globalAlpha = 0.35 + 0.5 * (1 - k);
        ctx.strokeStyle = i % 2 ? light : dark;
        ctx.lineWidth = 0.09 * s;
        ctx.beginPath();
        ctx.ellipse(x + wob, y + (0.75 - 1.75 * k) * s, r, r * 0.26, 0, age * 0.5 + i, age * 0.5 + i + 4.6);
        ctx.stroke();
      }
      break;
    case 'mg_hole': {
      const r = (0.55 + 0.06 * Math.sin(age * 0.3)) * s;
      glow(b, x, y, r * 2.8, dark, '#4c1d95', 0.9);
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = 0.85 - i * 0.2;
        ctx.strokeStyle = i % 2 ? '#c4b5fd' : '#f0abfc';
        ctx.lineWidth = 0.07 * s;
        ctx.beginPath();
        ctx.ellipse(x, y, r * (1.35 + i * 0.4), r * (0.4 + i * 0.13), -0.35, age * (0.2 - i * 0.03), age * (0.2 - i * 0.03) + 4.4);
        ctx.stroke();
      }
      // Specks on their way in.
      ctx.fillStyle = light;
      for (let i = 0; i < 10; i++) {
        const k = 1 - ((age * 0.03 + i * 0.1) % 1);
        const a = i * 2.4 + (1 - k) * 5;
        ctx.globalAlpha = 1 - k;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * k * 2 * s, y + Math.sin(a) * k * 1.1 * s, 0.05 * s, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#05010d';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'sig_orb':
      glow(b, x, y, 0.8 * s, light, '#0891b2');
      for (let i = 0; i < 4; i++) { const a = age * 0.4 + i * 1.6; lightning(ctx, x, y, x + Math.cos(a) * 0.6 * s, y + Math.sin(a) * 0.6 * s, 0.02 * s, age + i, ['#ffffff', '#67e8f9']); }
      ctx.fillStyle = dark;
      ctx.beginPath(); ctx.arc(x, y, 0.15 * s, 0, Math.PI * 2); ctx.fill();
      break;
    default: {
      // Dead eye: one line across the room.
      for (const [w, c, a] of [[0.24, dark, 0.35], [0.09, light, 1]] as const) {
        ctx.globalAlpha = a;
        ctx.strokeStyle = c;
        ctx.lineWidth = w * s;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(dir) * 3 * s, y - Math.sin(dir) * 3 * s); ctx.stroke();
      }
      glow(b, x, y, 0.4 * s, light, dark);
    }
  }
  ctx.restore();
}

/** Flat circle of signs under the feet of whoever casts. */
function circle(b: Brush, x: number, y: number, r: number, spin: number, alpha: number, [light, dark]: Pair): void {
  const { ctx } = b;
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(x, y);
  ctx.scale(1, 0.28);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = dark;
  ctx.lineWidth = r * 0.07;
  for (const k of [1, 0.74]) { ctx.beginPath(); ctx.arc(0, 0, r * k, 0, Math.PI * 2); ctx.stroke(); }
  ctx.strokeStyle = light;
  ctx.lineWidth = r * 0.05;
  for (const flip of [0, Math.PI / 3]) {
    ctx.beginPath();
    for (let i = 0; i <= 3; i++) { const a = spin + flip * 2 + (i * Math.PI * 2) / 3 + flip; if (i) ctx.lineTo(Math.cos(a) * r * 0.74, Math.sin(a) * r * 0.74); else ctx.moveTo(Math.cos(a) * r * 0.74, Math.sin(a) * r * 0.74); }
    ctx.stroke();
  }
  ctx.fillStyle = light;
  for (let i = 0; i < 8; i++) { const a = -spin * 1.4 + (i * Math.PI) / 4; ctx.fillRect(Math.cos(a) * r * 0.87 - r * 0.04, Math.sin(a) * r * 0.87 - r * 0.07, r * 0.08, r * 0.14); }
  ctx.restore();
}

/** Drawn behind the fighter: the circle, and light rising from it. */
export function drawCastBelow(b: Brush, f: Fighter, m: MoveDef, x: number, y: number, alpha: number): void {
  const c = COLORS[m.id];
  if (!c) return;
  const { ctx, scale: s } = b;
  const t = f.actionTick + alpha;
  const { startup, active, recovery } = m.frames;
  const show = clamp(t / 7) * (1 - clamp((t - startup - active) / recovery));
  const px = b.sx(x);
  const py = b.sy(y);
  if (m.id.startsWith('mg_') || m.heal) circle(b, px, py, (0.75 + 0.35 * clamp(t / startup)) * s * f.scale, t * 0.07, show * 0.95, c);
  if (m.heal) {
    const g = ctx.createLinearGradient(0, py, 0, py - 3.4 * s);
    g.addColorStop(0, c[1]);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = show * 0.5;
    ctx.fillStyle = g;
    ctx.fillRect(px - 0.75 * s, py - 3.4 * s, 1.5 * s, 3.4 * s);
    ctx.restore();
  }
}

/** Drawn over the fighter: light in the hands, ice, stone, rings. `hands` in screen pixels. */
export function drawCastAbove(b: Brush, f: Fighter, m: MoveDef, x: number, y: number, hands: readonly (readonly [number, number])[], alpha: number): void {
  const c = COLORS[m.id];
  if (!c) return;
  const { ctx, scale: s } = b;
  const [light, dark] = c;
  const t = f.actionTick + alpha;
  const { startup, active, recovery } = m.frames;
  const charge = clamp(t / startup) * (1 - clamp((t - startup - active) / 8));
  const after = t - startup;
  const fade = 1 - clamp((after - active) / Math.min(16, recovery));
  const px = b.sx(x);
  const py = b.sy(y);
  const z = s * f.scale;
  ctx.save();
  if (m.id.startsWith('mg_') || m.id === 'sig_orb' || m.id === 'sig_deadeye') for (const [hx, hy] of hands) {
    glow(b, hx, hy, (0.2 + 0.32 * charge) * z, light, dark, charge);
    ctx.fillStyle = light;
    ctx.globalAlpha = charge;
    for (let i = 0; i < 3; i++) { const a = t * 0.3 + i * 2.1; star(ctx, hx + Math.cos(a) * 0.32 * z, hy + Math.sin(a) * 0.32 * z, 0.07 * z, a); }
    ctx.globalAlpha = 1;
  }
  if (after >= 0 && fade > 0) switch (m.id) {
    case 'mg_frost': {
      const r = m.hit.reach * clamp(after / 5) * z;
      for (let i = 0; i < 11; i++) {
        const k = (i / 10) * 2 - 1;
        const h = (0.65 + 0.55 * Math.abs(Math.sin(i * 7.7))) * z * clamp(after / 5);
        const cx = px + k * (r + 0.3 * z);
        ctx.globalAlpha = 0.9 * fade;
        ctx.fillStyle = i % 2 ? dark : '#bae6fd';
        ctx.beginPath(); ctx.moveTo(cx - 0.14 * z, py); ctx.lineTo(cx + k * 0.3 * z, py - h); ctx.lineTo(cx + 0.14 * z, py); ctx.fill();
        ctx.fillStyle = light;
        ctx.beginPath(); ctx.moveTo(cx - 0.02 * z, py); ctx.lineTo(cx + k * 0.3 * z, py - h); ctx.lineTo(cx + 0.14 * z, py); ctx.fill();
      }
      ring(ctx, px, py - 0.2 * z, r * 1.1, 0.12 * z, light, fade * 0.8);
      break;
    }
    case 'mg_rock':
      for (let i = 0; i < 5; i++) {
        const up = clamp((after + 2 - i) / 3) * fade;
        const cx = px + f.facing * (0.65 + i * 0.52) * z;
        const h = (0.75 + 0.18 * i) * z * up;
        ctx.fillStyle = '#57534e';
        ctx.beginPath(); ctx.moveTo(cx - 0.26 * z, py); ctx.lineTo(cx + f.facing * 0.16 * z, py - h); ctx.lineTo(cx + 0.26 * z, py); ctx.fill();
        ctx.fillStyle = '#a8a29e';
        ctx.beginPath(); ctx.moveTo(cx - f.facing * 0.26 * z, py); ctx.lineTo(cx + f.facing * 0.16 * z, py - h); ctx.lineTo(cx - f.facing * 0.02 * z, py); ctx.fill();
      }
      break;
    case 'mg_heal':
    case 'sig_heal':
      for (let i = 0; i < 9; i++) {
        const k = ((after * 0.035 + i / 9) % 1);
        const cx = px + Math.sin(i * 4.1) * 0.75 * s;
        const cy = py - k * 2.8 * s;
        const r = 0.12 * s;
        ctx.globalAlpha = (1 - k) * fade;
        ctx.fillStyle = i % 2 ? light : dark;
        ctx.fillRect(cx - r, cy - r / 3, r * 2, (r * 2) / 3);
        ctx.fillRect(cx - r / 3, cy - r, (r * 2) / 3, r * 2);
      }
      break;
    case 'sig_rally':
      for (let i = 0; i < 3; i++) ring(ctx, px, py - 1.3 * z, clamp((after - i * 3) / 9) * (m.hit.reach + 0.6) * z, 0.12 * z, i % 2 ? light : dark, fade * 0.9, 0.75);
      break;
    case 'sig_quake':
      for (let i = 0; i < 2; i++) ring(ctx, px, py, clamp((after + 2 - i * 3) / 7) * (m.hit.reach + 0.4) * z, 0.16 * z, i ? '#fde68a' : light, fade, 0.2);
      ctx.globalAlpha = fade;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.07 * z;
      ctx.lineCap = 'round';
      for (const k of [-1, -0.55, 0.5, 1]) { ctx.beginPath(); ctx.moveTo(px, py + 2); for (let i = 1; i < 5; i++) ctx.lineTo(px + k * i * 0.6 * z, py + 2 + (i % 2) * 0.1 * z); ctx.stroke(); }
      break;
    default: break;
  }
  ctx.restore();
}

function ring(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, w: number, color: string, alpha: number, flat = 0.28): void {
  if (r <= 0 || alpha <= 0) return;
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * flat, 0, 0, Math.PI * 2);
  ctx.stroke();
}

/** Which part of the swirl belongs in front of the body. */
export const spins = (m: MoveDef | null | undefined): boolean => !!m && (/^kick_/.test(m.id) || m.id === 'sig_whirl' || m.id === 'tornado_kick');

/** The swirl a leg (or a weapon) leaves round the body: `turn` = how far round it is, in radians. */
export function drawSwirl(b: Brush, f: Fighter, m: MoveDef, x: number, y: number, turn: number, front: boolean, alpha: number): void {
  const t = f.actionTick + alpha;
  const from = Math.min(8, m.frames.startup - 3);
  const end = m.frames.startup + m.frames.active;
  const show = clamp((t - from) / 4) * (1 - clamp((t - end) / 7));
  if (show <= 0) return;
  const { ctx, scale: s } = b;
  const big = m.id === 'kick_720' || m.id === 'kick_hurricane' || m.id === 'sig_whirl';
  const low = m.id === 'kick_wheel';
  const r = (1.02 + 0.3 * clamp((t - from) / 12)) * s * f.scale * (big ? 1.12 : 1);
  const cy = b.sy(y + (low ? 0.28 : 1.02) * f.scale);
  const colors = m.id === 'sig_whirl' ? ['#fecaca', '#ef4444'] : big ? ['#fef08a', '#fb923c'] : ['#ffffff', '#7dd3fc'];
  // The far half goes behind the body, the near half over it. The leg points at angle -turn.
  const head = f.facing > 0 ? -turn : Math.PI + turn;
  const way = f.facing > 0 ? 1 : -1;
  ctx.save();
  ctx.beginPath();
  if (front) ctx.rect(b.sx(x) - r * 2, cy, r * 4, r * 2); else ctx.rect(b.sx(x) - r * 2, cy - r * 2, r * 4, r * 2);
  ctx.clip();
  ctx.lineCap = 'round';
  for (let k = 0; k < 2; k++) {
    const steps = 10;
    const len = big ? 4.6 : 3.4;
    for (let i = 0; i < steps; i++) {
      const a0 = head + way * (i / steps) * len;
      const a1 = head + way * ((i + 1.15) / steps) * len;
      ctx.globalAlpha = show * (1 - i / steps) * (k ? 0.95 : 0.5);
      ctx.strokeStyle = colors[k ? 0 : 1];
      ctx.lineWidth = (k ? 0.07 : 0.24) * s * (1 - (i / steps) * 0.7);
      ctx.beginPath();
      ctx.ellipse(b.sx(x), cy, r, r * (low ? 0.2 : 0.3), low ? 0 : -0.16 * f.facing, Math.min(a0, a1), Math.max(a0, a1));
      ctx.stroke();
    }
  }
  ctx.restore();
}
