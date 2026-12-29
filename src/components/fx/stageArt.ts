/** Roof, flag and comic bursts of the menu scenes. Pixels in, pixels out. */
type C2D = CanvasRenderingContext2D;
const INK = '#0b0d12';

export function drawRoof(ctx: C2D, w: number, h: number, ground: number, px: number): void {
  const lip = 0.2 * px;
  ctx.fillStyle = '#23233f';
  ctx.fillRect(-20, ground + lip, w + 40, h - ground);
  // Bricks.
  ctx.strokeStyle = 'rgba(11,13,18,.55)';
  ctx.lineWidth = Math.max(1, 0.018 * px);
  const bh = 0.2 * px;
  for (let row = 0, y = ground + lip + bh; y < h + bh; y += bh, row++) {
    ctx.beginPath();
    ctx.moveTo(0, y); ctx.lineTo(w, y);
    for (let x = (row % 2) * 0.25 * px; x < w; x += 0.5 * px) { ctx.moveTo(x, y - bh); ctx.lineTo(x, y); }
    ctx.stroke();
  }
  ctx.fillStyle = INK;
  ctx.fillRect(-20, ground - 0.035 * px, w + 40, lip + 0.07 * px);
  ctx.fillStyle = '#5d6391';
  ctx.fillRect(-20, ground, w + 40, lip);
  ctx.fillStyle = '#8389ba';
  ctx.fillRect(-20, ground, w + 40, lip * 0.3);
}

/** The flag everybody fights for. */
export function drawFlag(ctx: C2D, x: number, ground: number, px: number, tick: number, color = '#ff5a36', size = 1): void {
  const top = ground - 2.75 * px * size;
  ctx.lineCap = 'round';
  for (const [c, lw] of [[INK, 0.11], ['#cfd8e6', 0.055]] as const) { ctx.strokeStyle = c; ctx.lineWidth = lw * px * size; ctx.beginPath(); ctx.moveTo(x, ground); ctx.lineTo(x, top); ctx.stroke(); }
  const L = 1.15 * px * size;
  const H = 0.72 * px * size;
  const wave = (u: number) => Math.sin(tick / 9 - u * 4.6) * 0.09 * px * size * u;
  ctx.beginPath();
  ctx.moveTo(x, top + 0.06 * px);
  for (let u = 0; u <= 1.001; u += 0.1) ctx.lineTo(x + u * L, top + 0.06 * px + wave(u));
  ctx.lineTo(x + L * 0.82, top + 0.06 * px + H / 2 + wave(0.9));
  for (let u = 1; u >= -0.001; u -= 0.1) ctx.lineTo(x + u * L, top + 0.06 * px + H + wave(u));
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.045 * px * size;
  ctx.lineJoin = 'round';
  ctx.fill();
  ctx.stroke();
  // The drop of ink on it.
  const cx = x + L * 0.38;
  const cy = top + 0.06 * px + H * 0.55 + wave(0.38);
  const r = H * 0.2;
  ctx.fillStyle = '#fff7e3';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 1.7);
  ctx.quadraticCurveTo(cx + r * 1.3, cy - r * 0.2, cx + r, cy + r * 0.3);
  ctx.arc(cx, cy + r * 0.3, r, 0, Math.PI);
  ctx.quadraticCurveTo(cx - r * 1.3, cy - r * 0.2, cx, cy - r * 1.7);
  ctx.fill();
}

/** Yellow comic star with a word in it. */
export function drawBurst(ctx: C2D, x: number, y: number, r: number, word: string, tilt: number, font: string): void {
  if (r <= 1) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  const star = (R: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; const q = R * (i % 2 ? 0.66 : 1 + ((i * 7) % 5) * 0.05); ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q); }
    ctx.closePath();
    ctx.fill();
  };
  star(r * 1.12, INK);
  star(r, '#ffd23f');
  star(r * 0.66, '#fff7e3');
  if (word) {
    ctx.font = `900 ${r * 0.62}px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = r * 0.2;
    ctx.strokeStyle = INK;
    ctx.strokeText(word, 0, 0);
    ctx.fillStyle = '#ff5a36';
    ctx.fillText(word, 0, 0);
  }
  ctx.restore();
}
