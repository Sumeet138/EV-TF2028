// Pure ranking and series logic for the Insights view: rankings, medians and chart series. No React, no DOM.
import { isUnscored } from './format';

type Scored = { gapScore: number; confidence: string };

export function median(values: number[]): number | null {
  const v = values.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** 1 -> "1st", 2 -> "2nd", 13 -> "13th". */
export function ordinal(n: number): string {
  const t = n % 100;
  if (t >= 11 && t <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
}

/** Scored districts, worst gap first. Ties break on name so the order is stable. */
export function rankByGap<T extends Scored & { name: string }>(rows: T[]): T[] {
  return rows.filter((r) => !isUnscored(r)).sort((a, b) => b.gapScore - a.gapScore || a.name.localeCompare(b.name));
}

export interface DistrictSpot<T> {
  district: T;
  /** 1 = worst gap in India; null when the district is unscored. */
  rankIndia: number | null;
  scoredIndia: number;
  rankState: number | null;
  scoredState: number;
  /** Median modelled EVs per estimated charger across scored districts with chargers. */
  medianState: number | null;
  medianIndia: number | null;
}

type DistrictLike = Scored & { id: string; name: string; state: string; evsPerCharger: number | null };

export function districtSpot<T extends DistrictLike>(districts: T[], id: string | null): DistrictSpot<T> | null {
  const district = districts.find((d) => d.id === id);
  if (!district) return null;
  const india = rankByGap(districts);
  const state = india.filter((d) => d.state === district.state);
  const epc = (rows: T[]) => median(rows.map((d) => d.evsPerCharger).filter((n): n is number => n != null));
  const at = (rows: T[]) => { const i = rows.indexOf(district); return i < 0 ? null : i + 1; };
  return {
    district,
    rankIndia: at(india), scoredIndia: india.length,
    rankState: at(state), scoredState: state.length,
    medianState: epc(state), medianIndia: epc(india),
  };
}

export interface StateSpot<T> { state: T; rank: number | null; ranked: number; medianStates: number | null }

/** Rank 1 = most EVs per charger found. States with no chargers found are left out of the ranking. */
export function stateSpot<T extends { name: string; evsPerCharger: number | null }>(states: T[], name: string | null): StateSpot<T> | null {
  const state = states.find((s) => s.name === name);
  if (!state) return null;
  const ranked = states.filter((s) => s.evsPerCharger != null).sort((a, b) => b.evsPerCharger! - a.evsPerCharger! || a.name.localeCompare(b.name));
  const i = ranked.indexOf(state);
  return { state, rank: i < 0 ? null : i + 1, ranked: ranked.length, medianStates: median(ranked.map((s) => s.evsPerCharger!)) };
}

/** Axis for a ranked dot plot: snaps to `step` and pads one step below the lowest value, capped to [0, cap]. */
export function dotDomain(values: number[], step = 5, cap = 100): [number, number] {
  if (!values.length) return [0, cap];
  const lo = Math.max(0, Math.floor(Math.min(...values) / step) * step - step);
  const hi = Math.min(cap, Math.ceil(Math.max(...values) / step) * step);
  return [lo, hi > lo ? hi : lo + step];
}

/** How many of the rows fall in each state, most first. */
export function tallyByState<T extends { state: string }>(rows: T[]): { state: string; n: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.state, (m.get(r.state) ?? 0) + 1);
  return [...m].map(([state, n]) => ({ state, n })).sort((a, b) => b.n - a.n || a.state.localeCompare(b.state));
}

export interface RatioPoint { date: string; evs: number; stations: number; ratio: number; partial: boolean }

/**
 * EVs per official public station, derived only where both counts exist on the same date: a year-end station count
 * pairs with cumulative registrations through that year; a mid-year count pairs only with the last, partial series
 * year. Other dates are skipped rather than interpolated.
 */
export function evsPerStation(evSeries: { year: number; evs: number }[], official: { date: string; stations: number }[]): RatioPoint[] {
  const years = [...evSeries].sort((a, b) => a.year - b.year);
  if (!years.length) return [];
  const last = years[years.length - 1].year;
  const cum = new Map<number, number>();
  let run = 0;
  for (const y of years) { run += y.evs; cum.set(y.year, run); }
  const out: RatioPoint[] = [];
  for (const p of official) {
    const y = Number(p.date.slice(0, 4));
    const yearEnd = p.date.slice(5) === '12-31';
    if (!p.stations || !cum.has(y) || (!yearEnd && y !== last)) continue;
    const evs = cum.get(y)!;
    out.push({ date: p.date, evs, stations: p.stations, ratio: evs / p.stations, partial: y === last });
  }
  return out;
}

/** Counts per gap band (1-5) and unscored, for the band distribution bar. */
export function bandCounts<T extends Scored & { gapBand: number }>(rows: T[]): { band: 0 | 1 | 2 | 3 | 4 | 5; n: number }[] {
  const n = [0, 0, 0, 0, 0, 0];
  for (const r of rows) n[isUnscored(r) ? 0 : r.gapBand] += 1;
  return ([1, 2, 3, 4, 5, 0] as const).map((band) => ({ band, n: n[band] }));
}

/** Round axis ticks from 0: steps of 1, 2, 2.5 or 5 times a power of ten, at most `count` intervals. */
export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const base = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * base).find((s) => s >= raw)!;
  const top = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

/** "2024-03-31" -> 2024.247: a date as a decimal year, for time axes that mix annual and dated series. */
export function decimalYear(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  const start = Date.UTC(y, 0, 1);
  const len = Date.UTC(y + 1, 0, 1) - start;
  return y + (Date.UTC(y, m - 1, d) - start) / len;
}
