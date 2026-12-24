import type { DecorDef, DecorKind, LevelTheme } from '../level/building';

/**
 * Furniture behind the fighters. Every piece is painted once, with shading, into its own small picture
 * and then only copied each frame. Drawing is in metres with y up; (0, 0) is the middle of the piece's foot.
 */

/** Picture area around a piece, in metres. */
const HALF_W = 2.4;
const TOP = 3.8;
const FOOT = 0.1;
/** Picture sharpness steps in pixels per metre: the smallest one that is sharp enough is used. */
const SHARPNESS = [32, 64, 128];

type C2D = CanvasRenderingContext2D;

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** Lighter (t > 0) or darker (t < 0) version of a #rrggbb colour. */
function shade(c: string, t: number): string {
  const to = t > 0 ? 255 : 0;
  return `rgb(${hex(c).map((v) => Math.round(v + (to - v) * Math.abs(t))).join(',')})`;
}

class Pen {
  constructor(readonly c: C2D) {}

  /** Rounded block lit from above. */
  box(x0: number, y0: number, x1: number, y1: number, color: string, r = 0.03) {
    const g = this.c.createLinearGradient(0, y1, 0, y0);
    g.addColorStop(0, shade(color, 0.16));
    g.addColorStop(0.25, color);
    g.addColorStop(1, shade(color, -0.24));
    this.flat(x0, y0, x1, y1, g, r);
  }
  flat(x0: number, y0: number, x1: number, y1: number, fill: string | CanvasGradient, r = 0) {
    this.c.fillStyle = fill;
    this.c.beginPath();
    this.c.roundRect(x0, y0, x1 - x0, y1 - y0, Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2));
    this.c.fill();
  }
  /** Round upright thing (leg, pot, barrel), lit from the left; `top` is its half width at the top. */
  round(x: number, y0: number, y1: number, half: number, color: string, top = half) {
    const c = this.c;
    const m = Math.max(half, top);
    const g = c.createLinearGradient(x - m, 0, x + m, 0);
    g.addColorStop(0, shade(color, -0.2));
    g.addColorStop(0.3, shade(color, 0.22));
    g.addColorStop(1, shade(color, -0.42));
    this.shape([[x - half, y0], [x + half, y0], [x + top, y1], [x - top, y1]], g);
  }
  /** Plank with grain. */
  wood(x0: number, y0: number, x1: number, y1: number, color: string, r = 0.02) {
    this.box(x0, y0, x1, y1, color, r);
    const c = this.c;
    c.save();
    c.beginPath();
    c.rect(x0, y0, x1 - x0, y1 - y0);
    c.clip();
    c.globalAlpha = 0.3;
    const upright = y1 - y0 > x1 - x0;
    const [len, deep] = upright ? [y1 - y0, x1 - x0] : [x1 - x0, y1 - y0];
    for (let d = 0.05, i = 0; d < deep; d += 0.075, i++) {
      const w = 0.018 * (i % 2 ? 1 : -1);
      const pts = [0, 0.3, 0.7, 1].map((t, k) => (upright ? [x0 + d + (k % 2 ? w : 0), y0 + len * t] : [x0 + len * t, y0 + d + (k % 2 ? w : 0)]));
      this.curve(pts, 0.012, shade(color, -0.55));
    }
    c.restore();
  }
  shape(pts: number[][], fill: string | CanvasGradient) {
    const c = this.c;
    c.fillStyle = fill;
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fill();
  }
  oval(x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient, turn = 0) {
    this.c.fillStyle = fill;
    this.c.beginPath();
    this.c.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
    this.c.fill();
  }
  /** Ball or cushion with a soft highlight. */
  ball(x: number, y: number, rx: number, ry: number, color: string, turn = 0) {
    const g = this.c.createRadialGradient(x - rx * 0.3, y + ry * 0.4, 0, x, y, Math.max(rx, ry));
    g.addColorStop(0, shade(color, 0.28));
    g.addColorStop(0.6, color);
    g.addColorStop(1, shade(color, -0.3));
    this.oval(x, y, rx, ry, g, turn);
  }
  /** Smooth line through the points. */
  curve(pts: number[][], width: number, color: string) {
    const c = this.c;
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const end = i === pts.length - 2 ? pts[i + 1] : [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2];
      c.quadraticCurveTo(pts[i][0], pts[i][1], end[0], end[1]);
    }
    if (pts.length === 2) c.lineTo(pts[1][0], pts[1][1]);
    c.stroke();
  }
  /** Soft pool of light. */
  glow(x: number, y: number, r: number, rgb: string, a: number) {
    const g = this.c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    this.oval(x, y, r, r, g);
  }
  shadow(half: number) {
    this.flat(-half, -0.02, half, 0.05, 'rgba(0,0,0,0.35)', 0.05);
  }
  /** Drawer or door front with a knob or bar. */
  front(x0: number, y0: number, x1: number, y1: number, color: string, knob: 'mid' | 'left' | 'right' = 'mid') {
    this.flat(x0, y0, x1, y1, shade(color, -0.45), 0.02);
    this.wood(x0 + 0.015, y0 + 0.015, x1 - 0.015, y1 - 0.015, color);
    const kx = knob === 'mid' ? (x0 + x1) / 2 : knob === 'left' ? x0 + 0.09 : x1 - 0.09;
    this.ball(kx, (y0 + y1) / 2, 0.032, 0.032, '#c9a75c');
  }
}

const FABRIC = ['#a8483f', '#3f6f7d', '#8a7a4a'];
const SHEETS = ['#7c3f55', '#3d6a8c', '#4f7a5a'];
const BOOKS = ['#a63d40', '#3b6ea5', '#d9a441', '#5b8c5a', '#7d5ba6', '#d8cfc0', '#2f4858'];
const OAK = '#93683d';
const WALNUT = '#6b4529';
const STEEL = '#8a929e';

/** A dining chair from the side, facing `f`. */
function chair(p: Pen, x: number, f: 1 | -1, color = OAK, seat = '#a8483f') {
  const at = (dx: number) => x + dx * f;
  p.curve([[at(-0.21), 0.02], [at(-0.19), 0.45], [at(-0.27), 1.08]], 0.06, shade(color, -0.12));
  p.curve([[at(0.2), 0.02], [at(0.17), 0.45]], 0.055, shade(color, -0.12));
  p.curve([[at(-0.19), 0.2], [at(0.18), 0.2]], 0.03, shade(color, -0.3));
  p.box(Math.min(at(-0.23), at(0.24)), 0.42, Math.max(at(-0.23), at(0.24)), 0.48, color);
  p.box(Math.min(at(-0.2), at(0.23)), 0.47, Math.max(at(-0.2), at(0.23)), 0.55, seat, 0.04);
  p.curve([[at(-0.225), 0.72], [at(-0.27), 1.06]], 0.1, shade(color, 0.08));
}

function plate(p: Pen, x: number, y: number) {
  p.oval(x, y + 0.02, 0.17, 0.025, '#e6e2d8');
}
function bottle(p: Pen, x: number, y: number, color: string) {
  p.round(x, y, y + 0.2, 0.045, color);
  p.round(x, y + 0.2, y + 0.26, 0.045, color, 0.018);
  p.round(x, y + 0.26, y + 0.33, 0.018, color);
}
function books(p: Pen, x0: number, x1: number, y: number, max: number, seed: number) {
  for (let x = x0, i = seed; x < x1 - 0.05; i++) {
    const w = 0.05 + ((i * 7) % 4) * 0.012;
    const h = max * (0.7 + ((i * 5) % 7) * 0.045);
    const color = BOOKS[(i * 3 + seed) % BOOKS.length];
    p.box(x, y, Math.min(x + w, x1), y + h, color, 0.008);
    p.flat(x + 0.008, y + h * 0.72, Math.min(x + w, x1) - 0.008, y + h * 0.78, 'rgba(255,235,180,0.55)');
    x += w + 0.006;
  }
}
function flowers(p: Pen, x: number, y: number) {
  p.round(x, y, y + 0.17, 0.05, '#5d8aa8', 0.065);
  [[-0.1, 0.36, '#e8b04a'], [0, 0.42, '#d9596a'], [0.1, 0.35, '#e9e2d0']].forEach(([dx, dy, c]) => {
    p.curve([[x, y + 0.15], [x + Number(dx) * 0.4, y + 0.25], [x + Number(dx), y + Number(dy)]], 0.014, '#4d7a45');
    p.ball(x + Number(dx), y + Number(dy), 0.05, 0.05, String(c));
  });
}
function legs(p: Pen, half: number, h: number, color: string, w = 0.04) {
  for (const x of [-half, half]) p.round(x, 0, h, w * 0.75, color, w);
}

