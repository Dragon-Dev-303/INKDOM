/** Sound of the film: a small synthesised score at 120 beats a minute plus the sounds of the game itself. */
import { Sfx } from '@/game/audio/sfx';
import type { Sound } from './film';

const RATE = 48_000;
const note = (n: number) => 440 * 2 ** ((n - 69) / 12);

/** The instruments a song is written for. */
export interface Band {
  tone(t: number, f: number, len: number, type: OscillatorType, gain: number, to?: number, cut?: number, pan?: number): void;
  hiss(t: number, len: number, type: BiquadFilterType, f: number, gain: number, to?: number, rise?: boolean): void;
  kick(t: number, k?: number): void; snare(t: number): void; hat(t: number, k?: number): void;
  brass(t: number, notes: readonly number[], len: number, gain?: number): void;
  note(n: number): number;
}

export async function score(seconds: number, sounds: readonly Sound[], song: (b: Band) => void = opening): Promise<AudioBuffer> {
  const off = new OfflineAudioContext(2, RATE * seconds, RATE);
  const out = off.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 5; out.attack.value = 0.003; out.release.value = 0.12;
  const master = off.createGain(); master.gain.setValueAtTime(0.74, 0); master.gain.setValueAtTime(0.74, seconds - 0.35); master.gain.linearRampToValueAtTime(0, seconds - 0.02);
  out.connect(master).connect(off.destination);
  const music = off.createGain(); music.gain.value = 0.5; music.connect(out);
  const noise = off.createBuffer(1, RATE, RATE); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  const tone = (t: number, f: number, len: number, type: OscillatorType, gain: number, to?: number, cut?: number, pan = 0) => {
    const o = off.createOscillator(); const g = off.createGain(); const p = off.createStereoPanner(); p.pan.value = pan;
    o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    if (cut) { const l = off.createBiquadFilter(); l.type = 'lowpass'; l.frequency.setValueAtTime(cut, t); l.frequency.exponentialRampToValueAtTime(cut * 0.35, t + len); l.Q.value = 4; o.connect(l).connect(g); } else o.connect(g);
    g.connect(p).connect(music); o.start(t); o.stop(t + len + 0.02);
  };
  const hiss = (t: number, len: number, type: BiquadFilterType, f: number, gain: number, to?: number, rise = false) => {
    const s = off.createBufferSource(); s.buffer = noise; s.loop = true; const l = off.createBiquadFilter(); l.type = type; l.frequency.setValueAtTime(f, t); if (to) l.frequency.exponentialRampToValueAtTime(to, t + len);
    const g = off.createGain(); if (rise) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + len); g.gain.linearRampToValueAtTime(0, t + len + 0.01); } else { g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); }
    s.connect(l).connect(g).connect(music); s.start(t); s.stop(t + len + 0.03);
  };
  const kick = (t: number, k = 1) => { tone(t, 165, 0.28, 'sine', 1.1 * k, 38); hiss(t, 0.02, 'highpass', 3000, 0.3 * k); };
  const snare = (t: number) => { hiss(t, 0.2, 'bandpass', 1900, 0.9); tone(t, 210, 0.12, 'triangle', 0.5, 120); };
  const hat = (t: number, k = 1) => hiss(t, 0.045, 'highpass', 8200, 0.22 * k);
  const brass = (t: number, notes: readonly number[], len: number, gain = 0.2) => notes.forEach((n, i) => { for (const de of [-0.006, 0.006]) tone(t, note(n) * (1 + de), len, 'sawtooth', gain, undefined, 3400, (i / Math.max(1, notes.length - 1) - 0.5) * 0.9 + de * 20); });

  song({ tone, hiss, kick, snare, hat, brass, note });

  // The game's own sounds, scheduled ahead of time.
  const real = new Sfx(); const bus = off.createGain(); bus.connect(out);
  let now = 0;
  const later = { get currentTime() { return now; }, createOscillator: () => off.createOscillator(), createGain: () => off.createGain(), createBufferSource: () => off.createBufferSource(), createBiquadFilter: () => off.createBiquadFilter() };
  const inner = real as unknown as { ctx: unknown; master: GainNode; noise: AudioBuffer };
  inner.ctx = later; inner.noise = noise;
  for (const s of sounds) { const g = off.createGain(); g.gain.value = 0.42 * (s.gain ?? 1); g.connect(bus); inner.master = g; now = Math.max(0, s.t); real.play(s.name, s.param); }
  return off.startRendering();
}

/** Music of the opening film. */
function opening({ tone, hiss, kick, snare, hat, brass }: Band) {
  // The roof: a held breath, two hits with the words.
  brass(0, [40, 47, 52], 2, 0.1); brass(0.5, [40, 52, 59], 0.8, 0.22); brass(1.25, [43, 55, 62], 0.75, 0.22); kick(0.5); kick(1.25); hiss(1, 1, 'bandpass', 400, 0.5, 5000, true);
  for (let t = 0; t < 2; t += 0.25) tone(t, note(76 + [0, 3, 7, 10][(t * 4) % 4]), 0.22, 'triangle', 0.1, undefined, undefined, Math.sin(t * 9) * 0.7);
  // The battles: drums, a bass that runs, brass on each cut.
  const root = (t: number) => (t < 4 ? 40 : t < 6 ? 36 : t < 7 ? 38 : 43);
  for (let i = 0; i < 24; i++) { const t = 2 + i * 0.25; if (t >= 7.5) break; const r = root(t); if (i % 2 === 0) kick(t); if (i % 4 === 2) snare(t); hat(t); hat(t + 0.125, 0.6); for (const [k, up] of [[0, 0], [0.125, i % 4 === 3 ? 10 : 12]]) tone(t + k, note(r + up - 12 + 12), 0.13, 'sawtooth', 0.3, undefined, 900); }
  const lead = [64, 67, 71, 69, 67, 64, 62, 64, 60, 64, 67, 72, 71, 67, 69, 71, 66, 69, 74, 69, 67, 71]; lead.forEach((n, i) => { const t = 2 + i * 0.25; if (t < 7.5) tone(t, note(n + 12), 0.21, 'square', 0.075, undefined, 4200, i % 2 ? 0.45 : -0.45); });
  brass(2, [52, 59, 64], 0.6); brass(4, [48, 55, 60], 0.6); brass(6, [50, 57, 62], 0.4); brass(6.5, [50, 57, 66], 0.4); brass(7, [55, 62, 67], 0.45);
  hiss(6.5, 1, 'bandpass', 500, 0.7, 7000, true);
  // Silence before the blow, then the name.
  kick(7.72, 1.3); kick(8.2, 1.5); tone(8.2, 60, 1.4, 'sine', 1, 28); hiss(8.2, 1.3, 'highpass', 5000, 0.5);
  brass(8.2, [40, 52, 59, 64, 68, 71], 1.7, 0.17); brass(8.7, [45, 57, 61, 64, 69], 0.45, 0.13); brass(9.2, [40, 52, 59, 64, 68, 76], 0.8, 0.17); for (const t of [8.7, 8.95, 9.2]) snare(t); kick(9.2);
}
