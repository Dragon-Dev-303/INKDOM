import type { LevelDef } from '../level/building';
import type { AABB } from '../sim/types';
import type { Bubble } from '../sim/story';
import type { Chapter, Hazard, Npc, Prop, Story, StoryLook } from '../story/types';
import { drawAir, drawScene, type Stage } from './roomArt';

/** Paints story mode: a sky per chapter, the road, bystanders, props and speech bubbles. */
type C2D = CanvasRenderingContext2D;
const EMOJI = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",system-ui,sans-serif';
const rnd = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

const SKY: Record<StoryLook, [top: string, bottom: string]> = {
  street: ['#0f1738', '#4b3b78'], roofs: ['#2b1d55', '#e0708a'], sewer: ['#0d1713', '#1c3327'],
  desert: ['#f08a4b', '#fde0a0'], moon: ['#04051a', '#231a4f'], oven: ['#2a0603', '#c2410c'],
  home: ['#6d5a8c', '#c9a7b8'], office: ['#3d5a73', '#a9c3d1'], paper: ['#d9c9a3', '#f6edd5'], beach: ['#38a8e0', '#fde8b8'], pipes: ['#12202b', '#345064'],
  wool: ['#7a3e7e', '#f3b6c8'], farm: ['#5bb4e8', '#e6f6c8'], motorway: ['#36456b', '#f2a56b'], clouds: ['#4e94e6', '#e4f3ff'], station: ['#03040f', '#1b2a4a'],
  ice: ['#6db7dc', '#e9f8ff'], cyber: ['#0b0322', '#3a0a5e'], tummy: ['#6b1431', '#d65a77'], bath: ['#7fc4d6', '#e2f5f5'], night: ['#0a0d24', '#3a2a5c'],
  castle: ['#1f1530', '#6a3b5c'], salad: ['#4c8f3a', '#d9f0a3'], olympus: ['#e59a3c', '#fff0c2'], library: ['#2b1a12', '#7a5233'],
};

