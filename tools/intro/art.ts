/** Drawings of the loading screen and the opening video: night sky, floating islands, the ink dragon, heroes on the roof. */
import { drawMenuFighter, signatureMove } from '@/game/render/menuFigure';
import { getMove } from '@/game/combat/moves';
import { drawFlag, drawRoof } from '@/components/fx/stageArt';

export type C2D = CanvasRenderingContext2D;
export const INK = '#0b0d12';
type P = readonly [number, number];

export function random(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

export function path(ctx: C2D, pts: readonly P[], close = true) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (close) ctx.closePath();
}
export function glow(ctx: C2D, x: number, y: number, r: number, color: string, alpha = 1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore();
}

/** Sky, aurora, stars, a giant moon at (mx, my). */
export function sky(ctx: C2D, w: number, h: number, mx: number, my: number, mr: number) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  for (const [at, c] of [[0, '#0a0a26'], [0.35, '#2b1660'], [0.62, '#7a2a78'], [0.8, '#e0516a'], [1, '#ffb257']] as const) g.addColorStop(at, c);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const r = random(7);
  // Aurora: soft ribbons across the sky.
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const [y0, amp, c, tall] of [[0.2, 0.07, '40,220,200', 0.2], [0.3, 0.05, '130,90,255', 0.24], [0.14, 0.06, '255,80,170', 0.15]] as const) {
    for (let x = 0; x < w; x += 2) {
      const u = x / w; const y = h * (y0 + Math.sin(u * 7 + y0 * 30) * amp + Math.sin(u * 17 + y0 * 11) * amp * 0.3);
      const len = h * tall * (0.6 + 0.4 * Math.sin(u * 31 + y0 * 9));
      const v = ctx.createLinearGradient(0, y - len, 0, y + 14);
      v.addColorStop(0, `rgba(${c},0)`); v.addColorStop(0.85, `rgba(${c},${0.2 + 0.1 * Math.sin(u * 23)})`); v.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = v; ctx.fillRect(x, y - len, 2, len + 14);
    }
  }
  ctx.restore();
  for (let i = 0; i < 170; i++) {
    const x = r() * w; const y = r() * h * 0.6; const s = 0.8 + r() * 2.2;
    ctx.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`;
    if (i % 12) { ctx.beginPath(); ctx.arc(x, y, s, 0, 7); ctx.fill(); continue; }
    const q = s * 5; path(ctx, [[x, y - q], [x + s, y - s], [x + q, y], [x + s, y + s], [x, y + q], [x - s, y + s], [x - q, y], [x - s, y - s]]); ctx.fill();
  }
  for (const [x, y, l] of [[0.16, 0.1, 0.13], [0.46, 0.06, 0.09]]) {
    const t = ctx.createLinearGradient(x * w, y * h, x * w + l * w, y * h - l * w * 0.42); t.addColorStop(0, '#fff'); t.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = t; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(x * w, y * h); ctx.lineTo(x * w + l * w, y * h - l * w * 0.42); ctx.stroke();
  }
  // Rays behind the moon.
  ctx.save(); ctx.translate(mx, my); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2; const len = mr * (2.5 + (i % 3) * 0.7);
    const v = ctx.createRadialGradient(0, 0, mr, 0, 0, len); v.addColorStop(0, 'rgba(255,214,140,.2)'); v.addColorStop(1, 'rgba(255,214,140,0)');
    ctx.fillStyle = v; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, len, a, a + 0.14); ctx.fill();
  }
  ctx.restore();
  glow(ctx, mx, my, mr * 2.1, 'rgba(255,210,130,.75)');
  const m = ctx.createRadialGradient(mx - mr * 0.35, my - mr * 0.4, mr * 0.1, mx, my, mr);
  m.addColorStop(0, '#fffbe6'); m.addColorStop(0.7, '#ffe6a6'); m.addColorStop(1, '#ffc46b');
  ctx.fillStyle = m; ctx.beginPath(); ctx.arc(mx, my, mr, 0, 7); ctx.fill();
  for (const [x, y, c] of [[-0.45, -0.28, 0.17], [0.28, 0.42, 0.22], [0.42, -0.38, 0.12], [-0.12, 0.62, 0.1], [-0.6, 0.3, 0.12], [0.05, -0.1, 0.08]]) {
    ctx.fillStyle = 'rgba(214,150,80,.35)'; ctx.beginPath(); ctx.arc(mx + x * mr, my + y * mr, c * mr, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,250,225,.4)'; ctx.beginPath(); ctx.arc(mx + (x + 0.03) * mr, my + (y + 0.03) * mr, c * mr * 0.8, 0, 7); ctx.fill();
  }
}

export function clouds(ctx: C2D, w: number, y: number, size: number, color: string, seed: number, shift = 0) {
  const r = random(seed); ctx.fillStyle = color;
  ctx.beginPath();
  for (let x = -size * 2 + shift; x < w + size * 2; x += size * 0.55) { const q = size * (0.4 + r() * 0.5); ctx.moveTo(x + q, y); ctx.arc(x, y + (r() - 0.5) * size * 0.4, q, 0, 7); }
  ctx.rect(-10, y, w + 20, size * 4); ctx.fill();
}

/** A rock with houses, held up by nothing but ink. */
export function island(ctx: C2D, x: number, y: number, s: number, seed: number) {
  const r = random(seed);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = 5;
  const rock: P[] = [[-104, 0], [-84, 34], [-52, 48], [-36, 92], [-6, 134], [12, 92], [44, 66], [72, 34], [104, 0]];
  const g = ctx.createLinearGradient(0, 0, 0, 130); g.addColorStop(0, '#6d4b9a'); g.addColorStop(1, '#241748');
  path(ctx, rock); ctx.fillStyle = g; ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(180,140,255,.4)'; ctx.lineWidth = 3; for (const l of [[[-60, 12], [-30, 58]], [[10, 14], [-4, 92]], [[58, 12], [34, 48]]]) { path(ctx, l as unknown as P[], false); ctx.stroke(); }
  // An ink fall.
  const f = ctx.createLinearGradient(0, 0, 0, 230); f.addColorStop(0, '#59c8ff'); f.addColorStop(1, 'rgba(89,200,255,0)');
  ctx.fillStyle = f; path(ctx, [[62, 4], [82, 4], [88, 230], [66, 230]]); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.ellipse(0, 0, 108, 17, 0, 0, 7); ctx.fillStyle = '#4fc58b'; ctx.fill(); ctx.stroke();
  const n = 4;
  for (let i = 0; i < n; i++) {
    const hx = -76 + i * 38; const hw = 30; const hh = 40 + r() * 60 + (i === 1 ? 44 : 0);
    ctx.fillStyle = ['#ff8a4c', '#fff1cf', '#5aa8ff', '#ffb93b'][i]; ctx.beginPath(); ctx.rect(hx, -hh, hw, hh); ctx.fill(); ctx.stroke();
    path(ctx, [[hx - 6, -hh], [hx + hw / 2, -hh - 34], [hx + hw + 6, -hh]]); ctx.fillStyle = ['#7a2f6d', '#ff5a36', '#3d3a92', '#7a2f6d'][i]; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffe58a'; for (let wy = -hh + 10; wy < -14; wy += 20) for (const wx of [6, 18]) if (r() > 0.25) ctx.fillRect(hx + wx, wy, 7, 10);
  }
  ctx.restore();
}

/** Houses at the horizon, lit by the last light. */
export function city(ctx: C2D, w: number, base: number, min: number, max: number, wide: number, color: string, light: string, seed: number, shift = 0) {
  const r = random(seed);
  for (let x = -wide * 2 + shift; x < w + wide;) {
    const bw = wide * (0.6 + r() * 0.8); const bh = min + r() * (max - min); const kind = r();
    ctx.fillStyle = color;
    ctx.fillRect(x, base - bh, bw, bh + 4);
    if (kind < 0.3) { path(ctx, [[x - 4, base - bh], [x + bw / 2, base - bh - bw * 0.8], [x + bw + 4, base - bh]]); ctx.fill(); }
    else if (kind < 0.5) ctx.fillRect(x + bw * 0.45, base - bh - wide * 0.7, wide * 0.05, wide * 0.7);
    else if (kind < 0.65) { ctx.beginPath(); ctx.arc(x + bw / 2, base - bh, bw * 0.36, Math.PI, 0); ctx.fill(); }
    const q = wide * 0.11;
    for (let wy = base - bh + q * 2; wy < base - q; wy += q * 3) for (let wx = x + q; wx < x + bw - q * 1.5; wx += q * 2.3) if (r() < 0.42) { ctx.fillStyle = light; ctx.globalAlpha = 0.3 + r() * 0.7; ctx.fillRect(wx, wy, q, q * 1.5); ctx.globalAlpha = 1; }
    x += bw + r() * wide * 0.12;
  }
}

const spline = (p: readonly P[], t: number): P => {
  const n = p.length - 1; const f = Math.min(n - 1e-6, Math.max(0, t * n)); const i = Math.floor(f); const u = f - i;
  const g = (k: number) => p[Math.max(0, Math.min(n, k))];
  const [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)];
  const at = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u ** 3);
  return [at(0), at(1)];
};

/** Tail to neck; the head looks to the lower left. In units of a 1000 by 900 box. */
const SPINE: readonly P[] = [[1010, 700], [930, 838], [770, 860], [660, 760], [700, 610], [840, 520], [905, 390], [820, 270], [660, 238], [540, 262], [455, 232], [395, 190]];
const HEAD: P = [372, 214];

/** The ink dragon. (x, y) is the corner of its box, s the size of a unit. */
export function dragon(ctx: C2D, x: number, y: number, s: number) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const wing = (rx: number, ry: number, k: number, far: boolean) => {
    ctx.save(); ctx.translate(rx, ry); ctx.scale(k, k);
    if (far) ctx.rotate(-0.42);
    const elbow: P = [70, -190]; const tips: P[] = [[-60, -345], [150, -400], [300, -290], [345, -120], [250, 40]];
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(...elbow); ctx.lineTo(...tips[0]);
    for (let i = 1; i < tips.length; i++) { const [a, b] = [tips[i - 1], tips[i]]; ctx.quadraticCurveTo((a[0] + b[0]) / 2 * 0.72 + elbow[0] * 0.28, (a[1] + b[1]) / 2 * 0.72 + elbow[1] * 0.28, ...b); }
    ctx.quadraticCurveTo(120, -10, 0, 0); ctx.closePath();
    const g = ctx.createLinearGradient(0, -380, 160, 40);
    if (far) { g.addColorStop(0, '#2b1a5e'); g.addColorStop(1, '#150c33'); } else { g.addColorStop(0, '#8b4dff'); g.addColorStop(0.55, '#5226b8'); g.addColorStop(1, '#251059'); }
    ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 11; ctx.stroke();
    for (const [lw, c] of [[17, INK], [9, far ? '#3a2577' : '#3b1f8a']] as const) { ctx.strokeStyle = c; ctx.lineWidth = lw; for (const t of tips) { ctx.beginPath(); ctx.moveTo(...elbow); ctx.quadraticCurveTo((elbow[0] + t[0]) / 2 + 12, (elbow[1] + t[1]) / 2 - 16, ...t); ctx.stroke(); } ctx.lineWidth = lw * 1.7; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(...elbow); ctx.stroke(); }
    if (!far) { ctx.strokeStyle = 'rgba(214,180,255,.75)'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(-8, -20); ctx.lineTo(elbow[0] - 9, elbow[1] + 4); ctx.lineTo(tips[0][0] + 4, tips[0][1] + 12); ctx.stroke(); }
    path(ctx, [[elbow[0] - 14, elbow[1] + 6], [elbow[0] - 26, elbow[1] - 44], [elbow[0] + 12, elbow[1] - 8]]); ctx.fillStyle = '#ffe9b8'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke();
    ctx.restore();
  };
  wing(800, 262, 0.86, true);
  const N = 170;
  const wide = (t: number) => (t < 0.5 ? 4 + 54 * Math.sin((t / 0.5) * Math.PI / 2) ** 1.3 : 58 - 24 * ((t - 0.5) / 0.5) ** 1.3);
  const at = Array.from({ length: N + 1 }, (_, i) => { const t = i / N; const [px, py] = spline(SPINE, t); const [qx, qy] = spline(SPINE, Math.min(1, t + 0.004)); const [ox, oy] = spline(SPINE, Math.max(0, t - 0.004)); const a = Math.atan2(qy - oy, qx - ox) + Math.PI; return { px, py, a, w: wide(t) }; });
  const side = (k: number, from = 0, to = N) => at.slice(from, to + 1).map((p): P => [p.px + Math.sin(p.a) * p.w * k, p.py - Math.cos(p.a) * p.w * k]);
  // Two layers: the coil that passes behind comes first.
  const tube = (from: number, to: number) => {
    const cut = (k1: number, k2: number) => path(ctx, [...side(k1, from, to), ...side(k2, from, to).reverse()]);
    // Spikes along the back.
    for (let i = from + 4; i < to - 2; i += 6) { const p = at[i]; const q = at[Math.max(from, i - 5)]; const h = p.w * 0.75 + 9; path(ctx, [[p.px - Math.sin(p.a) * p.w * -0.8, p.py - Math.cos(p.a) * p.w * 0.8], [q.px + Math.sin(q.a) * (q.w + h), q.py - Math.cos(q.a) * (q.w + h)], [q.px + Math.sin(q.a) * q.w * 0.8, q.py - Math.cos(q.a) * q.w * 0.8]]); ctx.fillStyle = '#ff5a8a'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.stroke(); }
    cut(1, -1); ctx.strokeStyle = INK; ctx.lineWidth = 14; ctx.stroke();
    const g = ctx.createLinearGradient(400, 200, 1000, 860); g.addColorStop(0, '#7a3cf0'); g.addColorStop(0.5, '#4a22b0'); g.addColorStop(1, '#2a1470'); ctx.fillStyle = g; ctx.fill();
    cut(-0.25, -1); ctx.fillStyle = '#ffb45e'; ctx.fill();
    ctx.strokeStyle = 'rgba(120,40,20,.55)'; ctx.lineWidth = 3.5; for (let i = from + 2; i < to; i += 3) { const p = at[i]; ctx.beginPath(); ctx.moveTo(p.px - Math.sin(p.a) * p.w * 0.25, p.py + Math.cos(p.a) * p.w * 0.25); ctx.lineTo(p.px - Math.sin(p.a) * p.w, p.py + Math.cos(p.a) * p.w); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(20,8,60,.5)'; ctx.lineWidth = 3.5; for (let i = from + 3; i < to; i += 5) for (const k of [0.12, 0.55]) { const p = at[i + (k > 0.3 ? 0 : 2)] ?? at[i]; ctx.beginPath(); ctx.arc(p.px + Math.sin(p.a) * p.w * k, p.py - Math.cos(p.a) * p.w * k, p.w * 0.23, p.a - 1.5, p.a + 1.5); ctx.stroke(); }
    path(ctx, side(0.86, from + 1, to - 1), false); ctx.strokeStyle = 'rgba(214,180,255,.85)'; ctx.lineWidth = 5; ctx.stroke();
  };
  tube(0, 62); tube(62, N);
  const [tx, ty] = [at[0].px, at[0].py]; path(ctx, [[tx - 8, ty + 14], [tx + 60, ty + 6], [tx + 26, ty - 92], [tx - 44, ty - 14]]); ctx.fillStyle = '#ff5a8a'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.stroke();
  // Legs with claws.
  const leg = (lx: number, ly: number, d: number) => { for (const [lw, c] of [[44, INK], [28, '#5226b8']] as const) { ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx - 34 * d, ly + 58); ctx.lineTo(lx - 84 * d, ly + 74); ctx.stroke(); } for (const k of [-16, 4, 24]) { path(ctx, [[lx - 84 * d, ly + 64 + k * 0.6], [lx - 134 * d, ly + 82 + k], [lx - 80 * d, ly + 82 + k * 0.6]]); ctx.fillStyle = '#ffe9b8'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke(); } };
  leg(640, 278, 1); leg(792, 560, 1);
  wing(752, 250, 1, false);
  // Head.
  ctx.translate(HEAD[0], HEAD[1]); ctx.rotate(-0.5); ctx.scale(1.12, 1.12);
  const horn = (hx: number, hy: number, k: number) => { ctx.beginPath(); ctx.moveTo(hx, hy); ctx.quadraticCurveTo(hx + 90 * k, hy - 26 * k, hx + 128 * k, hy - 96 * k); ctx.quadraticCurveTo(hx + 56 * k, hy - 62 * k, hx - 22 * k, hy - 24 * k); ctx.closePath(); ctx.fillStyle = '#ff5a8a'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 8; ctx.stroke(); };
  horn(42, -44, 0.9);
  for (const [a, b] of [[[30, 34], [92, 66]], [[50, 10], [118, 26]], [[46, -14], [120, -18]]] as const) { path(ctx, [[a[0] - 6, a[1] - 14], b, [a[0] - 10, a[1] + 16]]); ctx.fillStyle = '#ff5a8a'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 7; ctx.stroke(); }
  // Lower jaw, throat, upper jaw.
  path(ctx, [[24, 18], [-30, 40], [-104, 84], [-128, 80], [-96, 106], [-30, 88], [30, 50]]); ctx.fillStyle = '#4a22b0'; ctx.strokeStyle = INK; ctx.lineWidth = 11; ctx.stroke(); ctx.fill();
  path(ctx, [[14, 6], [-112, 26], [-110, 78], [-30, 46], [22, 34]]); ctx.fillStyle = '#7fe3ff'; ctx.fill();
  for (let i = 0; i < 4; i++) { path(ctx, [[-98 + i * 21, 78 - i * 11], [-94 + i * 21, 54 - i * 10], [-84 + i * 21, 71 - i * 10]]); ctx.fillStyle = '#fff7e3'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(52, 20); ctx.lineTo(56, -34); ctx.quadraticCurveTo(10, -66, -34, -44); ctx.quadraticCurveTo(-66, -34, -104, -22); ctx.quadraticCurveTo(-150, -18, -158, 8); ctx.lineTo(-150, 30); ctx.lineTo(-58, 24); ctx.lineTo(0, 30); ctx.closePath();
  const hg = ctx.createLinearGradient(-120, -50, 40, 40); hg.addColorStop(0, '#9b5cff'); hg.addColorStop(1, '#4a22b0'); ctx.strokeStyle = INK; ctx.lineWidth = 11; ctx.stroke(); ctx.fillStyle = hg; ctx.fill();
  for (let i = 0; i < 5; i++) { const q = i === 0 ? 30 : 20; path(ctx, [[-146 + i * 22, 28 - i], [-139 + i * 22, 28 + q], [-129 + i * 22, 27 - i]]); ctx.fillStyle = '#fff7e3'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.stroke(); }
  ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(-138, -2, 9, 5, -0.4, 0, 7); ctx.fill();
  horn(20, -42, 1);
  ctx.strokeStyle = 'rgba(230,205,255,.9)'; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.moveTo(-142, -13); ctx.quadraticCurveTo(-70, -34, -36, -36); ctx.stroke();
  // Eye under an angry brow.
  path(ctx, [[-52, -22], [-6, -34], [2, -12], [-34, -4]]); ctx.fillStyle = '#ffe14a'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 7; ctx.stroke();
  path(ctx, [[-27, -26], [-20, -27], [-19, -8], [-27, -7]]); ctx.fillStyle = INK; ctx.fill();
  path(ctx, [[-66, -26], [6, -52], [12, -34], [-50, -18]]); ctx.fill();
  glow(ctx, -24, -17, 90, 'rgba(255,220,70,.6)');
  ctx.restore();
}
/** Where its mouth is, for the fire. */
export const mouth = (x: number, y: number, s: number): P => [x + (HEAD[0] - 78) * s, y + (HEAD[1] + 104) * s];

/** Blue fire from a to b. */
export function fire(ctx: C2D, a: P, b: P, size: number) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]); const r = random(31);
  ctx.save(); ctx.translate(a[0], a[1]); ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
  glow(ctx, len * 0.55, 0, len * 0.65, 'rgba(60,140,255,.6)');
  for (const [k, c] of [[1.16, INK], [1, '#2563ff'], [0.74, '#36b6ff'], [0.45, '#bdf3ff'], [0.2, '#ffffff']] as const) {
    ctx.beginPath(); ctx.moveTo(0, 0);
    const edge = (d: number) => { for (let i = 1; i <= 9; i++) { const u = (d > 0 ? i : 10 - i) / 9; const q = size * k * (0.12 + u * 0.88) * (i % 2 ? 0.78 : 1.08); if (u <= 0) continue; ctx.quadraticCurveTo((u - (d > 0 ? 0.05 : -0.05)) * len, d * q * 1.15, u * len * (d > 0 || i > 1 ? 1 : 1.03), d * q * 0.92); } };
    edge(-1 * -1); ctx.quadraticCurveTo(len * (1.02 + 0.05 * k), 0, len, -size * k * 0.8); edge(-1); ctx.closePath(); ctx.fillStyle = c; ctx.fill();
  }
  for (let i = 0; i < 46; i++) { const u = r(); ctx.fillStyle = ['#bdf3ff', '#36b6ff', '#fff'][i % 3]; ctx.beginPath(); ctx.arc(u * len * 1.1, (r() - 0.5) * size * (1.2 + u * 2.4), 1.5 + r() * 5, 0, 7); ctx.fill(); }
  ctx.restore();
}

/** The red squad on its roof, the mage's shield above. `cx` is the middle, px a game unit. */
export function heroes(ctx: C2D, cx: number, ground: number, px: number, shield: { x: number; y: number; r: number }) {
  glow(ctx, shield.x, shield.y, shield.r * 1.5, 'rgba(255,190,60,.55)');
  ctx.save(); ctx.beginPath(); ctx.arc(shield.x, shield.y, shield.r, Math.PI, Math.PI * 2); const g = ctx.createRadialGradient(shield.x, shield.y, shield.r * 0.5, shield.x, shield.y, shield.r); g.addColorStop(0, 'rgba(255,220,110,0)'); g.addColorStop(1, 'rgba(255,214,90,.55)'); ctx.fillStyle = g; ctx.fill();
  for (const [lw, c] of [[17, 'rgba(255,190,60,.45)'], [8, '#ffd23f'], [3, '#fffbe6']] as const) { ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.stroke(); }
  // Runes on the dome.
  ctx.strokeStyle = 'rgba(255,240,180,.85)'; ctx.lineWidth = 3.5;
  for (let i = 0; i < 9; i++) { const a = Math.PI * (1.1 + i * 0.1); const q = shield.r * 0.9; ctx.save(); ctx.translate(shield.x + Math.cos(a) * q, shield.y + Math.sin(a) * q); ctx.rotate(a + Math.PI / 2); ctx.beginPath(); if (i % 3 === 0) { ctx.moveTo(-8, 8); ctx.lineTo(0, -9); ctx.lineTo(8, 8); ctx.closePath(); } else if (i % 3 === 1) { ctx.arc(0, 0, 8, 0, 7); ctx.moveTo(0, -14); ctx.lineTo(0, 14); } else { ctx.moveTo(-7, -9); ctx.lineTo(7, 0); ctx.lineTo(-7, 9); } ctx.stroke(); ctx.restore(); }
  ctx.restore();
  drawFlag(ctx, cx - 2.75 * px, ground, px, 14, '#ff5a36', 1.25);
  const f = (o: Partial<Parameters<typeof drawMenuFighter>[1]> & { x: number }) => { ctx.fillStyle = 'rgba(5,6,14,.5)'; ctx.beginPath(); ctx.ellipse(o.x, ground + 3, px * 0.42, px * 0.07, 0, 0, 7); ctx.fill(); drawMenuFighter(ctx, { team: 'ATTACKER', y: ground, px, tick: 20, mood: 'angry', ...o }); };
  const mage = signatureMove('mage');
  f({ bot: 'heavy', x: cx - 2.0 * px, px: px * 0.92 });
  f({ id: 'assassin', x: cx + 1.75 * px, y: ground - 0.75 * px, act: 'jump', weapon: 'KATANA', tick: 9 });
  f({ id: 'warrior', x: cx + 0.95 * px, weapon: 'SHORT_SWORD', act: 'run', tick: 14, px: px * 1.03 });
  f({ id: 'mage', x: cx - 1.0 * px, move: mage, moveTick: mage ? mage.frames.startup + 1 : 0 });
  const up = getMove('rear_uppercut') ?? null;
  f({ id: 'commander', x: cx, px: px * 1.18, move: up, moveTick: up ? up.frames.startup + 2 : 0 });
}

export interface Plan { w: number; h: number; moon: [number, number, number]; dragon: [number, number, number]; ground: number; cx: number; px: number; shield: { x: number; y: number; r: number } }
export const WIDE: Plan = { w: 1920, h: 1080, moon: [1330, 400, 300], dragon: [905, 95, 0.87], ground: 868, cx: 560, px: 142, shield: { x: 590, y: 868, r: 470 } };
export const TALL: Plan = { w: 1080, h: 1920, moon: [610, 700, 330], dragon: [40, 390, 0.92], ground: 1500, cx: 545, px: 128, shield: { x: 545, y: 1500, r: 440 } };

/** One layer of the loading art; together they move a little against each other. */
export function poster(ctx: C2D, p: Plan, layer: 'back' | 'dragon' | 'front') {
  const { w, h, ground } = p;
  if (layer === 'back') {
    sky(ctx, w, h, ...p.moon);
    clouds(ctx, w, ground - h * 0.1, h * 0.07, 'rgba(120,50,120,.55)', 5);
    const tall = h > w;
    for (const [x, y, s, seed] of tall ? [[0.13, 0.33, 0.8, 3], [0.88, 0.62, 0.75, 9], [0.12, 0.56, 0.5, 12]] : [[0.425, 0.17, 0.72, 3], [0.08, 0.36, 0.62, 9], [0.93, 0.12, 0.5, 12]]) island(ctx, x * w, y * h, s, seed);
    city(ctx, w, ground + 60, h * 0.06, h * 0.2, 74, '#5a2470', 'rgba(255,190,110,.8)', 77);
    clouds(ctx, w, ground + 24, h * 0.05, 'rgba(255,140,110,.28)', 15);
    city(ctx, w, ground + 120, h * 0.06, h * 0.17, 120, '#241446', '#ffd06a', 4242);
  } else if (layer === 'dragon') dragon(ctx, ...p.dragon);
  else {
    const m = mouth(...p.dragon); const a = Math.atan2(m[1] - p.shield.y, m[0] - p.shield.x);
    const at: P = [p.shield.x + Math.cos(a) * p.shield.r, p.shield.y + Math.sin(a) * p.shield.r];
    fire(ctx, m, at, p.px * 0.62);
    drawRoof(ctx, w, h, ground, p.px);
    heroes(ctx, p.cx, ground, p.px, p.shield);
    // The fire breaks on the shield.
    glow(ctx, at[0], at[1], p.px * 1.7, 'rgba(255,240,190,.95)');
    ctx.save(); ctx.translate(...at); for (let i = 0; i < 16; i++) { ctx.rotate(Math.PI / 8); const q = p.px * (i % 2 ? 0.45 : 0.85); path(ctx, [[-p.px * 0.09, 0], [0, -q], [p.px * 0.09, 0]]); ctx.fillStyle = i % 2 ? '#fff' : '#ffe27a'; ctx.fill(); } ctx.restore();
    const r = random(5); for (let i = 0; i < 70; i++) { ctx.fillStyle = i % 2 ? '#ffd23f' : '#ff8a4c'; ctx.globalAlpha = 0.4 + r() * 0.6; ctx.beginPath(); ctx.arc(r() * w, h * 0.3 + r() * h * 0.65, 1 + r() * 4, 0, 7); ctx.fill(); } ctx.globalAlpha = 1;
    const v = ctx.createLinearGradient(0, ground + 40, 0, h); v.addColorStop(0, 'rgba(8,7,26,0)'); v.addColorStop(1, 'rgba(8,7,26,.9)'); ctx.fillStyle = v; ctx.fillRect(0, ground + 40, w, h);
  }
}
