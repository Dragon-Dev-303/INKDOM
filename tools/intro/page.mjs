/** Runs inside the browser that make.mjs opens. */
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { Ad, adSong, AD_H, AD_LENGTH, AD_W } from './ad.ts';
import { icon } from './icon.ts';
import { poster, TALL, WIDE } from './art.ts';
import { Film, FPS, H, LENGTH, W } from './film.ts';
import { score } from './score.ts';

const RATE = 48_000;
const nap = () => new Promise((r) => setTimeout(r, 0));
async function dataUrl(b) { return new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(b); }); }

const api = {
  poster(which, layer) {
    const p = which === 'wide' ? WIDE : TALL;
    const c = document.createElement('canvas'); c.width = p.w; c.height = p.h;
    poster(c.getContext('2d'), p, layer);
    return c.toDataURL('image/webp', layer === 'back' ? 0.84 : 0.88);
  },
  icon(size, round) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    icon(c.getContext('2d'), size, round);
    return c.toDataURL('image/png');
  },
  film: (stills) => shoot(new Film(), { w: W, h: H, seconds: LENGTH, bitrate: 4_900_000, cuts: [390, 420, 450, 492] }, stills),
  /** Vertical advert; `brand` is the name in two halves, `link` the address to play, `chat` the Discord invite. */
  ad: (brand, link, chat, stills) => shoot(new Ad(brand, link, chat), { w: AD_W, h: AD_H, seconds: AD_LENGTH, bitrate: 9_000_000, drive: 2.6, cuts: [180, 540, 660], song: adSong }, stills),
};
/** Films all frames; with `stills` only those seconds come back, as pictures. */
async function shoot(film, o, stills) {
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({ target, video: { codec: 'avc', width: o.w, height: o.h, frameRate: FPS }, audio: { codec: 'aac', sampleRate: RATE, numberOfChannels: 2 }, fastStart: 'in-memory' });
    const fail = (e) => { console.log(`encoder: ${e}`); };
    const video = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: fail });
    video.configure({ codec: 'avc1.64002A', width: o.w, height: o.h, bitrate: o.bitrate, framerate: FPS, latencyMode: 'quality', hardwareAcceleration: 'prefer-software', avc: { format: 'avc' } });
    const pictures = [];
    for (let i = 0; i < o.seconds * FPS; i++) {
      film.draw(i);
      if (stills?.some((s) => Math.round(s * FPS) === i)) pictures.push(film.canvas.toDataURL('image/jpeg', 0.85));
      if (stills) continue;
      const frame = new VideoFrame(film.canvas, { timestamp: (i * 1e6) / FPS, duration: 1e6 / FPS });
      video.encode(frame, { keyFrame: i % 120 === 0 || o.cuts.includes(i) }); frame.close();
      while (video.encodeQueueSize > 6) await nap();
    }
    if (stills) return pictures;
    await video.flush();
    const sound = await score(o.seconds, film.sounds, o.song);
    const audio = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: fail });
    audio.configure({ codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 2, bitrate: 128_000 });
    let peak = 0;
    for (let at = 0; at < sound.length; at += 1024) {
      const n = Math.min(1024, sound.length - at); const data = new Float32Array(n * 2);
      for (const ch of [0, 1]) data.set(sound.getChannelData(ch).subarray(at, at + n), ch * n);
      if (o.drive) for (let k = 0; k < data.length; k++) data[k] = Math.tanh(data[k] * o.drive) * 0.93; // louder, without hard clipping
      for (const v of data) peak = Math.max(peak, Math.abs(v));
      const a = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: (at * 1e6) / RATE, data }); audio.encode(a); a.close();
    }
    await audio.flush(); muxer.finalize(); console.log(`sound peak ${peak.toFixed(2)}`);
    return dataUrl(new Blob([target.buffer], { type: 'video/mp4' }));
}
window.intro = api;
