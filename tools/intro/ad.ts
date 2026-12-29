/** Vertical advert for TikTok, nineteen seconds. Words, faces and the name stay clear of the app's own buttons (top 240, bottom 660, sides 120). */
import type { SfxName } from '@/game/audio/sfx';
import { getMove, moveTotal } from '@/game/combat/moves';
import type { BotTypeId } from '@/game/config/botTypes';
import { drawMenuFighter } from '@/game/render/menuFigure';
import type { MatchConfig } from '@/game/sim/types';
import { drawBurst, drawFlag, drawRoof } from '@/components/fx/stageArt';
import { city, clouds, glow, INK, random, sky, type C2D } from './art';
import { back, ease, flash, Footage, FPS, rays, setClock, slam, type Sound } from './film';
import { bomb } from './icon';
import type { Band } from './score';

export const AD_W = 1080;
export const AD_H = 1920;
export const AD_LENGTH = 19;
const W = AD_W;
const H = AD_H;
/** 120 beats a minute: every cut falls on a beat. */
const CUT = [0, 3, 4, 6, 8, 9, 10, 11, 12];
const RIVALS: BotTypeId[] = ['ninja', 'heavy', 'riot', 'berserker', 'commando', 'basic', 'grenadier', 'scout', 'special', 'guardian', 'engineer', 'medic'];

export class Ad {
  readonly canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  readonly sounds: Sound[] = [];
  private ctx = this.canvas.getContext('2d', { alpha: false }) as C2D;
  private shots: Record<number, Footage>;
  private now = 0;
  private confetti = (() => { const r = random(3); return Array.from({ length: 130 }, (_, i) => ({ x: r() * W, y: -r() * H, v: 330 + r() * 330, a: r() * 6, s: 8 + r() * 11, c: ['#ff5a36', '#3b9bff', '#ffd23f', '#59d98c', '#fff7e3'][i % 5] })); })();

  /** `link` is the address that people type to play, `chat` the Discord invite. */
  constructor(private brand: readonly string[], private link: string, private chat: string) {
    const log = (name: SfxName, param?: number) => { this.sounds.push({ t: this.now, name, param }); };
    const as = (character: string, weapon: string, style?: string) => ({ character, weapon, style, tools: [] }) as Partial<MatchConfig['players'][number]>;
    const out = { w: W, h: H };
    this.shots = {
      2: new Footage('siege', {}, 120, { follow: [0], cast: [as('commander', 'SMG'), as('tank', 'SHOTGUN')], seeds: 5, from: 1500, out, log }),
      3: new Footage('duel', { room: 'dojo', scoreLimit: 10 }, 120, { follow: [0, 1], cast: [as('warrior', 'KATANA', 'karate'), as('assassin', 'SHORT_SWORD', 'boxing')], seeds: 14, apart: 3.5, out, log }),
      4: new Footage('duel', { room: 'neon', scoreLimit: 10 }, 60, { follow: [0, 1], cast: [as('mage', 'FISTS'), as('engineer', 'FISTS')], seeds: 14, apart: 3.5, out, log }),
      5: new Footage('tdm', { room: 'inferno' }, 60, { follow: [0], seeds: 6, out, log }),
      6: new Footage('duel', { room: 'moon', scoreLimit: 10 }, 60, { follow: [0, 1], cast: [as('pilot', 'FISTS'), as('sniper', 'KATANA')], seeds: 14, apart: 3.5, out, log }),
      7: new Footage('duel', { room: 'titans', scoreLimit: 10 }, 60, { follow: [0, 1], cast: [as('tank', 'FISTS'), as('warrior', 'FISTS')], seeds: 14, apart: 3.5, out, log }),
    };
    const add = (t: number, name: SfxName, param?: number, gain?: number) => this.sounds.push({ t, name, param, gain });
    add(0.1, 'doorBreak'); add(1.5, 'explosion', undefined, 0.8);
    for (let t = 1.5; t < 3; t += 0.09) add(t, 'swingHeavy', undefined, 0.3 + (t - 1.5) * 0.25);
    add(3.12, 'swingHeavy', undefined, 1.3); add(3.22, 'explosion'); add(3.22, 'hitHeavy');
    for (const t of CUT.slice(2)) add(t - 0.08, 'swingHeavy', undefined, 1.3);
    add(12.05, 'explosion', undefined, 1.1); add(12.7, 'captured', undefined, 1.2);
  }