/** `cx`, `cy` = middle of the camera: the background moves more slowly than the road. */
export function drawStorySky(ctx: C2D, w: number, h: number, chapter: Pick<Chapter, 'look' | 'decor'>, cx: number, cy: number, now: number): void {
  const { look, decor } = chapter;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, SKY[look][0]);
  g.addColorStop(1, SKY[look][1]);
  ctx.fillStyle = g;
  ctx.fillRect(-9, -9, w + 18, h + 18);
  const scale = w / 40;
  const slide = (k: number) => cx * k * scale;
  const base = h * 0.8 + (cy - 10) * scale * 0.12;
  const far: Stage = { ctx, w, h, scale, sx: (x) => x * scale, sy: (y) => base - y * scale, cam: { x0: 0, x1: 40, y0: 0, y1: 17 }, now };
  if (look === 'street' || look === 'roofs') {
    disc(ctx, w * 0.78, h * 0.24, h * 0.07, look === 'street' ? '#fef3c7' : '#ffd9a0');
    if (look === 'street') for (let i = 0; i < 50; i++) {
      ctx.globalAlpha = 0.3 + 0.4 * Math.abs(Math.sin(now / 900 + i));
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(rnd(i) * w, rnd(i + 60) * h * 0.55, 2, 2);
    }
    ctx.globalAlpha = 1;
    for (const [k, c, tall] of [[0.12, look === 'street' ? '#2a2756' : '#7b3f73', 0.42], [0.28, look === 'street' ? '#1b1b40' : '#4d2857', 0.28]] as const) {
      const step = w * 0.075;
      const off = slide(k);
      for (let i = Math.floor(off / step) - 1; i * step - off < w; i++) {
        const x = i * step - off;
        const top = base - h * tall * (0.5 + rnd(i * 3 + tall * 100));
        ctx.fillStyle = c;
        ctx.fillRect(x, top, step * 0.92, h - top + 20);
        ctx.fillStyle = 'rgba(253,224,71,0.35)';
        for (let n = 0; n < 8; n++) if (rnd(i * 17 + n) > 0.62) ctx.fillRect(x + step * (0.15 + (n % 2) * 0.4), top + 12 + Math.floor(n / 2) * h * 0.06, step * 0.18, h * 0.022);
      }
    }
  } else if (look === 'sewer') {
    const bh = scale * 0.8;
    const bw = scale * 1.7;
    const [ox, oy] = [slide(0.6) % bw, ((cy * scale * 0.6) % (bh * 2))];
    ctx.strokeStyle = 'rgba(120,160,130,0.13)';
    ctx.lineWidth = 2;
    for (let r = -2; r * bh < h + bh * 2; r++) for (let x = -bw * 2 + (r % 2 ? bw / 2 : 0) - ox; x < w + bw; x += bw) ctx.strokeRect(x, r * bh + oy, bw, bh);
    for (let i = 0; i < 4; i++) {
      const x = ((i * w * 0.31 - slide(0.6)) % (w * 1.24) + w * 1.24) % (w * 1.24) - w * 0.1;
      disc(ctx, x, h * 0.4, h * 0.08, '#0a120e');
      ctx.fillStyle = 'rgba(132,204,22,0.4)';
      ctx.fillRect(x - h * 0.035, h * 0.4, h * 0.07, h * (0.2 + 0.03 * Math.sin(now / 300 + i)));
    }
  } else if (look === 'desert') drawScene(far, { colors: {}, scene: 'desert' });
  else if (look === 'moon') drawScene(far, { colors: {}, scene: 'space' });
  else if (look === 'oven') drawScene(far, { colors: {}, scene: 'volcano' });
  else if (look === 'station') drawScene(far, { colors: {}, scene: 'space' });
  else if (look === 'cyber') drawScene(far, { colors: {}, scene: 'grid' });
  else backdrop(ctx, w, h, look, slide, base, now);
  // Giant things drift by behind everything.
  if (decor?.length) {
    const step = w * 0.34;
    const off = slide(0.2) + now * 0.004;
    ctx.globalAlpha *= 0.32;
    for (let i = Math.floor(off / step) - 1; i * step - off < w + step; i++) {
      const icon = decor[((i % decor.length) + decor.length) % decor.length];
      emoji(ctx, icon, i * step - off + step / 2, h * (0.3 + 0.34 * rnd(i * 13 + 5)) + Math.sin(now / 1400 + i) * h * 0.015, h * (0.13 + 0.12 * rnd(i + 40)));
    }
    ctx.globalAlpha = Math.min(1, ctx.globalAlpha / 0.32);
  }
}

/** Repeats `draw` across the screen for a layer that has moved `off` pixels. */
function row(w: number, step: number, off: number, draw: (x: number, i: number) => void): void {
  for (let i = Math.floor(off / step) - 1; i * step - off < w + step; i++) draw(i * step - off, i);
}

const HILLS: Partial<Record<StoryLook, [far: string, near: string]>> = {
  beach: ['#4fc3d9', '#2f9fc4'], farm: ['#9ccf6a', '#6fb04a'], motorway: ['#6b5a7a', '#463e60'], ice: ['#bfe3f2', '#96cbe3'], night: ['#241d47', '#17132f'],
  castle: ['#3a2647', '#281a35'], salad: ['#7fbf4d', '#5c9c38'], olympus: ['#f6c981', '#e0a24e'], wool: ['#c77fb0', '#a65f98'], tummy: ['#a83352', '#8a2443'],
};

