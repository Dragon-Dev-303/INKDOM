/**
 * What one player sees of an online match (docs/ONLINE.md, "Speed"):
 * - their own fighter moves at once: every key press is applied locally, and each snapshot replaces
 *   the fighter with the server's version plus the presses the server had not used yet;
 * - everybody else is drawn a moment in the past, between two snapshots, so an uneven connection
 *   stays smooth. That moment is as short as the connection allows and adapts all the time.
 * The server alone decides hits, damage, KOs and results.
 */
import { addPlayer, createMatch, predictFighter } from '../sim/match';
import type { Fighter, GameEvent, InputFrame, MatchPhase, MatchState, PlayerSlot } from '../sim/types';
import { applyFighter, applyGear, applyGuns, applyOwn, applySnapshot, settle } from './codec';
import { SIM_HZ, type ServerMsg } from './protocol';

type Start = Extract<ServerMsg, { t: 'start' }>;
type Snap = Extract<ServerMsg, { t: 'snap' }>;

const TICK_MS = 1000 / SIM_HZ;
/** Presses the server has not confirmed; beyond this the connection is down and the fighter waits. */
const MAX_PENDING = 60;
/** Farther than this is a respawn, not a correction. */
const TELEPORT_M = 3;
/** Corrections of the own fighter fade out with this time constant. */
const ERROR_FADE_MS = 70;
const CLOCK_SAMPLES = 90;
const MAX_DELAY_MS = 250;
const OWN_EVENTS: readonly GameEvent['type'][] = ['JUMP', 'ATTACK_START', 'DODGE', 'SHOT', 'PICKUP'];

export class OnlineView {
  readonly state: MatchState;
  /** Fighter id of this player's boss; -1 = only watching. */
  readonly meId: number;
  private seq = 0;
  private pending: { seq: number; frame: InputFrame }[] = [];
  private waiting: Snap[] = [];
  private shownTick = -1;
  private beforeTick = -1;
  private localTick = 0;
  private phase: MatchPhase = 'COUNTDOWN';
  private error = { x: 0, y: 0 };
  private errorAt = 0;
  private played: { type: GameEvent['type']; tick: number }[] = [];
  private samples: number[] = [];
  private offset: number | null = null;
  private lastTick = -1;
  private every = 2;

  constructor(start: Start) {
    this.state = createMatch(start.config, start.seed);
    this.state.timeLeftTicks = start.timeLeftTicks;
    this.meId = this.state.fighters.findIndex((f) => f.isBoss && f.playerIndex === start.you);
  }

  get me(): Fighter { return this.state.fighters[this.meId]; }
  /** How far in the past the other fighters are drawn (ms). */
  get delayMs(): number { return this.offset === null ? 0 : this.offset - Math.min(...this.samples); }

  /** Somebody entered the match (the server's `joined`). */
  joined(slot: number, player: PlayerSlot): void {
    if (slot === this.state.config.players.length) addPlayer(this.state, player);
  }

  /** One 60 Hz tick of the local keyboard. Returns the input to send and the effects to play now. */
  input(frame: InputFrame): { seq: number; events: GameEvent[] } {
    const seq = this.seq++;
    this.pending.push({ seq, frame });
    if (this.pending.length > MAX_PENDING) {
      this.pending.shift();
      return { seq, events: [] };
    }
    const all: GameEvent[] = [];
    this.predict(frame, all);
    const events = all.filter((e) => OWN_EVENTS.includes(e.type));
    for (const e of events) this.played.push({ type: e.type, tick: this.localTick });
    return { seq, events };
  }

  private predict(frame: InputFrame, events: GameEvent[]) {
    predictFighter({ ...this.state, tick: this.localTick, phase: this.phase }, this.me, frame, events);
    this.localTick++;
  }

