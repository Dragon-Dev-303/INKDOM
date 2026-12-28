/** The app icon: a bomb with a temper, half red team, half blue team. */
import { glow, INK, path, type C2D } from './art';

type P = [number, number];
const star = (cx: number, cy: number, n: number, out: number, inn: number, turn: number): P[] => Array.from({ length: n * 2 }, (_, i) => { const a = turn + (i / (n * 2)) * Math.PI * 2; const r = i % 2 ? inn : out * (i % 4 ? 0.9 : 1); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });

/** Draws the bomb with its middle in 0,0 and a radius of 100. */
export function bomb(ctx: C2D, t = 0) {
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // Fuse and spark.
  for (const [w, c] of [[25, INK], [12, '#ffe9b8']] as const) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(22, -104); ctx.quadraticCurveTo(34, -152, 82, -142); ctx.stroke(); }
  glow(ctx, 92, -144, 74, 'rgba(255,190,60,.95)');
  path(ctx, star(92, -144, 8, 47, 20, 0.2 + t)); ctx.fillStyle = '#fff7e3'; ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.stroke(); ctx.fill();
  path(ctx, star(92, -144, 8, 25, 11, 0.5 + t)); ctx.fillStyle = '#ff8a2a'; ctx.fill();
  ctx.save(); ctx.rotate(0.18); ctx.fillStyle = '#4a4f78'; ctx.strokeStyle = INK; ctx.lineWidth = 12; ctx.beginPath(); ctx.roundRect(-30, -121, 60, 36, 9); ctx.stroke(); ctx.fill(); ctx.restore();
  // Body in two halves with a torn edge.
  ctx.beginPath(); ctx.arc(0, 0, 100, 0, 7); ctx.strokeStyle = INK; ctx.lineWidth = 22; ctx.stroke(); ctx.fillStyle = '#ff5a36'; ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(0, 0, 100, 0, 7); ctx.clip();
  path(ctx, [[10, -110], [-9, -62], [15, -34], [-10, 6], [14, 42], [-8, 74], [8, 110], [120, 110], [120, -110]]); ctx.fillStyle = '#3b9bff'; ctx.fill();
  ctx.strokeStyle = 'rgba(11,13,18,.32)'; ctx.lineWidth = 30; ctx.beginPath(); ctx.arc(-14, -16, 122, 0.1, 1.75); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 11; ctx.beginPath(); ctx.arc(0, 0, 80, 3.5, 4.15); ctx.stroke(); ctx.restore();
  // Angry eyes.
  for (const s of [-1, 1]) {
    ctx.save(); ctx.scale(s, 1);
    ctx.beginPath(); ctx.ellipse(37, -9, 27, 31, 0, 0, 7); ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.stroke(); ctx.fill();
    ctx.beginPath(); ctx.arc(27, 1, 11.5, 0, 7); ctx.fillStyle = INK; ctx.fill();
    path(ctx, [[2, -17], [74, -53], [78, -33], [7, 1]]); ctx.fill();
    ctx.restore();
  }
  // Grin.
  ctx.beginPath(); ctx.moveTo(-46, 39); ctx.quadraticCurveTo(0, 54, 46, 39); ctx.quadraticCurveTo(38, 80, 0, 80); ctx.quadraticCurveTo(-38, 80, -46, 39); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 10; ctx.stroke(); ctx.fill();
  ctx.lineWidth = 5; for (const x of [-23, 0, 23]) { ctx.beginPath(); ctx.moveTo(x, 44); ctx.lineTo(x * 0.84, 78); ctx.stroke(); }
  ctx.restore();
}

export function icon(ctx: C2D, size: number, round: boolean) {
  ctx.save(); ctx.scale(size / 400, size / 400);
  if (round) { ctx.beginPath(); ctx.roundRect(0, 0, 400, 400, 88); ctx.clip(); }
  const g = ctx.createRadialGradient(200, 200, 30, 200, 200, 290); g.addColorStop(0, '#8a5bff'); g.addColorStop(0.55, '#4b2bb0'); g.addColorStop(1, '#1d1250'); ctx.fillStyle = g; ctx.fillRect(0, 0, 400, 400);
  ctx.fillStyle = 'rgba(255,255,255,.09)'; for (let i = 0; i < 12; i++) { ctx.beginPath(); ctx.moveTo(200, 212); ctx.arc(200, 212, 330, (i / 12) * 6.283, ((i + 0.5) / 12) * 6.283); ctx.fill(); }
  path(ctx, star(200, 214, 13, 187, 133, 0.12)); ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = 17; ctx.stroke(); ctx.fillStyle = '#ffd23f'; ctx.fill();
  path(ctx, star(200, 214, 13, 152, 116, 0.3)); ctx.fillStyle = '#fff1b0'; ctx.fill();
  ctx.translate(192, 228); ctx.rotate(-0.09); ctx.scale(1.07, 1.07); bomb(ctx);
  ctx.restore();
}
