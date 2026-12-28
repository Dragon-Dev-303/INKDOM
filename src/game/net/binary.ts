/**
 * Binary packets for the two message kinds sent many times a second (docs/ONLINE.md):
 * - input (browser → server): one frame of key bits and the mouse direction, 4 to 11 bytes;
 * - snapshot (server → browser): only what changed since the previous snapshot, as small integers.
 * A WebSocket delivers in order, so both ends keep the last snapshot and a packet is a difference
 * against it. A "key" packet stands alone: for a new connection, or one that skipped a snapshot.
 * Pure functions and classes: no browser or Node APIs beyond typed arrays.
 */
import type { GameEvent } from '../sim/types';
import { FIGHTER_SCALE, INPUT_LIMIT, OWN_SCALE } from './codec';
import type { EncodedState, OwnState } from './protocol';

export const PACKET = { DELTA: 1, KEY: 2, INPUT: 3 } as const;

// ---------------- byte buffers ----------------
class Writer {
  private buf: Uint8Array;
  private n = 0;
  constructor(size = 64) { this.buf = new Uint8Array(size); }
  private room(k: number) {
    if (this.n + k <= this.buf.length) return;
    const next = new Uint8Array(Math.max(this.buf.length * 2, this.n + k));
    next.set(this.buf);
    this.buf = next;
  }
  byte(v: number) { this.room(1); this.buf[this.n++] = v; }
  /** Unsigned integer below 2^49, 7 bits per byte. */
  uint(v: number) {
    this.room(7);
    while (v > 127) { this.buf[this.n++] = (v % 128) | 128; v = Math.floor(v / 128); }
    this.buf[this.n++] = v;
  }
  /** Signed integer: small values of either sign stay short. */
  int(v: number) { this.uint(v >= 0 ? v * 2 : -v * 2 - 1); }
  bytes(b: Uint8Array) { this.room(b.length); this.buf.set(b, this.n); this.n += b.length; }
  done(): Uint8Array { return this.buf.slice(0, this.n); }
}

class Reader {
  private p = 0;
  constructor(private b: Uint8Array) {}
  byte(): number {
    if (this.p >= this.b.length) throw new RangeError('packet too short');
    return this.b[this.p++];
  }
  uint(): number {
    let v = 0;
    for (let k = 1, i = 0; i < 7; i++, k *= 128) {
      const c = this.byte();
      v += (c & 127) * k;
      if (c < 128) return v;
    }
    throw new RangeError('number too long');
  }
  int(): number { const v = this.uint(); return v % 2 ? -(v + 1) / 2 : v / 2; }
  bytes(n: number): Uint8Array {
    if (this.p + n > this.b.length) throw new RangeError('packet too short');
    return this.b.subarray(this.p, (this.p += n));
  }
}

// ---------------- input ----------------
export function encodeInputPacket(seq: number, bits: number): Uint8Array {
  const w = new Writer();
  w.byte(PACKET.INPUT); w.uint(seq); w.uint(bits);
  return w.done();
}

export function decodeInputPacket(b: Uint8Array): { seq: number; bits: number } | null {
  try {
    const r = new Reader(b);
    if (r.byte() !== PACKET.INPUT) return null;
    const seq = r.uint();
    const bits = r.uint();
    return bits < INPUT_LIMIT ? { seq, bits } : null;
  } catch {
    return null;
  }
}

// ---------------- rows ----------------
type Rows = readonly (readonly number[])[];
interface GroupSpec {
  /** Multiplier per column before rounding to an integer (one number = every column). */
  scale: number | readonly number[];
  /** Columns that normally move by this much per tick, so running timers cost nothing. */
  rate?: Readonly<Record<number, number>>;
  /** Columns that change most often come first, which keeps the change mask short. */
  first?: readonly number[];
}