/** One painter per piece; `v` (0–2) picks a colour variation. */
const ART: Record<DecorKind, (p: Pen, v: number, accent: string) => void> = {
  sofa(p, v) {
    const c = FABRIC[v];
    p.shadow(1.18);
    for (const x of [-0.95, 0.95]) p.round(x, 0, 0.13, 0.03, WALNUT, 0.045);
    p.box(-1.02, 0.3, 1.02, 0.98, shadeHex(c, -0.1), 0.14);
    for (const x of [-0.5, 0.5]) p.box(x - 0.46, 0.5, x + 0.46, 0.93, c, 0.13);
    p.box(-1.04, 0.12, 1.04, 0.34, shadeHex(c, -0.2), 0.05);
    for (const x of [-0.475, 0.475]) p.box(x - 0.47, 0.32, x + 0.47, 0.53, shadeHex(c, 0.08), 0.08);
    for (const x of [-1.05, 1.05]) { p.box(x - 0.14, 0.12, x + 0.14, 0.64, c, 0.1); p.ball(x, 0.6, 0.15, 0.11, c); }
    p.c.save(); p.c.translate(-0.66, 0.7); p.c.rotate(0.25); p.box(-0.19, -0.19, 0.19, 0.19, '#dcc48e', 0.08); p.curve([[-0.13, 0], [0.13, 0]], 0.02, '#a98b4a'); p.c.restore();
    if (v === 1) cat(p, 0.5, 0.53);
  },
  armchair(p, v) {
    const c = FABRIC[(v + 1) % 3];
    p.shadow(0.58);
    for (const x of [-0.42, 0.42]) p.round(x, 0, 0.14, 0.025, WALNUT, 0.04);
    p.box(-0.42, 0.3, 0.42, 1.12, c, 0.2);
    for (const [x, y] of [[-0.18, 0.86], [0.18, 0.86], [0, 0.7]]) p.oval(x, y, 0.022, 0.022, shade(c, -0.45));
    p.box(-0.46, 0.13, 0.46, 0.36, shadeHex(c, -0.18), 0.05);
    p.box(-0.37, 0.33, 0.37, 0.53, shadeHex(c, 0.1), 0.08);
    for (const x of [-0.47, 0.47]) p.box(x - 0.12, 0.13, x + 0.12, 0.68, c, 0.11);
  },
  coffeeTable(p) {
    p.shadow(0.66);
    legs(p, 0.55, 0.4, WALNUT);
    p.wood(-0.56, 0.14, 0.56, 0.18, WALNUT);
    p.wood(-0.68, 0.39, 0.68, 0.46, OAK);
    p.box(-0.45, 0.18, -0.08, 0.22, '#3b6ea5', 0.01); p.box(-0.42, 0.22, -0.1, 0.26, '#d9a441', 0.01);
    p.round(0.02, 0.46, 0.55, 0.04, '#e6e2d8', 0.05); p.curve([[0.06, 0.53], [0.11, 0.51], [0.06, 0.48]], 0.015, '#e6e2d8');
    p.oval(0.38, 0.52, 0.17, 0.055, '#7f8c93');
    p.ball(0.3, 0.57, 0.06, 0.06, '#b8433c'); p.ball(0.42, 0.58, 0.06, 0.06, '#7ea04a'); p.ball(0.37, 0.61, 0.055, 0.055, '#e09a3e');
  },
  tv(p) {
    p.shadow(0.98);
    for (const x of [-0.85, 0.85]) p.round(x, 0, 0.1, 0.02, '#2c2723', 0.03);
    p.wood(-0.96, 0.08, 0.96, 0.52, WALNUT);
    p.front(-0.9, 0.13, -0.32, 0.46, WALNUT, 'right'); p.front(0.32, 0.13, 0.9, 0.46, WALNUT, 'left');
    p.flat(-0.28, 0.13, 0.28, 0.46, '#1a1512', 0.02); p.box(-0.2, 0.15, 0.2, 0.23, '#30353d', 0.02); p.oval(0.13, 0.19, 0.014, 0.014, '#4ade80');
    p.box(-0.22, 0.52, 0.22, 0.55, '#20242b', 0.02); p.box(-0.04, 0.54, 0.04, 0.66, '#20242b');
    p.box(-0.8, 0.62, 0.8, 1.55, '#15181d', 0.04);
  },
  bookcase(p, v) {
    p.shadow(0.68);
    p.wood(-0.66, 0, 0.66, 2.35, WALNUT);
    for (let i = 0; i < 4; i++) {
      const y = 0.47 + i * 0.46;
      p.flat(-0.58, y, 0.58, y + 0.41, '#2a1b12');
      p.flat(-0.58, y + 0.33, 0.58, y + 0.41, 'rgba(0,0,0,0.35)');
      if (i === 1) { books(p, -0.55, 0.02, y, 0.33, v + 2); p.round(0.32, y, y + 0.2, 0.05, '#5d8aa8', 0.1); }
      else if (i === 2) { p.ball(-0.35, y + 0.17, 0.13, 0.13, '#3b7ea1'); p.curve([[-0.35, y + 0.02], [-0.5, y + 0.12], [-0.42, y + 0.32]], 0.018, '#c9a75c'); p.box(-0.45, y, -0.25, y + 0.03, '#c9a75c'); books(p, -0.1, 0.55, y, 0.34, v + 5); }
      else books(p, -0.55, 0.55, y, 0.34, v + i * 4 + 1);
    }
    p.front(-0.6, 0.06, -0.01, 0.42, WALNUT, 'right'); p.front(0.01, 0.06, 0.6, 0.42, WALNUT, 'left');
    p.wood(-0.72, 2.32, 0.72, 2.42, WALNUT);
  },
  dining(p, v) {
    p.shadow(1.5);
    chair(p, -1.22, 1, OAK, FABRIC[v]); chair(p, 1.22, -1, OAK, FABRIC[v]);
    legs(p, 0.82, 0.72, OAK, 0.055);
    p.wood(-0.9, 0.62, 0.9, 0.72, shadeHex(OAK, -0.15));
    p.wood(-1.02, 0.71, 1.02, 0.79, OAK);
    p.flat(-0.32, 0.6, 0.32, 0.8, '#d8d2c2', 0.02);
    p.flat(-0.32, 0.62, 0.32, 0.645, FABRIC[v]);
    for (const x of [-0.7, 0.7]) { plate(p, x, 0.79); p.ball(x, 0.85, 0.09, 0.04, '#b0793a'); }
    p.round(-0.42, 0.79, 0.94, 0.03, '#b9d4de', 0.04); p.round(0.42, 0.79, 0.94, 0.03, '#b9d4de', 0.04);
    flowers(p, 0, 0.8);
  },
  chair(p, v) { p.shadow(0.28); chair(p, 0, v % 2 ? 1 : -1, OAK, FABRIC[v]); },
  kitchen(p) {
    const door = '#cfc8b6';
    p.shadow(1.48);
    p.flat(-1.44, 0, 1.44, 0.1, '#25221f');
    p.box(-1.46, 0.08, 1.46, 0.88, '#a59d8b');
    p.front(-1.42, 0.12, -0.98, 0.84, door, 'right'); p.front(-0.96, 0.12, -0.52, 0.84, door, 'left');
    p.front(0.5, 0.6, 1.42, 0.84, door); p.front(0.5, 0.36, 1.42, 0.58, door); p.front(0.5, 0.12, 1.42, 0.34, door);
    // Oven with a window and a row of knobs.
    p.box(-0.48, 0.08, 0.46, 0.88, '#59606b'); p.flat(-0.38, 0.18, 0.36, 0.58, '#14171c', 0.04); p.flat(-0.34, 0.22, 0.32, 0.36, 'rgba(232,140,60,0.35)', 0.03);
    p.box(-0.38, 0.62, 0.36, 0.66, '#c8ced6', 0.02);
    for (let i = 0; i < 4; i++) p.ball(-0.31 + i * 0.2, 0.77, 0.035, 0.035, '#d6dae0');
    p.box(-1.5, 0.87, 1.5, 0.95, '#4e5258', 0.02); p.flat(-1.5, 0.93, 1.5, 0.95, 'rgba(255,255,255,0.18)');
    // Pot, pan, tap, bread board.
    p.box(-0.42, 0.95, 0.4, 0.97, '#23262c'); p.round(-0.2, 0.97, 1.17, 0.16, '#a8483f'); p.box(-0.38, 1.16, -0.02, 1.19, '#c25b50'); p.ball(-0.2, 1.21, 0.03, 0.03, '#22252a');
    p.box(0.08, 0.97, 0.34, 1.02, '#22252a', 0.02); p.curve([[0.34, 1], [0.55, 1.04]], 0.03, '#22252a');
    p.curve([[-1.0, 0.95], [-1.0, 1.28], [-0.86, 1.3], [-0.8, 1.16]], 0.035, '#c8ced6'); p.box(-1.3, 0.93, -0.66, 0.955, '#c8ced6');
    p.wood(0.72, 0.95, 1.12, 0.98, OAK); p.ball(0.9, 1.03, 0.14, 0.07, '#c08a48');
    bottle(p, 1.24, 0.95, '#4f7a4a'); bottle(p, 1.36, 0.95, '#b58a3a');
  },
  fridge(p) {
    p.shadow(0.48);
    p.box(-0.46, 0.04, 0.46, 1.98, '#c3cad1', 0.06);
    p.flat(-0.46, 1.29, 0.46, 1.31, '#6d757e');
    p.flat(0.3, 0.06, 0.45, 1.96, 'rgba(0,0,0,0.08)', 0.05);
    p.box(-0.38, 0.7, -0.34, 1.2, '#6d757e', 0.02); p.box(-0.38, 1.4, -0.34, 1.75, '#6d757e', 0.02);
    p.flat(-0.12, 1.5, 0.12, 1.75, '#f0e6c0'); p.curve([[-0.07, 1.6], [-0.02, 1.68], [0.03, 1.6], [0.08, 1.68]], 0.015, '#b8433c');
    p.ball(0, 1.76, 0.025, 0.025, '#b8433c'); p.ball(0.24, 1.55, 0.03, 0.03, '#d9a441'); p.ball(0.22, 1.68, 0.03, 0.03, '#3b6ea5');
  },
  bed(p, v) {
    const c = SHEETS[v];
    p.shadow(1.28);
    p.wood(-1.26, 0, -1.14, 1.2, WALNUT, 0.05); p.wood(1.14, 0, 1.24, 0.68, WALNUT, 0.04);
    p.wood(-1.16, 0.18, 1.16, 0.36, WALNUT);
    p.box(-1.14, 0.34, 1.14, 0.6, '#d5d0c6', 0.07);
    p.box(-1.1, 0.56, -0.56, 0.8, '#eeeae1', 0.11); p.curve([[-1.0, 0.66], [-0.84, 0.69], [-0.7, 0.65]], 0.012, '#bdb7ab');
    // Blanket hanging over the side with folds.
    p.box(-0.5, 0.24, 1.17, 0.72, c, 0.1); p.box(-0.52, 0.56, -0.24, 0.735, '#e4dfd4', 0.06);
    for (let i = 0; i < 6; i++) p.curve([[-0.12 + i * 0.22, 0.62], [-0.14 + i * 0.23, 0.45], [-0.1 + i * 0.22, 0.27]], 0.02, shade(c, -0.28));
    if (v !== 1) teddy(p, -0.32, 0.72);
  },
  nightstand(p) {
    p.shadow(0.28);
    legs(p, 0.22, 0.12, WALNUT, 0.03);
    p.wood(-0.28, 0.1, 0.28, 0.56, WALNUT); p.front(-0.24, 0.34, 0.24, 0.52, OAK); p.front(-0.24, 0.13, 0.24, 0.32, OAK);
    p.round(0, 0.56, 0.74, 0.07, '#5d8aa8', 0.03);
    p.glow(0, 0.9, 0.6, '255,214,140', 0.4);
    p.round(0, 0.74, 1.0, 0.18, '#ecd29a', 0.11);
  },
  wardrobe(p) {
    p.shadow(0.78);
    for (const x of [-0.65, 0.65]) p.round(x, 0, 0.1, 0.04, WALNUT, 0.055);
    p.wood(-0.76, 0.08, 0.76, 2.35, OAK);
    p.front(-0.7, 0.42, -0.01, 2.26, OAK, 'right'); p.front(0.01, 0.42, 0.7, 2.26, OAK, 'left');
    for (const x of [-0.36, 0.36]) for (const [a, b] of [[0.52, 1.24], [1.42, 2.16]]) { p.flat(x - 0.22, a, x + 0.18, b, shade(OAK, -0.35), 0.02); p.wood(x - 0.2, a + 0.02, x + 0.16, b - 0.02, shadeHex(OAK, 0.1)); }
    p.front(-0.7, 0.13, 0.7, 0.39, OAK);
    p.wood(-0.82, 2.32, 0.82, 2.42, WALNUT);
    p.box(-0.5, 2.42, 0.2, 2.68, '#7d5b3e', 0.04); p.curve([[-0.24, 2.68], [-0.15, 2.76], [-0.06, 2.68]], 0.03, '#4a3423');
  },
  dresser(p) {
    p.shadow(0.68);
    legs(p, 0.58, 0.12, WALNUT, 0.045);
    p.wood(-0.66, 0.1, 0.66, 0.84, WALNUT);
    for (const y of [0.13, 0.36, 0.59]) { p.front(-0.62, y, -0.01, y + 0.22, OAK); p.front(0.01, y, 0.62, y + 0.22, OAK); }
    p.wood(-0.7, 0.83, 0.7, 0.89, WALNUT);
    mirror(p, 0, 1.45, 0.38, 0.5);
    bottle(p, -0.52, 0.89, '#c06a86'); p.round(-0.38, 0.89, 1.0, 0.05, '#dcc48e', 0.05); p.round(0.5, 0.89, 1.02, 0.07, '#5d8aa8', 0.05);
  },
  bath(p) {
    p.shadow(0.9);
    for (const x of [-0.65, 0.65]) p.ball(x, 0.07, 0.07, 0.08, '#c9a75c');
    p.c.beginPath(); p.c.moveTo(-0.96, 0.72); p.c.bezierCurveTo(-0.92, 0.05, -0.6, 0.12, 0, 0.12); p.c.bezierCurveTo(0.6, 0.12, 0.85, 0.05, 0.92, 0.72); p.c.closePath();
    const g = p.c.createLinearGradient(0, 0.72, 0, 0.1); g.addColorStop(0, '#f1f3f4'); g.addColorStop(1, '#9aa5ac'); p.c.fillStyle = g; p.c.fill();
    for (const [x, r] of [[-0.6, 0.12], [-0.4, 0.16], [-0.15, 0.13], [0.08, 0.17], [0.3, 0.12], [0.48, 0.1]]) p.ball(x, 0.76, r, r * 0.9, '#dbe7ee');
    p.box(-1, 0.68, 0.96, 0.76, '#e9edef', 0.04);
    p.curve([[0.84, 0.75], [0.84, 1.12], [0.68, 1.12], [0.64, 1.0]], 0.045, '#c8ced6');
    p.ball(-0.3, 0.93, 0.1, 0.07, '#f2c53d'); p.ball(-0.23, 1.02, 0.055, 0.055, '#f2c53d'); p.shape([[-0.19, 1.03], [-0.12, 1.01], [-0.19, 0.99]], '#e07a2f'); p.oval(-0.215, 1.035, 0.01, 0.01, '#1c1f28');
  },
  toilet(p) {
    p.shadow(0.36);
    p.round(0.08, 0, 0.3, 0.17, '#dfe4e6', 0.13);
    p.box(-0.38, 0.55, -0.14, 1.0, '#e6eaec', 0.04); p.box(-0.4, 0.98, -0.12, 1.04, '#f1f3f4', 0.02); p.box(-0.34, 0.86, -0.27, 0.89, STEEL);
    p.c.beginPath(); p.c.moveTo(-0.3, 0.46); p.c.bezierCurveTo(-0.28, 0.12, 0.3, 0.12, 0.38, 0.46); p.c.closePath(); p.c.fillStyle = '#cfd6da'; p.c.fill();
    p.box(-0.32, 0.44, 0.4, 0.5, '#f1f3f4', 0.03); p.box(-0.2, 0.5, -0.13, 0.95, '#f6f7f8', 0.03);
  },
  washbasin(p) {
    p.shadow(0.3);
    p.round(0, 0, 0.66, 0.13, '#dfe4e6', 0.1);
    p.c.beginPath(); p.c.moveTo(-0.4, 0.86); p.c.bezierCurveTo(-0.36, 0.6, 0.36, 0.6, 0.4, 0.86); p.c.closePath(); p.c.fillStyle = '#d5dbde'; p.c.fill();
    p.box(-0.42, 0.82, 0.42, 0.89, '#f1f3f4', 0.03);
    p.curve([[0, 0.89], [0, 1.08], [0.1, 1.08], [0.12, 1.0]], 0.035, '#aeb6bf'); p.box(-0.32, 0.89, -0.2, 0.93, '#8fc1a9', 0.02);
    p.round(0.28, 0.89, 1.0, 0.035, '#b9d4de'); p.curve([[0.27, 0.95], [0.24, 1.1]], 0.015, '#d9596a'); p.curve([[0.29, 0.95], [0.33, 1.1]], 0.015, '#3b6ea5');
  },
  plant(p, v) {
    p.shadow(0.24);
    p.round(0, 0, 0.36, 0.16, ['#b0603c', '#d3cec2', '#56606f'][v], 0.23); p.box(-0.25, 0.32, 0.25, 0.4, ['#bf6c46', '#e0dcd2', '#657082'][v], 0.02);
    p.oval(0, 0.4, 0.21, 0.03, '#33241a');
    // Arched leaves, back to front.
    const leaves: [number, number][] = [[-0.42, 0.95], [0.42, 1.0], [-0.26, 1.24], [0.28, 1.28], [0, 1.42], [-0.4, 0.68], [0.4, 0.7], [-0.12, 1.05], [0.14, 0.98]];
    leaves.forEach(([x, y], i) => {
      const color = ['#2f5a36', '#3f7544', '#569054'][i % 3];
      p.curve([[0, 0.4], [x * 0.3, y * 0.85], [x, y]], 0.022, '#33552f');
      const a = Math.atan2(y - y * 0.8, x * 0.8 || 0.001);
      p.ball(x * 0.86, y * 0.96, 0.22, 0.075, color, a);
      p.curve([[x * 0.86 - Math.cos(a) * 0.17, y * 0.96 - Math.sin(a) * 0.17], [x * 0.86 + Math.cos(a) * 0.18, y * 0.96 + Math.sin(a) * 0.18]], 0.01, shade(color, 0.35));
    });
  },
  lamp(p) {
    p.shadow(0.2);
    p.box(-0.18, 0, 0.18, 0.05, '#4b4640', 0.03); p.round(0, 0.05, 1.45, 0.018, '#b99650');
    p.glow(0, 1.5, 1.0, '255,214,140', 0.38);
    p.round(0, 1.36, 1.76, 0.28, '#e7cc93', 0.17); p.flat(-0.28, 1.35, 0.28, 1.375, '#a98b4a'); p.flat(-0.17, 1.745, 0.17, 1.765, '#a98b4a');
    p.curve([[0.12, 1.36], [0.12, 1.2]], 0.008, '#c9a75c');
  },
  piano(p) {
    p.shadow(1.1);
    p.box(-0.72, 0, 1.08, 0.5, '#241a17'); p.flat(-0.5, 0.06, 0.86, 0.44, '#18110f', 0.02);
    p.box(-0.72, 0.5, 1.08, 1.3, '#2e211d', 0.04); p.box(-0.76, 1.27, 1.12, 1.35, '#3d2c26', 0.02);
    p.box(-0.78, 0.56, 1.14, 0.66, '#3d2c26', 0.02);
    p.flat(-0.68, 0.66, 1.04, 0.74, '#eeeae1'); for (let i = 1; i < 21; i++) p.flat(-0.68 + i * 0.082, 0.66, -0.674 + i * 0.082, 0.74, '#8d877b');
    for (let i = 0; i < 20; i++) if (![2, 6].includes(i % 7)) p.flat(-0.622 + i * 0.082, 0.69, -0.578 + i * 0.082, 0.74, '#14100e');
    p.flat(-0.12, 0.86, 0.48, 1.16, '#e8e2d2', 0.01); for (let i = 0; i < 4; i++) p.flat(-0.07, 0.91 + i * 0.06, 0.43, 0.917 + i * 0.06, '#57524a');
    p.curve([[0.1, 0.06], [0.1, 0.02], [0.18, 0.02]], 0.025, '#c9a75c');
    p.round(-0.95, 0, 0.42, 0.03, '#241a17', 0.03); p.box(-1.14, 0.4, -0.76, 0.5, '#7c3f55', 0.05);
    p.round(0.85, 1.35, 1.5, 0.05, '#c9a75c', 0.03); p.round(0.85, 1.5, 1.66, 0.022, '#eeeae1');
  },
  fireplace(p) {
    const s = '#7f6a5d';
    p.shadow(1);
    p.box(-0.72, 1.4, 0.72, 3.7, '#66564d'); bricks(p, -0.72, 1.5, 0.72, 3.7);
    p.box(-0.92, 0, 0.92, 1.35, s); bricks(p, -0.92, 0.08, 0.92, 1.32);
    p.c.beginPath(); p.c.moveTo(-0.55, 0.06); p.c.lineTo(-0.55, 0.62); p.c.quadraticCurveTo(0, 1.2, 0.55, 0.62); p.c.lineTo(0.55, 0.06); p.c.closePath(); p.c.fillStyle = '#15100e'; p.c.fill();
    p.box(-1, 0, 1, 0.08, '#5b5450', 0.02); p.wood(-1.02, 1.33, 1.02, 1.46, WALNUT);
    p.box(0.42, 1.46, 0.7, 1.74, '#c9a75c'); p.flat(0.46, 1.5, 0.66, 1.7, '#56768a');
    p.round(-0.65, 1.46, 1.54, 0.05, '#c9a75c', 0.03); p.round(-0.65, 1.54, 1.75, 0.022, '#eeeae1');
    log(p, -0.12, 0.13); log(p, 0.16, 0.13); log(p, 0.02, 0.22);
  },
  desk(p, v) {
    p.shadow(1.05);
    // Office chair behind the desk.
    p.curve([[-0.72, 0.07], [-0.95, 0.03]], 0.04, '#22252a'); p.curve([[-0.72, 0.07], [-0.5, 0.03]], 0.04, '#22252a'); p.round(-0.72, 0.05, 0.45, 0.025, '#8a929e');
    for (const x of [-0.95, -0.5]) p.oval(x, 0.035, 0.035, 0.035, '#111318');
    p.box(-0.98, 0.43, -0.45, 0.54, '#56657a', 0.05); p.curve([[-0.93, 0.5], [-1.02, 0.8], [-0.98, 1.22]], 0.1, '#56657a'); p.curve([[-0.86, 0.72], [-0.62, 0.72]], 0.04, '#39434f');
    legs(p, -0.36, 0.7, '#565e69', 0.03); p.wood(0.55, 0.02, 1.02, 0.7, OAK);
    p.front(0.58, 0.47, 0.99, 0.67, OAK); p.front(0.58, 0.26, 0.99, 0.45, OAK); p.front(0.58, 0.05, 0.99, 0.24, OAK);
    p.wood(-0.5, 0.69, 1.12, 0.76, OAK);
    p.box(0.12, 0.76, 0.46, 0.78, '#20242b'); p.box(0.26, 0.77, 0.32, 0.92, '#20242b'); p.box(-0.1, 0.88, 0.68, 1.32, '#171a20', 0.03);
    const g = p.c.createLinearGradient(-0.06, 1.3, 0.64, 0.9); g.addColorStop(0, '#5fa3c9'); g.addColorStop(1, '#28506e'); p.flat(-0.06, 0.92, 0.64, 1.28, g, 0.01);
    for (let i = 0; i < 4; i++) p.flat(0, 1.18 - i * 0.06, 0.2 + ((i + v) % 3) * 0.12, 1.2 - i * 0.06, 'rgba(255,255,255,0.6)');
    p.box(-0.36, 0.76, -0.02, 0.785, '#c8ced6', 0.01); p.round(0.98, 0.76, 0.87, 0.045, ['#a8483f', '#d9a441', '#5b8c5a'][v], 0.05); p.flat(0.72, 0.76, 0.9, 0.8, '#eeeae1');
  },
  waterCooler(p) {
    p.shadow(0.24); p.box(-0.22, 0, 0.22, 0.95, '#d5dade', 0.03); p.flat(-0.14, 0.58, 0.14, 0.8, '#3c444e', 0.02);
    p.box(-0.09, 0.72, -0.03, 0.78, '#3b6ea5'); p.box(0.03, 0.72, 0.09, 0.78, '#b8433c');
    p.round(0, 0.95, 1.03, 0.08, '#6fb0d2', 0.18); p.round(0, 1.03, 1.42, 0.19, '#7dbbd9'); p.flat(-0.12, 1.06, -0.07, 1.38, 'rgba(255,255,255,0.45)', 0.02);
  },
  vending(p, v) {
    const c = ['#a93636', '#2d5f9a', '#2f7a5a'][v];
    p.shadow(0.52); p.box(-0.5, 0.03, 0.5, 2.05, c, 0.04); p.flat(-0.42, 0.55, 0.22, 1.72, '#dfeaf0', 0.02);
    for (let r = 0; r < 4; r++) { for (let i = 0; i < 5; i++) p.round(-0.35 + i * 0.12, 0.6 + r * 0.28, 0.78 + r * 0.28, 0.042, BOOKS[(i + r * 2) % 5]); p.flat(-0.42, 0.575 + r * 0.28, 0.22, 0.6 + r * 0.28, '#7c8894'); }
    p.shape([[-0.42, 1.72], [-0.18, 1.72], [-0.42, 0.9]], 'rgba(255,255,255,0.28)');
    p.flat(-0.36, 0.16, 0.16, 0.4, '#14171c', 0.03); p.box(0.28, 1.1, 0.43, 1.5, '#2b3038'); for (let i = 0; i < 6; i++) p.flat(0.305 + (i % 2) * 0.055, 1.15 + Math.floor(i / 2) * 0.07, 0.345 + (i % 2) * 0.055, 1.19 + Math.floor(i / 2) * 0.07, '#d5dade');
    p.flat(-0.42, 1.8, 0.42, 1.97, 'rgba(255,255,255,0.85)', 0.03); p.curve([[-0.3, 1.88], [-0.1, 1.93], [0.1, 1.84], [0.3, 1.9]], 0.05, c);
  },
  server(p) {
    p.shadow(0.48); p.box(-0.47, 0.03, 0.47, 2.3, '#1c222b', 0.03);
    for (let i = 0; i < 6; i++) { const y = 0.16 + i * 0.35; p.box(-0.39, y, 0.39, y + 0.29, '#39424f', 0.015); for (let k = 0; k < 7; k++) p.flat(-0.33 + k * 0.06, y + 0.07, -0.3 + k * 0.06, y + 0.22, '#12161c'); }
    p.flat(-0.43, 0.08, -0.4, 2.25, 'rgba(255,255,255,0.12)');
  },
  crate(p) {
    p.shadow(0.55);
    for (let i = 0; i < 5; i++) p.wood(-0.53, 0.02 + i * 0.2, 0.53, 0.21 + i * 0.2, '#8a6739', 0.01);
    p.c.save(); p.c.translate(0, 0.52); p.c.rotate(0.72); p.wood(-0.62, -0.06, 0.62, 0.06, '#9c7544'); p.c.restore();
    for (const x of [-0.48, 0.48]) p.wood(x - 0.07, 0, x + 0.07, 1.03, '#9c7544'); for (const y of [0.06, 0.96]) p.wood(-0.55, y - 0.06, 0.55, y + 0.07, '#9c7544');
    for (const x of [-0.48, 0.48]) for (const y of [0.07, 0.97]) p.oval(x, y, 0.018, 0.018, '#2c2c2c');
  },
  boxes(p) {
    p.shadow(0.8);
    p.wood(-0.8, 0.1, 0.8, 0.15, OAK); for (const x of [-0.7, 0, 0.7]) p.wood(x - 0.09, 0, x + 0.09, 0.1, OAK);
    const carton = (x0: number, y0: number, w: number, h: number) => { p.box(x0, y0, x0 + w, y0 + h, '#b08a58', 0.01); p.flat(x0 + w / 2 - 0.04, y0, x0 + w / 2 + 0.04, y0 + h, 'rgba(235,215,170,0.5)'); p.flat(x0 + 0.05, y0 + 0.05, x0 + 0.18, y0 + 0.13, '#eeeae1'); p.flat(x0, y0, x0 + w, y0 + 0.012, 'rgba(0,0,0,0.4)'); };
    carton(-0.76, 0.15, 0.74, 0.52); carton(0.02, 0.15, 0.72, 0.46); carton(-0.6, 0.67, 0.6, 0.42); carton(0.12, 0.61, 0.5, 0.36);
  },
  barrel(p) {
    p.shadow(0.36);
    const c = p.c; const g = c.createLinearGradient(-0.4, 0, 0.4, 0); g.addColorStop(0, '#4a3018'); g.addColorStop(0.35, '#a87841'); g.addColorStop(1, '#3d2714');
    c.beginPath(); c.moveTo(-0.29, 0); c.quadraticCurveTo(-0.47, 0.5, -0.29, 1); c.lineTo(0.29, 1); c.quadraticCurveTo(0.47, 0.5, 0.29, 0); c.closePath(); c.fillStyle = g; c.fill();
    for (const t of [-0.6, -0.2, 0.2, 0.6]) p.curve([[t * 0.29, 0], [t * 0.47, 0.5], [t * 0.29, 1]], 0.014, 'rgba(30,18,8,0.6)');
    for (const [y, h] of [[0.1, 0.33], [0.3, 0.37], [0.7, 0.37], [0.9, 0.33]]) p.round(0, y - 0.03, y + 0.03, h, '#6f7680');
    p.oval(0, 1, 0.29, 0.035, '#7b5730'); p.ball(0, 0.5, 0.035, 0.035, '#33210f');
  },
  shelf(p, v) {
    p.shadow(1);
    for (let i = 0; i < 3; i++) {
      const y = 0.28 + i * 0.8;
      const [a, b] = i % 2 ? [0.12, -0.88] : [-0.88, 0.12];
      p.box(a, y, a + 0.72, y + 0.46, '#b08a58', 0.01); p.flat(a + 0.32, y, a + 0.4, y + 0.46, 'rgba(235,215,170,0.5)');
      if ((i + v) % 2) for (const x of [0.12, 0.4]) { p.round(b + x, y, y + 0.36, 0.11, ['#3b6ea5', '#b8433c', '#d9a441'][i]); p.round(b + x, y + 0.36, y + 0.4, 0.115, '#c8ced6'); }
      else { p.box(b, y, b + 0.6, y + 0.24, '#4d7a68', 0.02); p.box(b + 0.06, y + 0.24, b + 0.5, y + 0.44, '#8a5a3a', 0.02); }
      p.box(-1, y - 0.08, 1, y, '#c26a2c', 0.01);
    }
    for (const x of [-0.97, 0.97]) { p.box(x - 0.045, 0, x + 0.045, 2.5, '#4a6584', 0.01); for (let y = 0.15; y < 2.4; y += 0.15) p.oval(x, y, 0.014, 0.014, '#1c2430'); }
  },
  workbench(p) {
    p.shadow(1.05); for (const x of [-0.92, 0.92]) p.wood(x - 0.08, 0, x + 0.08, 0.8, OAK); p.wood(-0.95, 0.2, 0.95, 0.27, OAK); p.wood(-1.1, 0.78, 1.1, 0.9, OAK);
    p.box(-0.7, 0.27, -0.1, 0.55, '#b33a32', 0.03); p.flat(-0.7, 0.44, -0.1, 0.455, '#5e1d18'); p.curve([[-0.52, 0.55], [-0.4, 0.64], [-0.28, 0.55]], 0.03, '#2b3038');
    p.round(0.35, 0.27, 0.55, 0.12, '#3b6ea5'); p.round(0.65, 0.27, 0.5, 0.12, '#d9a441');
    p.box(0.55, 0.9, 0.95, 1.02, '#4a6584', 0.02); p.box(0.52, 1.0, 0.66, 1.16, '#4a6584', 0.02); p.box(0.82, 1.0, 0.96, 1.16, '#4a6584', 0.02); p.curve([[0.96, 1.08], [1.08, 1.08]], 0.03, '#c8ced6');
    p.curve([[-0.75, 0.93], [-0.3, 0.93]], 0.045, OAK); p.box(-0.82, 0.9, -0.7, 1.05, '#59606b', 0.02); p.curve([[-0.1, 0.92], [0.22, 0.92]], 0.03, '#c8ced6'); p.box(0.2, 0.9, 0.36, 0.95, '#d9a441', 0.02);
  },
  pillar(p) {
    p.shadow(0.5); p.round(0, 0.25, 3.42, 0.33, '#85818f', 0.29);
    for (const x of [-0.2, -0.07, 0.07, 0.2]) p.curve([[x, 0.32], [x * 0.9, 3.36]], 0.028, 'rgba(20,18,28,0.35)');
    p.box(-0.48, 0, 0.48, 0.16, '#8d8998', 0.02); p.box(-0.4, 0.15, 0.4, 0.27, '#8d8998', 0.05); p.box(-0.38, 3.4, 0.38, 3.52, '#8d8998', 0.05); p.box(-0.48, 3.5, 0.48, 3.72, '#8d8998', 0.02);
  },
  armor(p) {
    const m = '#98a1af';
    p.shadow(0.5); p.wood(-0.48, 0, 0.48, 0.14, WALNUT);
    p.round(0.5, 0.14, 2.35, 0.022, WALNUT); p.shape([[0.42, 2.3], [0.5, 2.72], [0.58, 2.3]], '#c8ced6'); p.shape([[0.52, 2.2], [0.74, 2.32], [0.72, 1.98]], '#aeb6bf');
    for (const x of [-0.14, 0.14]) { p.round(x, 0.2, 0.6, 0.075, m, 0.09); p.round(x, 0.64, 1.0, 0.09, m, 0.12); p.ball(x, 0.62, 0.095, 0.085, m); p.ball(x + 0.04, 0.19, 0.14, 0.06, m); }
    p.round(0, 0.92, 1.12, 0.27, m, 0.2); p.round(0, 1.1, 1.68, 0.19, m, 0.31); p.curve([[0, 1.12], [0, 1.66]], 0.018, '#5b6470'); p.box(-0.22, 1.08, 0.22, 1.14, '#7d5b3e', 0.02);
    for (const x of [-0.34, 0.34]) { p.round(x * 1.08, 1.02, 1.5, 0.065, m, 0.085); p.ball(x, 1.58, 0.14, 0.13, m); p.ball(x * 1.1, 0.98, 0.085, 0.085, '#7d8694'); }
    p.round(0, 1.66, 1.76, 0.09, m); p.ball(0, 1.92, 0.17, 0.21, m); p.box(-0.13, 1.92, 0.13, 1.96, '#14171c', 0.01); for (const x of [-0.05, 0.01, 0.07]) p.flat(x, 1.78, x + 0.015, 1.87, '#14171c');
    p.curve([[0, 2.1], [-0.05, 2.34], [-0.3, 2.22]], 0.08, '#a93636');
  },
  feast(p) {
    p.shadow(1.9);
    for (const x of [-1.5, 1.5]) { p.wood(x - 0.07, 0, x + 0.07, 0.78, WALNUT); p.box(x - 0.24, 0, x + 0.24, 0.08, WALNUT); } p.wood(-1.45, 0.3, 1.45, 0.38, WALNUT); p.wood(-1.95, 0.76, 1.95, 0.88, OAK);
    p.shape([[-0.55, 0.89], [0.55, 0.89], [0.45, 0.5], [0, 0.4], [-0.45, 0.5]], '#8c2f35'); p.curve([[-0.45, 0.52], [0, 0.42], [0.45, 0.52]], 0.03, '#c9a75c');
    p.oval(0, 0.91, 0.42, 0.04, '#c8ced6'); p.ball(-0.03, 1.02, 0.28, 0.15, '#a8662f'); p.ball(0.24, 1.04, 0.11, 0.07, '#a8662f', 0.5); p.curve([[0.3, 1.08], [0.4, 1.15]], 0.035, '#eeeae1');
    for (const x of [-0.8, 0.8]) candles(p, x, 0.88);
    for (const x of [-1.65, -1.2, 1.2, 1.65]) { p.round(x, 0.88, 0.94, 0.05, '#c9a75c', 0.02); p.round(x, 0.94, 1.08, 0.03, '#c9a75c', 0.065); }
    p.ball(-1.42, 0.94, 0.12, 0.06, '#c08a48'); p.ball(1.38, 0.95, 0.06, 0.06, '#7d3b6b'); p.ball(1.46, 0.95, 0.06, 0.06, '#7d3b6b'); p.ball(1.42, 1.02, 0.06, 0.06, '#7d3b6b');
  },
  throne(p) {
    const gold = '#c49a45';
    p.box(-0.75, 0, 0.75, 0.14, '#6d6978', 0.02); p.shape([[-0.5, 0.2], [-0.44, 2.2], [0, 2.55], [0.44, 2.2], [0.5, 0.2]], shade(gold, -0.12));
    p.box(-0.36, 0.7, 0.36, 2.08, '#8c2f35', 0.1); for (const [x, y] of [[-0.18, 1.8], [0.18, 1.8], [0, 1.55], [-0.18, 1.3], [0.18, 1.3], [0, 1.05]]) p.ball(x, y, 0.026, 0.026, gold);
    p.box(-0.55, 0.14, 0.55, 0.52, gold); p.box(-0.42, 0.5, 0.42, 0.68, '#a63a41', 0.07); for (const x of [-0.52, 0.52]) { p.round(x, 0.14, 0.9, 0.07, gold); p.ball(x, 0.95, 0.11, 0.09, gold); }
    for (const x of [-0.44, 0.44]) p.ball(x, 2.26, 0.08, 0.08, gold); p.ball(0, 2.56, 0.1, 0.1, '#b8333c');
  },
  chest(p) {
    p.shadow(0.56); p.wood(-0.55, 0, 0.55, 0.46, OAK); p.c.beginPath(); p.c.moveTo(-0.57, 0.46); p.c.bezierCurveTo(-0.57, 0.84, 0.57, 0.84, 0.57, 0.46); p.c.closePath(); p.c.fillStyle = shade(OAK, -0.1); p.c.fill();
    p.box(-0.57, 0.43, 0.57, 0.49, STEEL); for (const x of [-0.38, 0.38]) p.box(x - 0.05, 0, x + 0.05, 0.69, STEEL, 0.01); p.box(-0.09, 0.33, 0.09, 0.54, '#c9a75c', 0.02); p.oval(0, 0.44, 0.02, 0.03, '#1c1f28');
  },
  painting(p, v) {
    p.flat(-0.62, 1.68, 0.66, 2.58, 'rgba(0,0,0,0.25)', 0.02);
    p.wood(-0.64, 1.72, 0.64, 2.62, '#a98342'); const c = p.c; c.save(); c.beginPath(); c.rect(-0.54, 1.82, 1.08, 0.7); c.clip();
    const g = c.createLinearGradient(0, 2.52, 0, 1.82); const sky = [['#5f8fb0', '#e8c48a'], ['#33406b', '#c9707a'], ['#8fb3c4', '#dfe6e0']][v]; g.addColorStop(0, sky[0]); g.addColorStop(0.7, sky[1]); p.flat(-0.54, 1.82, 0.54, 2.52, g);
    p.ball(0.25, 2.32, 0.07, 0.07, '#f4e3a8'); p.shape([[-0.6, 1.9], [-0.25, 2.33], [0, 2.05], [0.2, 2.24], [0.6, 1.9]], ['#5b7280', '#3b3558', '#7c93a0'][v]); p.shape([[-0.33, 2.23], [-0.25, 2.33], [-0.17, 2.24]], '#eef1f2');
    p.oval(-0.2, 1.8, 0.5, 0.16, '#4d7048'); p.oval(0.35, 1.78, 0.45, 0.2, '#3d5e40'); c.restore();
  },
  mirror(p) { mirror(p, 0, 1.95, 0.36, 0.5); },
  wallShelf(p, v) {
    for (const x of [-0.45, 0.45]) p.curve([[x, 1.78], [x, 1.94], [x + 0.1, 1.94]], 0.03, '#33302c');
    p.wood(-0.7, 1.93, 0.7, 2, OAK); books(p, -0.62, -0.18, 2, 0.28, v + 3); p.round(0, 2, 2.17, 0.065, '#d8b46a'); p.round(0, 2.17, 2.21, 0.07, '#8a5a3a'); p.round(0.18, 2, 2.17, 0.065, '#a8593f'); p.round(0.18, 2.17, 2.21, 0.07, '#8a5a3a');
    p.round(0.5, 2, 2.14, 0.07, '#d3cec2', 0.09); for (const [x, y] of [[0.36, 2.2], [0.44, 2.28], [0.55, 2.28], [0.64, 2.18], [0.68, 1.98]]) { p.curve([[0.5, 2.13], [x, y]], 0.012, '#3f7544'); p.ball(x, y, 0.05, 0.035, '#569054'); }
  },
  clock(p) { p.oval(0.03, 2.38, 0.35, 0.35, 'rgba(0,0,0,0.3)'); p.ball(0, 2.42, 0.34, 0.34, '#3a2a20'); p.oval(0, 2.42, 0.28, 0.28, '#ece7da'); for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; p.curve([[Math.cos(a) * 0.22, 2.42 + Math.sin(a) * 0.22], [Math.cos(a) * 0.25, 2.42 + Math.sin(a) * 0.25]], i % 3 ? 0.012 : 0.026, '#23272f'); } p.curve([[0, 2.42], [-0.1, 2.53]], 0.03, '#23272f'); p.curve([[0, 2.42], [0.13, 2.58]], 0.018, '#23272f'); p.oval(0, 2.42, 0.02, 0.02, '#a93636'); },
  banner(p) {
    p.round(0, 1.5, 3.2, 0.44, '#8c2f35'); p.shape([[-0.44, 1.52], [0.44, 1.52], [0.44, 1.3], [0, 1.52], [-0.44, 1.3]], '#6b2228'); for (const x of [-0.25, 0.02, 0.28]) p.curve([[x, 3.2], [x + 0.03, 2.4], [x, 1.5]], 0.03, 'rgba(30,5,8,0.3)');
    for (const x of [-0.38, 0.38]) p.curve([[x, 3.2], [x, 1.38]], 0.03, '#c9a75c'); p.round(0, 3.17, 3.24, 0.56, '#c9a75c'); for (const x of [-0.58, 0.58]) p.ball(x, 3.205, 0.06, 0.06, '#c9a75c');
    p.shape([[-0.2, 2.62], [0.2, 2.62], [0.2, 2.35], [0, 2.1], [-0.2, 2.35]], '#d9b45c'); p.shape([[-0.13, 2.33], [-0.13, 2.52], [-0.06, 2.42], [0, 2.54], [0.06, 2.42], [0.13, 2.52], [0.13, 2.33]], '#8c2f35');
  },
  torch(p) { p.box(-0.1, 1.72, 0.1, 1.98, '#3a3f48', 0.02); p.round(0, 1.6, 2.2, 0.035, WALNUT, 0.055); p.round(0, 2.14, 2.27, 0.08, '#59606b', 0.13); },
  lampHang(p, _v, accent) { p.curve([[0, 3.7], [0, 3.2]], 0.025, '#23262c'); p.glow(0, 2.92, 1.1, '255,220,150', 0.3); p.round(0, 2.95, 3.22, 0.44, '#4b5563', 0.09); p.oval(0, 2.95, 0.42, 0.04, '#fff0c4'); p.flat(-0.44, 2.96, 0.44, 2.98, accent); },
  chandelier(p) {
    p.curve([[0, 3.7], [0, 3.15]], 0.03, '#8a6f3c'); p.glow(0, 3.1, 1.3, '255,214,140', 0.32); p.ball(0, 3.1, 0.08, 0.12, '#c9a75c');
    for (const x of [-0.6, -0.3, 0.3, 0.6]) { p.curve([[0, 3.08], [x * 0.6, 2.8], [x, 3.02]], 0.03, '#c9a75c'); p.round(x, 3.02, 3.16, 0.022, '#eeeae1'); p.oval(x, 3.21, 0.025, 0.055, '#ffd27a'); p.oval(x * 0.75, 2.87, 0.02, 0.045, '#cfe4ee'); }
    p.oval(0, 2.93, 0.035, 0.07, '#cfe4ee');
  },
};

