// One timing system for orchestrated changes (DESIGN.md, Motion). CSS mirrors these in tokens.css.
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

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

/** Numbers show their value at once: no count-up, so a throttled tab never shows a stale 0. Kept as a hook so callers stay unchanged. */
export function useCountUp(value: number | null, _key: string, _delay = 0): number | null {
  return value;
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
