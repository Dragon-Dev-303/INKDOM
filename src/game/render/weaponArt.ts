import type { WeaponStyle } from '../config/shop';
import type { WeaponId } from '../sim/types';
import type { GunLook, MeleeLook } from '../config/arsenal';
import { baseOf, getWeapon } from '../config/weapons';
import { drawGunLook, drawMeleeLook } from './arsenalArt';
import { BONES, type Joints, type Vec } from './rig';

/** Where the second hand holds a two-handed weapon (share of its length); undefined = one hand. */
const SECOND_GRIP: Partial<Record<WeaponId, number>> = {
  BASEBALL_BAT: 0.12, HAMMER: 0.35, SPEAR: 0.35, SMG: 0.35, SHOTGUN: 0.34, SNIPER: 0.26, ROCKET: 0.22,
};
/** Part of the weapon that sits behind the hand (stock, shaft end), share of its length. */
const BEHIND: Partial<Record<WeaponId, number>> = { SPEAR: 0.3, ROCKET: 0.45 };

/** Put the back hand on the weapon (two-bone IK), when it can reach. Rig space or world space. */
export function gripWithBothHands(j: Joints, id: WeaponId, scale: number, facing: 1 | -1 = 1): void {
  const def = getWeapon(id);
  // Long guns with their own shape are held like a shotgun; knives in one hand.
  const at = SECOND_GRIP[def.gun ? holdOf(id) : def.base];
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
 * How a gun is held, game units at scale 1. `stock`: from the butt, which rests on the body just
 * below the shoulder, to the grip with the trigger hand; `fore`: from there to the other hand
 * under the middle of the gun. A pistol has no stock: both hands hold the grip, arms stretched.
 */
const GUN_HOLD: Partial<Record<WeaponId, { stock: number; fore: number; foreDrop: number }>> = {
  PISTOL: { stock: 0.56, fore: 0, foreDrop: 0.08 },
  SMG: { stock: 0.24, fore: 0.24, foreDrop: 0.03 },
  SHOTGUN: { stock: 0.27, fore: 0.32, foreDrop: 0.03 },
  SNIPER: { stock: 0.28, fore: 0.32, foreDrop: 0.04 },
  ROCKET: { stock: 0.26, fore: 0.24, foreDrop: 0.02 },
};
/** The butt sits this far down the torso from the shoulder joint, in front of the body line. */
const BUTT_DOWN = 0.12;
const BUTT_FRONT = 0.06;

/** The base gun it is held like: anything with a stock and some length goes to the shoulder. */
export function holdOf(id: WeaponId): WeaponId {
  const d = getWeapon(id);
  const stock = d.look && 'body' in d.look && d.look.stock;
  return d.cls === 'rifle' || (d.cls === 'heavy' && (d.base === 'SMG' || stock)) ? 'SHOTGUN' : d.base;
}

export interface GunHold {
  /** Direction of the barrel above level, radians. */
  aim: number;
  /** Recoil 0..1: pushes the gun back into the shoulder. */
  kick?: number;
  /** Clock in ticks while reloading: the front hand travels between belt and magazine. */
  reload?: number | null;
  /** 0 = arms as posed, 1 = fully shouldered; between = on the way. */
  weight?: number;
}

/** Bends an arm so that its hand is at `target` (as close as it can get), elbow hanging down. Rig space. */
function reach(shoulder: Vec, target: Vec, scale: number): { elbow: Vec; hand: Vec } {
  const a = BONES.upperArm * scale;
  const b = BONES.forearm * scale;
  let dx = target.x - shoulder.x;
  let dy = target.y - shoulder.y;
  const raw = Math.hypot(dx, dy) || 1e-6;
  const d = Math.max(Math.abs(a - b) + 0.03 * scale, Math.min(a + b - 0.002 * scale, raw));
  dx *= d / raw;
  dy *= d / raw;
  const along = (a * a - b * b + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a * a - along * along)) * (dx >= 0 ? 1 : -1);
  return {
    elbow: { x: shoulder.x + (dx * along + dy * h) / d, y: shoulder.y + (dy * along - dx * h) / d },
    hand: { x: shoulder.x + dx, y: shoulder.y + dy },
  };
}

/**
 * Holds a gun like a soldier: butt against the body just below the shoulder, one hand on the grip,
 * the other under the middle. The gun is placed first and both arms reach for it. Rig space.
 */
