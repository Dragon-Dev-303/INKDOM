import type { React } from '../combat/types';
import { TUNING } from '../config/tuning';
import type { AABB, WeaponId } from '../sim/types';

/** dot = square speck, spark = streak along its path, smoke = growing puff. */
type Kind = 'dot' | 'spark' | 'smoke';
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; kind: Kind; active: boolean }
interface Marker { x: number; y: number; text: string; color: string; life: number; max: number; size: number; tilt: number }
/** Expanding ring or muzzle flash. */
interface Burst { x: number; y: number; r: number; dir: number; kind: 'ring' | 'flash' | 'star'; color: string; life: number; max: number }
/** A dropped weapon tumbling away. */
interface Prop { weapon: WeaponId; x: number; y: number; vx: number; vy: number; dir: number; spin: number; life: number }

const HIT_WORDS = ['POW!', 'WHAM!', 'BAM!', 'SMACK!', 'KAPOW!', 'OOF!'];
const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/** Pooled particles, floating markers and screen shake (plan §4.9, §5.8). Render-side only. */
export class Fx {
  /** Lightning that has just struck: x, from, down to. */
  bolts: { x: number; y0: number; y1: number; seed: number; life: number }[] = [];
  private pool: Particle[] = Array.from({ length: TUNING.fx.maxParticles }, () => ({
    x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, color: '#fff', size: 0.05, kind: 'dot', active: false,
  }));
  markers: Marker[] = [];
  bursts: Burst[] = [];
  props: Prop[] = [];
  /** Last comic reaction per fighter; `n` tells the renderer that a new one began. */
  readonly reacts = new Map<number, { kind: React; n: number }>();
  private shakePower = 1;
  shakeTime = 0;
  shakeEnabled = true;
  /** Accessibility: no bright flashes. */
  calm = false;

  private spawn(x: number, y: number, vx: number, vy: number, life: number, color: string, size: number, kind: Kind = 'dot') {
    const p = this.pool.find((q) => !q.active);
    if (!p) return;
    Object.assign(p, { x, y, vx, vy, life, max: life, color, size, kind, active: true });
  }

