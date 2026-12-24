import WebSocket from 'ws';
import { encodeInputPacket, SnapshotDecoder } from '@/game/net/binary';
import { PROTOCOL_VERSION, type ServerMsg } from '@/game/net/protocol';

/** A scripted protocol client that records every server message. */
export class Client {
  ws: WebSocket;
  msgs: ServerMsg[] = [];
  private snapshots = new SnapshotDecoder();
  private opened: Promise<void>;
  private waiters: { pred: (m: ServerMsg) => boolean; done: (m: ServerMsg) => void }[] = [];
  constructor(port: number, readonly token: string) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    this.opened = new Promise<void>((r) => this.ws.once('open', () => r()));
    this.ws.on('message', (d, isBinary) => {
      const snap = isBinary ? this.snapshots.decode(d as Buffer) : null;
      if (isBinary && !snap) throw new Error('unreadable snapshot');
      const m = snap ? { t: 'snap' as const, ...snap } : (JSON.parse(d.toString()) as ServerMsg);
      this.msgs.push(m);
      this.waiters = this.waiters.filter((w) => (w.pred(m) ? (w.done(m), false) : true));
    });
  }
  open() { return this.opened; }
  send(m: unknown) { this.ws.send(JSON.stringify(m)); }
  wait<T extends ServerMsg['t']>(t: T, pred: (m: Extract<ServerMsg, { t: T }>) => boolean = () => true, ms = 8000): Promise<Extract<ServerMsg, { t: T }>> {
    const found = this.msgs.find((m) => m.t === t && pred(m as Extract<ServerMsg, { t: T }>));
    if (found) return Promise.resolve(found as Extract<ServerMsg, { t: T }>);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout waiting for ${t}`)), ms);
      this.waiters.push({ pred: (m) => m.t === t && pred(m as Extract<ServerMsg, { t: T }>), done: (m) => { clearTimeout(timer); resolve(m as Extract<ServerMsg, { t: T }>); } });
    });
  }
  input(seq: number, bits: number) { this.ws.send(encodeInputPacket(seq, bits)); }
  async hello() {
    await this.open();
    this.send({ t: 'hello', v: PROTOCOL_VERSION, token: this.token });
    return this.wait('welcome');
  }
  close() { this.ws.close(); }
}
