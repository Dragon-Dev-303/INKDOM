import type { WeaponStyle } from '../config/shop';
import type { WeaponId } from '../sim/types';
import { getWeapon } from '../config/weapons';
import { BONES, type Joints, type Vec } from './rig';

/** Where the second hand holds a two-handed weapon (share of its length); undefined = one hand. */
const SECOND_GRIP: Partial<Record<WeaponId, number>> = {
  BASEBALL_BAT: 0.12, HAMMER: 0.35, SPEAR: 0.35, SMG: 0.6, SHOTGUN: 0.55, SNIPER: 0.45, ROCKET: 0.35,
};
/** Part of the weapon that sits behind the hand (stock, shaft end), share of its length. */
const BEHIND: Partial<Record<WeaponId, number>> = { SPEAR: 0.3, SHOTGUN: 0.25, SNIPER: 0.22, SMG: 0.2, ROCKET: 0.45 };

/** Put the back hand on the weapon (two-bone IK), when it can reach. Rig space or world space. */
export function gripWithBothHands(j: Joints, id: WeaponId, scale: number, facing: 1 | -1 = 1): void {
  const at = SECOND_GRIP[id];
  if (at === undefined) return;
  const target = { x: j.handF.x + (j.weaponTip.x - j.handF.x) * at, y: j.handF.y + (j.weaponTip.y - j.handF.y) * at };
  const a = BONES.upperArm * scale;
  const b = BONES.forearm * scale;
  const dx = target.x - j.shoulder.x;
  const dy = target.y - j.shoulder.y;
  const d = Math.hypot(dx, dy);
  if (d > a + b - 0.005 || d < Math.abs(a - b) + 0.03) return;
  const along = (a * a - b * b + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a * a - along * along));
  // The elbow hangs below the line from shoulder to hand.
  const side = dx * facing >= 0 ? facing : -facing;
  j.elbowB = { x: j.shoulder.x + (dx * along + dy * h * side) / d, y: j.shoulder.y + (dy * along - dx * h * side) / d };
  j.handB = target;
}

/**
 * Draws a weapon held at pixel (x, y). `dir` is the direction it points in on screen (radians,
 * y down), `px` pixels per game unit, `up` = -1 when the holder faces left.
 */