  draw(i: number) {
    const t = i / FPS; this.now = t; setClock(t * 1000);
    const ctx = this.ctx; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
    let n = 0; while (n + 1 < CUT.length && t >= CUT[n + 1] - 1e-6) n++;
    const u = t - CUT[n];
    if (n === 0) this.roof(u); else if (n === 1) this.punch(u); else if (n < 8) this.shots[n].frame(ctx, [0, 0, 1.4, 1.75, 1.75, 1.4, 1.7, 1.25][n] + u * 0.08, 0.5); else this.end(u);
    if (n >= 2 && n < 8) {
      const v = ctx.createLinearGradient(0, 0, 0, H * 0.36); v.addColorStop(0, 'rgba(8,7,26,.85)'); v.addColorStop(1, 'rgba(8,7,26,0)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H * 0.36);
      const say: Record<number, [string, string, string]> = { 2: ['STORM', 'BUILDINGS', '#ffd23f'], 3: ['MASTER', 'EVERY MOVE', '#ff7a50'], 4: ['CAST', 'SPELLS', '#c79bff'], 5: ['BRING', 'THE HEAT', '#ff8a4c'], 6: ['FIGHT ON', 'THE MOON', '#7cc0ff'], 7: ['GO', 'GIANT', '#7ff0a8'] };
      const [a, b, c] = say[n];
      slam(ctx, [[a, '#fff']], W / 2, 330, 128, u - 0.02); slam(ctx, [[b, c]], W / 2, 478, b.length > 9 ? 142 : 158, u - 0.14);
      this.address(this.link, W / 2, 622, 500, n === 2 ? back((u - 0.4) / 0.25) : 1);
    }
    for (const c of CUT.slice(1)) { const d = t - c; if (d >= 0) flash(ctx, 0.9 - d * 8); }
    flash(ctx, (t - AD_LENGTH + 0.2) / 0.2, INK);
  }

  /** One fighter, one flag, and then everybody else. */
  private roof(u: number) {
    const ctx = this.ctx; const k = Math.round(u * 60); const rush = u - 1.5;
    ctx.save(); const z = 1.02 + 0.05 * u; const q = rush > 0 ? 9 * Math.min(1, rush) : 0;
    ctx.translate(W / 2 + (Math.random() - 0.5) * q, H * 0.56 + (Math.random() - 0.5) * q); ctx.scale(z, z); ctx.translate(-W / 2, -H * 0.56);
    sky(ctx, W, H, 560, 850, 300);
    city(ctx, W, H * 0.66, 220, 560, 90, '#4a2168', 'rgba(255,190,110,.7)', 77, -u * 14);
    clouds(ctx, W, H * 0.64, 60, 'rgba(255,140,110,.25)', 15, -u * 20);
    city(ctx, W, H * 0.7, 130, 400, 140, '#1d1240', '#ffd06a', 4242, -u * 28);
    const ground = 1270; const px = 205;
    drawRoof(ctx, W, H * 1.05, ground, px); drawFlag(ctx, W * 0.52, ground, px, k, '#ff5a36', 1.02);
    glow(ctx, W * 0.42, ground - px, 380, 'rgba(255,190,110,.35)');
    const run = (i: number, side: -1 | 1) => {
      const row = Math.floor(i / 2); const stop = W / 2 + side * (265 + row * 82); const x = side < 0 ? Math.min(stop, -120 - row * 150 + rush * 900) : Math.max(stop, W + 120 + row * 150 - rush * 900);
      drawMenuFighter(ctx, { bot: RIVALS[i % RIVALS.length], team: 'DEFENDER', x, y: ground + (i % 3) * 16, px: px * (0.9 + (i % 3) * 0.05), facing: side < 0 ? 1 : -1, tick: k + i * 9, act: Math.abs(x - stop) > 2 ? 'run' : 'idle', mood: 'angry' });
    };
    if (rush > -0.1) for (let i = 11; i >= 0; i--) run(i, i % 2 ? 1 : -1);
    drawMenuFighter(ctx, { id: 'commander', team: 'ATTACKER', x: W * 0.43, y: ground, px: px * 1.12, facing: u > 1.7 && u < 2.25 ? -1 : 1, tick: k, act: 'idle', mood: 'angry' });
    ctx.restore();
    slam(ctx, [['POV: ', '#ffd23f'], ['YOU OWN', '#fff']], W / 2, 350, 118, u + 0.12);
    if (rush < 0) slam(ctx, [['THE ROOF', '#ff7a50']], W / 2, 500, 165, u - 0.1);
    else { slam(ctx, [['EVERYONE', '#62b2ff']], W / 2, 500, 165, rush); slam(ctx, [['WANTS IT', '#fff']], W / 2, 655, 130, rush - 0.25); }
  }

  /** The answer. */
  private punch(u: number) {
    const ctx = this.ctx; const hit = 0.22; const m = getMove('rear_uppercut')!; const s = u < hit ? 0 : u - hit;
    ctx.save(); if (s > 0 && s < 0.25) ctx.translate((Math.random() - 0.5) * 44 * (1 - s * 4), (Math.random() - 0.5) * 44 * (1 - s * 4));
    const g = ctx.createRadialGradient(W * 0.5, H * 0.45, 60, W * 0.5, H * 0.45, H * 0.6); g.addColorStop(0, '#ff9a4a'); g.addColorStop(1, '#a51f1c'); ctx.fillStyle = g; ctx.fillRect(-90, -90, W + 180, H + 180);
    rays(ctx, W * 0.5, H * 0.42, u * 0.5, 'rgba(255,214,110,.28)');
    const ground = 1690; const px = 470; const at = u < hit ? (u / hit) * m.frames.startup : m.frames.startup + Math.min(m.frames.active + 1, s * 12); const fly = ease(s / 0.9);
    ctx.save(); const rx = W * 0.72 + fly * 90; const ry = ground - fly * 420; ctx.translate(rx, ry - px * 0.9); ctx.rotate(fly * 1.7); ctx.translate(-rx, -(ry - px * 0.9));
    drawMenuFighter(ctx, { bot: 'heavy', team: 'DEFENDER', x: rx, y: ry, px, facing: -1, tick: Math.round(u * 60), act: s > 0 ? 'fly' : 'idle', mood: s > 0 ? 'dizzy' : 'angry' }); ctx.restore();
    drawMenuFighter(ctx, { id: 'commander', team: 'ATTACKER', x: W * 0.33, y: ground, px: px * 1.05, tick: Math.round(u * 60), move: m, moveTick: Math.min(moveTotal(m), at), mood: 'angry' });
    if (s > 0) drawBurst(ctx, W * 0.69, 385, 225 * back(s / 0.14), 'NOPE!', -0.14, 'Display');
    ctx.restore(); if (s > 0) flash(ctx, 0.9 - s * 12);
  }

  /** An address in a bar, white like the one of a browser. */
  private address(text: string, x: number, y: number, wide: number, scale: number, bar = '#fff', ink = '#2a1a68') {
    if (scale <= 0) return;
    const ctx = this.ctx; ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '400 100px Display'; const px = Math.min(96, ((wide * 0.88) / ctx.measureText(text).width) * 100); const h = px * 1.55; const o = px * 0.13;
    for (const [dy, c, e] of [[o * 1.3, INK, o], [0, INK, o], [0, bar, 0]] as const) { ctx.fillStyle = c; ctx.beginPath(); ctx.roundRect(-wide / 2 - e, -h / 2 - e + dy, wide + e * 2, h + e * 2, h * 0.36); ctx.fill(); }
    ctx.fillStyle = ink; ctx.font = `400 ${px}px Display`; ctx.fillText(text, 0, px * 0.05); ctx.restore();
  }

  private end(u: number) {
    const ctx = this.ctx; const k = Math.round(u * 60);
    const g = ctx.createRadialGradient(W / 2, 640, 60, W / 2, 640, H * 0.7); g.addColorStop(0, '#6a45dd'); g.addColorStop(0.6, '#2a1a68'); g.addColorStop(1, '#120f33'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    rays(ctx, W / 2, 640, u * 0.22, 'rgba(255,214,110,.14)', 20);
    const ground = 1800; const px = 132;
    drawRoof(ctx, W, H, ground, px);
    (['mage', 'warrior', 'commander', 'tank', 'assassin'] as const).forEach((id, i) => { const v = u - 0.2 - i * 0.05; if (v > 0) drawMenuFighter(ctx, { id, team: i % 2 ? 'DEFENDER' : 'ATTACKER', x: W * (0.16 + i * 0.17), y: ground + (1 - back(v / 0.3)) * 420 - Math.abs(Math.sin(u * 6.28 + i)) * 24, px: px * (i === 2 ? 1.14 : 1), tick: k + i * 13, act: 'cheer' }); });
    const r = random(8); for (let i = 0; i < 60; i++) { const a = r() * 6.28; const d = (160 + r() * 800) * ease(u / 0.45); const q = (9 + r() * 30) * Math.max(0, 1 - u * 0.5); if (q < 1) continue; ctx.fillStyle = i % 3 ? (Math.cos(a) < 0 ? '#ff5a36' : '#3b9bff') : '#ffd23f'; ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(W / 2 + Math.cos(a) * d, 560 + Math.sin(a) * d, q, 0, 7); ctx.fill(); ctx.stroke(); }
    const s = u < 0.12 ? 3 - 2.1 * (u / 0.12) : u < 0.24 ? 0.9 + 0.12 * ((u - 0.12) / 0.12) : 1.02 - 0.02 * Math.min(1, (u - 0.24) / 0.1);
    ctx.save(); ctx.translate(W / 2, 450); ctx.rotate(-0.06); ctx.transform(1, 0, -0.1, 1, 0, 0); ctx.scale(s * 0.8, s * 0.8); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const size = (word: string, wide: number) => { ctx.font = '400 100px Display'; return Math.min(300, (wide / ctx.measureText(word).width) * 100); };
    const lines = this.brand.map((word, i) => ({ word, px: size(word, 740), y: i ? 135 : -125, color: i ? '#3b9bff' : '#ff5a36' }));
    for (const [w, c, dy] of [[0.3, INK, 26], [0.3, INK, 0], [0.15, '#fff', 0]] as const) for (const l of lines) { ctx.font = `400 ${l.px}px Display`; ctx.strokeStyle = c; ctx.lineWidth = l.px * w; ctx.strokeText(l.word, 0, l.y + dy); }
    for (const l of lines) { ctx.font = `400 ${l.px}px Display`; ctx.fillStyle = l.color; ctx.fillText(l.word, 0, l.y); }
    ctx.restore();
    const b = back((u - 0.4) / 0.3); if (u > 0.4) { ctx.save(); ctx.translate(818, 269); ctx.rotate(0.16 + Math.sin(u * 9) * 0.05); ctx.scale(b * 0.64, b * 0.64); bomb(ctx, u * 5); ctx.restore(); }
    // The button that everybody understands, and what it costs.
    if (u > 0.6) {
      const p = back((u - 0.6) / 0.25) * (1 + Math.max(0, Math.sin(u * 6.283 * 2)) * 0.035);
      ctx.save(); ctx.translate(W / 2, 786); ctx.scale(p * 0.78, p * 0.78); ctx.lineJoin = 'round';
      for (const [dy, c, o] of [[18, INK, 14], [0, INK, 14], [0, '#ffd23f', 0]] as const) { ctx.fillStyle = c; ctx.beginPath(); ctx.roundRect(-330 - o, -82 - o + dy, 660 + o * 2, 164 + o * 2, 54); ctx.fill(); }
      ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.roundRect(-300, -66, 600, 34, 17); ctx.fill();
      ctx.fillStyle = '#23180a'; ctx.font = '400 104px Display'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('PLAY FREE', 0, 8); ctx.restore();
    }
    slam(ctx, [['In your browser. ', '#fff'], ['No download.', '#ffd23f']], W / 2, 1056, 50, u - 1.2, -0.02);
    slam(ctx, [['JOIN OUR ', '#fff'], ['DISCORD', '#9aa5ff']], W / 2, 1150, 62, u - 2, -0.02);
    for (const c of this.confetti) { const y = c.y + c.v * u * 1.6; if (y < -20 || y > H) continue; ctx.save(); ctx.translate(c.x + Math.sin(u * 3 + c.a) * 26, y); ctx.rotate(c.a + u * 4); ctx.scale(1, Math.cos(u * 8 + c.a)); ctx.fillStyle = c.c; ctx.fillRect(-c.s, -c.s * 0.6, c.s * 2, c.s * 1.2); ctx.restore(); }
    this.address(this.link, W / 2, 944, 830, u > 0.8 ? back((u - 0.8) / 0.25) * (1 + Math.max(0, Math.sin((u - 0.8) * 6.283)) * 0.02) : 0); // over the confetti
    this.address(this.chat, W / 2, 1246, 830, u > 2.2 ? back((u - 2.2) / 0.25) * (1 + Math.max(0, Math.sin((u - 2.7) * 6.283)) * 0.02) : 0, '#5865f2', '#fff');
  }
}

/** Fast and cheeky: a tick-tock, a stop before the blow, then drums to the end. */
export function adSong({ tone, hiss, kick, snare, hat, brass, note }: Band) {
  for (let t = 0; t < 1.5; t += 0.25) { tone(t, note(t % 0.5 ? 71 : 64), 0.12, 'square', 0.16, undefined, 2400); if (t % 0.5 === 0) kick(t, 0.6); }
  brass(1.5, [40, 47, 53], 1.3, 0.2); hiss(1.5, 1.5, 'bandpass', 300, 0.8, 7000, true); for (let i = 0; i < 12; i++) kick(1.5 + i * 0.125, 0.45 + i * 0.05);
  kick(3.22, 1.5); tone(3.22, 70, 0.7, 'sine', 1, 26); snare(3.5); snare(3.75);
  const root = (t: number) => [40, 40, 36, 38][Math.floor((t - 4) / 2) % 4];
  for (let i = 0; i < 32; i++) {
    const t = 4 + i * 0.25; const r = root(t); if (i % 2 === 0) kick(t); if (i % 4 === 2) snare(t); hat(t); hat(t + 0.125, 0.6);
    for (const [k, up] of [[0, 0], [0.125, i % 4 === 3 ? 10 : 12]]) tone(t + k, note(r + up), 0.13, 'sawtooth', 0.3, undefined, 950);
  }
  [76, 79, 83, 81, 79, 76, 74, 76, 76, 79, 83, 86, 88, 86, 83, 79, 72, 76, 79, 84, 83, 79, 81, 83, 78, 81, 86, 81, 83, 86, 88, 90].forEach((n, i) => tone(4 + i * 0.25, note(n), 0.2, 'square', 0.085, undefined, 4600, i % 2 ? 0.4 : -0.4));
  for (const [t, c] of [[4, [52, 59, 64]], [6, [52, 59, 67]], [8, [48, 55, 60]], [9, [48, 55, 64]], [10, [50, 57, 62]], [11, [50, 57, 66]]] as const) brass(t, c, 0.55);
  hiss(11, 1, 'bandpass', 500, 0.7, 7000, true);
  kick(12, 1.5); tone(12, 60, 1.4, 'sine', 1, 28); hiss(12, 1.3, 'highpass', 5000, 0.5); brass(12, [40, 52, 59, 64, 68, 71], 1.2, 0.17);
  for (const t of [12.5, 12.75, 13, 13.25, 13.5, 13.75, 14]) { hat(t); if (t % 1 === 0.5) snare(t); }
  brass(13, [45, 57, 61, 64, 69], 0.9, 0.14); kick(13); brass(14, [40, 52, 59, 64, 68, 76], 0.95, 0.18); kick(14, 1.3); snare(14);
  // Four more seconds, so that both addresses can be read.
  for (const t of [14.5, 14.75, 15, 15.25, 15.5, 15.75, 16, 16.25, 16.5, 16.75, 17, 17.25, 17.5, 17.75, 18]) { hat(t); if (t % 1 === 0.5) snare(t); }
  brass(15, [45, 57, 61, 64, 69], 0.9, 0.14); kick(15); brass(16, [40, 52, 59, 64, 68, 76], 0.95, 0.18); kick(16, 1.3); snare(16);
  brass(17, [45, 57, 61, 64, 69], 0.9, 0.14); kick(17); brass(18, [40, 52, 59, 64, 68, 76], 0.95, 0.18); kick(18, 1.3); snare(18);
}
