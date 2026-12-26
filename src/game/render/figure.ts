import { BONES, type Joints, type Vec } from './rig';

/**
 * The stickman: one even line weight, round caps, a filled round head and joints that bend
 * where the rig bends. Style follows stickman-arena and deepgram stick-fighter (both MIT);
 * the drawing code is our own.
 */
export type Tip = 'handF' | 'handB' | 'footF' | 'footB';
export type Mood = 'calm' | 'angry' | 'hurt' | 'happy' | 'dizzy' | 'ko';

export interface FigureStyle {
  front: string;
  back: string;
  /** Headband colour of a bot type; null = none. */
  band: string | null;
  outline: boolean;
  /** Line weight in game units. */
  weight: number;
  scale: number;
  /** Direction the head looks on screen. */
  facing: 1 | -1;
  mood: Mood;
  /** Horizontal speed (units/s): the headband tails stream behind. */
  speed?: number;
  /** Free-running clock in ticks for blinks and fluttering. */
  time?: number;
  /** The limb that strikes now, and how much its fist or foot grows (0..1). */
  /** Where each hand and foot came from (units, rig axes): the limb bends behind the motion. */
  drag?: Partial<Record<Tip, Vec>>;
  strike?: { limb: 'handF' | 'handB' | 'footF' | 'footB'; k: number } | null;
}

type Pt = readonly [number, number];
const INK = '#0b0d12';

/**
 * `at` maps rig space to pixels; `px` is pixels per game unit. `overBody` runs between the body
 * and the front arm (weapon in hand), `headgear` right after the head.
 */
