import type { CharacterId } from '../config/characters';

/**
 * Headgear that tells fighter types apart (match and select screen). Screen space: (cx, cy) is
 * the head centre, r the head radius in pixels, facing ±1. Purely visual.
 */
export function drawHeadgear(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, facing: number, id: CharacterId, color: string): void {
  ctx.save();
  // Local space: head radius = 1, +x = facing.
  ctx.translate(cx, cy);
  ctx.scale((facing >= 0 ? 1 : -1) * r, r);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  const poly = (...p: number[]) => {
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    ctx.closePath();
    ctx.fill();
  };
  const stroke = (w: number, ...p: number[]) => {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    ctx.stroke();
  };
  /** Cap covering the top of the head down to y. */
  const dome = (y: number, rad = 1.2) => {
    const a = Math.asin(-y / rad);
    ctx.beginPath();
    ctx.arc(0, 0, rad, Math.PI + a, Math.PI * 2 - a);
    ctx.closePath();
    ctx.fill();
  };
  switch (id) {
    case 'commander': // peaked officer cap
      poly(-1.15, -0.5, -1.35, -1.35, 1.35, -1.6, 1.15, -0.5);
      ctx.fillStyle = '#111827';
      poly(-1.15, -0.75, 1.15, -0.75, 1.8, -0.3, 1.1, -0.42, -1.15, -0.45);
      break;
    case 'warrior': // crested helmet
      dome(-0.25);
      stroke(0.45, -1.35, -0.6, -0.9, -1.45, 0, -1.75, 0.8, -1.5);
      break;
    case 'assassin': // hood with a point behind
      ctx.beginPath();
      ctx.arc(0, 0, 1.25, Math.PI * 0.62, Math.PI * 1.85);
      ctx.lineTo(0.35, -0.35);
      ctx.quadraticCurveTo(-0.2, 0.2, 0.1, 1.05);
      ctx.closePath();
      ctx.fill();
      poly(-0.9, -0.85, -2, -0.5, -1.1, 0.1);
      break;
    case 'mage': // wizard hat
      poly(-0.95, -0.6, -0.5, -2.6, 0.95, -0.6);
      stroke(0.35, -1.6, -0.5, 1.6, -0.5);
      break;
    case 'engineer': // hard hat with brim
      dome(-0.3, 1.25);
      stroke(0.28, -1.2, -0.35, 1.75, -0.35);
      break;
    case 'medic': // helmet with a red cross
      dome(-0.2, 1.25);
      ctx.strokeStyle = '#dc2626';
      stroke(0.26, 0, -1.08, 0, -0.42);
      stroke(0.26, -0.33, -0.75, 0.33, -0.75);
      break;
    case 'sniper': // boonie hat and scope
      poly(-0.95, -0.5, -0.8, -1.35, 0.8, -1.35, 0.95, -0.5);
      stroke(0.25, -1.65, -0.3, -0.9, -0.52, 0.9, -0.52, 1.65, -0.3);
      ctx.strokeStyle = '#e5e7eb';
      stroke(0.3, 0.55, 0, 1.4, 0);
      break;
    case 'tank': // full helmet with a visor slit
      ctx.beginPath();
      ctx.arc(0, 0, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b0e15';
      stroke(0.3, 0.05, -0.1, 1.15, -0.1);
      break;
    case 'pilot': // leather cap and goggles
      ctx.fillStyle = '#78350f';
      dome(0.0, 1.2);
      ctx.strokeStyle = '#1f2937';
      stroke(0.22, -1.1, -0.35, 1, -0.35);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0.6, -0.35, 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    case 'strategist': // beret
      ctx.beginPath();
      ctx.ellipse(-0.3, -0.95, 1.45, 0.55, -0.22, 0, Math.PI * 2);
      ctx.fill();
      stroke(0.18, -0.4, -1.4, -0.35, -1.7);
      break;
  }
  ctx.restore();
}
