import type { MountDef } from '../level/building';
import { MOUNT } from '../sim/mounts';
import type { MountState } from '../sim/types';

interface Brush { ctx: CanvasRenderingContext2D; sx: (x: number) => number; sy: (y: number) => number; scale: number }

/** A mounted gun: tripod, ammunition box, shield plate and a barrel that glows when it gets hot. */
export function drawMount(b: Brush, d: MountDef, floorY: number, g: MountState, color: string, tick: number): void {
  const { ctx, scale: s } = b;
  const kick = g.user >= 0 && g.shotAt - tick > MOUNT.rate - 3 ? 0.07 : 0;
  ctx.save();
  ctx.translate(b.sx(d.x), b.sy(floorY));
  ctx.scale(d.dir * s, -s);
  ctx.lineCap = 'round';
  const line = (x0: number, y0: number, x1: number, y1: number, w: number, c: string) => {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  };
  // Tripod.
  line(0, 1.05, -0.42, 0.03, 0.09, '#334155');
  line(0, 1.05, 0.42, 0.03, 0.09, '#334155');
  line(0, 1.05, 0.05, 0.03, 0.08, '#475569');
  ctx.fillStyle = color;
  ctx.fillRect(-0.12, 0.98, 0.24, 0.12);
  // Everything that turns with the barrel.
  ctx.translate(0, MOUNT.height);
  ctx.rotate(g.aim);
  ctx.translate(-kick, 0);
  ctx.fillStyle = '#4d5b2f';
  ctx.fillRect(-0.3, -0.34, 0.32, 0.24);
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(-0.42, -0.12, 0.72, 0.24);
  line(-0.42, 0.02, -0.6, -0.1, 0.06, '#111827');
  line(0.3, 0, MOUNT.barrel, 0, 0.11, '#374151');
  for (let x = 0.4; x < 0.8; x += 0.12) line(x, -0.07, x, 0.07, 0.035, '#111827');
  if (g.heat > 0.3) {
    ctx.globalAlpha = Math.min(1, (g.heat - 0.3) / 0.7) * 0.85;
    line(0.42, 0, MOUNT.barrel, 0, 0.1, g.hot ? '#ef4444' : '#f97316');
    ctx.globalAlpha = 1;
  }
  // Shield plate with a slit, in the team's colour.
  ctx.fillStyle = '#64748b';
  ctx.fillRect(0.2, 0.1, 0.08, 0.42);
  ctx.fillRect(0.2, -0.45, 0.08, 0.38);
  ctx.fillStyle = color;
  ctx.fillRect(0.2, 0.44, 0.08, 0.08);
  ctx.restore();
}

const BLADE_COLORS: Record<string, [string, string]> = { knife: ['#e2e8f0', '#94a3b8'], katana: ['#fbcfe8', '#f472b6'], volt: ['#ecfeff', '#22d3ee'] };
/** Light and dark colour of a blade skill; null for every other move. */
export const skillColors = (move: string | null | undefined): [string, string] | null => BLADE_COLORS[(move ?? '').split('_')[0]] ?? null;

/** What a blade skill sends flying: a knife, a crescent, a spark on the floor or a bolt. */
export function drawSkillShot(b: Brush, move: string, x: number, y: number, vx: number, vy: number, age: number): void {
  const { ctx, scale: s } = b;
  const [light, dark] = skillColors(move)!;
  ctx.save();
  ctx.translate(b.sx(x), b.sy(y));
  ctx.rotate(Math.atan2(-vy, vx));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (move === 'knife_throw') {
    ctx.rotate(age * 0.9);
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.moveTo(0.34 * s, 0); ctx.lineTo(-0.05 * s, -0.07 * s); ctx.lineTo(-0.05 * s, 0.07 * s);
    ctx.fill();
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(-0.25 * s, -0.04 * s, 0.2 * s, 0.08 * s);
  } else if (move === 'katana_wave') {
    for (const [w, c, a] of [[0.34, dark, 0.45], [0.14, light, 1]] as const) {
      ctx.globalAlpha = a;
      ctx.strokeStyle = c;
      ctx.lineWidth = w * s;
      ctx.beginPath();
      ctx.arc(-0.75 * s, 0, 0.95 * s, -0.95, 0.95);
      ctx.stroke();
    }
  } else {
    const len = move === 'volt_bolt' ? 1.7 : 0.8;
    for (const [w, c, a] of [[0.2, dark, 0.45], [0.07, light, 1]] as const) {
      ctx.globalAlpha = a;
      ctx.strokeStyle = c;
      ctx.lineWidth = w * s;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let k = 1; k <= 6; k++) ctx.lineTo((-len * k * s) / 6, Math.sin(k * 2.3 + age * 1.7) * 0.16 * s * (k % 2 ? 1 : -1));
      ctx.stroke();
    }
  }
  ctx.restore();
}