export function drawFigure(
  ctx: CanvasRenderingContext2D, j: Joints, at: (v: Vec) => Pt, px: number, st: FigureStyle,
  headgear: (x: number, y: number, r: number) => void, overBody: () => void,
): void {
  const w = Math.max(2, st.weight * px);
  const rim = st.outline ? Math.max(2, 0.05 * px) : Math.max(1, 0.022 * px);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const limb = (color: string, ...pts: Vec[]) => {
    const p = pts.map(at);
    for (const pass of [0, 1]) {
      ctx.strokeStyle = pass ? color : INK;
      ctx.lineWidth = pass ? w : w + rim * 2;
      ctx.beginPath();
      p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
  };
  /** Arm or leg: joints are round, and a fast one bows back like a whip. The ends stay where the rig puts them. */
  const bend = (color: string, a: Vec, b: Vec, c: Vec, tip: Tip, toe?: Vec) => {
    const d = st.drag?.[tip] ?? { x: 0, y: 0 };
    const A = at(a);
    const near = at({ x: a.x + (b.x - a.x) * 0.5, y: a.y + (b.y - a.y) * 0.5 });
    const B = at({ x: b.x + d.x * 0.45, y: b.y + d.y * 0.45 });
    const m = at({ x: (b.x + c.x) / 2 + d.x * 0.6, y: (b.y + c.y) / 2 + d.y * 0.6 });
    const C = at(c);
    for (const pass of [0, 1]) {
      ctx.strokeStyle = pass ? color : INK;
      ctx.lineWidth = pass ? w : w + rim * 2;
      ctx.beginPath();
      ctx.moveTo(A[0], A[1]);
      ctx.lineTo(near[0], near[1]);
      ctx.quadraticCurveTo(B[0], B[1], (B[0] + m[0]) / 2, (B[1] + m[1]) / 2);
      ctx.quadraticCurveTo(m[0], m[1], C[0], C[1]);
      if (toe) ctx.lineTo(...at(toe));
      ctx.stroke();
    }
  };
  /** A short foot so the figure stands on something and kicks read. */
  const big = (l: 'handF' | 'handB' | 'footF' | 'footB') => (st.strike?.limb === l ? st.strike.k : 0);
  const fist = (color: string, hand: Vec, grow: number) => {
    const [x, y] = at(hand);
    const r = w * (0.72 + 0.75 * grow);
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(x, y, r + rim, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const leg = (color: string, knee: Vec, foot: Vec, tip: Tip) => {
    const grow = big(tip);
    const dx = foot.x - knee.x;
    const dy = foot.y - knee.y;
    const len = Math.hypot(dx, dy) || 1;
    const flat = Math.max(0, -dy / len);
    const [ax] = at({ x: 0, y: 0 });
    const [bx] = at({ x: 1, y: 0 });
    // Rig space already faces right; in world space the toes follow the facing.
    const toeDir = bx > ax && st.facing < 0 ? -1 : 1;
    const toe = (0.12 + 0.1 * grow) * st.scale;
    bend(color, j.hip, knee, foot, tip, { x: foot.x + toe * toeDir * flat + (1 - flat) * toe * 0.5 * (dx / len), y: foot.y + (1 - flat) * toe * 0.5 * (dy / len) });
  };

  bend(st.back, j.shoulder, j.elbowB, j.handB, 'handB');
  fist(st.back, j.handB, big('handB'));
  leg(st.back, j.kneeB, j.footB, 'footB');
  leg(st.front, j.kneeF, j.footF, 'footF');
  limb(st.front, ...spine(j), j.shoulder, j.neckTop);

  // Head.
  const [hx, hy] = at(j.head);
  const [nx, ny] = at(j.neckTop);
  const r = BONES.headR * st.scale * px;
  const tilt = Math.atan2(hx - nx, ny - hy);
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(hx, hy, r + rim, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = st.front;
  ctx.beginPath();
  ctx.arc(hx, hy, r, 0, Math.PI * 2);
  ctx.fill();
  if (st.band) band(ctx, hx, hy, r, st, tilt);
  if (r >= 4) face(ctx, hx, hy, r, st, tilt);
  // The hat sits on the head, also upside down.
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(tilt);
  ctx.translate(-hx, -hy);
  headgear(hx, hy, r);
  ctx.restore();

  overBody();
  bend(st.front, j.shoulder, j.elbowF, j.handF, 'handF');
  fist(st.front, j.handF, big('handF'));
}

/** The back bends: it leaves the hips upright and curves into the lean of the chest and neck. */
function spine(j: Joints): Vec[] {
  const dx = j.shoulder.x - j.hip.x;
  const dy = j.shoulder.y - j.hip.y;
  // How far the neck carries the curve on past the line of the back.
  const nx = j.head.x - j.shoulder.x;
  const ny = j.head.y - j.shoulder.y;
  const on = (dy * nx - dx * ny) / (Math.hypot(nx, ny) || 1);
  // Against the lean: folded forwards the back is round, thrown back it arches.
  const bow = -Math.max(-0.13, Math.min(0.13, dx * (dy >= 0 ? 0.24 : -0.24) + on * 0.12));
  const len = Math.hypot(dx, dy) || 1;
  const out: Vec[] = [];
  for (const u of [0, 0.25, 0.5, 0.75]) {
    const b = 4 * u * (1 - u) * bow;
    out.push({ x: j.hip.x + dx * u + (dy / len) * b, y: j.hip.y + dy * u - (dx / len) * b });
  }
  return out;
}

/** Headband with two tails that trail the movement. */
function band(ctx: CanvasRenderingContext2D, hx: number, hy: number, r: number, st: FigureStyle, tilt: number): void {
  const t = (st.time ?? 0) / 9;
  const pull = Math.min(1, Math.abs(st.speed ?? 0) / 5);
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(tilt);
  ctx.scale(st.facing * r, r);
  ctx.strokeStyle = st.band!;
  ctx.lineWidth = 0.34;
  ctx.beginPath();
  ctx.moveTo(-0.92, -0.38);
  ctx.lineTo(0.92, -0.38);
  ctx.stroke();
  ctx.lineWidth = 0.2;
  for (const k of [0, 1]) {
    const wave = Math.sin(t + k * 1.7) * 0.22;
    ctx.beginPath();
    ctx.moveTo(-0.95, -0.38);
    ctx.lineTo(-1.5, -0.3 + 0.25 * k + wave * 0.5 + (1 - pull) * 0.35);
    ctx.lineTo(-2.1 + (1 - pull) * 0.4, -0.35 + 0.4 * k - wave + (1 - pull) * 1);
    ctx.stroke();
  }
  ctx.restore();
}

/** Simple cartoon face: reads even when the head is a dozen pixels wide. */
function face(ctx: CanvasRenderingContext2D, hx: number, hy: number, r: number, st: FigureStyle, tilt: number): void {
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(tilt);
  ctx.scale(st.facing * r, r);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.15;
  const stroke = (...p: number[]) => {
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    ctx.stroke();
  };
  const eye = (x: number, big: number) => {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(x, -0.05, big, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(x + big * 0.35, -0.05, big * 0.5, 0, Math.PI * 2);
    ctx.fill();
  };
  const cross = (x: number) => { stroke(x - 0.15, -0.2, x + 0.15, 0.1); stroke(x + 0.15, -0.2, x - 0.15, 0.1); };
  const mouth = (open: number) => {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(0.35, 0.5, 0.2, open, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  const blink = ((st.time ?? 0) + Math.round(st.scale * 97)) % 170 < 6;
  switch (st.mood) {
    case 'ko': cross(0.12); cross(0.62); stroke(0.15, 0.55, 0.3, 0.45, 0.45, 0.58, 0.6, 0.48); break;
    case 'dizzy': eye(0.12, 0.24); eye(0.62, 0.14); stroke(0.1, 0.52, 0.25, 0.42, 0.4, 0.55, 0.55, 0.45); break;
    case 'hurt': eye(0.12, 0.25); eye(0.62, 0.25); mouth(0.24); break;
    case 'angry':
      eye(0.12, 0.2); eye(0.62, 0.2);
      stroke(-0.12, -0.42, 0.28, -0.22); stroke(0.85, -0.42, 0.5, -0.22);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0.1, 0.38, 0.55, 0.2);
      stroke(0.1, 0.48, 0.65, 0.48);
      break;
    case 'happy':
      stroke(0, 0, 0.12, -0.18, 0.26, 0); stroke(0.5, 0, 0.63, -0.18, 0.76, 0);
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(0.36, 0.32, 0.28, 0, Math.PI);
      ctx.fill();
      break;
    default:
      if (blink) { stroke(0, -0.05, 0.24, -0.05); stroke(0.5, -0.05, 0.74, -0.05); }
      else { eye(0.12, 0.19); eye(0.62, 0.19); }
      stroke(0.2, 0.46, 0.55, 0.46);
  }
  ctx.restore();
}