function backdrop(ctx: C2D, w: number, h: number, look: StoryLook, slide: (k: number) => number, base: number, now: number): void {
  const fill = (x: number, y: number, bw: number, bh: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(x, y, bw, bh); };
  const cloud = (x: number, y: number, r: number, c: string) => { disc(ctx, x, y, r, c); disc(ctx, x - r * 1.1, y + r * 0.35, r * 0.65, c); disc(ctx, x + r * 1.1, y + r * 0.3, r * 0.72, c); fill(x - r * 1.6, y + r * 0.35, r * 3.3, r * 0.65, c); };
  if (look === 'beach' || look === 'farm' || look === 'olympus' || look === 'salad') disc(ctx, w * 0.8, h * 0.2, h * 0.09, '#fff3b0');
  if (look === 'night' || look === 'castle') {
    disc(ctx, w * 0.76, h * 0.22, h * 0.1, '#f5e6c8');
    disc(ctx, w * 0.73, h * 0.2, h * 0.02, '#dcc9a4');
    for (let i = 0; i < 50; i++) fill(rnd(i) * w, rnd(i + 60) * h * 0.55, 2, 2, `rgba(254,249,195,${(0.25 + 0.4 * Math.abs(Math.sin(now / 900 + i))).toFixed(2)})`);
  }
  if (look === 'clouds' || look === 'farm' || look === 'beach' || look === 'olympus' || look === 'ice') {
    row(w, w * 0.3, slide(0.08) + now * 0.006, (x, i) => cloud(x, h * (0.14 + 0.3 * rnd(i)), h * (0.04 + 0.03 * rnd(i + 9)), 'rgba(255,255,255,0.6)'));
    if (look === 'clouds') row(w, w * 0.24, slide(0.25), (x, i) => cloud(x, h * (0.6 + 0.3 * rnd(i + 3)), h * (0.07 + 0.05 * rnd(i + 7)), 'rgba(255,255,255,0.75)'));
  }
  if (look === 'home') {
    row(w, w * 0.05, slide(0.35), (x, i) => { if (i % 2) fill(x, 0, w * 0.05, h, 'rgba(255,255,255,0.07)'); });
    row(w, w * 0.42, slide(0.35), (x, i) => {
      const [y, bw, bh] = [h * (0.2 + 0.1 * rnd(i)), w * 0.13, h * 0.24];
      fill(x - 8, y - 8, bw + 16, bh + 16, '#7a5236');
      fill(x, y, bw, bh, i % 2 ? '#a7d8f0' : '#3f3560');
      if (i % 2) { fill(x + bw / 2 - 3, y, 6, bh, '#7a5236'); fill(x, y + bh / 2 - 3, bw, 6, '#7a5236'); } else emoji(ctx, ['🐈', '🌻', '👴', '🍌'][Math.abs(i / 2) % 4], x + bw / 2, y + bh * 0.8, bh * 0.6);
    });
  } else if (look === 'office') {
    row(w, w * 0.16, slide(0.35), (x, i) => { fill(x, h * 0.14, w * 0.145, h * 0.42, '#cfe6f2'); fill(x, h * 0.14, w * 0.145, h * (0.05 + 0.2 * rnd(i)), '#e9eef2'); fill(x, h * 0.35, w * 0.145, 5, '#6f8a9c'); });
    row(w, w * 0.3, slide(0.35), (x) => fill(x, h * 0.05, w * 0.14, h * 0.025, 'rgba(255,255,240,0.85)'));
  } else if (look === 'paper') {
    for (let y = h * 0.05; y < h; y += h * 0.055) fill(0, y, w, 2, 'rgba(96,140,200,0.3)');
    row(w, w * 0.55, slide(0.3), (x) => fill(x, 0, 3, h, 'rgba(220,80,80,0.4)'));
  } else if (look === 'library') {
    row(w, w * 0.2, slide(0.35), (x, i) => {
      fill(x, h * 0.04, w * 0.185, h, '#3d2517');
      for (let k = 0; k < 7; k++) {
        const y = h * (0.06 + k * 0.14);
        fill(x + 8, y, w * 0.185 - 16, h * 0.125, '#22130b');
        for (let n = 0; n < 11; n++) { const bh = h * (0.07 + 0.045 * rnd(i * 31 + k * 7 + n)); fill(x + 10 + n * (w * 0.185 - 20) / 11, y + h * 0.125 - bh, (w * 0.185 - 20) / 12, bh, ['#8f3b3b', '#3b6a8f', '#5b8f3b', '#a8843a', '#6b4a8f'][Math.floor(rnd(i * 5 + k * 3 + n) * 5)]); }
      }
    });
  } else if (look === 'pipes') {
    row(w, w * 0.13, slide(0.3), (x, i) => { const c = ['#2a4354', '#3c5a6e', '#6b4a35'][Math.abs(i) % 3]; fill(x, 0, w * 0.05, h, c); fill(x + w * 0.008, 0, w * 0.008, h, 'rgba(255,255,255,0.12)'); fill(x - w * 0.008, h * (0.15 + 0.6 * rnd(i)), w * 0.066, h * 0.045, c); });
    row(w, w * 0.5, slide(0.3), (x, i) => { fill(x, h * (0.25 + 0.4 * rnd(i + 2)), w * 0.52, h * 0.06, '#33505f'); });
  } else if (look === 'bath') {
    const t = h * 0.09;
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 3;
    row(w, t, slide(0.35), (x) => { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); });
    for (let y = 0; y < h; y += t) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    for (let i = 0; i < 16; i++) { const k = (now / 9000 + rnd(i)) % 1; ctx.beginPath(); ctx.arc(rnd(i + 20) * w + Math.sin(now / 700 + i) * 12, h * (1.05 - k * 1.15), 6 + rnd(i + 3) * 18, 0, 7); ctx.stroke(); }
  }
  const hills = HILLS[look];
  if (hills) for (const [n, c] of hills.entries()) {
    const step = w * (n ? 0.26 : 0.36);
    row(w, step, slide(n ? 0.28 : 0.13), (x, i) => {
      const top = base - h * (n ? 0.1 : 0.2) * (0.6 + 0.8 * rnd(i * 3 + n));
      if (look === 'ice' || look === 'castle') { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x - step * 0.3, h + 20); ctx.lineTo(x + step / 2, top - h * 0.12); ctx.lineTo(x + step * 1.3, h + 20); ctx.fill(); return; }
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.ellipse(x + step / 2, h + 20, step * 0.85, h + 20 - top, 0, Math.PI, 0); ctx.fill();
      if (look === 'wool') { ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 3; for (let k = 1; k < 5; k++) { ctx.beginPath(); ctx.ellipse(x + step / 2, h + 20, step * 0.85 * (1 - k * 0.18), (h + 20 - top) * (1 - k * 0.06), 0, Math.PI, 0); ctx.stroke(); } }
      if (look === 'tummy') disc(ctx, x + step / 2, top + h * 0.05 + Math.sin(now / 500 + i) * h * 0.012, h * 0.03, 'rgba(255,190,200,0.35)');
      if (look === 'night' && n) { fill(x + step * 0.4, top - h * 0.05, w * 0.022, h * 0.08, '#0e0b20'); fill(x + step * 0.7, top + h * 0.01, w * 0.018, h * 0.07, '#0e0b20'); }
    });
  }
  if (look === 'olympus' || look === 'castle') row(w, w * 0.27, slide(0.4), (x, i) => {
    const c = look === 'olympus' ? '#fff7e0' : '#1b1226';
    const top = h * (0.22 + 0.15 * rnd(i));
    fill(x, top, w * 0.035, h, c);
    fill(x - w * 0.012, top - h * 0.03, w * 0.059, h * 0.035, c);
    if (look === 'olympus') for (let k = 1; k < 4; k++) fill(x + k * w * 0.0087, top, 2, h, 'rgba(180,140,70,0.35)');
    else fill(x + w * 0.012, top + h * 0.06, w * 0.011, h * 0.05, 'rgba(251,191,36,0.6)');
  });
}

