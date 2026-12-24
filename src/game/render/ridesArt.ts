import type { Vec } from './rig';

/** Screen helpers of the renderer: world metres in, canvas pixels out. */
export interface Brush {
  ctx: CanvasRenderingContext2D;
  sx(x: number): number;
  sy(y: number): number;
  scale: number;
}

function shape(b: Brush, pts: readonly (readonly [number, number])[], color: string) {
  b.ctx.fillStyle = color;
  b.ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? b.ctx.lineTo(b.sx(x), b.sy(y)) : b.ctx.moveTo(b.sx(x), b.sy(y))));
  b.ctx.closePath();
  b.ctx.fill();
}
function disc(b: Brush, x: number, y: number, rx: number, ry: number, color: string) {
  b.ctx.fillStyle = color;
  b.ctx.beginPath();
  b.ctx.ellipse(b.sx(x), b.sy(y), rx * b.scale, ry * b.scale, 0, 0, Math.PI * 2);
  b.ctx.fill();
}
function bar(b: Brush, p: Vec, q: Vec, w: number, color: string) {
  b.ctx.strokeStyle = color;
  b.ctx.lineWidth = Math.max(1, w * b.scale);
  b.ctx.lineCap = 'round';
  b.ctx.beginPath();
  b.ctx.moveTo(b.sx(p.x), b.sy(p.y));
  b.ctx.lineTo(b.sx(q.x), b.sy(q.y));
  b.ctx.stroke();
}

/** The attackers' big truck, nose to the building. x = its middle, `driven` turns the wheels. */
export function drawTruck(b: Brush, x: number, driven: number, moving: boolean, color: string, now: number) {
  const y = moving ? Math.abs(Math.sin(now / 55)) * 0.04 : 0;
  const P = (pts: [number, number][], c: string) => shape(b, pts.map(([px, py]) => [x + px, y + py] as const), c);
  // Load bed with a canvas cover, open at the back.
  P([[-2.3, 0.62], [0.75, 0.62], [0.75, 0.95], [-2.3, 0.95]], '#2b3038');
  P([[-2.25, 0.95], [0.7, 0.95], [0.7, 2.35], [0.5, 2.6], [-2.05, 2.6], [-2.25, 2.35]], '#4d5a3c');
  for (const r of [-1.6, -0.8, 0]) P([[r, 0.95], [r + 0.07, 0.95], [r + 0.07, 2.6], [r, 2.6]], '#3c4830');
  P([[-2.25, 0.95], [-1.95, 0.95], [-1.95, 2.45], [-2.25, 2.3]], '#14181c');
  P([[-2.25, 1.35], [0.7, 1.35], [0.7, 1.55], [-2.25, 1.55]], color);
  // Cab, window, bonnet, bumper and lamp.
  P([[0.85, 0.55], [2.2, 0.55], [2.2, 1.3], [1.75, 1.42], [1.5, 2.2], [0.85, 2.2]], '#5d6b49');
  P([[1.02, 1.42], [1.6, 1.42], [1.4, 2.05], [1.02, 2.05]], '#a5cbe0');
  P([[2.1, 0.5], [2.36, 0.5], [2.36, 0.82], [2.1, 0.82]], '#1d2127');
  disc(b, x + 2.16, y + 1.08, 0.09, 0.12, '#fde68a');
  for (const w of [-1.65, -0.75, 1.5]) {
    disc(b, x + w, 0.38, 0.4, 0.4, '#15181d');
    disc(b, x + w, 0.38, 0.2, 0.2, '#6b7280');
    for (let k = 0; k < 3; k++) {
      const a = -driven / 0.4 + (k * Math.PI) / 3;
      bar(b, { x: x + w - Math.cos(a) * 0.18, y: 0.38 - Math.sin(a) * 0.18 }, { x: x + w + Math.cos(a) * 0.18, y: 0.38 + Math.sin(a) * 0.18 }, 0.04, '#2b3038');
    }
  }
}

/** The defenders' helicopter, hovering at (x, y) with its rope down to `ground` when given. */
export function drawHelicopter(b: Brush, x: number, y0: number, tilt: number, ground: number | null, color: string, now: number) {
  const y = y0 + Math.sin(now / 260) * 0.06;
  if (ground !== null) bar(b, { x, y: y - 0.3 }, { x, y: ground }, 0.05, '#c7a76a');
  const c = b.ctx;
  c.save();
  c.translate(b.sx(x), b.sy(y));
  c.rotate(tilt);
  c.translate(-b.sx(x), -b.sy(y));
  // Tail boom and fin.
  shape(b, [[x + 0.7, y + 0.35], [x + 2.9, y + 0.5], [x + 2.9, y + 0.32], [x + 0.7, y - 0.15]], '#33475c');
  shape(b, [[x + 2.65, y + 0.4], [x + 3.05, y + 1.0], [x + 3.2, y + 1.0], [x + 3.0, y + 0.35]], color);
  const spin = Math.sin(now / 18);
  bar(b, { x: x + 3.05, y: y + 0.55 - 0.42 * spin }, { x: x + 3.05, y: y + 0.55 + 0.42 * spin }, 0.05, '#cbd5e1');
  // Body, cockpit glass, open door, skids.
  disc(b, x - 0.1, y + 0.1, 1.35, 0.68, '#3d566f');
  disc(b, x - 0.85, y + 0.18, 0.55, 0.42, '#9fd0ea');
  shape(b, [[x - 0.25, y - 0.35], [x + 0.55, y - 0.35], [x + 0.55, y + 0.5], [x - 0.25, y + 0.5]], '#121a24');
  shape(b, [[x - 1.2, y - 0.2], [x + 1.1, y - 0.2], [x + 1.0, y - 0.32], [x - 1.05, y - 0.32]], color);
  bar(b, { x: x - 1.1, y: y - 0.78 }, { x: x + 0.95, y: y - 0.78 }, 0.07, '#1f2937');
  for (const l of [-0.6, 0.5]) bar(b, { x: x + l, y: y - 0.5 }, { x: x + l, y: y - 0.78 }, 0.05, '#1f2937');
  // Main rotor: a blur with one blade flashing through it.
  bar(b, { x, y: y + 0.7 }, { x, y: y + 1.0 }, 0.09, '#1f2937');
  c.globalAlpha = 0.25;
  disc(b, x, y + 1.02, 2.6, 0.07, '#e2e8f0');
  c.globalAlpha = 1;
  const w = 2.6 * Math.cos(now / 26);
  bar(b, { x: x - w, y: y + 1.02 }, { x: x + w, y: y + 1.02 }, 0.06, '#cbd5e1');
  c.restore();
}
