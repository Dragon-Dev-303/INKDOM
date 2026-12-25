import { EMOTE_MS, type EmoteId } from '../config/emotes';

/**
 * Animated emoticons, drawn in code so they stay sharp at every size. `r` = face radius in pixels,
 * `t` = milliseconds since it was sent. With `loop` it neither pops in nor fades (picker buttons).
 */
type C2D = CanvasRenderingContext2D;
const INK = '#3b2506';
const TAU = Math.PI * 2;

export function drawEmote(ctx: C2D, id: EmoteId, x: number, y: number, r: number, t: number, loop = false): void {
  if (!loop && (t < 0 || t > EMOTE_MS)) return;
  const s = t / 1000;
  // Springs in, then fades out.
  const k = Math.min(1, t / 260);
  const pop = loop ? 1 : 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
  ctx.save();
  if (!loop) ctx.globalAlpha *= Math.max(0, Math.min(1, (EMOTE_MS - t) / 300));
  ctx.translate(x, y);
  ctx.scale(r * pop, r * pop);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ART[id](ctx, s);
  ctx.restore();
}

function face(c: C2D, top = '#ffe066', bottom = '#fbb524', edge = '#a85f08') {
  const g = c.createRadialGradient(-0.3, -0.4, 0.1, 0, 0, 1.05);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  c.fillStyle = g;
  c.strokeStyle = edge;
  c.lineWidth = 0.09;
  c.beginPath();
  c.arc(0, 0, 1, 0, TAU);
  c.fill();
  c.stroke();
}

function line(c: C2D, w: number, color: string, ...p: number[]) {
  c.strokeStyle = color;
  c.lineWidth = w;
  c.beginPath();
  c.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.stroke();
}

function arc(c: C2D, w: number, x: number, y: number, r: number, a0: number, a1: number, color = INK) {
  c.strokeStyle = color;
  c.lineWidth = w;
  c.beginPath();
  c.arc(x, y, r, a0, a1);
  c.stroke();
}

function dot(c: C2D, x: number, y: number, rx: number, ry: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fill();
}

function drop(c: C2D, x: number, y: number, r: number) {
  c.fillStyle = '#38bdf8';
  c.beginPath();
  c.moveTo(x, y - r * 1.9);
  c.quadraticCurveTo(x + r * 1.2, y, x, y + r);
  c.quadraticCurveTo(x - r * 1.2, y, x, y - r * 1.9);
  c.fill();
}

function heart(c: C2D, x: number, y: number, r: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x, y + r);
  c.bezierCurveTo(x - r * 1.9, y - r * 0.2, x - r * 0.9, y - r * 1.5, x, y - r * 0.45);
  c.bezierCurveTo(x + r * 0.9, y - r * 1.5, x + r * 1.9, y - r * 0.2, x, y + r);
  c.fill();
}