/** Same as shade() but stays #rrggbb, so it can be shaded again. */
function shadeHex(c: string, t: number): string {
  const to = t > 0 ? 255 : 0;
  return `#${hex(c).map((v) => Math.round(v + (to - v) * Math.abs(t)).toString(16).padStart(2, '0')).join('')}`;
}
function mirror(p: Pen, x: number, y: number, rx: number, ry: number) {
  p.ball(x, y, rx, ry, '#b48d47');
  const g = p.c.createLinearGradient(x - rx, y + ry, x + rx, y - ry); g.addColorStop(0, '#b9ced8'); g.addColorStop(0.5, '#7d98a6'); g.addColorStop(1, '#51697a');
  p.oval(x, y, rx - 0.05, ry - 0.05, g); p.curve([[x - rx * 0.45, y + ry * 0.1], [x - rx * 0.05, y + ry * 0.55]], 0.035, 'rgba(255,255,255,0.45)');
}
function candles(p: Pen, x: number, y: number) {
  p.round(x, y, y + 0.05, 0.1, '#c9a75c', 0.03); p.round(x, y + 0.05, y + 0.25, 0.018, '#c9a75c'); p.curve([[x - 0.14, y + 0.28], [x, y + 0.18], [x + 0.14, y + 0.28]], 0.025, '#c9a75c');
  p.glow(x, y + 0.45, 0.4, '255,200,110', 0.35); for (const d of [-0.14, 0, 0.14]) { p.round(x + d, y + 0.26, y + 0.4, 0.02, '#eeeae1'); p.oval(x + d, y + 0.45, 0.02, 0.05, '#ffd27a'); }
}
function bricks(p: Pen, x0: number, y0: number, x1: number, y1: number) {
  for (let y = y0, r = 0; y < y1; y += 0.14, r++) { p.flat(x0, y, x1, y + 0.012, 'rgba(20,14,10,0.4)'); for (let x = x0 + (r % 2 ? 0.16 : 0.32); x < x1; x += 0.32) p.flat(x, y, x + 0.012, Math.min(y1, y + 0.14), 'rgba(20,14,10,0.4)'); }
}
function log(p: Pen, x: number, y: number) { p.box(x - 0.28, y - 0.05, x + 0.28, y + 0.05, '#5a3a20', 0.05); p.oval(x + 0.25, y, 0.03, 0.045, '#b98a55'); }
function cat(p: Pen, x: number, y: number) {
  const c = '#c98a45';
  p.ball(x, y + 0.1, 0.24, 0.12, c); p.curve([[x + 0.2, y + 0.08], [x + 0.3, y + 0.02], [x + 0.06, y + 0.02]], 0.05, shadeHex(c, -0.15));
  p.shape([[x - 0.3, y + 0.17], [x - 0.27, y + 0.29], [x - 0.21, y + 0.2]], c); p.shape([[x - 0.17, y + 0.2], [x - 0.11, y + 0.28], [x - 0.09, y + 0.16]], c); p.ball(x - 0.19, y + 0.12, 0.12, 0.1, c);
  p.curve([[x - 0.26, y + 0.12], [x - 0.235, y + 0.105], [x - 0.21, y + 0.12]], 0.012, '#3a2412'); p.curve([[x - 0.17, y + 0.12], [x - 0.145, y + 0.105], [x - 0.12, y + 0.12]], 0.012, '#3a2412');
  for (const d of [0, 0.07, 0.14]) p.curve([[x + d, y + 0.21], [x + d + 0.02, y + 0.13]], 0.02, shade(c, -0.3));
}
function teddy(p: Pen, x: number, y: number) {
  const c = '#a87443';
  p.ball(x, y + 0.11, 0.1, 0.12, c); for (const s of [-1, 1]) { p.ball(x + s * 0.09, y + 0.03, 0.055, 0.045, c); p.ball(x + s * 0.11, y + 0.14, 0.04, 0.06, c, s * 0.5); p.ball(x + s * 0.075, y + 0.35, 0.038, 0.038, c); }
  p.ball(x, y + 0.27, 0.1, 0.09, c); p.oval(x, y + 0.25, 0.045, 0.035, '#dcc09a'); p.oval(x, y + 0.265, 0.015, 0.011, '#1c1f28'); for (const s of [-1, 1]) p.oval(x + s * 0.04, y + 0.3, 0.011, 0.013, '#1c1f28');
}

