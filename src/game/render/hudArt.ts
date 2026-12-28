/** Plates and bars of the battle display, in the sticker look of the menus. */
type C2D = CanvasRenderingContext2D;
const INK = '#0b0d12';

function rounded(ctx: C2D, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

/** A panel with an ink rim and a light upper edge. Leaves its outline as the current path. */
export function plate(ctx: C2D, x: number, y: number, w: number, h: number, r: number) {
  rounded(ctx, x, y, w, h, r + 2);
  ctx.fillStyle = 'rgba(38,41,90,0.9)';
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(x + r + 2, y + 2, w - 2 * r - 4, 2);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.stroke();
}

/** A bar of 0 to 1. `lost` is the part just taken away; it stays white for a moment. */
export function bar(ctx: C2D, x: number, y: number, w: number, h: number, part: number, color: string, lost = 0) {
  const fill = (to: number, c: string) => { if (to > 0.002) { ctx.fillStyle = c; ctx.fillRect(x, y, w * Math.min(1, to), h); } };
  ctx.fillStyle = INK;
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = '#181a3d';
  ctx.fillRect(x, y, w, h);
  fill(Math.max(part, lost), '#fff7e3');
  fill(part, color);
  if (h > 5 && part > 0.002) {
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    ctx.fillRect(x, y, w * Math.min(1, part), h * 0.3);
  }
}

/** Remembers how full each bar was, so a hit leaves a trail that drains after it. */
export class BarTrail {
  private shown = new Map<number, number>();
  at(id: number, part: number): number {
    const before = this.shown.get(id) ?? part;
    const next = part >= before ? part : Math.max(part, before - 0.007);
    this.shown.set(id, next);
    return next;
  }
}

/** Size of an announcement: it slams in and settles. */
export function slam(ms: number): number {
  if (ms < 130) return 2.1 - 1.2 * (ms / 130);
  return ms < 240 ? 0.9 + 0.1 * ((ms - 130) / 110) : 1;
}
