// Charts and tables for an answer, built from tool results by code. The model never draws or picks numbers here.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

import type { Visual } from './contract.js';
export type { Visual };

const METRIC: Record<string, [string, string]> = {
  gapScore: ['Gap score', 'of 100'], evsPerCharger: ['EVs per charger', 'EVs'], evs: ['EVs', 'EVs'], chargers: ['Chargers mapped', 'stations'],
  chargersToAdd2030: ['Chargers to add by 2030', 'chargers'], coverageOfOfficial: ['Share of official stations mapped', '%'], evGrowth3y: ['EV growth, last 3 years', '% a year'],
};
const TYPE: Record<string, string> = { ac: 'AC', dc30: 'DC 30 kW', dc60: 'DC 60 kW', dc120: 'DC 120 kW' };

export function visualOf(tool: string, args: Row, r: Row): Visual | null {
  if (!r || r.error) return null;
  switch (tool) {
    case 'rank_districts':
    case 'rank_states': {
      const [name, unit] = METRIC[args.metric] ?? [args.metric, ''];
      const scope = tool === 'rank_states' ? 'states' : `districts, ${r.scope}`;
      return {
        kind: 'bars', title: `${name}: ${r.order === 'asc' ? 'lowest' : 'highest'} ${scope}`, unit, modelled: Boolean(r.modelled ?? tool === 'rank_districts'),
        rows: r.top.map((t: Row) => ({ label: t.district ?? t.state, sub: t.district ? t.state : undefined, value: t.value })),
      };
    }
    case 'ev_trend':
      return {
        kind: 'columns', title: `New EVs per year, ${r.area}`, unit: 'EVs', modelled: Boolean(r.modelled), partialLast: r.partialYear != null,
        rows: Object.entries(r.byYear as Record<string, number>).map(([y, v]) => ({ label: y, value: v })),
      };
    case 'station_spacing':
      if (r.stations < 2) return null;
      return {
        kind: 'stats', title: `Spacing between mapped stations, ${r.area}`, modelled: false, items: [
          { label: 'Stations mapped', value: r.stations }, { label: 'Median to nearest', value: r.medianNearestKm, unit: 'km' },
          { label: '1 in 10 are over', value: r.p90NearestKm, unit: 'km' }, { label: 'Alone within 10 km', value: r.aloneWithin10Km },
        ],
      };
    case 'stations_near':
      return {
        kind: 'stats', title: `Stations around the centre of ${r.area}`, modelled: false, items: [
          { label: 'Nearest', value: r.nearestKm, unit: 'km' }, { label: 'Within 3 km', value: r.within3Km },
          { label: 'Within 10 km', value: r.within10Km }, { label: 'Within 25 km', value: r.within25Km },
        ],
      };
    case 'distance_between':
      return {
        kind: 'stats', title: `${r.from} to ${r.to}`, modelled: false, items: [
          { label: 'Straight line', value: r.straightLineKm, unit: 'km' },
          { label: `Nearest station, ${r.from}`, value: r.nearestStationToFromCentreKm, unit: 'km' },
          { label: `Nearest station, ${r.to}`, value: r.nearestStationToToCentreKm, unit: 'km' },
        ],
      };
    case 'compare_places': {
      const BAND = ['', 'Well served', 'Adequate', 'Stretched', 'Severe', 'Critical'];
      const rows: [string, string, (v: any) => string | number][] = [
        ['EVs', 'evs', (v) => v], ['Chargers mapped', 'chargersMapped', (v) => v], ['EVs per charger', 'evsPerCharger', (v) => v],
        ['Gap score, of 100', 'gapScore', (v) => v], ['Gap band', 'gapBand', (v) => (typeof v === 'number' ? BAND[v] ?? v : v)],
        ['To add by 2030', 'chargersToAdd2030', (v) => v], ['Nearest station to centre, km', 'nearestStationKm', (v) => v],
        ['Stations within 10 km of centre', 'stationsWithin10Km', (v) => v],
      ];
      return {
        kind: 'table', title: `${r.a.area} and ${r.b.area}, side by side`, modelled: true, columns: ['', r.a.area, r.b.area],
        rows: rows.filter(([, k]) => r.a[k] != null || r.b[k] != null).map(([label, k, f]) => [label, r.a[k] == null ? '–' : f(r.a[k]), r.b[k] == null ? '–' : f(r.b[k])]),
      };
    }
    case 'area_profile':
      return {
        kind: 'stats', title: r.area, modelled: typeof r.modelled === 'string', items: [
          { label: 'EVs', value: r.evs }, { label: 'Chargers mapped', value: r.chargersMapped },
          ...(r.evsPerCharger != null ? [{ label: 'EVs per charger', value: r.evsPerCharger }] : []),
          ...(r.chargersToAdd2030 != null ? [{ label: 'To add by 2030', value: r.chargersToAdd2030 }] : []),
        ],
      };
    case 'corridor_gaps':
      if (r.corridor) {
        return {
          kind: 'stats', title: `${r.corridor}, ${Math.round(r.lengthKm).toLocaleString('en-IN')} km`, modelled: false, items: [
            { label: 'Stations nearby', value: r.stationsNear }, { label: 'Mean spacing', value: r.meanSpacingKm, unit: 'km' },
            { label: 'Longest gap', value: r.longestGapKm, unit: 'km' }, { label: 'To add (25 km norm)', value: r.stationsToAdd },
          ],
        };
      }
      return {
        kind: 'table', title: 'Corridors by longest gap', modelled: false, columns: ['Corridor', 'Longest gap, km', 'Mean spacing, km', 'To add'],
        rows: r.top.map((c: Row) => [c.corridor, c.longestGapKm, c.meanSpacingKm, c.stationsToAdd]),
      };
    case 'recommended_sites':
      if (!r.sites) return null;
      return {
        kind: 'bars', title: `${r.sites} recommended sites in ${r.area}, by type`, unit: 'sites', modelled: true,
        rows: Object.entries(r.byType as Record<string, number>).map(([k, v]) => ({ label: TYPE[k] ?? k, value: v })),
      };
    default:
      return null;
  }
}

/** At most two visuals per answer, latest first, no repeats. */
export function visualsOf(calls: { tool: string; args: Row; result: unknown }[]): Visual[] {
  const out: Visual[] = [], seen = new Set<string>();
  for (let i = calls.length - 1; i >= 0 && out.length < 2; i--) {
    const v = visualOf(calls[i].tool, calls[i].args, calls[i].result as Row);
    if (v && !seen.has(v.title)) { seen.add(v.title); out.push(v); }
  }
  return out;
}