/** Moving parts, drawn live over the stored picture. */
const LIVE: Partial<Record<DecorKind, (p: Pen, now: number, x: number) => void>> = {
  tv(p, now, x) {
    const scene = Math.floor(now / 2600 + x) % 3;
    const [sky, land] = [['#4f8fb8', '#4f7a45'], ['#c9784f', '#5a3f52'], ['#33406b', '#28503f']][scene];
    p.flat(-0.76, 0.66, 0.76, 1.51, sky); p.flat(-0.76, 0.66, 0.76, 0.95, land);
    // A tiny stick fight is on.
    const t = now / 160;
    for (const s of [-1, 1]) {
      const cx = s * (0.2 + Math.sin(t * 0.7) * 0.06);
      p.oval(cx, 1.25, 0.05, 0.05, '#f2efe6'); p.curve([[cx, 1.2], [cx, 1]], 0.03, '#f2efe6'); p.curve([[cx, 1], [cx - 0.07, 0.84]], 0.03, '#f2efe6'); p.curve([[cx, 1], [cx + 0.07, 0.84]], 0.03, '#f2efe6');
      p.curve([[cx, 1.14], [cx - s * (0.1 + 0.08 * Math.max(0, Math.sin(t + s))), 1.14]], 0.03, '#f2efe6');
    }
    p.shape([[-0.76, 1.51], [-0.3, 1.51], [-0.76, 0.95]], 'rgba(255,255,255,0.12)');
  },
  server(p, now, x) { for (let i = 0; i < 6; i++) for (let k = 0; k < 2; k++) p.oval(0.2 + k * 0.09, 0.3 + i * 0.35, 0.02, 0.02, Math.sin(now / 260 + i * 1.7 + k * 2.3 + x) > 0 ? '#4ade80' : '#25583a'); },
  torch(p, now, x) { p.glow(0, 2.45, 1.1, '255,150,60', 0.3); flame(p, 0, 2.24, 0.12, 0.46, now, x); },
  fireplace(p, now, x) { p.glow(0, 0.45, 1.3, '255,140,50', 0.28 + Math.sin(now / 130 + x) * 0.04); flame(p, -0.2, 0.2, 0.12, 0.38, now, x + 1); flame(p, 0.2, 0.2, 0.12, 0.34, now, x + 4); flame(p, 0, 0.22, 0.17, 0.56, now, x); },
};
function flame(p: Pen, x: number, y: number, w: number, h: number, now: number, seed: number) {
  const c = p.c;
  for (const [k, color] of [[1, '#dd6a26'], [0.68, '#f2a23a'], [0.38, '#fbe08a']] as const) {
    const tip = h * k * (1 + Math.sin(now / 90 + seed * 3 + k) * 0.12);
    const lean = Math.sin(now / 140 + seed + k * 2) * w * 0.35;
    c.fillStyle = color; c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x - w * k * 1.7, y + tip * 0.3, x - w * k * 0.4, y + tip * 0.6, x + lean, y + tip); c.bezierCurveTo(x + w * k * 0.5, y + tip * 0.6, x + w * k * 1.7, y + tip * 0.3, x, y); c.fill();
  }
}