  /** A snapshot arrived: correct the own fighter now, keep the rest for its moment. */
  receive(m: Snap, now: number): void {
    this.syncClock(m.tick, now);
    this.phase = this.state.phase === 'ENDED' ? 'ENDED' : m.s.m[1] === 1 ? 'PLAYING' : m.s.m[1] === 2 ? 'ENDED' : 'COUNTDOWN';
    const me = this.me;
    const row = m.s.f[this.meId];
    if (row) {
      const old = this.pose(now);
      applyFighter(me, row);
      applyOwn(me, m.own);
      applyGear(this.state, m.s, (id) => id === this.meId);
      applyGuns(this.state, m.s);
      me.prevPos = { ...me.pos };
      const ack = m.own.v[0] ?? -1;
      this.pending = this.pending.filter((p) => p.seq > ack);
      this.localTick = m.tick;
      for (const p of this.pending) this.predict(p.frame, []);
      const dx = old.x - me.pos.x;
      const dy = old.y - me.pos.y;
      this.error = Math.hypot(dx, dy) > TELEPORT_M || this.shownTick < 0 ? { x: 0, y: 0 } : { x: dx, y: dy };
      this.errorAt = now;
    }
    this.waiting.push(m);
    // A hidden tab draws nothing: catch up quietly instead of replaying half a minute later.
    while (this.waiting.length > 40) this.show(this.waiting.shift()!);
  }

  /** Own position at the current tick, including the part of the last correction still fading out. */
  private pose(now: number): { x: number; y: number } {
    const k = Math.exp(-(now - this.errorAt) / ERROR_FADE_MS);
    return { x: this.me.pos.x + this.error.x * k, y: this.me.pos.y + this.error.y * k };
  }

  private syncClock(tick: number, now: number) {
    if (this.lastTick >= 0 && tick > this.lastTick) this.every = Math.min(this.every + 0.1, tick - this.lastTick);
    this.lastTick = tick;
    this.samples.push(now - tick * TICK_MS);
    if (this.samples.length > CLOCK_SAMPLES) this.samples.shift();
    const sorted = [...this.samples].sort((a, b) => a - b);
    const jitter = sorted[Math.floor((sorted.length - 1) * 0.95)] - sorted[0];
    const target = sorted[0] + Math.min(MAX_DELAY_MS, this.every * TICK_MS + jitter);
    if (this.offset === null || Math.abs(target - this.offset) > MAX_DELAY_MS) this.offset = target;
    // Grow quickly when packets come late, shrink slowly.
    else this.offset += (target - this.offset) * (target > this.offset ? 0.2 : 0.03);
  }

  private show(m: Snap) {
    const known = this.state.fighters.length;
    applySnapshot(this.state, m.s, this.meId);
    this.beforeTick = this.shownTick;
    this.shownTick = m.tick;
    if (this.beforeTick < 0) settle(this.state);
    for (const f of this.state.fighters) {
      if (f.id !== this.meId && (f.id >= known || Math.hypot(f.pos.x - f.prevPos.x, f.pos.y - f.prevPos.y) > TELEPORT_M)) f.prevPos = { ...f.pos };
    }
  }

  /** Bring the other fighters up to `now`. Returns the server events that become visible. */
  advance(now: number): GameEvent[] {
    if (this.offset === null) return [];
    const at = (now - this.offset) / TICK_MS;
    const out: GameEvent[] = [];
    while (this.waiting.length && (this.shownTick < 0 || at >= this.shownTick)) {
      const m = this.waiting.shift()!;
      this.show(m);
      this.played = this.played.filter((p) => p.tick > m.tick - 90);
      for (const e of m.ev) {
        if (OWN_EVENTS.includes(e.type) && (e as { fighter: number }).fighter === this.meId) {
          const i = this.played.findIndex((p) => p.type === e.type);
          if (i >= 0) { this.played.splice(i, 1); continue; } // already heard when the key was pressed
        }
        out.push(e);
      }
    }
    return out;
  }

  /** Position between the last two shown snapshots, 0..1. */
  alpha(now: number): number {
    if (this.offset === null || this.beforeTick < 0) return 1;
    const at = (now - this.offset) / TICK_MS;
    return Math.max(0, Math.min(1, (at - this.beforeTick) / Math.max(1, this.shownTick - this.beforeTick)));
  }

  /** Draw with the own fighter at its smoothed position; `tickAlpha` = progress of the local 60 Hz tick. */
  drawn(now: number, tickAlpha: number, draw: () => void): void {
    if (this.meId < 0) { draw(); return; }
    const me = this.me;
    const { pos, prevPos } = me;
    const p = this.pose(now);
    const back = 1 - tickAlpha;
    const at = { x: p.x - (pos.x - prevPos.x) * back, y: p.y - (pos.y - prevPos.y) * back };
    me.pos = at;
    me.prevPos = at;
    try { draw(); } finally { me.pos = pos; me.prevPos = prevPos; }
  }
}
