// Plays real matches against a running game server that allows guests (npm run dev:server / npm run lan):
//   npx tsx scripts/online-smoke.ts [ws://127.0.0.1:3001/ws] [mode] [players per team] [rooms] [seconds]
// Fills every seat of every room, moves and punches, then reports speed: update rate and gaps, ping, traffic.
import { encodeInputPacket, SnapshotDecoder } from '../src/game/net/binary';
import { encodeInput } from '../src/game/net/codec';
import { isModeId } from '../src/game/modes/registry';
import { PROTOCOL_VERSION, type ServerMsg } from '../src/game/net/protocol';
import { EMPTY_INPUT } from '../src/game/sim/types';

const [url = 'ws://127.0.0.1:3001/ws', mode = 'siege', perTeam = '1', roomCount = '1', seconds = '5'] = process.argv.slice(2);
if (!isModeId(mode)) throw new Error(`unknown mode ${mode}`);

class Bot {
  ws = new WebSocket(url);
  msgs: ServerMsg[] = [];
  gaps: number[] = [];
  pings: number[] = [];
  bytes = 0;
  lost = 0;
  private last = 0;
  private dec = new SnapshotDecoder();
  constructor(n: number) {
    this.ws.binaryType = 'arraybuffer';
    this.ws.onopen = () => this.send({ t: 'hello', v: PROTOCOL_VERSION, token: null, guest: `smoke-test-guest-${n}-${process.pid}`, name: `Bot ${n}` });
    this.ws.onmessage = (e) => {
      if (typeof e.data === 'string') {
        const m = JSON.parse(e.data) as ServerMsg;
        if (m.t === 'pong') this.pings.push(performance.now() - m.c);
        else this.msgs.push(m);
        return;
      }
      const now = performance.now();
      if (this.last) this.gaps.push(now - this.last);
      this.last = now;
      this.bytes += (e.data as ArrayBuffer).byteLength;
      if (!this.dec.decode(new Uint8Array(e.data as ArrayBuffer))) this.lost++;
    };
  }
  send(m: unknown) { this.ws.send(JSON.stringify(m)); }
  async wait<T extends ServerMsg['t']>(t: T, ok: (m: Extract<ServerMsg, { t: T }>) => boolean = () => true): Promise<Extract<ServerMsg, { t: T }>> {
    for (const t0 = Date.now(); Date.now() - t0 < 20_000; await new Promise((r) => setTimeout(r, 20))) {
      const m = this.msgs.find((x) => x.t === t && ok(x as Extract<ServerMsg, { t: T }>));
      if (m) return m as Extract<ServerMsg, { t: T }>;
      const err = this.msgs.find((x) => x.t === 'error');
      if (err?.t === 'error') throw new Error(err.message);
    }
    throw new Error(`no "${t}" from ${url}`);
  }
}

const pct = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * p)]?.toFixed(1);

async function room(n: number): Promise<Bot[]> {
  const host = new Bot(n * 100);
  await host.wait('welcome');
  host.send({ t: 'room.create', mode, open: true, name: `Room ${n}`, settings: { slotsPerTeam: Number(perTeam) } });
  const { room: r } = await host.wait('room');
  const all = [host, ...Array.from({ length: r.seats.length - 1 }, (_, i) => new Bot(n * 100 + i + 1))];
  for (const b of all.slice(1)) { await b.wait('welcome'); b.send({ t: 'room.join', code: r.code }); }
  await host.wait('room', (m) => m.room.seats.every((s) => s));
  for (const b of all) b.send({ t: 'room.update', ready: true });
  await Promise.all(all.map((b) => b.wait('start')));
  return all;
}

async function main() {
  const bots = (await Promise.all(Array.from({ length: Number(roomCount) }, (_, i) => room(i + 1)))).flat();
  await new Promise((r) => setTimeout(r, 1000));
  for (const b of bots) { b.gaps = []; b.bytes = 0; }
  let seq = 0;
  let next = performance.now();
  const keys = setInterval(() => {
    for (; next <= performance.now(); next += 1000 / 60) {
      seq++;
      bots.forEach((b, i) => {
        b.ws.send(encodeInputPacket(seq, encodeInput({ ...EMPTY_INPUT, right: (seq + i * 40) % 200 < 120, left: (seq + i * 40) % 200 > 150, punchPressed: (seq + i) % 25 === 0 })) as Uint8Array<ArrayBuffer>);
        if (seq % 30 === i % 30) b.send({ t: 'ping', c: performance.now() });
      });
    }
  }, 4);
  const secs = Number(seconds);
  await new Promise((r) => setTimeout(r, secs * 1000));
  clearInterval(keys);
  const gaps = bots.flatMap((b) => b.gaps);
  const lost = bots.reduce((n, b) => n + b.lost, 0);
  console.log(`${lost ? 'FAIL' : 'PASS'} ${mode}: ${roomCount} room(s), ${bots.length} players, ${(gaps.length / bots.length / secs).toFixed(1)} updates/s`
    + ` · gap median ${pct(gaps, 0.5)} / 99% ${pct(gaps, 0.99)} ms · ping median ${pct(bots.flatMap((b) => b.pings), 0.5)} / 99% ${pct(bots.flatMap((b) => b.pings), 0.99)} ms`
    + ` · ${(bots.reduce((n, b) => n + b.bytes, 0) / bots.length / secs / 1000).toFixed(1)} KB/s per player${lost ? ` · ${lost} unreadable` : ''}`);
  process.exit(lost ? 1 : 0);
}
main().catch((e: Error) => { console.log(`FAIL ${e.message}`); process.exit(1); });
