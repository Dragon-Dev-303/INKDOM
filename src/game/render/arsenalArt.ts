import type { GunLook, MeleeLook } from '../config/arsenal';

/**
 * Drawings of the weapons in config/arsenal.ts that have their own `look`. Called with the canvas
 * already turned: +x along the weapon, +y down, one unit = one game unit, the hand at (0, 0).
 */
type Ctx = CanvasRenderingContext2D;
const DARK = '#0b0d12';

function pen(ctx: Ctx) {
  const path = (p: readonly number[]) => { ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); };
  return {
    line: (w: number, color: string, ...p: number[]) => { ctx.strokeStyle = color; ctx.lineWidth = w; path(p); ctx.stroke(); },
    shape: (color: string, ...p: number[]) => { ctx.fillStyle = color; path(p); ctx.closePath(); ctx.fill(); },
    box: (color: string, x: number, y: number, w: number, h: number) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); },
    disc: (color: string, x: number, y: number, r: number) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); },
    curve: (w: number, color: string, x0: number, y0: number, cx: number, cy: number, x1: number, y1: number) => {
      ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, x1, y1); ctx.stroke();
    },
  };
}

export function drawGunLook(ctx: Ctx, g: GunLook, L: number, body: string): void {
  const { line, shape, box, disc, curve } = pen(ctx);
  const small = L < 0.75 && !g.stock;
  const h = small ? 0.11 : 0.14;
  const top = -h + 0.01;
  const mid = top + h / 2;
  const len = L * (small ? 0.72 : 0.5);
  // Behind the hand.
  if (g.stock === 'solid') { shape(g.trim, 0.03, top + 0.02, 0.03, 0.02, -0.08, 0.04, -0.28, 0.12, -0.28, -0.05, -0.1, -0.07); line(0.035, DARK, -0.28, -0.05, -0.28, 0.12); }
  if (g.stock === 'wire') { line(0.028, g.trim, 0, top + 0.03, -0.25, top + 0.03, -0.25, 0.09, -0.02, 0); }
  if (g.stock === 'short') { shape(g.trim, 0.02, top, 0.02, 0.02, -0.24, 0.09, -0.24, top); line(0.03, DARK, -0.24, top, -0.24, 0.09); }
  // Barrel first, so the body covers its root.
  const end = g.muzzle === 'silencer' ? L * 0.72 : L;
  if (g.muzzle === 'twin') { line(0.045, g.body, len * 0.7, mid - 0.035, end, mid - 0.035); line(0.045, g.trim, len * 0.7, mid + 0.03, end, mid + 0.03); }
  else if (g.muzzle === 'cluster') { for (const d of [-0.07, 0, 0.07]) line(0.045, d ? g.body : g.trim, len * 0.7, mid + d, end, mid + d); line(0.03, DARK, L * 0.86, mid - 0.1, L * 0.86, mid + 0.1); }
  else line(g.muzzle === 'wide' ? 0.12 : small ? 0.045 : 0.05, g.muzzle === 'wide' ? g.body : '#111827', len * 0.7, mid, end, mid);
  if (g.muzzle === 'silencer') { line(0.085, DARK, L * 0.72, mid, L - 0.02, mid); line(0.02, '#4b5563', L * 0.76, mid - 0.02, L - 0.05, mid - 0.02); }
  if (g.muzzle === 'brake') line(0.09, g.trim, L - 0.09, mid, L - 0.02, mid);
  if (g.muzzle === 'flare') shape(g.trim, L - 0.16, mid - 0.035, L, mid - 0.1, L, mid + 0.1, L - 0.16, mid + 0.035);
  if (g.muzzle === 'wide') { line(0.15, g.trim, L - 0.05, mid, L - 0.03, mid); }
  if (!small && g.muzzle !== 'cluster' && g.mag !== 'belt') line(0.085, g.trim, len * 0.9, mid + 0.035, L * 0.68, mid + 0.035);
  // Magazine.
  const mx = small ? 0.12 : len * 0.42;
  if (g.mag === 'box') line(0.075, DARK, mx, 0, mx + 0.02, 0.17);
  if (g.mag === 'curve') curve(0.075, DARK, mx, 0, mx + 0.02, 0.13, mx + 0.1, 0.2);
  if (g.mag === 'drum') { disc(DARK, mx + 0.02, 0.1, 0.115); disc(g.trim, mx + 0.02, 0.1, 0.04); }
  if (g.mag === 'side') line(0.06, DARK, mx, 0.0, mx - 0.03, 0.13);
  if (g.mag === 'belt') { box(DARK, mx - 0.08, 0.01, 0.2, 0.16); for (let i = 0; i < 4; i++) disc('#facc15', mx - 0.06 + i * 0.05, 0, 0.018); }
  // Grip, body.
  line(small ? 0.085 : 0.075, g.cylinder && small ? g.trim : DARK, 0, 0.01, -0.035, 0.14);
  box(body, -0.05, top, len + 0.05, h);
  box('rgba(255,255,255,0.22)', -0.05, top, len + 0.05, h * 0.22);
  if (!small) box(g.trim, len * 0.55, top + h * 0.45, len * 0.4, h * 0.3);
  if (g.mag === 'top') box(DARK, 0.02, top - 0.05, len * 0.9, 0.05);
  if (g.cylinder) { const r = small ? 0.075 : 0.13; box(g.trim, len * 0.3, mid - r * 0.85, r * 1.7, r * 1.7); line(0.014, DARK, len * 0.3 + r * 0.55, mid - r * 0.7, len * 0.3 + r * 0.55, mid + r * 0.7); line(0.014, DARK, len * 0.3 + r * 1.15, mid - r * 0.7, len * 0.3 + r * 1.15, mid + r * 0.7); }
  if (g.scope) {
    const a = small ? 0.05 : 0.02;
    const b = a + (small ? 0.2 : 0.28);
    line(0.022, DARK, a + 0.05, top - 0.05, a + 0.05, top); line(0.022, DARK, b - 0.05, top - 0.05, b - 0.05, top);
    line(0.055, DARK, a, top - 0.07, b, top - 0.07); disc('#7dd3fc', b + 0.015, top - 0.07, 0.027);
  }
  if (g.bipod) { line(0.025, DARK, L * 0.7, mid + 0.03, L * 0.62, 0.2); line(0.025, DARK, L * 0.7, mid + 0.03, L * 0.78, 0.2); }
  if (g.bow) { curve(0.05, g.trim, L * 0.72, -0.34, L * 1.12, mid, L * 0.72, 0.3); line(0.014, '#e5e7eb', L * 0.72, -0.34, L * 0.3, mid, L * 0.72, 0.3); }
  if (g.glow) line(0.03, g.glow, 0.02, mid, L * 0.9, mid);
  ctx.strokeStyle = '#111827'; ctx.lineWidth = 0.02; ctx.beginPath(); ctx.arc(0.065, 0.02, 0.042, 0, Math.PI); ctx.stroke();
}