  hit(x: number, y: number, heavy: boolean, blocked: boolean) {
    const n = heavy ? 14 : 8;
    this.bursts.push({ x, y, r: heavy ? 0.75 : 0.42, dir: Math.random() * 6, kind: 'star', color: blocked ? '#7dd3fc' : heavy ? '#fb923c' : '#fde047', life: 0.13, max: 0.13 });
    const color = blocked ? '#BFD7FF' : '#FFE08A';
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 4 + Math.random() * (heavy ? 9 : 5);
      this.spawn(x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.16 + Math.random() * 0.18, color, heavy ? 0.07 : 0.05, 'spark');
    }
    if (heavy) this.shake(1);
  }

  react(fighter: number, kind: React) {
    this.reacts.set(fighter, { kind, n: (this.reacts.get(fighter)?.n ?? 0) + 1 });
  }

  /** Teeth, seen leaving. */
  teeth(x: number, y: number, dir: number) {
    for (let i = 0; i < 3; i++) this.spawn(x, y, dir * (2 + Math.random() * 5), 3 + Math.random() * 4, 0.8, '#f8fafc', 0.075);
  }

  private shake(power: number) {
    if (!this.shakeEnabled) return;
    this.shakePower = this.shakeTime > 0 ? Math.max(this.shakePower, power) : power;
    this.shakeTime = (TUNING.fx.shakeTicks * (0.7 + 0.5 * power)) / 60;
  }

  /** Rising damage number, thrown the way the victim flies. */
  damage(x: number, y: number, amount: number, blocked: boolean) {
    const n = Math.round(amount);
    if (n < 1 && !blocked) return;
    this.marker(x + (Math.random() - 0.5) * 0.5, y, blocked ? 'BLOCK' : `-${n}`, blocked ? '#7dd3fc' : n >= 12 ? '#ff5533' : '#ffd166', 0.7, blocked ? 0.3 : 0.34 + Math.min(0.3, n / 60));
  }

  /** Words and numbers at once; crowded battles show fewer. */
  maxMarkers = 28;

  /** Comic-book word on a big hit. */
  word(x: number, y: number, text?: string, color = '#fde047') {
    const say = text ?? pick(HIT_WORDS);
    this.marker(x, y, say, color, 0.65, 0.62 * Math.min(1, 9 / say.length) ** 0.7, (Math.random() - 0.5) * 0.5);
  }

  private marker(x: number, y: number, text: string, color: string, life: number, size: number, tilt = 0) {
    this.markers.push({ x, y, text, color, life, max: life, size, tilt });
    if (this.markers.length > this.maxMarkers) this.markers.shift();
  }

  /** Muzzle flash, smoke and a spent case. */
  muzzle(x: number, y: number, dir: 1 | -1, aim: number, big: boolean) {
    this.bursts.push({ x, y, r: big ? 0.6 : 0.36, dir: dir > 0 ? -aim : Math.PI + aim, kind: 'flash', color: '#ffe08a', life: 0.07, max: 0.07 });
    for (let i = 0; i < (big ? 5 : 2); i++) this.spawn(x, y, dir * (0.5 + Math.random() * 2), 0.4 + Math.random(), 0.35 + Math.random() * 0.25, '#cbd5e1', 0.09, 'smoke');
    this.spawn(x - dir * 0.4, y, -dir * (1.5 + Math.random() * 1.5), 3 + Math.random() * 2, 0.6, '#e0a93b', 0.07);
    if (big) this.shake(0.7);
  }

  impact(x: number, y: number) {
    for (let i = 0; i < 4; i++) this.spawn(x, y, (Math.random() - 0.5) * 6, (Math.random() - 0.3) * 6, 0.18, '#fde68a', 0.05, 'spark');
    this.spawn(x, y, 0, 0.5, 0.4, '#9ca3af', 0.1, 'smoke');
  }

  explosion(x: number, y: number, r: number) {
    this.bursts.push({ x, y, r, dir: 0, kind: 'ring', color: '#fb923c', life: 0.3, max: 0.3 }, { x, y, r: r * 0.95, dir: Math.random() * 6, kind: 'star', color: '#fde047', life: 0.16, max: 0.16 });
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 3 + Math.random() * 10;
      this.spawn(x, y, Math.cos(a) * sp, Math.abs(Math.sin(a)) * sp, 0.3 + Math.random() * 0.3, i % 2 ? '#fb923c' : '#fde047', 0.08, 'spark');
    }
    for (let i = 0; i < 10; i++) this.spawn(x + (Math.random() - 0.5) * r, y + (Math.random() - 0.5) * r, (Math.random() - 0.5) * 2, 1 + Math.random() * 2, 0.6 + Math.random() * 0.5, i % 3 ? '#6b7280' : '#374151', 0.28, 'smoke');
    this.word(x, y + r + 0.3, 'KABOOM!', '#fb923c');
    this.shake(2.4);
  }

  /** A spell arriving: a ring and sparks in its colours. */
  magic(x: number, y: number, r: number, [light, dark]: readonly [string, string]) {
    this.bursts.push({ x, y, r, dir: 0, kind: 'ring', color: dark, life: 0.34, max: 0.34 }, { x, y, r: r * 0.6, dir: Math.random() * 6, kind: 'star', color: light, life: 0.14, max: 0.14 });
    for (let i = 0; i < 12 + r * 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * (4 + r * 3);
      this.spawn(x, y, Math.cos(a) * sp, Math.sin(a) * sp + 1, 0.3 + Math.random() * 0.4, i % 2 ? light : dark, 0.06 + Math.random() * 0.05, i % 3 ? 'spark' : 'dot');
    }
  }

  lightning(x: number, y0: number, y1: number) {
    if (this.calm) { this.spawn(x, (y0 + y1) / 2, 0, 0, 0.4, '#93c5fd', 0.2, 'smoke'); return; }
    this.bolts.push({ x, y0, y1, seed: Math.floor(Math.random() * 99), life: 0.3 });
    this.shake(1.6);
  }

  smoke(x: number, y: number, colors: readonly string[]) {
    for (let i = 0; i < 14; i++) this.spawn(x + (Math.random() - 0.5) * 0.8, y + Math.random() * 1.7, (Math.random() - 0.5) * 2.4, 0.4 + Math.random() * 1.2, 0.5 + Math.random() * 0.4, colors[i % colors.length], 0.22, 'smoke');
  }

  rocketSmoke(x: number, y: number) {
    this.spawn(x, y, (Math.random() - 0.5) * 0.6, 0.3, 0.45, '#9ca3af', 0.12, 'smoke');
  }

  dust(x: number, y: number) {
    for (let i = 0; i < 5; i++) this.spawn(x + (Math.random() - 0.5) * 0.6, y + 0.08, (Math.random() - 0.5) * 3, 0.5 + Math.random(), 0.3 + Math.random() * 0.15, '#9ca3af', 0.09, 'smoke');
  }

  /** A weapon leaves its owner's hand. */
  drop(weapon: WeaponId, x: number, y: number, vx: number) {
    if (weapon === 'FISTS') return;
    this.props.push({ weapon, x, y, vx: vx * 0.7 + (Math.random() - 0.5) * 3, vy: 6 + Math.random() * 4, dir: Math.random() * 6, spin: (Math.random() < 0.5 ? -1 : 1) * (9 + Math.random() * 10), life: 3 });
    if (this.props.length > 10) this.props.shift();
  }

  /** Dropped weapons fall, bounce and come to rest on the level's floors. */
  settleProps(solids: readonly AABB[], dt: number) {
    for (const p of this.props) {
      p.life -= dt;
      p.vy -= 26 * dt;
      const y0 = p.y;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.dir += p.spin * dt;
      const s = solids.find((b) => p.x > b.x0 && p.x < b.x1 && p.y - 0.06 < b.y1 && p.y > b.y0);
      if (!s) continue;
      if (y0 >= s.y1 && p.vy < 0) {
        p.y = s.y1 + 0.06;
        p.vy = p.vy < -3 ? -p.vy * 0.4 : 0;
        p.vx *= 0.6;
        p.spin *= 0.5;
        if (p.vy === 0) { p.spin = 0; p.dir = Math.round(p.dir / Math.PI) * Math.PI; }
      } else { p.x -= p.vx * dt * 1.5; p.vx *= -0.4; }
    }
    this.props = this.props.filter((p) => p.life > 0);
  }

  /** Cosmetic attack trail: a couple of short-lived particles at the weapon tip. */
  trail(x: number, y: number, colors: readonly string[]) {
    for (let i = 0; i < 2; i++) {
      const c = colors[Math.floor(Math.random() * colors.length)] ?? '#fff';
      this.spawn(x, y, (Math.random() - 0.5) * 1.2, (Math.random() - 0.2) * 1.2, 0.3 + Math.random() * 0.2, c, 0.045 + Math.random() * 0.03);
    }
  }

  puff(x: number, y: number) {
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      this.spawn(x, y + 0.9, Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0.5, 'rgba(220,220,230,0.8)', 0.12);
    }
  }

  /** A door bursting: planks fly the way the attackers push. */
  splinters(x: number, y: number, dir: number, n: number) {
    for (let i = 0; i < n; i++) {
      this.spawn(x, y + (Math.random() - 0.4) * 2, dir * (1 + Math.random() * 6), 1 + Math.random() * 5, 0.4 + Math.random() * 0.5, i % 3 ? '#8a6234' : '#c9a227', 0.06 + Math.random() * 0.1);
    }
    if (n > 10) this.shake(1.6);
  }

  /** Part of the building gives way: glass, plaster or boards. */
  smash(x: number, y: number, kind: 'wall' | 'window' | 'furniture' | 'slab') {
    const [a, b] = kind === 'window' ? ['#dbeafe', '#93c5fd'] : kind === 'wall' ? ['#8b6a5c', '#9ca3af'] : ['#8a6234', '#c08a4a'];
    for (let i = 0; i < 16; i++) {
      this.spawn(x + (Math.random() - 0.5) * 1.2, y + (Math.random() - 0.5), (Math.random() - 0.5) * 9, 1 + Math.random() * 5, 0.4 + Math.random() * 0.5, i % 2 ? a : b, 0.05 + Math.random() * 0.1);
    }
    this.shake(kind === 'slab' ? 1.6 : kind === 'wall' ? 1 : 0.5);
  }

  /** Sparks off a hammer blow. */
  hammer(x: number, y: number) {
    for (let i = 0; i < 4; i++) this.spawn(x, y, (Math.random() - 0.5) * 6, 1 + Math.random() * 3, 0.15 + Math.random() * 0.15, '#fde68a', 0.05, 'spark');
  }

  ko(x: number, y: number) {
    this.marker(x, y + 2.2, 'KO!', '#FFFFFF', 1.2, 0.8, (Math.random() - 0.5) * 0.4);
    this.shake(1.3);
  }

  text(x: number, y: number, text: string, color: string) {
    this.marker(x, y, text, color, 1, 0.42);
  }

  /** Rings stay; the bright bursts go. */
  private softer(): void {
    if (this.calm) this.bursts = this.bursts.filter((b) => b.kind === 'ring');
  }

  update(dt: number) {
    this.softer();
    for (const p of this.pool) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      if (p.kind !== 'smoke') p.vy -= 12 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (const m of this.markers) { m.life -= dt; m.y += 0.6 * dt; }
    this.markers = this.markers.filter((m) => m.life > 0);
    for (const b of this.bolts) b.life -= dt;
    this.bolts = this.bolts.filter((b) => b.life > 0);
    for (const b of this.bursts) b.life -= dt;
    this.bursts = this.bursts.filter((b) => b.life > 0);
    this.shakeTime = Math.max(0, this.shakeTime - dt);
  }

  shakeOffset(): { x: number; y: number } {
    if (this.shakeTime <= 0) return { x: 0, y: 0 };
    const a = TUNING.fx.shakeAmount * this.shakePower;
    return { x: (Math.random() * 2 - 1) * a, y: (Math.random() * 2 - 1) * a };
  }

  particles(): Particle[] {
    return this.pool.filter((p) => p.active);
  }

  activeCount(): number {
    return this.pool.reduce((n, p) => n + (p.active ? 1 : 0), 0);
  }

  clear() {
    for (const p of this.pool) p.active = false;
    this.reacts.clear();
    this.markers = [];
    this.bursts = [];
    this.bolts = [];
    this.props = [];
    this.shakeTime = 0;
  }
}
