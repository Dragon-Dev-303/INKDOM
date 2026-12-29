import { encodeInputPacket, SnapshotDecoder } from './binary';
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from './protocol';

export type ConnectionState = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';

/**
 * Browser WebSocket client for the game server: hello handshake, typed messages, RTT pings,
 * automatic reconnect with backoff (the server restores the player's seat by user id).
 */
export class OnlineClient {
  state: ConnectionState = 'idle';
  rtt = 0;
  private ws: WebSocket | null = null;
  private listeners = new Set<(m: ServerMsg) => void>();
  private stateListeners = new Set<(s: ConnectionState) => void>();
  private retries = 0;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private wantOpen = false;

  /** `about` = extra hello fields: guest id, nickname, career level. */
  constructor(private url: string, private getToken: () => Promise<string | null>, private about: () => { guest?: string; name?: string; level?: number } = () => ({})) {}

  on(fn: (m: ServerMsg) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onState(fn: (s: ConnectionState) => void): () => void {
    this.stateListeners.add(fn);
    return () => this.stateListeners.delete(fn);
  }

  private setState(s: ConnectionState) {
    this.state = s;
    this.stateListeners.forEach((l) => l(s));
  }

  connect(): void {
    this.wantOpen = true;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    this.setState(this.retries > 0 ? 'reconnecting' : 'connecting');
    const ws = new WebSocket(this.url);
    ws.binaryType = 'arraybuffer';
    const snapshots = new SnapshotDecoder();
    this.ws = ws;
    ws.onopen = async () => {
      const token = await this.getToken();
      ws.send(JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, token, ...this.about() } satisfies ClientMsg));
    };
    ws.onmessage = (e) => {
      if (e.data instanceof ArrayBuffer) {
        const snap = snapshots.decode(new Uint8Array(e.data));
        if (snap) this.listeners.forEach((l) => l({ t: 'snap', ...snap }));
        return;
      }
      let m: ServerMsg;
      try {
        m = JSON.parse(String(e.data)) as ServerMsg;
      } catch {
        return;
      }
      if (m.t === 'welcome') {
        this.retries = 0;
        this.setState('open');
        this.startPing();
      }
      if (m.t === 'pong') this.rtt = this.rtt ? this.rtt * 0.7 + (performance.now() - m.c) * 0.3 : performance.now() - m.c;
      if (m.t === 'error' && ['unauthorized', 'bad_version', 'replaced', 'banned', 'kicked'].includes(m.code)) this.wantOpen = false;
      this.listeners.forEach((l) => l(m));
    };
    ws.onclose = () => {
      this.stopPing();
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.wantOpen && this.retries < 8) {
        this.retries++;
        this.setState('reconnecting');
        setTimeout(() => this.connect(), Math.min(8000, 500 * 2 ** (this.retries - 1)));
      } else {
        this.setState('closed');
      }
    };
  }

  send(m: ClientMsg): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  /** One tick of keys, as a 4 to 6 byte packet. */
  sendInput(seq: number, bits: number): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(encodeInputPacket(seq, bits) as Uint8Array<ArrayBuffer>);
  }

  private startPing() {
    this.stopPing();
    this.send({ t: 'ping', c: performance.now() });
    this.pingTimer = setInterval(() => this.send({ t: 'ping', c: performance.now() }), 2000);
  }

  private stopPing() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  close(): void {
    this.wantOpen = false;
    this.stopPing();
    this.ws?.close();
    this.ws = null;
    this.setState('closed');
  }
}

const isLocalhost = (host: string) => host === 'localhost' || host === '127.0.0.1' || host === '[::1]';

/** Is this page served from a computer on the same home or office network? */
export function isLanHost(host: string): boolean {
  return isLocalhost(host) || !host.includes('.') || host.endsWith('.local')
    || /^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)[\d.]+$/.test(host);
}

/**
 * Where the game server is. Pages opened from a home network use the computer that serves them;
 * the internet site uses NEXT_PUBLIC_GAME_SERVER_URL. Null = internet play is not set up yet.
 */
export function gameServerUrl(host: string, env = process.env.NEXT_PUBLIC_GAME_SERVER_URL): string | null {
  if (env && (isLocalhost(host) || !isLanHost(host))) return env;
  return isLanHost(host) ? `ws://${host}:3001/ws` : null;
}
