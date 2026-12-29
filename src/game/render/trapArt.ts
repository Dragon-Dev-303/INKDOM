import { TRAPS, type TrapKind } from '../config/traps';

/** Traps and the scout drone. World coordinates in, `line`/`rect` come from the renderer. */
export interface TrapBrush {
  ctx: CanvasRenderingContext2D;
  sx: (x: number) => number;
  sy: (y: number) => number;
  scale: number;
}

type P = { x: number; y: number };

export function drawTrap(b: TrapBrush, kind: number, x: number, y: number, o: { ready: boolean; hurt: number; dir: 1 | -1; now: number }): void {
  const { ctx } = b;
  const k = b.scale;
  const line = (a: P, c: P, w: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, w * k);
    ctx.beginPath();
    ctx.moveTo(b.sx(a.x), b.sy(a.y));
    ctx.lineTo(b.sx(c.x), b.sy(c.y));
    ctx.stroke();
  };
  const rect = (x0: number, y0: number, x1: number, y1: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(b.sx(x0), b.sy(y1), (x1 - x0) * k, (y1 - y0) * k);
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const art: Record<TrapKind, () => void> = {
    banana() {
      ctx.translate(b.sx(x), b.sy(y));
      ctx.scale(k * 0.34, -k * 0.34);
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#a16207';
      ctx.lineWidth = 0.1;
      // Three strips of peel lying open, stalk in the middle.
      for (const [dx, up] of [[-1, 0.42], [1, 0.42], [0.25, 0.2]]) {
        ctx.beginPath();
        ctx.moveTo(-0.12, 0.62);
        ctx.quadraticCurveTo(dx * 0.7, up * 1.9, dx * 1.15, 0.04);
        ctx.quadraticCurveTo(dx * 0.5, up * 0.7, 0.12, 0.3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = '#713f12';
      ctx.fillRect(-0.1, 0.55, 0.18, 0.28);
    },
    spring() {
      const up = o.ready ? 0.1 : 0.42;
      line({ x: x - 0.45, y: y + 0.03 }, { x: x + 0.45, y: y + 0.03 }, 0.07, '#475569');
      for (let i = 0; i < 4; i++) {
        const y0 = y + 0.05 + (up * i) / 4;
        const d = i % 2 ? 1 : -1;
        line({ x: x - 0.2 * d, y: y0 }, { x: x + 0.2 * d, y: y0 + up / 4 }, 0.05, '#cbd5e1');
      }
      rect(x - 0.45, y + up + 0.04, x + 0.45, y + up + 0.12, '#f97316');
      for (const d of [-0.3, 0, 0.3]) rect(x + d - 0.05, y + up + 0.04, x + d + 0.05, y + up + 0.12, '#111827');
    },
    shock() {
      // A plate on the floor and two coils; arcs jump while it is charged.
      rect(x - 0.8, y, x + 0.8, y + 0.07, '#334155');
      for (const d of [-0.7, 0.7]) {
        rect(x + d - 0.07, y, x + d + 0.07, y + 0.45, '#64748b');
        for (let i = 0; i < 3; i++) line({ x: x + d - 0.11, y: y + 0.12 + i * 0.11 }, { x: x + d + 0.11, y: y + 0.15 + i * 0.11 }, 0.04, '#f59e0b');
        ctx.fillStyle = o.ready ? '#7dd3fc' : '#475569';
        ctx.beginPath();
        ctx.arc(b.sx(x + d), b.sy(y + 0.52), 0.1 * k, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!o.ready) return;
      const f = Math.floor(o.now / 70);
      let from = { x: x - 0.7, y: y + 0.52 };
      for (let i = 1; i <= 6; i++) {
        const to = { x: x - 0.7 + (1.4 * i) / 6, y: y + 0.52 + (i < 6 ? Math.sin(f * 12.9 + i * 78.2) * 0.17 : 0) };
        line(from, to, 0.09, 'rgba(56,189,248,0.4)');
        line(from, to, 0.035, '#e0f2fe');
        from = to;
      }
    },
    barricade() {
      const boards: [number, number, number][] = [[0.12, 0.05, 0.25], [0.5, -0.08, 0.5], [0.88, 0.1, 0.75], [1.26, -0.06, 0.95]];
      for (const d of [-0.2, 0.2]) line({ x: x + d, y }, { x: x + d * 0.8, y: y + 1.7 }, 0.12, '#5f4020');
      for (const [h, tilt, lost] of boards) {
        if (o.hurt >= lost) continue;
        line({ x: x - 0.42, y: y + h + 0.12 - tilt }, { x: x + 0.42, y: y + h + 0.12 + tilt }, 0.24, '#6b4423');
        line({ x: x - 0.4, y: y + h + 0.13 - tilt }, { x: x + 0.4, y: y + h + 0.13 + tilt }, 0.17, '#b07a3f');
        for (const d of [-0.22, 0.2]) line({ x: x + d, y: y + h + 0.13 + (tilt * d) / 0.4 }, { x: x + d + 0.01, y: y + h + 0.13 + (tilt * d) / 0.4 }, 0.06, '#334155');
      }
      if (o.hurt >= 0.25) for (const d of [-0.35, 0.3]) line({ x: x + d - 0.2, y: y + 0.05 }, { x: x + d + 0.25, y: y + 0.12 }, 0.12, '#8a5f2b');
    },
    turret() {
      for (const d of [-0.3, 0.3, 0.02]) line({ x, y: y + 0.6 }, { x: x + d, y }, 0.07, '#475569');
      const m = o.dir;
      ctx.fillStyle = '#4d7c0f';
      ctx.strokeStyle = '#1a2e05';
      ctx.lineWidth = Math.max(1, 0.03 * k);
      ctx.beginPath();
      ctx.roundRect(b.sx(x - 0.26), b.sy(y + 1), 0.52 * k, 0.38 * k, 0.08 * k);
      ctx.fill();
      ctx.stroke();
      const jump = o.ready ? 0 : 0.05;
      line({ x: x + m * 0.24, y: y + 0.85 }, { x: x + m * (0.72 - jump), y: y + 0.85 }, 0.09, '#1f2937');
      line({ x: x + m * 0.6, y: y + 0.85 }, { x: x + m * (0.74 - jump), y: y + 0.85 }, 0.14, '#111827');
      ctx.fillStyle = Math.floor(o.now / 350) % 2 ? '#ef4444' : '#7f1d1d';
      ctx.beginPath();
      ctx.arc(b.sx(x + m * 0.08), b.sy(y + 0.86), 0.07 * k, 0, Math.PI * 2);
      ctx.fill();
      line({ x: x - m * 0.12, y: y + 1 }, { x: x - m * 0.12, y: y + 1.22 }, 0.03, '#94a3b8');
      if (o.hurt > 0.5) line({ x: x - 0.2, y: y + 0.95 }, { x: x + 0.05, y: y + 0.68 }, 0.03, '#0d0f15');
    },
  };
  art[TRAPS[kind].id]();
  ctx.restore();
}

/** Small quadcopter with a camera; its cone of light shows what it can see. */
export function drawDrone(b: TrapBrush, x: number, y: number, color: string, sight: number, now: number): void {
  const { ctx } = b;
  const k = b.scale;
  const bob = Math.sin(now / 260 + x) * 0.05;
  const cx = b.sx(x);
  const cy = b.sy(y + bob);
  ctx.save();
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, sight * k);
  g.addColorStop(0, 'rgba(255,255,200,0.28)');
  g.addColorStop(1, 'rgba(255,255,200,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, sight * k, 0.12, Math.PI - 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.translate(cx, cy);
  ctx.scale(k, k);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 0.07;
  ctx.beginPath();
  ctx.moveTo(-0.45, -0.14);
  ctx.lineTo(0.45, -0.14);
  ctx.moveTo(-0.45, -0.14);
  ctx.lineTo(-0.45, -0.24);
  ctx.moveTo(0.45, -0.14);
  ctx.lineTo(0.45, -0.24);
  ctx.stroke();
  const spin = Math.cos(now / 18) * 0.28;
  ctx.strokeStyle = 'rgba(226,232,240,0.85)';
  ctx.lineWidth = 0.04;
  for (const d of [-0.45, 0.45]) { ctx.beginPath(); ctx.moveTo(d - spin, -0.26); ctx.lineTo(d + spin, -0.26); ctx.stroke(); }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(-0.25, -0.22, 0.5, 0.3, 0.12);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(0, 0.06, 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = Math.floor(now / 300) % 2 ? '#ef4444' : '#38bdf8';
  ctx.beginPath();
  ctx.arc(0, 0.06, 0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
