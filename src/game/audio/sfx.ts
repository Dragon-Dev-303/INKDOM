/**
 * Original procedural sound effects (plan §4.12) — synthesised with the Web Audio API,
 * so there are no asset files and no licensing questions. Unlocks on the first user gesture.
 */
export type SfxName =
  | 'swingLight' | 'swingHeavy' | 'hitLight' | 'hitHeavy' | 'block' | 'guardBreak' | 'ko' | 'respawn'
  | 'captureTick' | 'contested' | 'captured' | 'held' | 'warning' | 'countdown' | 'horn' | 'click' | 'back' | 'jump' | 'command' | 'doorHit' | 'doorLocked' | 'doorUnlock' | 'doorBreak'
  | 'gunLight' | 'gunRapid' | 'gunHeavy' | 'gunSniper' | 'rocket' | 'explosion' | 'bonk' | 'boing' | 'glass' | 'crash' | 'hammer' | 'chopper' | 'engine' | 'truckHorn' | 'slip' | 'zap' | 'magic' | 'ice' | 'heal' | 'emote';

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private volume = 0.8;
  private sfxVolume = 0.9;
  private muted = false;
  /** Told about every sound, also when it cannot be heard (captions). */
  onPlay: ((name: SfxName) => void) | null = null;

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.5;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.applyGain();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setVolumes(master: number, sfx: number, muted: boolean): void {
    this.volume = master;
    this.sfxVolume = sfx;
    this.muted = muted;
    this.applyGain();
  }

  private applyGain() {
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume * this.sfxVolume * 0.5;
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
    this.master = null;
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, endFreq?: number, delay = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private burst(dur: number, freq: number, q: number, gain: number, endFreq?: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  play(name: SfxName, param = 0): void {
    this.onPlay?.(name);
    if (!this.ctx || this.muted) return;
    switch (name) {
      case 'swingLight': this.burst(0.12, 1800, 2, 0.25, 600); break;
      case 'swingHeavy': this.burst(0.22, 900, 1.5, 0.35, 250); break;
      case 'hitLight': this.tone(180, 0.1, 'triangle', 0.5, 80); this.burst(0.06, 2500, 1, 0.3); break;
      case 'hitHeavy': this.tone(120, 0.18, 'triangle', 0.7, 50); this.burst(0.1, 1500, 1, 0.45); break;
      case 'block': this.tone(1400, 0.12, 'square', 0.12, 900); this.tone(2100, 0.08, 'triangle', 0.1); break;
      case 'guardBreak': this.tone(700, 0.3, 'square', 0.18, 200); this.burst(0.15, 3000, 2, 0.3); break;
      case 'ko': this.tone(90, 0.35, 'sine', 0.8, 40); this.tone(440, 0.4, 'triangle', 0.2, 110); break;
      case 'respawn': this.tone(520, 0.12, 'sine', 0.2); this.tone(780, 0.16, 'sine', 0.2, undefined, 0.08); break;
      case 'captureTick': this.tone(400 + param * 600, 0.06, 'square', 0.08); break;
      case 'contested': this.tone(660, 0.12, 'square', 0.12); this.tone(520, 0.12, 'square', 0.12, undefined, 0.13); break;
      case 'captured': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.25, undefined, i * 0.11)); break;
      case 'held': [392, 330, 262].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.25, undefined, i * 0.14)); break;
      case 'warning': this.tone(880, 0.09, 'square', 0.12); break;
      case 'countdown': this.tone(600, 0.12, 'square', 0.15); break;
      case 'horn': this.tone(220, 0.5, 'sawtooth', 0.18); this.tone(330, 0.5, 'sawtooth', 0.12); break;
      case 'click': this.tone(900, 0.04, 'square', 0.08); break;
      case 'doorHit': this.tone(95, 0.14, 'triangle', 0.6, 55); this.burst(0.09, 500, 1.2, 0.4, 200); break;
      case 'doorLocked': this.tone(320, 0.1, 'square', 0.1, 220); this.tone(1900, 0.08, 'triangle', 0.08); break;
      case 'doorUnlock': this.tone(520, 0.07, 'square', 0.12); this.tone(780, 0.14, 'triangle', 0.2, undefined, 0.09); break;
      case 'doorBreak': this.tone(80, 0.4, 'sine', 0.8, 35); this.burst(0.45, 700, 0.8, 0.6, 150); break;
      case 'gunLight': this.burst(0.09, 1700, 0.7, 0.7, 350); this.tone(230, 0.07, 'square', 0.22, 70); break;
      case 'gunRapid': this.burst(0.05, 2300, 0.8, 0.45, 600); this.tone(260, 0.04, 'square', 0.14, 110); break;
      case 'gunHeavy': this.burst(0.26, 900, 0.5, 1, 140); this.tone(110, 0.2, 'sawtooth', 0.4, 40); break;
      case 'gunSniper': this.burst(0.32, 2600, 0.5, 0.9, 200); this.tone(170, 0.18, 'square', 0.35, 45); break;
      case 'rocket': this.burst(0.4, 500, 0.8, 0.7, 1800); break;
      case 'explosion': this.burst(0.5, 420, 0.4, 1.3, 60); this.tone(75, 0.5, 'sine', 1, 26); break;
      case 'bonk': this.tone(880, 0.35, 'triangle', 0.4, 820); this.tone(1320, 0.25, 'sine', 0.2); this.tone(200, 0.07, 'square', 0.25, 90); break;
      case 'glass': this.burst(0.3, 5200, 1.4, 0.5, 3000); this.tone(2600, 0.16, 'triangle', 0.16, 1700); this.tone(3400, 0.22, 'triangle', 0.1, 2200, 0.05); break;
      case 'crash': this.burst(0.25, 650, 0.8, 0.6, 180); this.tone(120, 0.2, 'triangle', 0.45, 50); break;
      case 'chopper': this.burst(0.07, 160, 0.9, 0.35, 70); break;
      case 'engine': this.tone(62, 0.12, 'sawtooth', 0.12, 48); break;
      case 'truckHorn': this.tone(233, 0.4, 'sawtooth', 0.16); this.tone(277, 0.4, 'sawtooth', 0.14); break;
      case 'slip': this.tone(1500, 0.38, 'sine', 0.3, 260); this.tone(90, 0.14, 'triangle', 0.5, 45, 0.36); break;
      case 'magic': [520, 780, 1170].forEach((f, i) => this.tone(f, 0.16, 'sine', 0.13, f * 1.5, i * 0.045)); break;
      case 'ice': [2100, 2800, 3500].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.1, f * 0.8, i * 0.03)); this.burst(0.18, 5200, 3, 0.2, 7000); break;
      case 'heal': [440, 554, 659, 880].forEach((f, i) => this.tone(f, 0.22, 'sine', 0.1, f, i * 0.07)); break;
      case 'zap': for (let i = 0; i < 4; i++) this.tone(1800 - i * 260, 0.06, 'sawtooth', 0.16, 300, i * 0.05); this.burst(0.25, 4200, 2, 0.35, 1500); break;
      case 'emote': this.tone(660, 0.07, 'sine', 0.2, 990); this.tone(1320, 0.09, 'sine', 0.14, undefined, 0.07); break;
      case 'hammer': this.tone(1250, 0.05, 'triangle', 0.14, 900); this.burst(0.04, 900, 1.2, 0.2, 400); break;
      case 'boing': this.tone(160, 0.12, 'sine', 0.45, 520); this.tone(520, 0.2, 'sine', 0.25, 240, 0.12); break;
      case 'back': this.tone(500, 0.05, 'square', 0.08, 300); break;
      case 'jump': this.tone(300, 0.08, 'sine', 0.08, 500); break;
      case 'command': this.tone(700, 0.06, 'triangle', 0.15); this.tone(1050, 0.08, 'triangle', 0.15, undefined, 0.06); break;
    }
  }
}