const BODY: readonly GroupSpec[] = [
  { scale: [1, 1, 1, 1, 1, 1000, 1, 1000, 1, 1, 1], rate: { 0: 1, 3: 1, 4: -1 } }, // m
  { scale: 10 }, // score
  { scale: 1 }, // squad orders
  { scale: [1000, 1000, 1, 1, 1] }, // flags
  { scale: [1, 1, 1000, 1] }, // zones
  { scale: [1, 10, 1] }, // doors
  { scale: [1, 1, 1, 1000, 1000, 10, 10, 1] }, // shots
  { scale: 1 }, // reserves
  { scale: 1 }, // added bots
  { scale: 1 }, // building damage
  { scale: [1, 1, 10, 10] }, // wallets
  { scale: 1, rate: { 0: -1 } }, // trap time
  { scale: 1 }, // trap points and choice per player
  { scale: [1, 1, 1000, 1000, 10, 1, 1, 1] }, // traps
  { scale: [1000, 1000, 1] }, // drones
  { scale: 1 }, // gear
  { scale: 1, rate: { 2: -1 } }, // rounds
  { scale: 1 }, // weapons per player in round matches
  { scale: [1, 1000, 1000, 1, 1, 1] }, // mounted guns
  { scale: FIGHTER_SCALE, rate: { 9: 1 }, first: [0, 23, 2, 9, 19, 1, 3] }, // fighters
];
const OWN: readonly GroupSpec[] = [
  { scale: OWN_SCALE, rate: { 0: 1 }, first: [0, 1, 3, 4] },
  { scale: 1 }, // recent presses
];

const LIMIT = 1e9;
const scaleOf = (g: GroupSpec, i: number) => (typeof g.scale === 'number' ? g.scale : g.scale[i] ?? 1);
const quantize = (g: GroupSpec, rows: Rows): number[][] => rows.map((r) => r.map((v, i) => {
  const q = Math.round(v * scaleOf(g, i));
  return Number.isNaN(q) ? 0 : Math.max(-LIMIT, Math.min(LIMIT, q));
}));
const order = (g: GroupSpec, width: number): number[] => {
  const first = (g.first ?? []).filter((i) => i < width);
  return [...first, ...Array.from({ length: width }, (_, i) => i).filter((i) => !first.includes(i))];
};
const ORDERS = new Map<GroupSpec, number[]>();
function orderOf(g: GroupSpec, width: number): number[] {
  let o = ORDERS.get(g);
  if (!o || o.length !== width) { o = order(g, width); ORDERS.set(g, o); }
  return o;
}

/** Write `now` as a difference to `was` (null = nothing known) `dt` ticks later. */
function writeGroups(w: Writer, specs: readonly GroupSpec[], now: readonly number[][][], was: readonly number[][][] | null, dt: number) {
  const parts: { i: number; w: Writer }[] = [];
  specs.forEach((g, gi) => {
    const rows = now[gi];
    const old = was?.[gi] ?? [];
    const width = rows[0]?.length ?? 0;
    const p = new Writer();
    let changed = rows.length !== old.length;
    p.uint(rows.length);
    if (rows.length) p.uint(width);
    const ord = orderOf(g, width);
    rows.forEach((r, ri) => {
      const base = old[ri]?.length === width ? old[ri] : null;
      let mask = 0;
      const deltas: number[] = [];
      ord.forEach((c, bit) => {
        const d = r[c] - (base ? base[c] + (g.rate?.[c] ?? 0) * dt : 0);
        if (d) { mask += 2 ** bit; deltas.push(d); }
      });
      if (mask) changed = true;
      p.uint(mask);
      for (const d of deltas) p.int(d);
    });
    // Running timers count as "unchanged", so the reader has to advance them for skipped groups too.
    if (changed) parts.push({ i: gi, w: p });
  });
  w.uint(parts.reduce((m, p) => m | (1 << p.i), 0));
  for (const p of parts) w.bytes(p.w.done());
}

function readGroups(r: Reader, specs: readonly GroupSpec[], was: readonly number[][][] | null, dt: number): number[][][] {
  const present = r.uint();
  return specs.map((g, gi) => {
    const old = was?.[gi] ?? [];
    const advance = (row: readonly number[]) => row.map((v, c) => v + (g.rate?.[c] ?? 0) * dt);
    if (!(present & (1 << gi))) return old.map(advance);
    const count = r.uint();
    if (count > 512) throw new RangeError('too many rows');
    const width = count ? r.uint() : 0;
    if (width > 32) throw new RangeError('row too wide');
    const ord = orderOf(g, width);
    return Array.from({ length: count }, (_, ri) => {
      const row = old[ri]?.length === width ? advance(old[ri]) : new Array<number>(width).fill(0);
      const mask = r.uint();
      ord.forEach((c, bit) => { if (Math.floor(mask / 2 ** bit) % 2) row[c] += r.int(); });
      return row;
    });
  });
}

