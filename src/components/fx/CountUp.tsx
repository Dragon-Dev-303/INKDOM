'use client';

import { useEffect, useRef } from 'react';
import { motionNow } from './useMotion';

/** A number that runs to its new value and hops when it grows. */
export function CountUp({ value, from = 0, ms = 900, prefix = '', className }: { value: number; from?: number; ms?: number; prefix?: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(from);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const start = shown.current;
    const write = (n: number) => { shown.current = n; el.textContent = prefix + Math.round(n).toLocaleString('en-US'); };
    if (start === value || !motionNow()) { write(value); return; }
    if (value > start && start !== from) el.animate([{ scale: 1 }, { scale: 1.28 }, { scale: 1 }], { duration: 420, easing: 'cubic-bezier(.2,1.6,.4,1)' });
    const t0 = performance.now();
    let raf = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - t0) / ms);
      write(start + (value - start) * (1 - (1 - t) ** 3));
      if (t < 1) raf = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(raf);
  }, [value, from, ms, prefix]);
  // The server and screen readers get the real number.
  return <span ref={ref} className={className}>{prefix}{value.toLocaleString('en-US')}</span>;
}