/** Dust, stars or sparks in front of everybody. */
export function drawStoryAir(stage: Stage, look: StoryLook): void {
  const air = look === 'desert' ? 'dust' : look === 'moon' || look === 'station' ? 'stars' : look === 'oven' ? 'embers' : look === 'ice' ? 'snow' : look === 'cyber' ? 'rain' : look === 'library' || look === 'castle' ? 'dust' : look === 'wool' ? 'petals' : null;
  if (air) drawAir(stage, { colors: {}, air });
}

function disc(ctx: C2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  ctx.fill();
}

const SOIL: Record<StoryLook, { body: string; top: string; mark: string }> = {
  street: { body: '#343b52', top: '#8b95ad', mark: '#2a3044' }, roofs: { body: '#8a4a45', top: '#e8b08a', mark: '#74393a' },
  sewer: { body: '#33443b', top: '#7f9b86', mark: '#283730' }, desert: { body: '#c9853f', top: '#fbd38d', mark: '#ae6e30' },
  moon: { body: '#eab308', top: '#fef08a', mark: '#ca8a04' }, oven: { body: '#5b1d14', top: '#fb923c', mark: '#43120c' },
  home: { body: '#8a5a3a', top: '#d9a066', mark: '#6e452b' }, office: { body: '#4c5b6b', top: '#9fb4c4', mark: '#3c4957' }, paper: { body: '#f1e3bd', top: '#c2410c', mark: '#cdb98a' },
  beach: { body: '#e8c37a', top: '#fff0c0', mark: '#cfa65c' }, pipes: { body: '#4a6272', top: '#a8c0cc', mark: '#37495a' }, wool: { body: '#b8508a', top: '#ffd0e0', mark: '#963c70' },
  farm: { body: '#7a4f2e', top: '#6cc04a', mark: '#613c21' }, motorway: { body: '#3b3f4a', top: '#f3d34a', mark: '#2c303a' }, clouds: { body: '#dcecfb', top: '#ffffff', mark: '#b6d2ee' },
  station: { body: '#46526b', top: '#7dd3fc', mark: '#333d52' }, ice: { body: '#9fd6ee', top: '#ffffff', mark: '#7dbfdd' }, cyber: { body: '#24124a', top: '#22d3ee', mark: '#4a1f8a' },
  tummy: { body: '#b03a5b', top: '#ffa3b5', mark: '#8f2947' }, bath: { body: '#f5f7f8', top: '#8ad0e0', mark: '#c9dbe0' }, night: { body: '#3a3350', top: '#7fa36a', mark: '#2b253d' },
  castle: { body: '#544a66', top: '#a596bd', mark: '#403850' }, salad: { body: '#5a8f3c', top: '#c8f08a', mark: '#467430' }, olympus: { body: '#efe2c4', top: '#f5b83d', mark: '#d3c094' }, library: { body: '#6b4226', top: '#d6a067', mark: '#523019' },
};
const lookAt = (story: Story, x: number): StoryLook => {
  let look = story.chapters[0].look;
  for (const c of story.chapters) if (x >= c.x0) look = c.look;
  return look;
};

