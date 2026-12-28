/** The ten seconds before the lobby. Every battle in it is a real one, played by the computer players of the game. */
import { Sfx, type SfxName } from '@/game/audio/sfx';
import { getMove, moveTotal } from '@/game/combat/moves';
import { getLevel } from '@/game/level/maps';
import { defaultConfig, drawFighters } from '@/game/modes/build';
import type { ModeChoices } from '@/game/modes/types';
import { MatchPresenter } from '@/game/presentation/MatchPresenter';
import { Fx } from '@/game/render/fx';
import { drawMenuFighter } from '@/game/render/menuFigure';
import { PALETTES, Renderer } from '@/game/render/renderer';
import { createMatch, stepMatch } from '@/game/sim/match';
import type { GameEvent, MatchConfig, MatchState } from '@/game/sim/types';
import { drawBurst, drawFlag, drawRoof } from '@/components/fx/stageArt';
import { city, clouds, glow, INK, random, sky, type C2D } from './art';

export const W = 1600;
export const H = 900;
export const FPS = 60;
export const LENGTH = 10;
export interface Sound { t: number; name: SfxName; param?: number; gain?: number }

/** Clock of the film; the presenter times its banners with performance.now(). */
let clock = 0;
export const setClock = (ms: number) => { clock = ms; };
performance.now = () => clock;
// Battles are filmed at double size, so the close-ups stay sharp.
Object.defineProperty(window, 'devicePixelRatio', { value: 2 });

const SCORE: Partial<Record<GameEvent['type'], number>> = { HIT: 1, KO: 9, EXPLODE: 6, SHOT: 0.35, DOOR: 1.2, BREAK: 1.5, HEADSHOT: 5 };

/** A stretch of a real battle, `ticks` long, with as much going on as possible around the followed player. */
export class Footage {
  private state: MatchState;
  private fx = new Fx();
  private renderer: Renderer;
  private presenter: MatchPresenter;
  private canvas = document.createElement('canvas');
  private follow: number[];
  private out: { w: number; h: number };

