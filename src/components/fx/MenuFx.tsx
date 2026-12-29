'use client';

import { useEffect, useRef } from 'react';
import { Sfx } from '@/game/audio/sfx';
import { loadSettings, SETTINGS_EVENT } from '@/game/settings';
import { INK_COLORS, setFxHost } from './fx';
import { motionNow, useMotion } from './useMotion';

interface Bit { kind: 'ink' | 'paper' | 'coin'; x: number; y: number; vx: number; vy: number; r: number; spin: number; a: number; color: string; age: number; life: number; to?: { x: number; y: number }; from?: { x: number; y: number } }

const PRESS = 'button, a.btn, a[class*="card"], .dock a, .rail-btn, summary, [role="tab"], [role="radio"]';

/** One canvas over the page for ink splashes, confetti and flying points, plus the sounds of the menus. It only runs while something flies. */
export default function MenuFx() {
  const ref = useRef<HTMLCanvasElement>(null);
  const motion = useMotion();
  // The stylesheet stops every animation with this attribute.
  useEffect(() => { document.documentElement.dataset.motion = motion ? 'on' : 'off'; }, [motion]);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const sfx = new Sfx();
    const volumes = () => { const s = loadSettings(); sfx.setVolumes(s.masterVolume, s.sfxVolume * 0.7, s.muted); };
    volumes();
    let bits: Bit[] = [];
    let raf = 0;
    let last = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      bits = bits.filter((b) => b.age < b.life && b.y < h + 40);
      for (const b of bits) {
        b.age += dt;
        if (b.age < 0) continue; // waits for its turn
        const t = b.age / b.life;
        if (b.to && b.from) {
          // Burst out, then race to the counter.
          const k = t < 0.35 ? 0 : ((t - 0.35) / 0.65) ** 2;
          const out = Math.min(1, t / 0.35);
          const ox = b.from.x + b.vx * out;
          const oy = b.from.y + b.vy * out;
          b.x = ox + (b.to.x - ox) * k;
          b.y = oy + (b.to.y - oy) * k;
        } else {
          b.vy += (b.kind === 'paper' ? 520 : 900) * dt;
          if (b.kind === 'paper') { b.vx *= 1 - 1.6 * dt; b.vy = Math.min(b.vy, 190); }
          b.x += b.vx * dt;
          b.y += b.vy * dt;
        }
        b.a += b.spin * dt;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.a);
        ctx.fillStyle = b.color;
        ctx.strokeStyle = '#0b0d12';
        ctx.lineWidth = 2;
        if (b.kind === 'ink') {
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(0.1, b.r * (1 - t)), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (b.kind === 'paper') {
          ctx.scale(1, Math.cos(b.age * 9 + b.r));
          ctx.globalAlpha = Math.min(1, (1 - t) * 4);
          ctx.fillRect(-b.r, -b.r * 0.6, b.r * 2, b.r * 1.2);
        } else {
          const r = b.r;
          ctx.beginPath();
          ctx.moveTo(-r * 0.55, -r); ctx.lineTo(r * 0.55, -r); ctx.lineTo(r, -r * 0.35); ctx.lineTo(0, r); ctx.lineTo(-r, -r * 0.35);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
      if (bits.length) raf = requestAnimationFrame(frame);
      else { raf = 0; ctx.clearRect(0, 0, w, h); if (canvas.matches(':popover-open')) canvas.hidePopover(); }
    };
    const add = (list: Bit[]) => {
      if (!motionNow()) return;
      bits = [...bits, ...list].slice(-260);
      // The top layer is a stack: opening again puts the effects over a dialog that opened later.
      try { if (canvas.matches(':popover-open')) canvas.hidePopover(); canvas.showPopover(); } catch { /* old browser: effects stay under dialogs */ }
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    };
    const R = Math.random;
    const splat = (x: number, y: number, colors: readonly string[] = INK_COLORS, n = 9) => add(Array.from({ length: n }, () => {
      const a = R() * Math.PI * 2;
      const v = 90 + R() * 230;
      return { kind: 'ink', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 90, r: 3 + R() * 6, spin: 0, a: 0, color: colors[Math.floor(R() * colors.length)], age: 0, life: 0.35 + R() * 0.25 };
    }));

    setFxHost({
      splat,
      confetti: () => add(Array.from({ length: 130 }, (_, i) => {
        const left = i % 2 === 0;
        return { kind: 'paper', x: left ? -10 : window.innerWidth + 10, y: window.innerHeight * 0.62, vx: (left ? 1 : -1) * (260 + R() * 900), vy: -420 - R() * 620, r: 5 + R() * 5, spin: (R() - 0.5) * 12, a: R() * 6, color: ['#ff5a36', '#3b9bff', '#ffd23f', '#59d98c', '#fff7e3'][i % 5], age: -R() * 0.25, life: 2.6 + R() * 1.2 };
      })),
      coins: (from, n = 14) => {
        const at = 'width' in from ? { x: from.x + from.width / 2, y: from.y + from.height / 2 } : from;
        const goal = document.querySelector('.hub-points')?.getBoundingClientRect();
        const to = goal ? { x: goal.x + 10, y: goal.y + goal.height / 2 } : { x: window.innerWidth - 60, y: 30 };
        add(Array.from({ length: n }, (_, i) => {
          const a = R() * Math.PI * 2;
          return { kind: 'coin', x: at.x, y: at.y, from: at, to, vx: Math.cos(a) * (50 + R() * 90), vy: Math.sin(a) * (40 + R() * 80), r: 9 + R() * 4, spin: 0, a: 0, color: '#ffd23f', age: -i * 0.035, life: 0.95 + R() * 0.2 };
        }));
      },
      sound: (name) => { sfx.unlock(); sfx.play(name); },
    });

    const onDown = (e: PointerEvent) => {
      const hit = (e.target as Element | null)?.closest?.(PRESS);
      if (!hit || hit.matches(':disabled') || !hit.closest('.hub-app, dialog, :has(> .scene)')) return;
      sfx.unlock();
      sfx.play('click');
      if (hit.matches('.primary, .dock-play, .play-now')) splat(e.clientX, e.clientY);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener(SETTINGS_EVENT, volumes);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener(SETTINGS_EVENT, volumes);
      setFxHost(null);
      sfx.dispose();
    };
  }, []);

  return <canvas ref={ref} className="menu-fx" popover="manual" aria-hidden="true" />;
}