/** Everything one can stand on, and what one should not fall into. Only what is on the screen is drawn. */
export function drawRoad(s: Stage, level: LevelDef, story: Story): void {
  const { ctx, w, h } = s;
  const seen = (b: { x0: number; x1: number; y0: number; y1: number }) => s.sx(b.x1) > -20 && s.sx(b.x0) < w + 20 && s.sy(b.y0) > -20 && s.sy(b.y1) < h + 20;
  const rect = (x0: number, y0: number, x1: number, y1: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(s.sx(x0), s.sy(y1), (x1 - x0) * s.scale + 0.6, (y1 - y0) * s.scale + 0.6); };
  for (const b of level.solids.slice(3)) {
    if (!seen(b)) continue;
    const look = lookAt(story, (b.x0 + b.x1) / 2);
    const c = SOIL[look];
    rect(b.x0, b.y0, b.x1, b.y1, c.body);
    texture(s, b, look, c.mark);
    rect(b.x0, b.y1 - 0.14, b.x1, b.y1, c.top);
  }
  rect(level.camera.x0 - 9, -4, level.camera.x1 + 9, 0, '#05070c');
  for (const hz of story.hazards) if (seen(hz)) pool(s, hz);
  for (const l of level.ladders) {
    if (!seen({ x0: l.x - 1, x1: l.x + 1, y0: l.y0, y1: l.y1 + 1 })) continue;
    rect(l.x - 0.46, l.y0, l.x - 0.34, l.y1 + 0.5, '#c08a4a');
    rect(l.x + 0.34, l.y0, l.x + 0.46, l.y1 + 0.5, '#c08a4a');
    for (let y = l.y0 + 0.3; y < l.y1 + 0.4; y += 0.42) rect(l.x - 0.4, y, l.x + 0.4, y + 0.09, '#e3b77b');
  }
  for (const b of level.platforms ?? []) {
    if (!seen(b)) continue;
    const c = SOIL[lookAt(story, (b.x0 + b.x1) / 2)];
    rect(b.x0 + 0.15, b.y0 - 0.14, b.x1 - 0.15, b.y0, c.mark);
    rect(b.x0, b.y0, b.x1, b.y1, c.body);
    rect(b.x0, b.y1 - 0.1, b.x1, b.y1, c.top);
  }
}