  constructor(mode: string, over: Partial<ModeChoices>, ticks: number, opt: { cast?: Partial<MatchConfig['players'][number]>[]; follow: number[]; seeds?: number; from?: number; /** Size of the finished picture; another shape is cut out of the wide one. */ out?: { w: number; h: number }; /** How far two followed fighters may be from each other, in metres. */ apart?: number; log: (name: SfxName, param?: number) => void }) {
    const base = defaultConfig(mode, over);
    const r = random(11);
    const drawn = drawFighters({ ...base, players: base.players.map((p) => ({ ...p, controller: 'CPU' as const })) }, r);
    const config: MatchConfig = { ...drawn, players: drawn.players.map((p, i) => ({ ...p, ...opt.cast?.[i] })) };
    let best = { score: -1, seed: 1, at: 0 };
    for (let seed = 1; seed <= (opt.seeds ?? 6); seed++) {
      const s = createMatch(config, seed);
      const marks: number[] = [];
      for (let t = 0; t < 60 * 60 && s.phase !== 'ENDED'; t++) {
        const ev: GameEvent[] = [];
        stepMatch(s, [], ev);
        const me = s.fighters.filter((f) => f.isBoss && opt.follow.includes(f.playerIndex));
        const near = (e: GameEvent) => !('x' in e) || me.some((f) => Math.hypot(f.pos.x - e.x, f.pos.y - e.y) < 6);
        // Everybody on screen and alive, or the picture is empty.
        const apart = me.length > 1 ? Math.abs(me[0].pos.x - me[1].pos.x) + 2 * Math.abs(me[0].pos.y - me[1].pos.y) : 0;
        marks.push(ev.reduce((n, e) => n + (near(e) ? SCORE[e.type] ?? 0 : 0), 0) - (me.some((f) => f.action === 'DEAD') ? 0.06 : 0) - (apart > (opt.apart ?? 8) ? (opt.apart ? 0.3 : 0.06) : 0));
      }
      let sum = 0;
      for (let t = 0; t < marks.length; t++) {
        sum += marks[t] - (t >= ticks ? marks[t - ticks] : 0);
        if (t >= ticks + (opt.from ?? 240) && sum > best.score) best = { score: sum, seed, at: t - ticks };
      }
    }
    console.log(`${mode} ${config.map} ${config.rules.room}: seed ${best.seed} from ${(best.at / 60).toFixed(1)} s, score ${best.score.toFixed(1)}`);
    this.canvas.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px`;
    document.body.append(this.canvas);
    this.renderer = new Renderer(this.canvas, getLevel(config.map));
    this.follow = opt.follow;
    this.out = opt.out ?? { w: W, h: H };
    this.fx.shakeEnabled = true;
    let live = false;
    this.presenter = new MatchPresenter(this.fx, { play: (n: SfxName, p?: number) => { if (live) opt.log(n, p); } } as unknown as Sfx);
    this.state = createMatch(config, best.seed);
    // The camera settles during the last two seconds before the cut.
    for (let t = 0; t < best.at; t++) { this.step(); if (t > best.at - 120) this.paint(); }
    live = true;
  }

  private step() {
    const ev: GameEvent[] = [];
    stepMatch(this.state, [], ev);
    this.presenter.handle(this.state, ev, PALETTES.standard);
    this.presenter.tickSounds(this.state);
    this.fx.update(1 / 60);
  }

  private paint() {
    this.renderer.render(this.state, 1, this.fx, { palette: PALETTES.standard, showHints: false, debug: false, showFps: false, fps: 60, stepMs: 0, now: (this.state.tick * 1000) / 60, banners: [], toasts: [], smallWindow: false, follow: this.follow, controlHints: this.follow.length ? this.state.config.players.map(() => null) : undefined, clean: true });
  }

  private at: { x: number; y: number } | null = null;

  /** Next frame, close to the followed fighters; `drop` moves them down, under the caption. */
  frame(ctx: C2D, zoom: number, drop = 0.6) {
    this.step(); this.paint();
    const me = this.state.fighters.filter((f) => f.isBoss && this.follow.includes(f.playerIndex));
    const a = this.renderer.toWorld(0, 0); const b = this.renderer.toWorld(W, H);
    const px = (me.reduce((n, f) => n + f.pos.x, 0) / me.length - a.x) / (b.x - a.x);
    const py = (me.reduce((n, f) => n + f.pos.y + 1, 0) / me.length - a.y) / (b.y - a.y);
    // Two fighters far apart need a wider picture.
    const span = me.length > 1 ? Math.abs(me[0].pos.x - me[1].pos.x) / (b.x - a.x) : 0;
    const { w: ow, h: oh } = this.out; const wide = (oh * W) / H;
    const z = Math.max(ow === W ? 1.05 : 1, Math.min(zoom, (0.62 * ow) / wide / Math.max(0.01, span)));
    this.at = this.at ? { x: this.at.x + (px - this.at.x) * 0.12, y: this.at.y + (py - this.at.y) * 0.12 } : { x: px, y: py };
    this.zoom = this.zoom ? this.zoom + (z - this.zoom) * 0.12 : z;
    const w = wide * this.zoom; const h = oh * this.zoom;
    const x = Math.min(0, Math.max(ow - w, ow / 2 - this.at.x * w)); const y = Math.min(0, Math.max(oh - h, oh * drop - this.at.y * h));
    ctx.drawImage(this.canvas, x, y, w, h);
  }
  private zoom = 0;
}

export const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
export const back = (t: number) => { const u = Math.min(1, Math.max(0, t)) - 1; return 1 + 2.7 * u ** 3 + 1.7 * u ** 2; };
const DISPLAY = 'Display';

/** Lettering with an ink rim that slams onto the screen. */
export function slam(ctx: C2D, parts: readonly (readonly [string, string])[], x: number, y: number, size: number, t: number, tilt = -0.05, align: 'left' | 'center' = 'center') {
  if (t < 0) return;
  const k = t < 0.1 ? 2.4 - 1.5 * (t / 0.1) : t < 0.2 ? 0.9 + 0.1 * ((t - 0.1) / 0.1) : 1 + (t - 0.2) * 0.02;
  ctx.save(); ctx.translate(x, y); ctx.rotate(tilt); ctx.transform(1, 0, -0.1, 1, 0, 0); ctx.scale(k, k); ctx.globalAlpha = Math.min(1, t / 0.06);
  ctx.font = `400 ${size}px ${DISPLAY}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.lineJoin = 'round';
  const total = parts.reduce((n, [s]) => n + ctx.measureText(s).width, 0);
  for (const pass of [0, 1, 2]) {
    let px = align === 'center' ? -total / 2 : 0;
    for (const [s, c] of parts) {
      if (pass === 0) { ctx.strokeStyle = INK; ctx.lineWidth = size * 0.3; ctx.strokeText(s, px, size * 0.07); ctx.strokeText(s, px, 0); }
      else if (pass === 1) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillText(s, px, size * 0.05); }
      else { ctx.fillStyle = c; ctx.fillText(s, px, 0); }
      px += ctx.measureText(s).width;
    }
  }
  ctx.restore();
}
/** Cut: strokes of ink race across the picture. t from -1 (before) to 1 (after). */
function wipe(ctx: C2D, t: number) {
  if (t <= -1 || t >= 1) return;
  const x = t * W * 1.5;
  [['#ff5a36', 170], ['#ffd23f', 90], [INK, 0]].forEach(([c, d]) => { ctx.fillStyle = c as string; const q = x + (d as number) * (t < 0 ? 1 : -1); ctx.beginPath(); ctx.moveTo(q - 40, -10); ctx.lineTo(q + W + 260, -10); ctx.lineTo(q + W, H + 10); ctx.lineTo(q - 300, H + 10); ctx.closePath(); ctx.fill(); });
}
export function flash(ctx: C2D, a: number, color = '#fff7e3') { if (a > 0) { ctx.globalAlpha = Math.min(1, a); ctx.fillStyle = color; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.globalAlpha = 1; } }
export function rays(ctx: C2D, x: number, y: number, t: number, color: string, n = 18) { ctx.save(); ctx.translate(x, y); ctx.rotate(t); ctx.fillStyle = color; for (let i = 0; i < n; i++) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 1920, (i / n) * Math.PI * 2, ((i + 0.5) / n) * Math.PI * 2); ctx.fill(); } ctx.restore(); }

