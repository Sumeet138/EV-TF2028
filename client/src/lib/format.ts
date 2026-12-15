import type { GapBand } from '../types';

const grouped = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const DASH = '–'; // shown for missing values

export function formatIN(n: number | null | undefined, digits = 0): string {
  if (n == null || !Number.isFinite(n)) return DASH;
  return digits === 0
    ? grouped.format(n)
    : new Intl.NumberFormat('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
}

/** 1.08 crore, 12.4 lakh; below one lakh falls back to grouped digits. */
export function formatCompactIN(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return DASH;
  const a = Math.abs(n);
  const one = (v: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: v < 10 ? 2 : 1 }).format(v);
  if (a >= 1e7) return `${one(n / 1e7)} crore`;
  if (a >= 1e5) return `${one(n / 1e5)} lakh`;
  return formatIN(n);
}

/** Input is a 0-1 share. */
export function formatPct(share: number | null | undefined, digits = 0): string {
  if (share == null || !Number.isFinite(share)) return DASH;
  return `${(share * 100).toFixed(digits)}%`;
}

/** Signed percentage error with a true minus sign: +16.7%, −1.0%. Input is already in percent. */
export function formatErrorPct(e: number | null | undefined): string {
  if (e == null || !Number.isFinite(e)) return DASH;
  const sign = e > 0 ? '+' : e < 0 ? '−' : '';
  return `${sign}${Math.abs(e).toFixed(1)}%`;
}

/** "18.5204, 73.8567": four decimals, about 10 m. */
export function formatCoord(lat: number, lon: number): string {
  return `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
}

export function formatKm(km: number | null | undefined, digits = 1): string {
  if (km == null || !Number.isFinite(km)) return DASH;
  return `${formatIN(km, km >= 100 ? 0 : digits)} km`;
}

const BANDS: Record<GapBand, string> = {
  1: 'Well served',
  2: 'Adequate',
  3: 'Stretched',
  4: 'Severe',
  5: 'Critical',
};
export function gapBandLabel(band: GapBand): string {
  return BANDS[band];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-03-01" -> "1 Mar 2026". Reads the date as written, no time zone shift. */
export function formatDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** Export writes no-census districts as score 0, band 1; never present those as well served. */
export function isUnscored(d: { gapScore: number; confidence: string }): boolean {
  return d.gapScore === 0 && d.confidence === 'low';
}

/** A snapshot stamp as written by the pipeline: a full date reads as a day, "2024-12" as "Dec 2024". */
export function formatSnapshot(s: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return formatDay(s);
  const m = s.match(/^(\d{4})-(\d{2})$/);
  return m ? formatDay(`${s}-01`).replace(/^\d+ /, '') : s;
}