const pictures = new Map<string, HTMLCanvasElement>();

function picture(kind: DecorKind, v: number, accent: string, dim: string, res: number): HTMLCanvasElement {
  const key = `${kind}|${v}|${accent}|${dim}|${res}`;
  let pic = pictures.get(key);
  if (!pic) {
    pic = document.createElement('canvas');
    pic.width = HALF_W * 2 * res;
    pic.height = (TOP + FOOT) * res;
    const c = pic.getContext('2d')!;
    c.setTransform(res, 0, 0, -res, HALF_W * res, TOP * res);
    ART[kind](new Pen(c), v, accent);
    // Sink it a little into the room's colour, so the fighters in front always stand out.
    c.globalCompositeOperation = 'source-atop';
    c.globalAlpha = 0.2;
    c.fillStyle = dim;
    c.fillRect(-HALF_W, -FOOT, HALF_W * 2, TOP + FOOT);
    pictures.set(key, pic);
  }
  return pic;
}

/** Draws one piece with its foot at screen position (sx, sy); `scale` = CSS pixels per metre, `dpr` = device pixels per CSS pixel. */
export function drawDecor(ctx: C2D, d: DecorDef, sx: number, sy: number, scale: number, dpr: number, theme: LevelTheme | undefined, now: number): void {
  const res = SHARPNESS.find((s) => s >= scale * dpr) ?? SHARPNESS[SHARPNESS.length - 1];
  const v = Math.abs(Math.round(d.x * 3 + d.y)) % 3;
  ctx.drawImage(picture(d.kind, v, theme?.accent ?? '#f4d35e', theme?.interior ?? '#232a38', res), sx - HALF_W * scale, sy - TOP * scale, HALF_W * 2 * scale, (TOP + FOOT) * scale);
  const live = LIVE[d.kind];
  if (!live) return;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(scale, -scale);
  live(new Pen(ctx), now, d.x);
  ctx.restore();
}