function texture(s: Stage, b: AABB, look: StoryLook, color: string): void {
  const { ctx } = s;
  const x0 = Math.max(b.x0, -s.sx(0) / s.scale - 1);
  const x1 = Math.min(b.x1, (s.w - s.sx(0)) / s.scale + 1);
  const y0 = Math.max(b.y0, (s.sy(0) - s.h) / s.scale - 1);
  ctx.fillStyle = color;
  if (look === 'moon' || look === 'clouds' || look === 'tummy' || look === 'salad' || look === 'wool') {
    // Cheese has holes.
    for (let i = Math.floor(x0 / 1.3); i * 1.3 < x1; i++) for (let k = 0; b.y1 - 0.7 - k * 1.2 > y0; k++) {
      const [x, y, r] = [i * 1.3 + rnd(i + k * 9) * 0.8, b.y1 - 0.7 - k * 1.2, 0.14 + rnd(i * 3 + k) * 0.22];
      if (x - r > b.x0 && x + r < b.x1 && y - r > b.y0) disc(ctx, s.sx(x), s.sy(y), r * s.scale, color);
    }
    return;
  }
  if (look === 'desert' || look === 'beach' || look === 'farm' || look === 'night' || look === 'ice') {
    for (let i = Math.floor(x0 / 0.9); i * 0.9 < x1; i++) for (let k = 0; b.y1 - 0.6 - k * 0.8 > y0; k++) if (rnd(i * 5 + k) > 0.5 && i * 0.9 > b.x0) ctx.fillRect(s.sx(i * 0.9), s.sy(b.y1 - 0.6 - k * 0.8), 0.34 * s.scale, 0.07 * s.scale);
    return;
  }
  if (look === 'paper') {
    for (let k = 1; b.y1 - k * 0.45 > y0; k++) ctx.fillRect(s.sx(Math.max(b.x0, x0)), s.sy(b.y1 - k * 0.45), (Math.min(b.x1, x1) - Math.max(b.x0, x0)) * s.scale, 0.04 * s.scale);
    return;
  }
  // Bricks.
  for (let k = 1; b.y1 - k * 0.7 > y0; k++) {
    const y = b.y1 - k * 0.7;
    ctx.fillRect(s.sx(Math.max(b.x0, x0)), s.sy(y), (Math.min(b.x1, x1) - Math.max(b.x0, x0)) * s.scale, 0.06 * s.scale);
    for (let i = Math.floor(x0 / 1.4); i * 1.4 < x1; i++) { const x = i * 1.4 + (k % 2 ? 0.7 : 0); if (x > b.x0 && x < b.x1) ctx.fillRect(s.sx(x), s.sy(y + 0.7), 0.06 * s.scale, 0.7 * s.scale); }
  }
  if (look === 'roofs') for (let i = Math.ceil((b.x0 + 1) / 3.2); i * 3.2 < b.x1 - 1.4; i++) for (let k = 0; k < 3; k++) {
    ctx.fillStyle = rnd(i * 7 + k) > 0.45 ? '#fde68a' : '#3b2530';
    ctx.fillRect(s.sx(i * 3.2), s.sy(b.y1 - 1.1 - k * 2.4), 1.1 * s.scale, 1.3 * s.scale);
  }
}

