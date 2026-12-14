// One timing system for orchestrated changes (DESIGN.md, Motion). CSS mirrors these in tokens.css.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

export const MOTION = {
  camera: 800, // camera flies first
  panelDelay: 360, // the district sheet arrives while the camera settles
  panel: 240,
  countDelay: 520, // key numbers count up once the sheet is in
  count: 600,
  stagger: 70,
  crossfade: 400, // colour mode and 3D switches
} as const;

export const reducedMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Ease-out cubic, matching --ease-out closely enough for camera moves. */
export const easeOut = (t: number): number => 1 - (1 - t) ** 3;

/** Value at time t (ms) of a count-up from 0 to `to` that starts after `delay` and lasts `dur`. */
export function countAt(to: number, t: number, delay: number, dur: number): number {
  if (t <= delay) return 0;
  if (t >= delay + dur) return to;
  return to * easeOut((t - delay) / dur);
}

/**
 * Counts from 0 to `value` after `delay` ms, replaying when `key` changes. Reduced motion shows the value at once.
 * A null value passes straight through.
 */
export function useCountUp(value: number | null, key: string, delay = 0): number | null {
  // Start at 0 when a count-up will run, so the final value never flashes for a frame before the effect.
  const [shown, setShown] = useState<number | null>(() => (value == null || reducedMotion() ? value : 0));
  const lastKey = useRef<string | null>(null);
  useEffect(() => {
    const replay = lastKey.current !== key;
    lastKey.current = key;
    // A value change without a new key shows straight away; so does everything under reduced motion.
    if (!replay || value == null || reducedMotion()) { setShown(value); return; }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = now - start;
      setShown(countAt(value, t, delay, MOTION.count));
      if (t < delay + MOTION.count) raf = requestAnimationFrame(tick);
    };
    setShown(0);
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); setShown(value); };
  }, [key, value]); // eslint-disable-line react-hooks/exhaustive-deps
  return shown;
}

/** Content-box width of an element, kept current with ResizeObserver, so SVG charts draw at true pixel size. */
export function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}
