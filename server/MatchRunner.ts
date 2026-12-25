import { SnapshotEncoder } from '../src/game/net/binary';
import { decodeInput, encodeOwn, encodeState, heldOnly, PRESS_KEYS } from '../src/game/net/codec';
import { SIM_HZ, SNAPSHOT_EVERY_TICKS, type OwnState } from '../src/game/net/protocol';
import { bossForPlayer, computeResults, createMatch, isMatchOverForUi, stepMatch, type MatchResults } from '../src/game/sim/match';
import { EMPTY_INPUT, type GameEvent, type InputFrame, type MatchConfig, type MatchState } from '../src/game/sim/types';

const MAX_QUEUE = 6;
/** A queue that never empties for this long is pure delay: one frame of it is folded away. */
const DRAIN_TICKS = 45;
/** Held keys are repeated this long when a player's inputs stop arriving, then released. */
const HOLD_TICKS = 30;

export interface RunnerOptions { timerSeconds?: number; speed?: number; snapshotEvery?: number }

interface SeatInput {
  queue: { seq: number; frame: InputFrame }[];
  last: InputFrame;
  /** Last input the simulation has used; sent back so the player's browser can line up with it. */
  ack: number;
  starved: number;
  low: number;
}
const freshSeat = (): SeatInput => ({ queue: [], last: EMPTY_INPUT, ack: -1, starved: 0, low: Infinity });

/** Fold `from`'s button presses into `into`, so a dropped frame never loses a press. */
function mergePresses(into: InputFrame, from: InputFrame): InputFrame {
  const out = { ...into };
  for (const k of PRESS_KEYS) if (from[k]) (out as unknown as Record<string, boolean>)[k] = true;
  if (from.buy) out.buy = from.buy;
  return out;
}

// One timer drives every match in the process: hundreds of rooms do not need hundreds of timers.
const running = new Set<MatchRunner>();
let clock: ReturnType<typeof setInterval> | null = null;
function setRunning(r: MatchRunner, on: boolean) {
  if (on) running.add(r); else running.delete(r);
  if (running.size && !clock) {
    clock = setInterval(() => { const now = performance.now(); for (const m of [...running]) m.pump(now); }, 4);
  } else if (!running.size && clock) {
    clearInterval(clock);
    clock = null;
  }
}

/**
 * Authoritative match loop (INKDOM_v2_Plan.md §4.3): 60 Hz fixed-step simulation, one queued input
 * frame per seat per tick (jitter buffer, press edges never lost), 30 Hz snapshots with the events
 * since the previous snapshot. Disconnected seats are played by the AI.
 */
export class MatchRunner {
  readonly state: MatchState;
  private seats: SeatInput[];
  private pending: GameEvent[] = [];
  private encoder = new SnapshotEncoder();
  private acc = 0;
  private prev = 0;
  private finished = false;
  private speed: number;
  private every: number;

  constructor(
    config: MatchConfig,
    seed: number,
    /** A new snapshot is ready: ask the encoder for each connection's packet. */
    private onSnapshot: (enc: SnapshotEncoder) => void,
    private onEnd: (r: MatchResults) => void,
    opts: RunnerOptions = {},
  ) {
    this.state = createMatch(config, seed);
    this.seats = this.state.config.players.map(freshSeat);
    if (opts.timerSeconds) this.state.timeLeftTicks = Math.round(opts.timerSeconds * SIM_HZ);
    this.speed = opts.speed ?? 1;
    this.every = opts.snapshotEvery ?? SNAPSHOT_EVERY_TICKS;
  }

  start(): void {
    this.prev = performance.now();
    setRunning(this, true);
  }

  stop(): void {
    setRunning(this, false);
  }

  /** Queue an input frame for a seat; merges presses when the queue overflows. */
  pushInput(seat: number, bits: number, seq: number): void {
    const s = this.seats[seat];
    if (!s || seq <= (s.queue.at(-1)?.seq ?? s.ack)) return;
    s.queue.push({ seq, frame: decodeInput(bits) });
    if (s.queue.length > MAX_QUEUE) {
      const dropped = s.queue.shift()!;
      s.queue[0].frame = mergePresses(s.queue[0].frame, dropped.frame);
    }
  }

  setControlled(seat: number, human: boolean): void {
    const p = this.state.config.players[seat];
    if (!p) return;
    p.controller = human ? 'HUMAN' : 'CPU';
    this.seats[seat] = freshSeat();
  }

  /** The private part of a snapshot for one seat. */
  own(seat: number): OwnState {
    return encodeOwn(bossForPlayer(this.state, seat), this.seats[seat].ack);
  }

  pump(now: number): void {
    this.acc += Math.min(250, now - this.prev) * this.speed;
    this.prev = now;
    const step = 1000 / SIM_HZ;
    let n = 0;
    while (this.acc >= step && n < 20 && !this.finished) {
      this.acc -= step;
      this.tick();
      n++;
    }
  }

  private nextInput(s: SeatInput): InputFrame {
    const next = s.queue.shift();
    if (!next) {
      s.low = 0;
      return ++s.starved > HOLD_TICKS ? EMPTY_INPUT : heldOnly(s.last);
    }
    s.starved = 0;
    let frame = next.frame;
    s.ack = next.seq;
    s.low = Math.min(s.low, s.queue.length);
    if (this.state.tick % DRAIN_TICKS === 0) {
      // Left over from a network hiccup: without this the player would stay a few ticks behind forever.
      if (s.low >= 1 && s.queue.length) {
        const extra = s.queue.shift()!;
        frame = mergePresses(extra.frame, frame);
        s.ack = extra.seq;
      }
      s.low = Infinity;
    }
    s.last = frame;
    return frame;
  }

  tick(): void {
    const inputs = this.seats.map((s) => this.nextInput(s));
    const events: GameEvent[] = [];
    stepMatch(this.state, inputs, events);
    this.pending.push(...events);
    if (this.state.tick % this.every === 0 || events.some((e) => e.type === 'MATCH_END')) this.flush();
    if (!this.finished && isMatchOverForUi(this.state)) {
      this.finished = true;
      this.flush();
      this.stop();
      this.onEnd(computeResults(this.state));
    }
  }

  private flush() {
    this.encoder.next(this.state.tick, encodeState(this.state), this.pending);
    this.pending = [];
    this.onSnapshot(this.encoder);
  }
}
