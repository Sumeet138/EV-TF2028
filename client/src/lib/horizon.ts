import type { National } from '../types';

/**
 * The year the headline figures plan for. The data carries several forecast years (see forecastYears);
 * this names the one the screens lead with, in one place, so copy and lookups cannot drift apart.
 */
export const PLAN_YEAR = '2030' as const;

/** Forecast years present in the data, earliest first. */
export const forecastYears = (n: National): string[] => Object.keys(n.chargersToAdd).sort();

/** "2027, 2030 and 2035" */
export const listYears = (years: (string | number)[]): string =>
  years.length < 2 ? years.join('') : `${years.slice(0, -1).join(', ')} and ${years[years.length - 1]}`;

/** First and last year of the registration series, e.g. "2014-2026". */
export const seriesSpan = (n: National): string => {
  const ys = n.evSeries.map((r) => r.year);
  return ys.length ? `${Math.min(...ys)}-${Math.max(...ys)}` : '';
};