export function shoulderGun(j: Joints, id: WeaponId, scale: number, hold: GunHold): void {
  const like = holdOf(id);
  const g = GUN_HOLD[like];
  const w = hold.weight ?? 1;
  if (!g || w <= 0) return;
  const mix = (a: number, b: number) => a + (b - a) * w;
  // Joints measure angles from straight down.
  const angle = mix(j.weaponAngle, Math.PI / 2 + hold.aim);
  const u = { x: Math.sin(angle), y: -Math.cos(angle) };
  const down = { x: u.y, y: -u.x };
  const spine = Math.hypot(j.hip.x - j.shoulder.x, j.hip.y - j.shoulder.y) || 1;
  const butt = {
    x: j.shoulder.x + ((j.hip.x - j.shoulder.x) / spine) * BUTT_DOWN * scale + BUTT_FRONT * scale,
    y: j.shoulder.y + ((j.hip.y - j.shoulder.y) / spine) * BUTT_DOWN * scale,
  };
  // The barrel line runs a little above the butt.
  const lift = like === 'PISTOL' ? -0.06 : like === 'ROCKET' ? 0 : 0.05;
  const stock = (g.stock - 0.08 * (hold.kick ?? 0)) * scale;
  const grip = { x: butt.x + u.x * stock - down.x * lift * scale, y: butt.y + u.y * stock - down.y * lift * scale };
  const front = reach(j.shoulder, { x: mix(j.handF.x, grip.x), y: mix(j.handF.y, grip.y) }, scale);
  let other = {
    x: front.hand.x + (u.x * g.fore + down.x * g.foreDrop) * scale,
    y: front.hand.y + (u.y * g.fore + down.y * g.foreDrop) * scale,
  };
  if (hold.reload !== undefined && hold.reload !== null) {
    const p = 0.5 - 0.5 * Math.cos(hold.reload / 9);
    const mag = { x: front.hand.x + (u.x * 0.12 + down.x * 0.12) * scale, y: front.hand.y + (u.y * 0.12 + down.y * 0.12) * scale };
    const belt = { x: j.hip.x + 0.12 * scale, y: j.hip.y + 0.06 * scale };
    other = { x: belt.x + (mag.x - belt.x) * p, y: belt.y + (mag.y - belt.y) * p };
  }
  const back = reach(j.shoulder, { x: mix(j.handB.x, other.x), y: mix(j.handB.y, other.y) }, scale);
  j.elbowF = front.elbow;
  j.handF = front.hand;
  j.elbowB = back.elbow;
  j.handB = back.hand;
  j.weaponAngle = angle;
  const L = getWeapon(id).length * scale;
  j.weaponTip = { x: j.handF.x + u.x * L, y: j.handF.y + u.y * L };
}

/** The far hand's fingers around the gun, drawn over it. */
export function drawGripHand(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = '#0b0d12';
  ctx.beginPath();
  ctx.arc(x, y, r * 1.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Draws a weapon held at pixel (x, y). `dir` is the direction it points in on screen (radians,
 * y down), `px` pixels per game unit, `up` = -1 when the holder faces left.
 */
export function drawWeapon(
  ctx: CanvasRenderingContext2D, id: WeaponId, x: number, y: number, dir: number, px: number, up: 1 | -1 = 1, skin: WeaponStyle | null = null,
): void {
  if (id === 'FISTS') return;
  const def = getWeapon(id);
  const L = def.length;
  const back = -L * (BEHIND[baseOf(id)] ?? 0);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(dir);
  ctx.scale(px, px * up);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const glow = skin?.glow ?? (def.look && 'glow' in def.look ? def.look.glow : undefined);
  if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = 0.25 * px; }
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
  const shape = (color: string, ...p: number[]) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    ctx.closePath();
    ctx.fill();
  };
  /** Shoulder stock with a rubber butt plate, from the receiver back to the body. */
  const stock = (color: string, len: number) => {
    shape(color, 0.03, -0.09, 0.03, 0.02, -0.08, 0.04, -len, 0.12, -len, -0.05, -0.1, -0.06);
    line(0.035, '#0b0d12', -len, -0.05, -len, 0.12);
  };
  const triggerGuard = () => { ctx.strokeStyle = '#111827'; ctx.lineWidth = 0.02; ctx.beginPath(); ctx.arc(0.07, 0.02, 0.045, 0, Math.PI); ctx.stroke(); };
  const metal = '#4b5563';
  const dark = '#1f2937';
  const wood = skin?.hilt ?? '#8a5a2f';
  const steel = skin?.bar ?? '#aeb6c2';
  if (def.look) {
    if (def.gun) drawGunLook(ctx, def.look as GunLook, L, skin?.bar ?? (def.look as GunLook).body);
    else drawMeleeLook(ctx, def.look as MeleeLook, L, def.base === 'SPEAR' ? back : -0.12, skin?.blade ?? (def.look as MeleeLook).metal);
    ctx.restore();
    return;
  }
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
      line(0.04, dark, -0.24, -0.05, 0, -0.07);
      line(0.05, '#0b0d12', -0.24, -0.07, -0.24, 0.1);
      line(0.08, dark, 0, 0, -0.04, 0.14);
      line(0.075, '#111827', 0.12, 0.02, 0.16, 0.22);
      box(skin?.bar ?? metal, -0.06, -0.13, L * 0.75, 0.14);
      box(dark, 0.18, -0.03, 0.18, 0.06);
      line(0.05, dark, L * 0.6, -0.07, L, -0.07);
      line(0.03, dark, 0.02, -0.16, 0.02, -0.12);
      triggerGuard();
      break;
    case 'SHOTGUN':
      stock(wood, 0.27);
      line(0.05, '#9ca3af', 0.1, -0.07, L, -0.07);
      line(0.05, dark, 0.1, -0.01, L * 0.86, -0.01);
      box(skin?.bar ?? metal, -0.02, -0.1, 0.24, 0.12);
      line(0.09, wood, 0.24, 0, 0.44, 0);
      line(0.03, dark, L - 0.02, -0.12, L - 0.02, -0.08);
      triggerGuard();
      break;
    case 'SNIPER':
      stock('#3f5a3a', 0.28);
      line(0.075, '#2f452c', 0, 0, -0.04, 0.12);
      line(0.09, '#3f5a3a', 0.02, -0.02, L * 0.42, -0.02);
      box('#111827', 0.13, 0.02, 0.09, 0.1);
      triggerGuard();
      line(0.045, dark, L * 0.4, -0.04, L, -0.04);
      line(0.07, '#111827', L - 0.08, -0.04, L, -0.04);
      line(0.03, '#111827', 0.08, -0.12, 0.08, -0.04);
      line(0.03, '#111827', 0.24, -0.12, 0.24, -0.04);
      line(0.06, '#111827', 0.02, -0.125, 0.3, -0.125);
      disc('#7dd3fc', 0.32, -0.125, 0.03);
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