export function drawWeapon(
  ctx: CanvasRenderingContext2D, id: WeaponId, x: number, y: number, dir: number, px: number, up: 1 | -1 = 1, skin: WeaponStyle | null = null,
): void {
  if (id === 'FISTS') return;
  const L = getWeapon(id).length;
  const back = -L * (BEHIND[id] ?? 0);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(dir);
  ctx.scale(px, px * up);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (skin?.glow) { ctx.shadowColor = skin.glow; ctx.shadowBlur = 0.25 * px; }
  // Local space: +x along the weapon, +y down; one unit = one game unit.
  const line = (w: number, color: string, ...p: number[]) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    ctx.stroke();
  };
  const box = (color: string, x0: number, y0: number, w: number, h: number) => { ctx.fillStyle = color; ctx.fillRect(x0, y0, w, h); };
  const disc = (color: string, cx: number, cy: number, r: number) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const metal = '#4b5563';
  const dark = '#1f2937';
  const wood = skin?.hilt ?? '#8a5a2f';
  const steel = skin?.bar ?? '#aeb6c2';
  switch (id) {
    case 'SHORT_SWORD':
      line(0.07, wood, -0.08, 0, 0.1, 0);
      line(0.07, skin?.blade ?? '#e5e7eb', 0.14, 0, L, 0);
      line(0.02, '#94a3b8', 0.2, 0, L - 0.08, 0);
      line(0.05, skin?.guard ?? '#c9a227', 0.12, -0.11, 0.12, 0.11);
      break;
    case 'IRON_BAR':
      line(0.08, steel, -0.12, 0, L, 0);
      line(0.09, '#374151', -0.12, 0, 0.08, 0);
      break;
    case 'BASEBALL_BAT':
      line(0.06, dark, -0.08, 0, 0.14, 0);
      line(0.09, skin?.bar ?? '#d6a25e', 0.16, 0, 0.45, 0);
      line(0.15, skin?.bar ?? '#d6a25e', 0.5, 0, L - 0.05, 0);
      break;
    case 'HAMMER':
      line(0.07, wood, -0.12, 0, L - 0.1, 0);
      box(skin?.bar ?? '#6b7280', L - 0.24, -0.26, 0.26, 0.52);
      box('#9ca3af', L - 0.24, -0.26, 0.26, 0.09);
      box('#9ca3af', L - 0.24, 0.17, 0.26, 0.09);
      break;
    case 'SPEAR':
      line(0.06, wood, back, 0, L - 0.2, 0);
      ctx.fillStyle = skin?.blade ?? '#e5e7eb';
      ctx.beginPath();
      ctx.moveTo(L - 0.24, -0.09); ctx.lineTo(L + 0.04, 0); ctx.lineTo(L - 0.24, 0.09); ctx.closePath();
      ctx.fill();
      line(0.05, '#e4572e', L - 0.27, 0, L - 0.36, 0.12);
      break;
    case 'FRYING_PAN':
      line(0.07, dark, -0.05, 0, 0.32, 0);
      disc('#374151', L - 0.18, 0, 0.22);
      disc('#111827', L - 0.18, 0, 0.17);
      line(0.025, '#9ca3af', L - 0.3, -0.06, L - 0.22, -0.13);
      break;
    case 'PISTOL':
      line(0.09, dark, 0, 0.02, -0.03, 0.14);
      box(skin?.bar ?? metal, -0.06, -0.11, L, 0.11);
      box('#9ca3af', -0.06, -0.11, L, 0.03);
      break;
    case 'SMG':
      line(0.05, dark, back, -0.02, 0, -0.04);
      line(0.05, dark, back, -0.06, back, 0.08);
      line(0.09, dark, 0, 0.02, -0.03, 0.14);
      box(skin?.bar ?? metal, -0.06, -0.13, L * 0.75, 0.14);
      line(0.05, dark, L * 0.6, -0.06, L, -0.06);
      line(0.08, '#111827', 0.2, 0.03, 0.24, 0.24);
      break;
    case 'SHOTGUN':
      line(0.12, wood, back, 0.07, -0.05, 0);
      line(0.05, '#9ca3af', 0, -0.07, L, -0.07);
      line(0.06, dark, 0, -0.01, L * 0.9, -0.01);
      line(0.1, wood, L * 0.42, 0.01, L * 0.66, 0.01);
      break;
    case 'SNIPER':
      line(0.11, '#3f5a3a', back, 0.07, 0.02, 0);
      line(0.1, '#3f5a3a', 0, -0.02, L * 0.45, -0.02);
      line(0.045, dark, L * 0.4, -0.04, L, -0.04);
      line(0.07, '#111827', L - 0.08, -0.04, L, -0.04);
      line(0.07, '#111827', 0.02, -0.15, 0.3, -0.15);
      disc('#7dd3fc', 0.32, -0.15, 0.03);
      break;
    case 'ROCKET':
      line(0.22, skin?.bar ?? '#4d6b3c', back, -0.1, L * 0.55, -0.1);
      line(0.27, '#3a5230', L * 0.52, -0.1, L * 0.6, -0.1);
      line(0.08, dark, 0, 0.02, -0.02, 0.12);
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(L * 0.62, -0.2); ctx.lineTo(L * 0.86, -0.1); ctx.lineTo(L * 0.62, 0); ctx.closePath();
      ctx.fill();
      break;
  }
  ctx.restore();
}

/** Screen direction of a held weapon from its hand and tip in pixels. */
export const screenDir = (hand: readonly [number, number], tip: readonly [number, number]): number => Math.atan2(tip[1] - hand[1], tip[0] - hand[0]);

/** A rocket in flight at pixel (x, y). */
export function drawRocket(ctx: CanvasRenderingContext2D, x: number, y: number, dir: number, px: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(dir);
  ctx.scale(px, px);
  ctx.fillStyle = '#fb923c';
  ctx.beginPath();
  ctx.moveTo(-0.25, -0.08); ctx.lineTo(-0.5 - Math.random() * 0.3, 0); ctx.lineTo(-0.25, 0.08);
  ctx.fill();
  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(-0.25, -0.08, 0.4, 0.16);
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.moveTo(0.15, -0.08); ctx.lineTo(0.34, 0); ctx.lineTo(0.15, 0.08);
  ctx.fill();
  ctx.restore();
}

export type { Vec };
