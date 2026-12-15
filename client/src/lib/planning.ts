// Planner logic: fund-first ranking, effective chargers, city scope. Pure functions; planning.check.ts covers them.
import type { City, District, Forecast, Uptime } from '../types';
import { isUnscored } from './format';
import { PLAN_YEAR } from './horizon';

type FundInput = Pick<District, 'id' | 'gapBand' | 'gapScore' | 'confidence'> & {
  forecast: Record<typeof PLAN_YEAR, Pick<District['forecast'][typeof PLAN_YEAR], 'chargersToAdd'>>;
};
export interface FundRow {
  id: string;
  toAdd: number; // MODELLED: base 2030 chargers to add
  band: District['gapBand'];
  score: number; // toAdd x band
  cumShare: number; // 0-1, cumulative share of the national 2030 shortfall up to this row
}

/**
 * "Fund these first": scored districts ranked by base 2030 chargers to add x gap band.
 * `total` is the national 2030 shortfall (every district, scored or not).
 */
export function fundFirst(districts: FundInput[], n = 15): { rows: FundRow[]; total: number } {
  const total = districts.reduce((a, d) => a + d.forecast[PLAN_YEAR].chargersToAdd, 0);
  const ranked = districts
    .filter((d) => !isUnscored(d) && d.forecast[PLAN_YEAR].chargersToAdd > 0)
    .map((d) => ({ id: d.id, toAdd: d.forecast[PLAN_YEAR].chargersToAdd, band: d.gapBand, score: d.forecast[PLAN_YEAR].chargersToAdd * d.gapBand }))
    .sort((a, b) => b.score - a.score || b.toAdd - a.toAdd || a.id.localeCompare(b.id))
    .slice(0, n);
  let run = 0;
  const rows = ranked.map((r) => {
    run += r.toAdd;
    return { ...r, cumShare: total ? run / total : 0 };
  });
  return { rows, total };
}

/**
 * Found chargers x the state's oil-company operational share. Covers oil-company stations only,
 * so it is a context figure and never feeds planner maths. Null when the state has no figure.
 */
export function effectiveChargers(found: number, uptime: Uptime | null | undefined): number | null {
  if (!uptime) return null;
  return Math.round(found * uptime.share);
}

export interface CityScope {
  share: number; // 0-1, city's modelled EVs over its districts' modelled EVs
  forecast: Forecast; // MODELLED: summed district forecasts x share
  evsNow: number; // MODELLED: EVs inside the clip today
  chargers: number; // Stations found inside the clip
  population2025: number; // MODELLED
  chargersPerLakh: number;
  evsPerCharger: number | null;
}

/**
 * City scope: the city's districts' forecasts scaled by the city's share of their modelled EVs.
 * Assumes need inside the clip follows EVs, the same allocation step 05 uses for City.evsModelled.
 */
export function cityScope(city: City, members: { d: Pick<District, 'id' | 'evs'>; f: Forecast }[]): CityScope {
  const ms = members.filter((m) => city.districtIds.includes(m.d.id));
  const evs = ms.reduce((a, m) => a + m.d.evs, 0);
  const share = evs ? city.evsModelled / evs : 0;
  const sum = (g: (f: Forecast) => number) => ms.reduce((a, m) => a + g(m.f), 0) * share;
  const r = Math.round;
  return {
    share,
    forecast: {
      evs: r(sum((f) => f.evs)),
      chargersRequired: r(sum((f) => f.chargersRequired)),
      chargersToAdd: r(sum((f) => f.chargersToAdd)),
      byType: { ac: r(sum((f) => f.byType.ac)), dc30: r(sum((f) => f.byType.dc30)), dc60: r(sum((f) => f.byType.dc60)), dc120: r(sum((f) => f.byType.dc120)) },
      demandMWhPerDay: r(sum((f) => f.demandMWhPerDay) * 1000) / 1000,
    },
    evsNow: city.evsModelled,
    chargers: city.chargers,
    population2025: city.population2025,
    chargersPerLakh: city.chargersPerLakh,
    evsPerCharger: city.evsPerCharger,
  };
}

export type UrgencyLevel = 'critical' | 'high' | 'medium' | 'low' | 'met';
/** Urgency bands on the share of a year's need already in place. `under` is the upper edge, 0-1. */
export const URGENCY: { level: UrgencyLevel; label: string; under: number }[] = [
  { level: 'critical', label: 'Critical', under: 0.1 },
  { level: 'high', label: 'High', under: 0.25 },
  { level: 'medium', label: 'Medium', under: 0.5 },
  { level: 'low', label: 'Low', under: 1 },
  { level: 'met', label: 'Need met', under: Infinity },
];

export interface Urgency {
  level: UrgencyLevel;
  label: string;
  inPlace: number; // 0-1, share of the year's required chargers already there
  per1000Now: number | null; // charge points per 1,000 EVs today; null with no EVs
  per1000Needed: number | null; // charge points per 1,000 EVs the year's need works out to
}

/**
 * How urgent a scope's need is: the smaller the share of the year's required chargers already in place, the higher.
 * `existing` is today's charge points on the estimator's basis (stations adjusted for coverage x connectors per station).
 */
export function urgency(f: Pick<Forecast, 'evs' | 'chargersRequired' | 'chargersToAdd'>, existing: number, evsNow: number): Urgency {
  const inPlace = f.chargersRequired > 0 ? Math.min(1, Math.max(0, (f.chargersRequired - f.chargersToAdd) / f.chargersRequired)) : 1;
  const band = URGENCY.find((u) => inPlace < u.under)!;
  return {
    level: band.level,
    label: band.label,
    inPlace,
    per1000Now: evsNow > 0 ? (existing / evsNow) * 1000 : null,
    per1000Needed: f.evs > 0 ? (f.chargersRequired / f.evs) * 1000 : null,
  };
}

/** Chargers to add split into build phases: what each forecast year adds over the one before. Never negative. */
export function phases(toAddByYear: { year: string; toAdd: number }[]): { year: string; from: string | null; add: number }[] {
  let prev = 0;
  return toAddByYear.map((p, i) => {
    const add = Math.max(0, p.toAdd - prev);
    prev = Math.max(prev, p.toAdd);
    return { year: p.year, from: i ? String(Number(toAddByYear[i - 1].year) + 1) : null, add };
  });
}

/**
 * Split a fixed number of chargers (a scheme's sanction) in proportion to need, in whole chargers that add up exactly
 * (largest remainder). Zero or negative needs get none; with no need anywhere, nothing is allocated.
 */
export function apportion(total: number, needs: number[]): number[] {
  const w = needs.map((n) => Math.max(0, n)), sum = w.reduce((a, b) => a + b, 0);
  if (!sum || total <= 0) return w.map(() => 0);
  const raw = w.map((n) => (total * n) / sum), out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  for (const i of raw.map((r, i) => i).sort((a, b) => raw[b] - Math.floor(raw[b]) - (raw[a] - Math.floor(raw[a])) || a - b)) {
    if (left-- <= 0) break;
    out[i]++;
  }
  return out;
}
