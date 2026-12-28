'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { loadSettings } from '@/game/settings';
import { useAccount } from '@/lib/account/AccountContext';
import { introOn, setIntro, watchIntro } from './introStore';
import { motionNow } from './useMotion';

const TIPS = [
  'Capture the roof flag to win a siege.',
  'Hit them while they swing: a counter hurts more.',
  'Doors break. So do walls. Bring a rocket.',
  'Every boss has a signature move. Learn yours.',
  'Your squad follows you. Lead it into the fight.',
  'Collect your reward every day: the seventh is the biggest.',
];
const SHORTEST = 1600;
const LONGEST = 9000;
const WIPE = 620;

/** Is the loading screen there? The page is delivered with it, hidden; the script in the layout shows it. */
export const useIntro = () => useSyncExternalStore(watchIntro, introOn, () => true);

export default function Intro() {
  return useIntro() ? <Show /> : null;
}

/** The painted loading screen, the ten second film, and the way into the lobby. */
function Show() {
  const root = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const runner = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<'load' | 'film' | 'out'>('load');
  const [painted, setPainted] = useState(false);
  const [silent, setSilent] = useState(false);
  const [tip, setTip] = useState(0);
  const { loading } = useAccount();
  const account = useRef(false);
  useEffect(() => { account.current = !loading; }, [loading]);

  const leaving = useRef(false);
  const leave = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    video.current?.pause();
    setPhase('out');
    setIntro('out');
    window.setTimeout(() => setIntro(null), motionNow() ? WIPE : 0);
  }, []);

  useEffect(() => {
    const v = video.current;
    const box = root.current;
    if (!introOn() || leaving.current || !v || !box) return;
    setIntro('live');
    let alive = true;
    // Nothing behind the screen may be reached with the keyboard.
    const behind = [...document.body.children].filter((el): el is HTMLElement => el instanceof HTMLElement && el !== box && !el.inert);
    for (const el of behind) el.inert = true;

    const done = { fonts: false, art: false };
    void document.fonts.ready.then(() => { done.fonts = true; });
    const shape = window.matchMedia('(orientation: portrait)').matches ? 'tall' : 'wide';
    void Promise.allSettled(['back', 'dragon', 'front'].map((part) => {
      const img = new Image();
      img.src = `/intro/${shape}-${part}.webp`;
      return img.decode();
    })).then(() => { if (alive) { done.art = true; setPainted(true); } });

    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    let film = loadSettings().introVideo && motionNow() && !saving;
    let ready = false;
    const onReady = () => { ready = true; };
    const onBroken = () => { film = false; if (started) leave(); };
    let started = false;
    let stalled = 0;
    const onStall = () => { window.clearTimeout(stalled); stalled = window.setTimeout(() => { if (started) leave(); }, 3000); };
    const onRun = () => window.clearTimeout(stalled);
    v.addEventListener('canplaythrough', onReady);
    v.addEventListener('error', onBroken);
    v.addEventListener('waiting', onStall);
    v.addEventListener('playing', onRun);
    if (film) { v.preload = 'auto'; v.src = '/intro/intro.mp4'; v.load(); }

    const start = async () => {
      started = true;
      const s = loadSettings();
      v.volume = s.masterVolume;
      v.muted = s.muted || s.masterVolume === 0;
      onStall(); // never a blank screen: no picture within three seconds means no film
      try {
        await v.play();
      } catch {
        // Browsers allow sound only after a click on the page: the film starts silent, with a button.
        if (!alive || leaving.current) return;
        v.muted = true;
        try { await v.play(); } catch { if (alive) leave(); return; }
      }
      if (!alive || leaving.current) return;
      setSilent(v.muted);
      setPhase('film');
    };

    let draw: ((x: CanvasRenderingContext2D, tick: number) => void) | null = null;
    void import('@/game/render/menuFigure').then(({ drawMenuFighter }) => {
      draw = (x, tick) => drawMenuFighter(x, { id: 'commander', team: 'ATTACKER', x: 60, y: 122, px: 56, tick, act: 'run' });
    }).catch(() => {});

    const began = performance.now();
    let last = began;
    let shown = 0;
    let raf = requestAnimationFrame(function frame(now) {
      const gone = now - began;
      const v0 = v.duration > 0 && v.buffered.length ? v.buffered.end(v.buffered.length - 1) / v.duration : 0;
      // A phone may stop loading by itself until the film plays: that is ready too.
      const filmReady = !film || ready || (gone > 2500 && v.readyState >= HTMLMediaElement.HAVE_METADATA && v.networkState === HTMLMediaElement.NETWORK_IDLE);
      const all = done.fonts && done.art && account.current && filmReady;
      const real = (done.fonts ? 0.1 : 0) + (done.art ? 0.3 : 0) + (account.current ? 0.2 : 0) + 0.4 * (filmReady ? 1 : Math.min(0.95, v0));
      const goal = all || gone > LONGEST ? Math.min(1, gone / SHORTEST) : Math.min(real, 0.97);
      shown += Math.max(0, goal - shown) * Math.min(1, ((now - last) / 1000) * 9);
      last = now;
      if (goal >= 1 && shown > 0.99) shown = 1;
      box.style.setProperty('--load', String(shown));
      bar.current?.setAttribute('aria-valuenow', String(Math.round(shown * 100)));
      const x = runner.current?.getContext('2d');
      if (x && draw) { x.clearRect(0, 0, 120, 132); draw(x, motionNow() ? Math.round(gone * 0.06) : 8); }
      if (shown < 1) raf = requestAnimationFrame(frame);
      else if (film && (filmReady || v.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA)) void start();
      else leave();
    });
    const tips = window.setInterval(() => setTip((n) => n + 1), 2600);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); leave(); } };
    const onMove = (e: PointerEvent) => {
      box.style.setProperty('--mx', String(e.clientX / window.innerWidth - 0.5));
      box.style.setProperty('--my', String(e.clientY / window.innerHeight - 0.5));
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointermove', onMove);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.clearInterval(tips);
      window.clearTimeout(stalled);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointermove', onMove);
      v.removeEventListener('canplaythrough', onReady);
      v.removeEventListener('error', onBroken);
      v.removeEventListener('waiting', onStall);
      v.removeEventListener('playing', onRun);
      v.pause();
      for (const el of behind) el.inert = false;
    };
  }, [leave]);

  const sound = () => {
    const v = video.current;
    if (!v) return;
    v.muted = !v.muted;
    if (!v.muted && v.volume === 0) v.volume = 0.8;
    setSilent(v.muted);
  };

  return (
    <div ref={root} className={`intro ${phase}${painted ? ' painted' : ''}`} role="region" aria-label="Stikaboom is starting">
      <div className="intro-art" aria-hidden="true">
        <div className="intro-layer back" />
        <div className="intro-layer dragon" />
        <div className="intro-layer front" />
        {Array.from({ length: 16 }, (_, i) => <i key={i} className="intro-ember" style={{ '--n': i, left: `${(i * 37 + 9) % 100}%` } as CSSProperties} />)}
      </div>
      <div className="intro-logo" aria-hidden="true"><span>STIKA</span><span>BOOM</span></div>
      <div className="intro-load">
        <div className="intro-bar" ref={bar} role="progressbar" aria-label="Loading the game" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0}>
          <div className="intro-fill" />
          <canvas ref={runner} className="intro-runner" width={120} height={132} aria-hidden="true" />
          <b className="intro-goal" aria-hidden="true" />
        </div>
        <p key={tip} className="intro-tip">{TIPS[tip % TIPS.length]}</p>
      </div>
      <video ref={video} className="intro-film" playsInline preload="none" disablePictureInPicture aria-label="Short film of the game" onEnded={leave} />
      {phase === 'film' && <button type="button" className="btn intro-sound" onClick={sound}>{silent ? '🔇 Turn on sound' : '🔊 Sound on'}</button>}
      <button type="button" className="btn intro-skip" onClick={leave}>Skip ▸▸</button>
      <div className="intro-wipe" aria-hidden="true"><i /><i /><i /></div>
    </div>
  );
}