/** `back` = where the shaft of a long weapon starts behind the hand. */
export function drawMeleeLook(ctx: Ctx, m: MeleeLook, L: number, back: number, metal: string): void {
  const { line, shape, box, disc, curve } = pen(ctx);
  const edge = '#f8fafc';
  const hilt = Math.min(0.12, L * 0.24);
  const grip = () => line(0.07, m.grip, -0.07, 0, hilt - 0.02, 0);
  const guard = (w = 0.09) => line(0.04, m.accent ?? m.grip, hilt, -w, hilt, w);
  const shaft = (to: number) => line(0.065, m.grip, back, 0, to, 0);
  switch (m.shape) {
    case 'straight': grip(); line(0.055, metal, hilt, 0, L, 0); line(0.018, edge, hilt + 0.03, 0, L - 0.03, 0); guard(); break;
    case 'curved': grip(); curve(0.06, metal, hilt, 0, L * 0.6, 0.05, L, -0.1); curve(0.016, edge, hilt, 0.02, L * 0.6, 0.07, L, -0.09); guard(0.07); break;
    case 'wide': grip(); shape(metal, hilt, -0.05, L * 0.95, -0.06, L, 0.02, L * 0.9, 0.11, hilt, 0.08); line(0.014, edge, hilt, 0.08, L * 0.9, 0.11); if (m.accent) disc(DARK, L * 0.86, -0.01, 0.018); break;
    case 'saw': grip(); shape(metal, hilt, -0.045, L - 0.08, -0.045, L, 0.01, L - 0.1, 0.05, hilt, 0.05); for (let x = hilt + 0.03; x < L * 0.65; x += 0.045) line(0.014, DARK, x, -0.05, x + 0.015, -0.02); guard(0.06); break;
    case 'hook': grip(); curve(0.065, metal, hilt - 0.03, 0, L * 0.95, -0.06, L * 0.95, 0.17); curve(0.014, edge, hilt, 0.03, L * 0.82, -0.01, L * 0.93, 0.16); disc(m.grip, -0.1, 0, 0.045); break;
    case 'needle': grip(); line(0.028, metal, hilt, 0, L, 0); ctx.strokeStyle = m.accent ?? metal; ctx.lineWidth = 0.022; ctx.beginPath(); ctx.arc(hilt - 0.03, 0, 0.09, -1.3, 1.6); ctx.stroke(); break;
    case 'double': line(0.075, m.grip, -0.16, 0, hilt, 0); shape(metal, hilt, -0.075, L - 0.12, -0.06, L, 0, L - 0.12, 0.06, hilt, 0.075); line(0.025, '#94a3b8', hilt + 0.04, 0, L * 0.75, 0); guard(0.19); disc(m.accent ?? metal, -0.19, 0, 0.045); break;
    case 'leaf': grip(); shape(metal, hilt, -0.02, hilt + 0.1, -0.075, L, 0, hilt + 0.1, 0.075, hilt, 0.02); line(0.012, DARK, hilt + 0.03, 0, L - 0.08, 0); if (m.accent) guard(0.08); else disc(m.grip, -0.1, 0, 0.04); break;
    case 'axe': shaft(L - 0.12); shape(metal, L - 0.36, 0.02, L - 0.42, 0.24, L - 0.22, 0.28, L - 0.08, 0.2, L - 0.16, 0.02); shape(metal, L - 0.32, -0.02, L - 0.26, -0.15, L - 0.2, -0.02); shape(edge, L - 0.14, -0.045, L + 0.05, 0, L - 0.14, 0.045); if (m.accent) line(0.05, m.accent, L - 0.42, 0, L - 0.52, 0.12); break;
    case 'fork': shaft(L - 0.24); line(0.04, metal, L - 0.24, -0.13, L - 0.24, 0.13); for (const y of [-0.13, 0, 0.13]) line(0.034, metal, L - 0.24, y, L + (y ? -0.02 : 0.03), y); break;
    case 'spikes': line(0.06, m.grip, -0.08, 0, 0.14, 0); line(0.14, metal, 0.42, 0, L - 0.05, 0); line(0.09, metal, 0.16, 0, 0.42, 0); for (let i = 0; i < 5; i++) { const x = L * 0.5 + i * L * 0.11; line(0.022, m.accent ?? edge, x, i % 2 ? 0.05 : -0.05, x + 0.02, i % 2 ? 0.14 : -0.14); } break;
    case 'ball': shaft(L - 0.2); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; line(0.035, m.accent ?? edge, L - 0.14, 0, L - 0.14 + Math.cos(a) * 0.23, Math.sin(a) * 0.23); } disc(metal, L - 0.14, 0, 0.15); disc('rgba(255,255,255,0.25)', L - 0.18, -0.05, 0.05); break;
    case 'wrench': line(0.075, metal, -0.08, 0, L - 0.12, 0); disc(metal, L - 0.08, 0, 0.12); shape(DARK, L - 0.08, -0.045, L + 0.06, -0.06, L + 0.06, 0.06, L - 0.08, 0.045); line(0.03, m.grip, 0, 0, L * 0.6, 0); break;
    case 'guitar': line(0.055, m.grip, -0.08, 0, L * 0.6, 0); disc(metal, L * 0.72, 0, 0.17); disc(metal, L * 0.92, 0, 0.21); disc(DARK, L * 0.82, 0, 0.06); line(0.012, m.accent ?? edge, 0.05, 0, L * 0.95, 0); box(m.accent ?? edge, L * 0.95, -0.07, 0.03, 0.14); break;
    case 'fish': shape(m.grip, 0.02, 0, -0.1, -0.12, -0.06, 0, -0.1, 0.12); shape(metal, 0, 0, L * 0.35, -0.15, L * 0.8, -0.12, L, 0, L * 0.8, 0.12, L * 0.35, 0.15); shape(m.accent ?? edge, L * 0.2, 0.05, L * 0.4, 0.14, L * 0.8, 0.11, L * 0.9, 0.05); disc(DARK, L * 0.85, -0.03, 0.025); shape(m.grip, L * 0.4, -0.13, L * 0.52, -0.22, L * 0.62, -0.13); break;
    case 'shovel': shaft(L - 0.26); shape(metal, L - 0.28, -0.13, L - 0.08, -0.14, L + 0.02, 0, L - 0.08, 0.14, L - 0.28, 0.13); line(0.02, '#64748b', L - 0.26, 0, L - 0.06, 0); line(0.05, m.grip, back - 0.02, -0.07, back - 0.02, 0.07); break;
    case 'crowbar': line(0.065, metal, -0.1, 0, L - 0.08, 0); curve(0.065, metal, L - 0.1, 0, L + 0.04, 0, L + 0.02, 0.16); line(0.02, edge, L + 0.01, 0.12, L + 0.02, 0.17); line(0.05, metal, -0.1, 0, -0.17, -0.05); break;
    case 'club': line(0.06, m.grip, -0.08, 0, 0.14, 0); line(0.13, metal, 0.2, 0, L - 0.05, 0); break;
  }
}