const ART: Record<EmoteId, (c: C2D, s: number) => void> = {
  laugh(c, s) {
    c.translate(0, -Math.abs(Math.sin(s * 9)) * 0.16);
    c.rotate(Math.sin(s * 9) * 0.14);
    face(c);
    line(c, 0.13, INK, -0.62, -0.38, -0.26, -0.2, -0.62, -0.02);
    line(c, 0.13, INK, 0.62, -0.38, 0.26, -0.2, 0.62, -0.02);
    const open = 0.42 + 0.14 * Math.sin(s * 18);
    c.fillStyle = '#6b1d0a';
    c.beginPath();
    c.ellipse(0, 0.2, 0.58, open + 0.08, 0, 0, Math.PI);
    c.fill();
    dot(c, 0, 0.2 + open * 0.72, 0.3, open * 0.28, '#f87171');
    c.fillStyle = '#fff';
    c.fillRect(-0.48, 0.2, 0.96, 0.12);
    // Tears of joy fly off.
    for (const d of [-1, 1]) {
      const f = (s * 1.7 + (d > 0 ? 0.5 : 0)) % 1;
      drop(c, d * (0.75 + f * 0.7), -0.05 - Math.sin(f * Math.PI) * 0.5 + f * 0.4, 0.13);
    }
  },
  cool(c, s) {
    c.rotate(Math.sin(s * 3) * 0.08);
    face(c);
    arc(c, 0.12, 0.08, 0.22, 0.42, 0.35, 2.2);
    // The glasses drop into place.
    const y = -0.18 - Math.max(0, 1 - s / 0.45) ** 2 * 1.6;
    c.fillStyle = '#111827';
    for (const d of [-1, 1]) {
      c.beginPath();
      c.moveTo(d * 0.06, y - 0.2);
      c.lineTo(d * 0.86, y - 0.24);
      c.quadraticCurveTo(d * 0.84, y + 0.32, d * 0.42, y + 0.3);
      c.quadraticCurveTo(d * 0.12, y + 0.28, d * 0.06, y - 0.2);
      c.fill();
    }
    line(c, 0.1, '#111827', -0.95, y - 0.22, 0.95, y - 0.22);
    const g = (s * 0.7) % 1;
    c.globalAlpha *= 0.85;
    for (const d of [-0.72, 0.18]) line(c, 0.07, '#e0f2fe', d + g * 0.32, y - 0.12, d - 0.08 + g * 0.32, y + 0.12);
    if (s > 0.45) {
      const q = Math.abs(Math.sin(s * 4)) * 0.3;
      line(c, 0.07, '#fff', 0.85 - q, y - 0.35, 0.85 + q, y - 0.35);
      line(c, 0.07, '#fff', 0.85, y - 0.35 - q, 0.85, y - 0.35 + q);
    }
  },
  love(c, s) {
    face(c, '#ffe066', '#fb9d5a');
    const beat = 0.3 + 0.07 * Math.max(0, Math.sin(s * 9));
    heart(c, -0.4, -0.18, beat, '#ef233c');
    heart(c, 0.4, -0.18, beat, '#ef233c');
    c.fillStyle = '#6b1d0a';
    c.beginPath();
    c.arc(0, 0.28, 0.42, 0, Math.PI);
    c.fill();
    for (let i = 0; i < 3; i++) {
      const f = (s * 0.7 + i / 3) % 1;
      c.save();
      c.globalAlpha *= 1 - f;
      heart(c, (i - 1) * 0.75 + Math.sin(s * 4 + i * 2) * 0.12, -0.7 - f * 1.1, 0.2, '#fb7185');
      c.restore();
    }
  },
  thumbs(c, s) {
    face(c);
    line(c, 0.13, INK, -0.58, -0.2, -0.22, -0.2); // wink
    dot(c, 0.36, -0.22, 0.12, 0.17, INK);
    arc(c, 0.12, 0, 0.12, 0.44, 0.3, Math.PI - 0.3);
    c.translate(0.72, 0.62 - Math.max(0, 1 - s / 0.35) * 0.9);
    c.rotate(-0.12 + Math.sin(s * 7) * 0.12);
    c.fillStyle = '#ffd34d';
    c.strokeStyle = '#a85f08';
    c.lineWidth = 0.08;
    c.beginPath();
    c.roundRect(-0.14, -0.82, 0.3, 0.7, 0.15); // thumb
    c.fill();
    c.stroke();
    c.beginPath();
    c.roundRect(-0.3, -0.28, 0.72, 0.62, 0.18);
    c.fill();
    c.stroke();
    for (const y of [-0.08, 0.1]) line(c, 0.06, '#a85f08', 0.12, y, 0.4, y);
  },
  angry(c, s) {
    c.translate(Math.sin(s * 47) * 0.05, 0);
    face(c, '#ff8a5c', '#dc2626', '#7f1d1d');
    line(c, 0.15, INK, -0.72, -0.48, -0.18, -0.2);
    line(c, 0.15, INK, 0.72, -0.48, 0.18, -0.2);
    dot(c, -0.38, -0.05, 0.13, 0.15, INK);
    dot(c, 0.38, -0.05, 0.13, 0.15, INK);
    c.fillStyle = '#fff';
    c.strokeStyle = INK;
    c.lineWidth = 0.09;
    c.beginPath();
    c.roundRect(-0.46, 0.28, 0.92, 0.32, 0.12);
    c.fill();
    c.stroke();
    line(c, 0.05, INK, -0.46, 0.44, 0.46, 0.44);
    for (const x of [-0.2, 0.05, 0.28]) line(c, 0.05, INK, x, 0.3, x, 0.58);
    // Steam from both ears.
    for (const d of [-1, 1]) for (let i = 0; i < 2; i++) {
      const f = (s * 1.8 + i / 2) % 1;
      c.save();
      c.globalAlpha *= 0.85 * (1 - f);
      dot(c, d * (1.05 + f * 0.75), -0.45 - f * 0.35, 0.14 + f * 0.2, 0.14 + f * 0.2, '#e5e7eb');
      c.restore();
    }
  },
  cry(c, s) {
    c.rotate(Math.sin(s * 5) * 0.05);
    face(c);
    arc(c, 0.12, -0.4, -0.12, 0.2, 0.2, Math.PI - 0.2);
    arc(c, 0.12, 0.4, -0.12, 0.2, 0.2, Math.PI - 0.2);
    line(c, 0.09, INK, -0.62, -0.42, -0.28, -0.56);
    line(c, 0.09, INK, 0.62, -0.42, 0.28, -0.56);
    dot(c, 0, 0.5, 0.26 + Math.sin(s * 14) * 0.05, 0.2 + Math.sin(s * 14) * 0.06, '#6b1d0a');
    // Two fountains.
    for (const d of [-1, 1]) for (let i = 0; i < 4; i++) {
      const f = (s * 1.5 + i / 4) % 1;
      drop(c, d * (0.42 + f * 0.95), 0.05 - Math.sin(f * Math.PI) * 0.45 + f * f * 1.1, 0.14);
    }
  },
  scared(c, s) {
    c.translate(Math.sin(s * 60) * 0.045, Math.cos(s * 53) * 0.02);
    face(c, '#dbeafe', '#7aa7ee', '#1e3a8a');
    for (const d of [-1, 1]) {
      dot(c, d * 0.38, -0.2, 0.28, 0.33, '#fff');
      dot(c, d * 0.38 + Math.sin(s * 11) * 0.08, -0.18, 0.09, 0.1, INK);
      line(c, 0.09, INK, d * 0.62, -0.66, d * 0.26, -0.72);
    }
    // Chattering teeth.
    const y = 0.42 + Math.abs(Math.sin(s * 26)) * 0.07;
    line(c, 0.1, INK, -0.44, y, -0.22, y - 0.12, 0, y, 0.22, y - 0.12, 0.44, y);
    const f = (s * 0.9) % 1;
    drop(c, 0.82, -0.5 + f * 0.7, 0.14);
  },
  sleepy(c, s) {
    c.rotate(0.12 + Math.sin(s * 2) * 0.08);
    face(c, '#fff0a6', '#f0b545');
    arc(c, 0.12, -0.4, -0.18, 0.2, 0.25, Math.PI - 0.25);
    arc(c, 0.12, 0.4, -0.18, 0.2, 0.25, Math.PI - 0.25);
    const breath = 0.5 + 0.5 * Math.sin(s * 3);
    dot(c, 0.05, 0.42, 0.13 + breath * 0.06, 0.1 + breath * 0.08, '#6b1d0a');
    c.save();
    c.globalAlpha *= 0.75;
    dot(c, 0.42 + breath * 0.12, 0.22 - breath * 0.1, 0.12 + breath * 0.24, 0.12 + breath * 0.24, '#bae6fd');
    c.restore();
    for (let i = 0; i < 3; i++) {
      const f = (s * 0.5 + i / 3) % 1;
      const z = 0.14 + f * 0.2;
      const x = 0.7 + f * 0.7;
      const y = -0.65 - f * 1;
      c.save();
      c.globalAlpha *= Math.sin(f * Math.PI);
      line(c, 0.1, '#e0e7ff', x - z, y - z, x + z, y - z, x - z, y + z, x + z, y + z);
      c.restore();
    }
  },
};
