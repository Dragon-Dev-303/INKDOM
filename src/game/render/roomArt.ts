import type { RoomView } from '../config/rooms';

/** What the room art needs from the renderer. World coordinates in, screen drawing out. */
export interface Stage {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  scale: number;
  sx: (x: number) => number;
  sy: (y: number) => number;
  cam: { x0: number; x1: number; y0: number; y1: number };
  /** Milliseconds. */
  now: number;
}

/** Repeatable 0…1 from a number. */
const rnd = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

function shape(s: Stage, color: string, pts: readonly (readonly [number, number])[]) {
  s.ctx.fillStyle = color;
  s.ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? s.ctx.lineTo(s.sx(x), s.sy(y)) : s.ctx.moveTo(s.sx(x), s.sy(y))));
  s.ctx.closePath();
  s.ctx.fill();
}
const box = (s: Stage, x0: number, y0: number, x1: number, y1: number, c: string) => shape(s, c, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
function disc(s: Stage, x: number, y: number, r: number, color: string) {
  s.ctx.fillStyle = color;
  s.ctx.beginPath();
  s.ctx.arc(s.sx(x), s.sy(y), r * s.scale, 0, Math.PI * 2);
  s.ctx.fill();
}
/** A row of peaks along the horizon. */
function ridge(s: Stage, color: string, height: number, step: number, seed: number) {
  const pts: [number, number][] = [[s.cam.x0 - 30, 0]];
  for (let x = s.cam.x0 - 30, i = 0; x < s.cam.x1 + 30; x += step, i++) pts.push([x, height * (i % 2 ? 0.45 + rnd(seed + i) * 0.2 : 0.75 + rnd(seed + i) * 0.35)]);
  pts.push([s.cam.x1 + 30, 0]);
  shape(s, color, pts);
}

/** Scenery behind the battlefield. */
export function drawScene(s: Stage, view: RoomView): void {
  const { ctx, cam } = s;
  const W = cam.x1 - cam.x0;
  const H = cam.y1;
  const mid = (cam.x0 + cam.x1) / 2;
  const t = s.now / 1000;
  switch (view.scene) {
    case 'spotlights': {
      // The crowd around the ring, cheering.
      for (let row = 0; row < 3; row++) {
        for (let x = cam.x0 - 14 + row * 0.35; x < cam.x1 + 14; x += 0.95) {
          const up = Math.abs(Math.sin(t * (2.2 + rnd(x) * 2) + x * 3)) * 0.22;
          const y = 2.1 - row * 0.65 + up;
          const c = ['#2a0c12', '#3a1218', '#4b1a21'][row];
          disc(s, x, y, 0.3, c);
          box(s, x - 0.38, -0.1, x + 0.38, y - 0.25, c);
        }
      }
      break;
    }
    case 'dojo': {
      disc(s, cam.x0 + W * 0.74, H * 0.62, H * 0.24, 'rgba(255,228,214,0.85)');
      ridge(s, 'rgba(93,49,85,0.55)', H * 0.55, W * 0.16, 3);
      for (const [x, k] of [[cam.x0 - 2.5, 1], [cam.x1 + 2.5, 1.15]]) {
        const c = '#a83246';
        box(s, x - 1.5 * k, 0, x - 1.2 * k, 4.4 * k, c);
        box(s, x + 1.2 * k, 0, x + 1.5 * k, 4.4 * k, c);
        box(s, x - 1.8 * k, 3.5 * k, x + 1.8 * k, 3.75 * k, c);
        shape(s, '#3b1626', [[x - 2.4 * k, 4.95 * k], [x - 2 * k, 4.35 * k], [x + 2 * k, 4.35 * k], [x + 2.4 * k, 4.95 * k], [x, 4.7 * k]]);
      }
      // A cherry tree leaning in from the left.
      shape(s, '#3b2230', [[cam.x0 - 6, 0], [cam.x0 - 5, 0], [cam.x0 - 3.4, 6.2], [cam.x0 - 3.8, 6.4]]);
      for (let i = 0; i < 16; i++) disc(s, cam.x0 - 6.2 + rnd(i) * 6, 6 + rnd(i + 40) * 3 + Math.sin(t + i) * 0.05, 0.6 + rnd(i + 80) * 0.6, i % 2 ? 'rgba(249,168,212,0.8)' : 'rgba(244,114,182,0.7)');
      break;
    }
    case 'desert': {
      disc(s, cam.x0 + W * 0.3, H * 0.66, H * 0.17, 'rgba(255,244,214,0.95)');
      disc(s, cam.x0 + W * 0.3, H * 0.66, H * 0.23, 'rgba(255,236,190,0.25)');
      for (const [p, w, k] of [[-0.25, 7, 0.42], [0.55, 9, 0.5], [1.12, 8, 0.4]]) {
        const x = cam.x0 + W * p;
        shape(s, '#b5623a', [[x - w * 0.6, 0], [x - w * 0.42, H * k], [x + w * 0.42, H * k], [x + w * 0.6, 0]]);
        box(s, x - w * 0.42, H * k * 0.72, x + w * 0.44, H * k * 0.78, '#9a4e2c');
      }
      for (const [x, k] of [[cam.x0 - 3, 1], [cam.x1 + 1.8, 1.25], [cam.x1 + 6, 0.8]]) {
        const c = '#3f5b34';
        box(s, x - 0.22 * k, 0, x + 0.22 * k, 3 * k, c); disc(s, x, 3 * k, 0.22 * k, c);
        box(s, x - 0.95 * k, 1.3 * k, x, 1.6 * k, c); box(s, x - 0.95 * k, 1.3 * k, x - 0.65 * k, 2.3 * k, c);
        box(s, x, 1.7 * k, x + 0.9 * k, 2 * k, c); box(s, x + 0.6 * k, 1.7 * k, x + 0.9 * k, 2.6 * k, c);
      }
      // Tumbleweed.
      const x = cam.x0 - 8 + ((t * 3.2) % (W + 16));
      const y = 0.45 + Math.abs(Math.sin(t * 3)) * 0.5;
      ctx.strokeStyle = '#6b4423';
      ctx.lineWidth = Math.max(1, 0.05 * s.scale);
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.ellipse(s.sx(x), s.sy(y), 0.42 * s.scale, 0.18 * s.scale, t * 5 + i * 0.63, 0, Math.PI * 2); ctx.stroke(); }
      break;
    }
    case 'space': {
      const [x, y, r] = [cam.x0 + W * 0.8, H * 0.74, H * 0.17];
      disc(s, x, y, r * 1.12, 'rgba(96,165,250,0.18)');
      disc(s, x, y, r, '#2563eb');
      for (const [dx, dy, k] of [[-0.35, 0.2, 0.42], [0.25, -0.25, 0.36], [0.35, 0.4, 0.2], [-0.2, -0.55, 0.22]]) disc(s, x + dx * r, y + dy * r, k * r, '#22a06b');
      disc(s, x + r * 0.32, y - r * 0.12, r * 0.98, 'rgba(2,3,10,0.5)');
      ridge(s, '#2b3247', H * 0.16, W * 0.09, 9);
      for (let i = 0; i < 9; i++) {
        const cx = cam.x0 - 8 + i * (W + 16) / 8.5;
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath(); ctx.ellipse(s.sx(cx), s.sy(0.25), (0.8 + rnd(i) * 0.8) * s.scale, 0.14 * s.scale, 0, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'aurora': {
      for (let b = 0; b < 3; b++) {
        const col = ['rgba(74,222,128,', 'rgba(45,212,191,', 'rgba(167,139,250,'][b];
        for (let x = cam.x0 - 14, i = 0; x < cam.x1 + 14; x += 0.7, i++) {
          const y = H * (0.62 + b * 0.1) + Math.sin(x * 0.35 + t * 0.5 + b * 2) * 0.8;
          const len = 2 + Math.sin(x * 0.9 + t + b) * 0.9;
          box(s, x, y, x + 0.72, y + len, `${col}${(0.1 + 0.07 * Math.sin(i * 0.5 + t * 0.8)).toFixed(3)})`);
        }
      }
      ridge(s, '#1c4a6b', H * 0.5, W * 0.12, 21);
      ridge(s, '#2f6f92', H * 0.28, W * 0.08, 5);
      break;
    }
    case 'grid': {
      const [x, y, r] = [mid, H * 0.42, H * 0.36];
      disc(s, x, y, r, '#f472b6');
      disc(s, x, y + r * 0.2, r * 0.8, '#fb923c');
      for (let i = 0; i < 7; i++) box(s, x - r - 0.1, y - r + i * r * 0.2, x + r + 0.1, y - r + i * r * 0.2 + r * (0.11 - i * 0.012), '#3b0b5e');
      for (let i = 0; i < 22; i++) {
        const bx = cam.x0 - 12 + i * (W + 24) / 22;
        const bh = 2 + rnd(i) * H * 0.4;
        box(s, bx, 0, bx + W * 0.05, bh, '#1d0b45');
        box(s, bx, bh - 0.08, bx + W * 0.05, bh, i % 2 ? '#22d3ee' : '#e879f9');
        for (let k = 0; k < 4; k++) if (rnd(i * 7 + k + Math.floor(t * 0.7)) > 0.45) box(s, bx + 0.25, 0.7 + k * bh * 0.2, bx + 0.6, 0.95 + k * bh * 0.2, 'rgba(253,224,71,0.7)');
      }
      break;
    }
    case 'volcano': {
      const x = cam.x0 + W * 0.7;
      shape(s, '#2b0a05', [[x - W * 0.5, 0], [x - W * 0.07, H * 0.72], [x + W * 0.07, H * 0.72], [x + W * 0.5, 0]]);
      const glow = 0.6 + 0.25 * Math.sin(t * 2.3);
      disc(s, x, H * 0.74, W * 0.09, `rgba(251,146,60,${(glow * 0.5).toFixed(3)})`);
      shape(s, `rgba(249,115,22,${glow.toFixed(3)})`, [[x - W * 0.05, H * 0.72], [x + W * 0.05, H * 0.72], [x + W * 0.03, H * 0.42], [x + W * 0.12, 0], [x - W * 0.04, 0], [x - W * 0.01, H * 0.4]]);
      ridge(s, '#3b0f08', H * 0.22, W * 0.1, 31);
      break;
    }
    case 'colossus': {
      ridge(s, 'rgba(36,56,42,0.7)', H * 0.45, W * 0.13, 13);
      for (const [cx, k] of [[cam.x0 - 3.2, 1], [cam.x1 + 3.2, 1]]) {
        const c = '#56654a';
        const y = H * 0.62 * k;
        box(s, cx - 1.7, 0, cx + 1.7, y * 0.6, c);
        shape(s, c, [[cx - 2.4, y * 0.6], [cx + 2.4, y * 0.6], [cx + 2, y * 0.78], [cx - 2, y * 0.78]]);
        box(s, cx - 1.1, y * 0.78, cx + 1.1, y * 1.12, '#64745a');
        box(s, cx - 0.75, y * 0.97, cx - 0.2, y * 1.01, '#a3e635');
        box(s, cx + 0.2, y * 0.97, cx + 0.75, y * 1.01, '#a3e635');
        box(s, cx - 0.2, y * 0.85, cx + 0.2, y * 0.98, '#4a5741');
      }
      break;
    }
  }
}

/** What moves through the air in front of the fighters, lamps and the tint of the edge. */
export function drawAir(s: Stage, view: RoomView): void {
  const { ctx, w, h } = s;
  const t = s.now / 1000;
  ctx.save();
  if (view.scene === 'spotlights') {
    for (let i = 0; i < 4; i++) {
      const x = w * (0.14 + i * 0.24);
      const to = x + Math.sin(t * 0.7 + i * 1.7) * w * 0.16;
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(255,240,200,0.2)');
      g.addColorStop(1, 'rgba(255,240,200,0.02)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(x - 8, 0); ctx.lineTo(x + 8, 0); ctx.lineTo(to + w * 0.09, h); ctx.lineTo(to - w * 0.09, h); ctx.closePath(); ctx.fill();
    }
  }
  if (view.scene === 'grid') {
    ctx.strokeStyle = 'rgba(232,121,249,0.35)';
    ctx.lineWidth = 1;
    const y0 = s.sy(0);
    for (let i = 0; i < 8; i++) { const y = y0 + ((i + (t * 0.8) % 1) / 8) ** 2 * (h - y0 + 20); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    for (let i = -14; i <= 14; i++) { ctx.beginPath(); ctx.moveTo(w / 2 + i * w * 0.05, y0); ctx.lineTo(w / 2 + i * w * 0.12, h); ctx.stroke(); }
  }
  /** Endless drift: a start point, a speed (screens per second) and a sway. */
  const drift = (n: number, vx: number, vy: number, sway: number, draw: (x: number, y: number, i: number) => void) => {
    for (let i = 0; i < n; i++) {
      const k = 0.6 + rnd(i + 5) * 0.8;
      const x = (((rnd(i) + vx * k * t + Math.sin(t * k + i) * sway) % 1.1) + 1.1) % 1.1;
      const y = (((rnd(i + 99) + vy * k * t) % 1.1) + 1.1) % 1.1;
      draw((x - 0.05) * w, (y - 0.05) * h, i);
    }
  };
  const dot = (x: number, y: number, r: number) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };
  switch (view.air) {
    case 'dust':
      ctx.fillStyle = 'rgba(255,235,200,0.22)';
      drift(34, 0.02, -0.01, 0.02, (x, y, i) => dot(x, y, 1 + rnd(i) * 1.6));
      break;
    case 'petals':
      drift(46, 0.05, 0.07, 0.03, (x, y, i) => {
        ctx.fillStyle = i % 3 ? 'rgba(251,182,206,0.85)' : 'rgba(255,228,236,0.85)';
        ctx.beginPath(); ctx.ellipse(x, y, 4 + rnd(i) * 2.5, 2.2, t * (1 + rnd(i)) + i, 0, Math.PI * 2); ctx.fill();
      });
      break;
    case 'stars':
      drift(40, 0.002, 0, 0, (x, y, i) => {
        ctx.fillStyle = `rgba(226,232,255,${(0.25 + 0.3 * Math.abs(Math.sin(t + i))).toFixed(3)})`;
        dot(x, y, 0.7 + rnd(i) * 0.9);
      });
      break;
    case 'snow':
      ctx.fillStyle = 'rgba(240,250,255,0.8)';
      drift(80, 0.03, 0.09, 0.02, (x, y, i) => dot(x, y, 1 + rnd(i) * 2));
      break;
    case 'rain':
      ctx.strokeStyle = 'rgba(103,232,249,0.3)';
      ctx.lineWidth = 1.2;
      drift(60, -0.08, 0.95, 0, (x, y) => { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 2, y + 16); ctx.stroke(); });
      break;
    case 'embers':
      drift(56, 0.02, -0.12, 0.03, (x, y, i) => {
        ctx.fillStyle = i % 2 ? 'rgba(251,146,60,0.85)' : 'rgba(253,224,71,0.75)';
        dot(x, y, 1 + rnd(i) * 1.8);
      });
      break;
  }
  if (view.edge) {
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.68);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, view.edge);
    ctx.fillStyle = g;
    ctx.fillRect(-9, -9, w + 18, h + 18);
  }
  ctx.restore();
}

export interface Light { x: number; y: number; r: number }

/** Lights out: everything is dark except around the lights (screen coordinates). `cover` is a canvas of its own. */
export function drawDark(ctx: CanvasRenderingContext2D, cover: HTMLCanvasElement, w: number, h: number, lights: readonly Light[]): void {
  // Half size is plenty for soft light and four times cheaper.
  const c = cover.getContext('2d');
  if (!c) return;
  const [cw, ch] = [Math.ceil(w / 2), Math.ceil(h / 2)];
  if (cover.width !== cw || cover.height !== ch) { cover.width = cw; cover.height = ch; }
  c.setTransform(0.5, 0, 0, 0.5, 0, 0);
  c.globalCompositeOperation = 'source-over';
  c.clearRect(0, 0, w, h);
  c.fillStyle = 'rgba(3,4,8,0.97)';
  c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = 'destination-out';
  for (const l of lights) {
    const g = c.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.9)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(l.x, l.y, l.r, 0, Math.PI * 2);
    c.fill();
  }
  c.globalCompositeOperation = 'source-over';
  ctx.drawImage(cover, -12, -12, w + 24, h + 24);
}