const LIQUID: Record<Hazard['kind'], [string, string]> = { trash: ['#3f3f46', '🗑️'], slime: ['#84cc16', '🫧'], sand: ['#92601f', '💀'], cheese: ['#f59e0b', '🫕'],
  water: ['#38bdf8', '🦆'], lava: ['#ea580c', '🔥'], cars: ['#22252e', '🚗'], acid: ['#a3e635', '🦴'], paper: ['#dc2626', '✂️'], wool: ['#db2777', '🧶'], void: ['#1e293b', '💨'], salad: ['#facc15', '🧅'], sparks: ['#7c3aed', '⚡'] };
function pool(s: Stage, hz: Hazard): void {
  const { ctx } = s;
  const [color, icon] = LIQUID[hz.kind];
  const t = s.now / 1000;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(s.sx(hz.x0), s.sy(-1));
  for (let x = hz.x0; x <= hz.x1 + 0.01; x += 0.2) ctx.lineTo(s.sx(x), s.sy(hz.y1 + (hz.kind === 'trash' ? rnd(Math.round(x * 5)) * 0.4 : Math.sin(x * 3 + t * 2.4) * 0.09)));
  ctx.lineTo(s.sx(hz.x1), s.sy(-1));
  ctx.closePath();
  ctx.fill();
  // Traffic never stops.
  if (hz.kind === 'cars') { const len = hz.x1 - hz.x0; for (let i = 0; i * 2.6 < len; i++) emoji(ctx, ['🚗', '🚕', '🚌', '🚓'][i % 4], s.sx(hz.x1 - ((i * 2.6 + t * 5) % len)), s.sy(hz.y1 - 0.5), 1.1 * s.scale); return; }
  for (let x = hz.x0 + 1.1, i = 0; x < hz.x1; x += 2.6, i++) emoji(ctx, icon, s.sx(x), s.sy(hz.y1 - 0.25 + Math.sin(t * 1.6 + i) * 0.12), 0.7 * s.scale);
}