/** 120 beats a minute: every cut falls on a beat. */
const CUT = [0, 2, 4, 6, 6.5, 7, 7.5, 8.2];

export class Film {
  readonly canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  readonly sounds: Sound[] = [];
  private ctx = this.canvas.getContext('2d', { alpha: false }) as C2D;
  private shots: Record<number, Footage>;
  private confetti = (() => { const r = random(3); return Array.from({ length: 150 }, (_, i) => ({ x: r() * W, y: -r() * H * 1.1, v: 260 + r() * 260, a: r() * 6, s: 6 + r() * 9, c: ['#ff5a36', '#3b9bff', '#ffd23f', '#59d98c', '#fff7e3'][i % 5] })); })();

  constructor() {
    const log = (name: SfxName, param?: number) => { this.sounds.push({ t: clock / 1000, name, param }); };
    const melee = (character: string, weapon: string, style?: string) => ({ character, weapon, style, tools: [] }) as Partial<MatchConfig['players'][number]>;
    this.shots = {
      1: new Footage('siege', {}, 120, { follow: [0], cast: [melee('commander', 'SMG'), melee('tank', 'SHOTGUN')], seeds: 5, from: 1500, log }),
      2: new Footage('duel', { room: 'dojo', scoreLimit: 10 }, 120, { follow: [0, 1], cast: [melee('warrior', 'KATANA', 'karate'), melee('assassin', 'SHORT_SWORD', 'boxing')], seeds: 14, log }),
      3: new Footage('duel', { room: 'neon', scoreLimit: 10 }, 30, { follow: [0, 1], cast: [melee('mage', 'FISTS'), melee('engineer', 'FISTS')], seeds: 14, log }),
      4: new Footage('tdm', { room: 'inferno' }, 30, { follow: [0], seeds: 6, log }),
      5: new Footage('duel', { room: 'moon', scoreLimit: 10 }, 30, { follow: [0, 1], cast: [melee('pilot', 'ROCKET'), melee('sniper', 'SNIPER')], seeds: 14, log }),
    };
    const add = (t: number, name: SfxName, param?: number, gain?: number) => this.sounds.push({ t, name, param, gain });
    for (let t = 0; t < 2; t += 0.12) add(t, 'chopper', undefined, 0.8);
    add(0.5, 'doorBreak'); add(1.25, 'doorBreak');
    for (const t of CUT.slice(1)) add(t - 0.1, 'swingHeavy', undefined, 1.4);
    add(7.62, 'swingHeavy'); add(7.72, 'explosion'); add(7.72, 'hitHeavy'); add(8.25, 'explosion', undefined, 0.8); add(8.7, 'captured', undefined, 1.2);
  }

