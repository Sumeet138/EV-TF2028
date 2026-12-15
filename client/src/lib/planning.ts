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
