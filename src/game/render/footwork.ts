import { BONES, type Joints, type Vec } from './rig';

/**
 * Feet that stay where they were put. A planted foot keeps its place on the floor while the body
 * leans, lunges or is pushed about; when it is left too far behind it takes a quick step. Without
 * this the feet slide along with the body, as if on rails. Drawing only.
 */
interface Foot { x: number; from: number; since: number }
export interface Feet { F: Foot; B: Foot; tick: number }

const STEP_TICKS = 6;
/** How far a foot may be from where the pose wants it before it steps. */
const REACH = 0.16;
const LIFT = 0.13;

const place = (x: number): Foot => ({ x, from: x, since: -99 });

/** `at` = the fighter's world x; joints are in rig space (facing right). Moves knees and feet. */
export function plantFeet(mem: Feet | null, j: Joints, at: number, facing: 1 | -1, scale: number, tick: number): Feet {
  const want = { F: at + facing * j.footF.x, B: at + facing * j.footB.x };
  if (!mem || tick < mem.tick || tick - mem.tick > 6) return { F: place(want.F), B: place(want.B), tick };
  mem.tick = tick;
  const moving = (f: Foot) => tick - f.since < STEP_TICKS;
  for (const k of ['F', 'B'] as const) {
    const foot = mem[k];
    const other = mem[k === 'F' ? 'B' : 'F'];
    const off = Math.abs(want[k] - foot.x);
    if (moving(foot)) continue;
    // One foot at a time, unless the body is getting away.
    if (off > REACH * scale && (!moving(other) || off > 0.42 * scale)) { foot.from = foot.x; foot.since = tick; }
  }
  for (const k of ['F', 'B'] as const) {
    const foot = mem[k];
    let lift = 0;
    if (moving(foot)) {
      const u = (tick - foot.since + 1) / STEP_TICKS;
      foot.x = foot.from + (want[k] - foot.from) * u * u * (3 - 2 * u);
      lift = LIFT * scale * Math.sin(Math.PI * u) * Math.min(1, Math.abs(want[k] - foot.from) / (0.3 * scale));
    }
    const y = (k === 'F' ? j.footF : j.footB).y + lift;
    const [knee, end] = bendLeg(j.hip, { x: (foot.x - at) * facing, y }, scale);
    if (k === 'F') { j.kneeF = knee; j.footF = end; } else { j.kneeB = knee; j.footB = end; }
  }
  return mem;
}

/** Two-bone leg from the hip to `to`, knee forwards. Out of reach: stretched towards it. */
function bendLeg(hip: Vec, to: Vec, scale: number): [Vec, Vec] {
  const a = BONES.thigh * scale;
  const b = BONES.shin * scale;
  const dx = to.x - hip.x;
  const dy = to.y - hip.y;
  const real = Math.hypot(dx, dy) || 1e-6;
  const d = Math.max(0.12 * scale, Math.min(real, a + b - 1e-4));
  const u = { x: dx / real, y: dy / real };
  const along = (a * a - b * b + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a * a - along * along));
  return [{ x: hip.x + u.x * along - u.y * h, y: hip.y + u.y * along + u.x * h }, { x: hip.x + u.x * d, y: hip.y + u.y * d }];
}