// ---------------- snapshots ----------------
const bodyRows = (s: EncodedState): number[][][] => {
  const o = s.o ?? { sc: [], sq: [] };
  const one = (r: number[] | undefined) => (r?.length ? [r] : []);
  return [[s.m], one(o.sc), one(o.sq), o.fl ?? [], o.zn ?? [], o.dr ?? [], o.sh ?? [], o.rs ?? [], o.ad ?? [], o.pt ?? [], o.wl ?? [], one(o.pp), o.pq ?? [], o.tr ?? [], o.dn ?? [], o.gr ?? [], one(o.rd), o.rw ?? [], o.mg ?? [], s.f]
    .map((rows, i) => quantize(BODY[i], rows));
};
const real = (g: GroupSpec, rows: number[][]) => rows.map((r) => r.map((v, i) => v / scaleOf(g, i)));

function toState(rows: number[][][]): EncodedState {
  const [m, sc, sq, fl, zn, dr, sh, rs, ad, pt, wl, pp, pq, tr, dn, gr, rd, rw, mg, f] = rows.map((r, i) => real(BODY[i], r));
  return { m: m[0] ?? [], f, o: { sc: sc[0] ?? [], sq: sq[0] ?? [], fl, zn, dr, sh, rs, ad, pt, wl, pp: pp[0], pq, tr, dn, gr, rd: rd[0], rw, mg } };
}

const short = (_: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);

/** What one connection has received so far; `null` own rows = it needs a key packet. */
export interface Receiver { own: number[][][] | null }

/** Server side: encodes each snapshot once and adds every player's private part. */
export class SnapshotEncoder {
  private rows: number[][][] | null = null;
  private was: number[][][] | null = null;
  private dt = 0;
  private tick = 0;
  private events = new Uint8Array(0);
  private delta: Uint8Array | null = null;
  private key: Uint8Array | null = null;

  /** Load the next snapshot; then call `packet` for each connection. */
  next(tick: number, s: EncodedState, events: readonly GameEvent[]): void {
    this.was = this.rows;
    this.rows = bodyRows(s);
    this.dt = tick - this.tick;
    this.tick = tick;
    this.events = events.length ? new TextEncoder().encode(JSON.stringify(events, short)) : new Uint8Array(0);
    this.delta = this.key = null;
  }

  private body(key: boolean): Uint8Array {
    const w = new Writer(1024);
    w.byte(key ? PACKET.KEY : PACKET.DELTA);
    if (key) w.uint(this.tick); else w.uint(this.dt);
    writeGroups(w, BODY, this.rows!, key ? null : this.was, key ? 0 : this.dt);
    w.uint(this.events.length);
    w.bytes(this.events);
    return w.done();
  }

  packet(to: Receiver, own: OwnState): Uint8Array {
    const key = !to.own || !this.was;
    const shared = key ? (this.key ??= this.body(true)) : (this.delta ??= this.body(false));
    const rows = [quantize(OWN[0], [own.v]), quantize(OWN[1], own.log)];
    const w = new Writer(1024);
    w.bytes(shared);
    writeGroups(w, OWN, rows, key ? null : to.own, key ? 0 : this.dt);
    to.own = rows;
    return w.done();
  }
}

export interface DecodedSnapshot { tick: number; s: EncodedState; ev: GameEvent[]; own: OwnState }

/** Browser side: one per connection. Returns null for anything it cannot use. */
export class SnapshotDecoder {
  private rows: number[][][] | null = null;
  private own: number[][][] | null = null;
  private tick = 0;

  decode(b: Uint8Array): DecodedSnapshot | null {
    try {
      const r = new Reader(b);
      const kind = r.byte();
      const key = kind === PACKET.KEY;
      if (!key && (kind !== PACKET.DELTA || !this.rows)) return null;
      const t = r.uint();
      const dt = key ? 0 : t;
      const rows = readGroups(r, BODY, key ? null : this.rows, dt);
      const n = r.uint();
      const ev = n ? (JSON.parse(new TextDecoder().decode(r.bytes(n))) as GameEvent[]) : [];
      const own = readGroups(r, OWN, key ? null : this.own, dt);
      this.rows = rows;
      this.own = own;
      this.tick = key ? t : this.tick + dt;
      return { tick: this.tick, s: toState(rows), ev, own: { v: real(OWN[0], own[0])[0] ?? [], log: own[1] } };
    } catch {
      // A broken packet: wait for the next key packet.
      this.rows = null;
      return null;
    }
  }
}