  /** Draws the picture at second t; call it for every frame in order. */
  draw(i: number) {
    const t = i / FPS; clock = t * 1000;
    const ctx = this.ctx; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
    let n = 0; while (n + 1 < CUT.length && t >= CUT[n + 1] - 1e-6) n++;
    const u = t - CUT[n];
    if (n === 0) this.roof(u); else if (n < 6) this.shots[n].frame(ctx, [0, 2.1, 2.3, 2.3, 1.9, 2.3][n] + u * 0.12); else if (n === 6) this.punch(u); else this.logo(u);
    if (n >= 1 && n < 6) { const v = ctx.createLinearGradient(0, 0, 0, H * 0.4); v.addColorStop(0, 'rgba(8,7,26,.8)'); v.addColorStop(1, 'rgba(8,7,26,0)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H * 0.4); }
    if (n === 1) slam(ctx, [['STORM THE ', '#fff'], ['BUILDING', '#ffd23f']], W / 2, H * 0.15, 116, u - 0.25);
    if (n === 2) slam(ctx, [['MASTER ', '#fff'], ['EVERY MOVE', '#ff7a50']], W / 2, H * 0.15, 116, u - 0.25);
    if (n >= 3 && n < 6) { const words = ['CAST', 'BLAST', 'SURVIVE']; slam(ctx, [[words[n - 3], ['#c79bff', '#ff8a4c', '#62b2ff'][n - 3]], ['!', '#fff']], W / 2, H * 0.16, 136, u - 0.05); }
    // Ink strokes over the slow cuts, white flashes on the quick ones.
    for (const c of CUT.slice(1)) { const d = t - c; if (c === 2 || c === 4 || c === 6) wipe(ctx, d / 0.16); else if (d >= 0) flash(ctx, 0.85 - d * 9); }
    flash(ctx, 1 - t * 3, INK); flash(ctx, (t - 9.72) / 0.26, INK);
  }

  /** A fighter alone on the roof above the city. */
  private roof(u: number) {
    const ctx = this.ctx; const slow = u * 26;
    ctx.save(); const z = 1.16 - 0.14 * ease(u / 2); ctx.translate(W / 2, H * 0.62); ctx.scale(z, z); ctx.translate(-W / 2, -H * 0.62);
    sky(ctx, W, H, 1130 - slow * 0.3, 330, 215);
    city(ctx, W, H * 0.86, 150, 420, 74, '#4a2168', 'rgba(255,190,110,.7)', 77, -slow);
    clouds(ctx, W, H * 0.83, 46, 'rgba(255,140,110,.25)', 15, -slow * 1.4);
    city(ctx, W, H * 0.92, 90, 300, 120, '#1d1240', '#ffd06a', 4242, -slow * 2);
    // Helicopter with a searchlight.
    const hx = -160 + u * 560; const hy = 215 + Math.sin(u * 3) * 14;
    const a = -0.2 + Math.sin(u * 2) * 0.3; ctx.save(); ctx.translate(hx + 10, hy + 26); ctx.rotate(a); const b = ctx.createLinearGradient(0, 0, 0, 620); b.addColorStop(0, 'rgba(255,243,196,.5)'); b.addColorStop(1, 'rgba(255,243,196,0)'); ctx.fillStyle = b; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(-95, 620); ctx.lineTo(95, 620); ctx.lineTo(6, 0); ctx.fill(); ctx.restore();
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(0.09); ctx.fillStyle = '#12162a'; ctx.strokeStyle = '#12162a'; ctx.beginPath(); ctx.ellipse(6, 0, 54, 27, 0, 0, 7); ctx.fill(); ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(-40, -4); ctx.lineTo(-128, -20); ctx.lineTo(-136, -44); ctx.stroke(); ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(0, -40); ctx.moveTo(-34, 38); ctx.lineTo(46, 38); ctx.stroke(); const q = 96 * Math.abs(Math.cos(u * 47)); ctx.fillRect(-q, -43, q * 2, 5); ctx.fillStyle = '#7cc0ff'; ctx.beginPath(); ctx.ellipse(34, -5, 20, 15, 0.2, 0, 7); ctx.fill(); ctx.restore();
    const ground = H * 0.83; const px = 128; const k = Math.round(u * 60);
    drawRoof(ctx, W, H * 1.2, ground, px); drawFlag(ctx, W * 0.6, ground, px, k, '#ff5a36', 1.25);
    glow(ctx, W * 0.5, ground - px, 300, 'rgba(255,190,110,.35)');
    drawMenuFighter(ctx, { id: 'commander', team: 'ATTACKER', x: W * 0.5, y: ground, px: px * 1.15, tick: k, act: 'idle', mood: 'angry' });
    ctx.restore();
    slam(ctx, [['ONE ', '#fff'], ['ROOF.', '#ff7a50']], W * 0.24, H * 0.36, 128, u - 0.5);
    slam(ctx, [['ONE ', '#fff'], ['FLAG.', '#62b2ff']], W * 0.27, H * 0.54, 128, u - 1.25);
  }

  /** The knockout, in slow motion. */
  private punch(u: number) {
    const ctx = this.ctx; const hit = 0.22; const m = getMove('rear_uppercut')!;
    const s = u < hit ? 0 : u - hit;
    ctx.save(); if (s > 0 && s < 0.25) ctx.translate((Math.random() - 0.5) * 34 * (1 - s * 4), (Math.random() - 0.5) * 34 * (1 - s * 4));
    const z = 1 + u * 0.12; ctx.translate(W * 0.45, H * 0.5); ctx.scale(z, z); ctx.translate(-W * 0.45, -H * 0.5);
    const g = ctx.createRadialGradient(W * 0.5, H * 0.45, 60, W * 0.5, H * 0.45, W * 0.7); g.addColorStop(0, '#ff9a4a'); g.addColorStop(1, '#a51f1c'); ctx.fillStyle = g; ctx.fillRect(-90, -90, W + 180, H + 180);
    rays(ctx, W * 0.5, H * 0.42, u * 0.5, 'rgba(255,214,110,.28)');
    const ground = H * 1.08; const px = 330;
    const at = u < hit ? (u / hit) * m.frames.startup : m.frames.startup + Math.min(m.frames.active + 1, s * 12);
    const fly = ease(s / 0.6);
    ctx.save(); const rx = W * 0.6 + fly * 330; const ry = ground - fly * 330; ctx.translate(rx, ry - px * 0.9); ctx.rotate(fly * 1.5); ctx.translate(-rx, -(ry - px * 0.9));
    drawMenuFighter(ctx, { id: 'tank', team: 'DEFENDER', x: rx, y: ry, px, facing: -1, tick: Math.round(u * 60), act: s > 0 ? 'fly' : 'idle', mood: s > 0 ? 'dizzy' : 'angry' }); ctx.restore();
    drawMenuFighter(ctx, { id: 'commander', team: 'ATTACKER', x: W * 0.37, y: ground, px: px * 1.05, tick: Math.round(u * 60), move: m, moveTick: Math.min(moveTotal(m), at), mood: 'angry' });
    if (s > 0) drawBurst(ctx, W * 0.56, H * 0.3, 215 * back(s / 0.14), 'POW!', -0.14, DISPLAY);
    ctx.restore(); if (s > 0) flash(ctx, 0.9 - s * 12);
  }

  private logo(u: number) {
    const ctx = this.ctx;
    const g = ctx.createRadialGradient(W / 2, H * 0.42, 60, W / 2, H * 0.42, W * 0.7); g.addColorStop(0, '#5a3bc4'); g.addColorStop(0.6, '#2a1a68'); g.addColorStop(1, '#120f33'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    rays(ctx, W / 2, H * 0.4, u * 0.22, 'rgba(255,214,110,.13)', 20);
    const ground = H * 0.965; const px = 104; const k = Math.round(u * 60);
    drawRoof(ctx, W, H, ground, px); drawFlag(ctx, W * 0.09, ground, px, k, '#ff5a36', 1.3); drawFlag(ctx, W * 0.8, ground, px, k + 9, '#3b9bff', 1.3);
    const cast = [['warrior', 0.24], ['mage', 0.34], ['assassin', 0.43], ['commander', 0.5], ['tank', 0.58], ['engineer', 0.67], ['medic', 0.76]] as const;
    cast.forEach(([id, x], i) => { const s = back((u - 0.15 - i * 0.05) / 0.3); if (u > 0.15 + i * 0.05) drawMenuFighter(ctx, { id, team: i % 2 ? 'ATTACKER' : 'DEFENDER', x: W * x, y: ground + (1 - s) * 260 - Math.abs(Math.sin(u * 6.28 + i)) * 16, px: px * (id === 'commander' ? 1.16 : 1), tick: k + i * 13, act: 'cheer' }); });
    // Ink bursts behind the name.
    const r = random(8); for (let i = 0; i < 60; i++) { const a = r() * 6.28; const d = (130 + r() * 640) * ease(u / 0.45); const q = (6 + r() * 24) * Math.max(0, 1 - u * 0.5); ctx.fillStyle = i % 3 ? (Math.cos(a) < 0 ? '#ff5a36' : '#3b9bff') : '#ffd23f'; ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(W / 2 + Math.cos(a) * d, H * 0.27 + Math.sin(a) * d * 0.6, q, 0, 7); if (q > 0.5) { ctx.fill(); ctx.stroke(); } }
    // White rim, ink rim, two colours: the name as on the banner.
    const s = u < 0.12 ? 3 - 2.1 * (u / 0.12) : u < 0.24 ? 0.9 + 0.12 * ((u - 0.12) / 0.12) : 1.02 - 0.02 * Math.min(1, (u - 0.24) / 0.1);
    ctx.save(); ctx.translate(W / 2, H * 0.27); ctx.rotate(-0.045); ctx.transform(1, 0, -0.12, 1, 0, 0); ctx.scale(s, s); ctx.font = `400 200px ${DISPLAY}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.lineJoin = 'round';
    const a = ctx.measureText('STIKA').width; const b = ctx.measureText('BOOM').width; const x = -(a + b) / 2;
    ctx.strokeStyle = INK; ctx.lineWidth = 66; for (const dy of [0, 9, 18]) ctx.strokeText('STIKABOOM', x, dy);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 34; ctx.strokeText('STIKABOOM', x, 0);
    ctx.fillStyle = '#ff5a36'; ctx.fillText('STIKA', x, 0); ctx.fillStyle = '#3b9bff'; ctx.fillText('BOOM', x + a, 0);
    ctx.restore();
    slam(ctx, [['Take the ', '#fff'], ['roof', '#ff7a50'], ['. Hold the ', '#fff'], ['flag', '#62b2ff'], ['.', '#fff']], W / 2, H * 0.525, 64, u - 0.5, -0.03);
    for (const c of this.confetti) { const y = c.y + c.v * u * 1.5; if (y < -20 || y > H) continue; ctx.save(); ctx.translate(c.x + Math.sin(u * 3 + c.a) * 26, y); ctx.rotate(c.a + u * 4); ctx.scale(1, Math.cos(u * 8 + c.a)); ctx.fillStyle = c.c; ctx.fillRect(-c.s, -c.s * 0.6, c.s * 2, c.s * 1.2); ctx.restore(); }
  }
}