/** An emoji standing on (x, y), in pixels. */
function emoji(ctx: C2D, icon: string, x: number, y: number, size: number): void {
  ctx.font = `${Math.max(1, size)}px ${EMOJI}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(icon, x, y - size * 0.1);
}

export function drawProps(s: Stage, props: readonly Prop[]): void {
  for (const p of props) { const x = s.sx(p.x); if (x > -200 && x < s.w + 200) emoji(s.ctx, p.icon, x, s.sy(p.y), p.size * s.scale * 0.85); }
}

/** Bystanders: a stick body with an emoji for a head, breathing. */
export function drawNpcs(s: Stage, npcs: readonly Npc[]): void {
  const { ctx } = s;
  npcs.forEach((n, i) => {
    const x = s.sx(n.x);
    if (x < -80 || x > s.w + 80) return;
    const y = (v: number) => s.sy(n.y + v);
    const bob = Math.sin(s.now / 420 + i) * 0.03;
    const u = s.scale;
    ctx.strokeStyle = n.shirt;
    ctx.lineWidth = 0.13 * u;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 0.24 * u, y(0.05)); ctx.lineTo(x, y(0.72)); ctx.lineTo(x + 0.24 * u, y(0.05));
    ctx.moveTo(x, y(0.72)); ctx.lineTo(x, y(1.3 + bob));
    const wave = Math.sin(s.now / 160 + i) * 0.12;
    ctx.moveTo(x - 0.4 * u, y(0.85)); ctx.lineTo(x, y(1.22 + bob)); ctx.lineTo(x + 0.42 * u, y(1.55 + wave));
    ctx.stroke();
    emoji(ctx, n.face, x, y(1.28 + bob), 0.78 * u);
  });
}

/** Closed road: a wall of light at both ends of the fight. */
export function drawFence(s: Stage, x: number, y: number): void {
  const { ctx } = s;
  const px = s.sx(x);
  const g = ctx.createLinearGradient(px - 0.5 * s.scale, 0, px + 0.5 * s.scale, 0);
  g.addColorStop(0, 'rgba(248,113,113,0)');
  g.addColorStop(0.5, `rgba(248,113,113,${(0.4 + 0.18 * Math.sin(s.now / 180)).toFixed(3)})`);
  g.addColorStop(1, 'rgba(248,113,113,0)');
  ctx.fillStyle = g;
  ctx.fillRect(px - 0.5 * s.scale, s.sy(y + 9), s.scale, 9 * s.scale);
  emoji(ctx, '⛔', px, s.sy(y + 2.2), 0.7 * s.scale);
}

/** Words in at most `max` pixels per line. */
function wrap(ctx: C2D, text: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > max) { lines.push(line); line = word; } else line = next;
  }
  return [...lines, line];
}

export interface BubbleBox { l: number; r: number; t: number; d: number }

/** A speech bubble whose tail points at (x, y) in pixels; it stays on the screen. */
export function drawBubble(ctx: C2D, w: number, b: Bubble, tick: number, x: number, y: number, fs: number, top: number, placed: BubbleBox[]): void {
  const age = tick - b.from;
  const k = Math.min(1, age / 9);
  const pop = k < 1 ? 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2 : 1;
  const alpha = Math.min(1, (b.until - tick) / 14);
  if (alpha <= 0 || pop <= 0) return;
  const icon = fs * 2;
  ctx.save();
  ctx.font = `700 ${fs}px system-ui, sans-serif`;
  const lines = wrap(ctx, b.text, fs * 15);
  const tw = Math.max(...lines.map((l) => ctx.measureText(l).width || 0));
  const bw = tw + icon + fs * 1.7;
  const bh = Math.max(icon + fs * 0.6, lines.length * fs * 1.25 + fs * 0.9);
  const cx = Math.max(bw / 2 + 8, Math.min(w - bw / 2 - 8, x));
  let by = Math.max(top, y - bh - fs * 0.9);
  // Above the ones already there.
  for (let n = 0; n < 4; n++) {
    const hit = placed.find((o) => cx - bw / 2 < o.r && cx + bw / 2 > o.l && by < o.d && by + bh > o.t);
    if (!hit) break;
    by = hit.t - bh - 6;
  }
  placed.push({ l: cx - bw / 2, r: cx + bw / 2, t: by, d: by + bh });
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.scale(pop, pop);
  ctx.translate(-x, -y);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0b0e15';
  ctx.lineWidth = 2.5;
  const tail = Math.max(cx - bw / 2 + fs, Math.min(cx + bw / 2 - fs, x));
  const [l, r, t, d, q] = [cx - bw / 2, cx + bw / 2, by, by + bh, fs * 0.8];
  ctx.beginPath();
  ctx.moveTo(l + q, t);
  ctx.arcTo(r, t, r, d, q); ctx.arcTo(r, d, l, d, q);
  if (y > d + 2) { ctx.lineTo(tail + fs * 0.5, d); ctx.lineTo(tail + Math.max(-fs, Math.min(fs, x - tail)), Math.min(y, d + fs * 0.9)); ctx.lineTo(tail - fs * 0.5, d); }
  ctx.arcTo(l, d, l, t, q); ctx.arcTo(l, t, r, t, q);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.font = `${icon}px ${EMOJI}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#111827';
  // Lively faces.
  ctx.fillText(b.face, l + icon * 0.5 + fs * 0.45, (t + d) / 2 + Math.sin(age / 7) * fs * 0.12);
  ctx.font = `700 ${fs}px system-ui, sans-serif`;
  ctx.textAlign = 'left';
  lines.forEach((line, i) => ctx.fillText(line, l + icon + fs * 0.9, (t + d) / 2 + (i - (lines.length - 1) / 2) * fs * 1.25));
  ctx.restore();
}
