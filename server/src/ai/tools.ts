// Deterministic analysis tools for Decisions. Each tool is a Zod input schema plus a pure computation over the
// Store. The model sees only the JSON Schema generated from the Zod object and the small summary a tool returns:
// never station rows, names or coordinates. Every result that is about one place carries `focus`, which the
// route uses to move the map.
import { z } from 'zod';
import type { ChargerRecord, Store } from '../store.js';
import type { ToolDef } from './llm.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
export type Focus = { districtId?: string; state?: string; label: string };

/* ---------- geometry ---------- */

const rad = (d: number) => (d * Math.PI) / 180;
export function km(a: [number, number], b: [number, number]) {
  const dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
const q = (xs: number[], p: number) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const r1 = (n: number | null | undefined) => (n == null ? null : Math.round(n * 10) / 10);

/** A 0.25-degree grid over points, for neighbour and radius searches in near-linear time. */
class Grid {
  private cells = new Map<string, number[]>();
  constructor(readonly pts: [number, number][], readonly cell = 0.25) {
    pts.forEach((p, i) => { const k = this.key(p[0], p[1]); (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(i); });
  }
  private key(la: number, lo: number) { return `${Math.floor(la / this.cell)},${Math.floor(lo / this.cell)}`; }
  /** Indices within `ring` cells of p. One cell is about 28 km. */
  near(p: [number, number], ring: number) {
    const [ci, cj] = [Math.floor(p[0] / this.cell), Math.floor(p[1] / this.cell)], out: number[] = [];
    for (let a = ci - ring; a <= ci + ring; a++) for (let b = cj - ring; b <= cj + ring; b++) out.push(...(this.cells.get(`${a},${b}`) ?? []));
    return out;
  }
  /** Distance from p to the closest point, skipping index `self`. */
  nearestKm(p: [number, number], self = -1) {
    let best = Infinity;
    for (let ring = 1; ring <= 12; ring++) {
      for (const j of this.near(p, ring)) if (j !== self) best = Math.min(best, km(p, this.pts[j]));
      if (best <= (ring - 0.5) * this.cell * 100) break; // nothing outside this ring can be closer
    }
    return best;
  }
  countWithin(p: [number, number], radiusKm: number) {
    return this.near(p, Math.ceil(radiusKm / 25) + 1).filter((j) => km(p, this.pts[j]) <= radiusKm).length;
  }
}

/* ---------- precomputed index, built once per store ---------- */

type Place = { kind: 'district' | 'city' | 'state' | 'india'; label: string; at: [number, number] | null; districtIds: string[]; focus: Focus; row?: Row };
type Index = { chargers: ChargerRecord[]; grid: Grid; nn: Map<string, number>; districts: Row[]; byDistrict: Map<string, ChargerRecord[]>; cities: Row[]; places: Map<string, Place[]> };

// Built once per store and data revision: a re-seed while the server runs rebuilds it on the next question.
/** An error whose message is meant to be read (by the model and in the step trace); anything else is shown generically. */
class ToolError extends Error {}
const unexpected = new WeakSet<object>();

const indexes = new WeakMap<Store, { rev: number; p: Promise<Index> }>();
export function index(store: Store): Promise<Index> {
  const rev = store.revision();
  let p = indexes.get(store)?.rev === rev ? indexes.get(store)!.p : undefined;
  if (!p) {
    p = (async () => {
      const [chargers, districts, cities, states] = await Promise.all([store.chargers(), store.districts(), store.dataset('cities') as Promise<Row[]>, store.states()]);
      const grid = new Grid(chargers.map((c) => [c.lat, c.lon]));
      const nn = new Map(chargers.map((c, i) => [c.id, grid.nearestKm([c.lat, c.lon], i)]));
      const byDistrict = new Map<string, ChargerRecord[]>();
      for (const c of chargers) (byDistrict.get(c.districtId) ?? byDistrict.set(c.districtId, []).get(c.districtId)!).push(c);
      const places = new Map<string, Place[]>();
      const add = (name: string, pl: Place) => { const k = name.toLowerCase(); (places.get(k) ?? places.set(k, []).get(k)!).push(pl); };
      const mean = (ds: Row[]): [number, number] | null => (ds.length ? [ds.reduce((s, d) => s + d.lat, 0) / ds.length, ds.reduce((s, d) => s + d.lon, 0) / ds.length] : null);
      for (const d of districts) add(d.name, { kind: 'district', label: `${d.name}, ${d.state}`, at: [d.lat, d.lon], districtIds: [d.id], focus: { districtId: d.id, label: `${d.name}, ${d.state}` }, row: d });
      for (const c of cities) {
        const ds = districts.filter((d) => c.districtIds.includes(d.id));
        add(c.name, { kind: 'city', label: `${c.name} urban area`, at: mean(ds), districtIds: c.districtIds, focus: { districtId: c.districtIds[0], label: `${c.name} urban area` }, row: c });
      }
      for (const s of states) add(s.name, { kind: 'state', label: s.name, at: mean(districts.filter((d) => d.state === s.name)), districtIds: districts.filter((d) => d.state === s.name).map((d) => d.id), focus: { state: s.name, label: s.name }, row: s });
      add('India', { kind: 'india', label: 'India', at: null, districtIds: districts.map((d) => d.id), focus: { label: 'India' } });
      return { chargers, grid, nn, districts, byDistrict, cities, places };
    })();
    indexes.set(store, { rev, p });
    // A failed build must not be cached: drop it so the next call rebuilds.
    p.catch((e) => { console.error('station index:', (e as Error).message); if (indexes.get(store)?.p === p) indexes.delete(store); });
  }
  return p;
}

// Without a state hint a state name wins (Delhi, Goa), then a district, then an urban area. With one, the district.
const RANK: Record<Place['kind'], number> = { state: 0, district: 1, city: 2, india: 3 };
async function resolve(store: Store, name: string, state?: string): Promise<Place> {
  const ix = await index(store);
  const hits = (ix.places.get(name.trim().toLowerCase()) ?? []).filter((p) => !state || p.kind !== 'district' || p.row?.state.toLowerCase() === state.toLowerCase());
  if (!hits.length) throw new ToolError(`No district, city or state named "${name}"${state ? ` in ${state}` : ''}.`);
  // With a state hint districts rank first; otherwise by kind. A numeric rank keeps the comparator transitive.
  const rank = (p: Place) => (state && p.kind === 'district' ? -1 : RANK[p.kind]);
  return hits.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label))[0];
}
const stationsIn = (ix: Index, pl: Place) => (pl.kind === 'india' ? ix.chargers : pl.districtIds.flatMap((id) => ix.byDistrict.get(id) ?? []));

/* ---------- tools ---------- */

const PlaceIn = z.object({
  place: z.string().min(1).max(80).describe('A district ("Pune"), urban area ("Bengaluru"), state ("Assam") or "India".'),
  state: z.string().max(60).optional().describe('State, only to tell apart districts with the same name.'),
});
const DISTRICT_METRICS = ['gapScore', 'evsPerCharger', 'evs', 'chargers', 'chargersToAdd2030'] as const;
const STATE_METRICS = ['evsPerCharger', 'evs', 'chargers', 'chargersToAdd2030', 'coverageOfOfficial', 'evGrowth3y'] as const;
const COVERAGE = 'Chargers are those we mapped, not the full official count, so a gap may be missing data.';

type Tool<S extends z.ZodType> = { name: string; description: string; input: S; run: (store: Store, a: z.infer<S>) => Promise<unknown> };
const tool = <S extends z.ZodType>(t: Tool<S>) => t;

export const TOOLS = [
  tool({
    name: 'area_profile',
    description: 'Headline figures for a district, urban area, state or India: EVs, chargers mapped, EVs per charger, gap score and band, chargers to add by 2030, and the reasons for the gap.',
    input: PlaceIn,
    async run(store, a) {
      const pl = await resolve(store, a.place, a.state);
      if (pl.kind === 'district') {
        const d = pl.row!;
        return { focus: pl.focus, area: pl.label, modelled: 'evs, evsPerCharger, gapScore, chargersToAdd2030', evs: d.evs, chargersMapped: d.chargers, evsPerCharger: r1(d.evsPerCharger), gapScore: Math.round(d.gapScore), gapBand: d.gapBand, chargersToAdd2030: d.forecast?.['2030']?.chargersToAdd, reasons: d.gapDrivers };
      }
      if (pl.kind === 'city') {
        const c = pl.row!;
        return { focus: pl.focus, area: pl.label, districts: c.districtIds.length, modelled: 'evs', evs: c.evsModelled, chargersMapped: c.chargers, evsPerCharger: r1(c.evsPerCharger), chargersPerLakhPeople: r1(c.chargersPerLakh), population2025: c.population2025 };
      }
      if (pl.kind === 'state') {
        const s = pl.row!;
        return { focus: pl.focus, area: s.name, measured: 'evs (VAHAN)', modelled: 'chargersToAdd2030', evs: s.evs, chargersMapped: s.chargers, evsPerCharger: r1(s.evsPerCharger), gapBand: s.gapBand, chargersToAdd2030: s.chargersToAdd2030, coverageOfOfficialPct: r1(s.coverageFactor * 100), districts: s.districts };
      }
      const n = await store.national();
      return { focus: pl.focus, area: 'India', measured: 'evs, chargersOfficial', evs: n.evsCumulative, chargersOfficial: n.chargersOfficial, chargersMapped: n.chargersFound, coverageOfOfficialPct: r1(n.coverageShare * 100), chargersToAdd2030: n.chargersToAdd?.['2030'] };
    },
  }),
  tool({
    name: 'compare_places',
    description: 'Compare two places side by side (districts, urban areas, states or India): EVs, chargers mapped, EVs per charger, gap score and band, chargers to add by 2030, and stations near each centre. Use for any "compare A and B" or "A vs B" question.',
    input: z.object({ a: PlaceIn.shape.place, b: PlaceIn.shape.place, aState: PlaceIn.shape.state, bState: PlaceIn.shape.state }),
    async run(store, a) {
      const ix = await index(store);
      const [pa, pb] = await Promise.all([resolve(store, a.a, a.aState), resolve(store, a.b, a.bState)]);
      if (pa.label === pb.label) throw new ToolError('Name two different places to compare.');
      const profile = TOOLS[0] as Tool<typeof PlaceIn>;
      const side = async (pl: Place, name: string, state?: string) => {
        const p = (await profile.run(store, { place: name, state })) as Row;
        return {
          area: pl.label, kind: pl.kind, evs: p.evs ?? null, chargersMapped: p.chargersMapped ?? null, evsPerCharger: p.evsPerCharger ?? null,
          gapScore: p.gapScore ?? null, gapBand: p.gapBand ?? null, chargersToAdd2030: p.chargersToAdd2030 ?? null,
          nearestStationKm: pl.at ? r1(ix.grid.nearestKm(pl.at)) : null, stationsWithin10Km: pl.at ? ix.grid.countWithin(pl.at, 10) : null,
        };
      };
      const [A, B] = await Promise.all([side(pa, a.a, a.aState), side(pb, a.b, a.bState)]);
      return { focus: pa.focus, a: A, b: B, modelled: 'evs for districts and urban areas, evsPerCharger, gapScore, chargersToAdd2030', caveat: COVERAGE };
    },
  }),
  tool({
    name: 'station_spacing',
    description: 'How far each mapped charging station in an area is from its nearest neighbour (searched across all India): median, 90th percentile, and how many stand alone with no other station within 10 or 25 km.',
    input: PlaceIn,
    async run(store, a) {
      const [ix, pl] = await Promise.all([index(store), resolve(store, a.place, a.state)]);
      const rows = stationsIn(ix, pl);
      if (rows.length < 2) return { focus: pl.focus, area: pl.label, stations: rows.length, note: 'Too few mapped stations to measure spacing.' };
      const d = rows.map((r) => ix.nn.get(r.id)!).filter(Number.isFinite);
      return { focus: pl.focus, area: pl.label, stations: rows.length, unit: 'km', medianNearestKm: r1(q(d, 0.5)), p90NearestKm: r1(q(d, 0.9)), maxNearestKm: r1(Math.max(...d)), aloneWithin10Km: d.filter((x) => x > 10).length, aloneWithin25Km: d.filter((x) => x > 25).length, caveat: COVERAGE };
    },
  }),
  tool({
    name: 'distance_between',
    description: 'Straight-line distance in km between the centres of two places (districts, urban areas or states), and the distance from each centre to its nearest mapped charging station.',
    input: z.object({ from: PlaceIn.shape.place, to: PlaceIn.shape.place, fromState: PlaceIn.shape.state, toState: PlaceIn.shape.state }),
    async run(store, a) {
      const ix = await index(store);
      const [p1, p2] = await Promise.all([resolve(store, a.from, a.fromState), resolve(store, a.to, a.toState)]);
      if (!p1.at || !p2.at) throw new ToolError('India as a whole has no single centre; name a district, city or state.');
      return {
        focus: p2.focus, from: p1.label, to: p2.label, unit: 'km', straightLineKm: r1(km(p1.at, p2.at)),
        nearestStationToFromCentreKm: r1(ix.grid.nearestKm(p1.at)), nearestStationToToCentreKm: r1(ix.grid.nearestKm(p2.at)),
        note: 'Straight line between centres, not road distance.',
      };
    },
  }),
  tool({
    name: 'stations_near',
    description: 'How many mapped charging stations lie within 3, 10 and 25 km of the centre of a district, urban area or state, and how far the nearest one is.',
    input: PlaceIn,
    async run(store, a) {
      const [ix, pl] = await Promise.all([index(store), resolve(store, a.place, a.state)]);
      if (!pl.at) throw new ToolError('Name a district, city or state, not India.');
      return { focus: pl.focus, area: pl.label, unit: 'km from centre', nearestKm: r1(ix.grid.nearestKm(pl.at)), within3Km: ix.grid.countWithin(pl.at, 3), within10Km: ix.grid.countWithin(pl.at, 10), within25Km: ix.grid.countWithin(pl.at, 25), caveat: COVERAGE };
    },
  }),
  tool({
    name: 'rank_districts',
    description: 'Rank districts by one metric, across India or within one state. Returns the top N with the value and gap band. All district EV figures are modelled.',
    input: z.object({ metric: z.enum(DISTRICT_METRICS), order: z.enum(['desc', 'asc']).default('desc'), state: z.string().max(60).optional(), limit: z.number().int().min(1).max(15).default(5) }),
    async run(store, a) {
      const ds = await store.districts(a.state ? { state: a.state } : undefined);
      if (a.state && !ds.length) throw new ToolError(`No state named "${a.state}".`);
      const val = (d: Row): number | null => (a.metric === 'chargersToAdd2030' ? d.forecast?.['2030']?.chargersToAdd ?? null : d[a.metric] ?? null);
      const dir = a.order === 'asc' ? 1 : -1;
      const ranked = ds.map((d) => ({ d, v: val(d) })).filter((x) => x.v != null).sort((x, y) => dir * (x.v! - y.v!));
      // A ranking within a state frames that state; one across India leaves the map where it is.
      const focus: Focus | null = a.state ? { state: ds[0].state, label: ds[0].state } : null;
      return { focus, metric: a.metric, order: a.order, scope: a.state ?? 'India', ranked: ranked.length, modelled: a.metric !== 'chargers', top: ranked.slice(0, a.limit).map(({ d, v }, i) => ({ rank: i + 1, district: d.name, state: d.state, value: r1(v), gapBand: d.gapBand })) };
    },
  }),
  tool({
    name: 'rank_states',
    description: 'Rank states and union territories by one metric. State EVs are measured (VAHAN); chargers are those mapped. evGrowth3y is compound yearly growth in new EV registrations over the last three full years.',
    input: z.object({ metric: z.enum(STATE_METRICS), order: z.enum(['desc', 'asc']).default('desc'), limit: z.number().int().min(1).max(36).default(5) }),
    async run(store, a) {
      const ss = await store.states();
      const val = (s: Row): number | null => {
        if (a.metric === 'coverageOfOfficial') return s.coverageFactor * 100;
        if (a.metric === 'evGrowth3y') {
          const y = s.evsByYear ?? {}, ys = Object.keys(y).map(Number).sort(), last = ys.at(-2); // the latest year is partial
          return last != null && (y[last - 3] ?? 0) >= 500 ? ((y[last] / y[last - 3]) ** (1 / 3) - 1) * 100 : null;
        }
        return s[a.metric] ?? null;
      };
      const dir = a.order === 'asc' ? 1 : -1;
      const ranked = ss.map((s) => ({ s, v: val(s) })).filter((x) => x.v != null).sort((x, y) => dir * (x.v! - y.v!));
      return { focus: null, metric: a.metric, order: a.order, ranked: ranked.length, unit: a.metric === 'evGrowth3y' ? '% a year' : a.metric === 'coverageOfOfficial' ? '%' : undefined, top: ranked.slice(0, a.limit).map(({ s, v }, i) => ({ rank: i + 1, state: s.name, value: r1(v), gapBand: s.gapBand })) };
    },
  }),
  tool({
    name: 'ev_trend',
    description: 'New EV registrations per year for a district, state or India, with compound yearly growth. District years are a fixed share of the state series, so never compare growth between districts of one state. Official charger counts by year exist for India only.',
    input: PlaceIn.extend({ fromYear: z.number().int().min(2010).max(2030).optional(), toYear: z.number().int().min(2010).max(2030).optional() }),
    async run(store, a) {
      const [ix, pl] = await Promise.all([index(store), resolve(store, a.place, a.state)]);
      const series: Record<string, number> = {};
      if (pl.kind === 'state') Object.assign(series, pl.row!.evsByYear);
      else for (const d of ix.districts.filter((d) => pl.districtIds.includes(d.id))) for (const [y, v] of Object.entries(d.evsByYear ?? {})) series[y] = (series[y] ?? 0) + (v as number);
      const all = Object.keys(series).map(Number).sort((x, y) => x - y);
      if (!all.length) throw new ToolError(`No yearly EV registrations for ${pl.label}.`);
      const latest = all.at(-1)!;
      const years = all.filter((y) => (!a.fromYear || y >= a.fromYear) && (!a.toYear || y <= a.toYear));
      // Growth from a tiny base is noise (11 EVs to 1,23,801 reads as 133% a year), so it starts at the first year with 500 new EVs.
      const full = years.filter((y) => y !== latest && series[y] >= 500), [f, l] = [full[0], full.at(-1)];
      const cagr = f != null && l != null && l > f && series[f] > 0 ? (series[l] / series[f]) ** (1 / (l - f)) - 1 : null;
      return {
        focus: pl.focus, area: pl.label, modelled: pl.kind === 'district' || pl.kind === 'city', unit: 'new EV registrations per year',
        byYear: Object.fromEntries(years.map((y) => [y, Math.round(series[y])])), partialYear: years.includes(latest) ? latest : null,
        cagrPct: cagr == null ? null : r1(cagr * 100), cagrSpan: cagr == null ? null : `${f}-${l}`, cagrNote: 'Measured from the first full year with at least 500 new EVs.',
        ...(pl.kind === 'india' ? { officialStationsByYear: (await store.national()).officialSeries } : {}),
      };
    },
  }),
  tool({
    name: 'corridor_gaps',
    description: 'National highway corridors: for one named corridor ("NH 48"), its length, mapped stations nearby, mean spacing, longest gaps and stations to add for one every 25 km; with no name, corridors ranked by their longest gap, optionally only those passing through one state (use the district\'s state for a district question).',
    input: z.object({ corridor: z.string().max(20).optional().describe('e.g. "NH 48". Omit to rank all corridors.'), state: z.string().max(60).optional().describe('Only corridors through this state, e.g. "Maharashtra".'), limit: z.number().int().min(1).max(18).default(5) }),
    async run(store, a) {
      const cs = await store.corridors();
      const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (a.corridor) {
        const c = cs.find((x) => norm(x.name) === norm(a.corridor!) || x.id === a.corridor);
        if (!c) throw new ToolError(`No corridor "${a.corridor}". Known: ${cs.map((x) => x.name).join(', ')}.`);
        return { focus: { state: c.states[0], corridor: c.id, label: c.name }, corridor: c.name, states: c.states, lengthKm: c.lengthKm, stationsNear: c.chargersNear, meanSpacingKm: c.meanSpacingKm, longestGapKm: c.maxGapKm, gapsOver25Km: c.gapSegments.filter((g: Row) => g.km > 25).length, stationsRequired: c.stationsRequired, stationsToAdd: c.stationsToAdd, norm: 'one public station every 25 km' };
      }
      const st = a.state ? norm(a.state) : null;
      const pool = st ? cs.filter((c) => c.states.some((x: string) => norm(x) === st)) : cs;
      if (st && !pool.length) throw new ToolError(`No corridor passes through "${a.state}".`);
      return { focus: st ? { state: pool[0].states.find((x: string) => norm(x) === st), label: pool[0].states.find((x: string) => norm(x) === st) } : null, corridors: pool.length, ...(st ? { state: a.state } : {}), norm: 'one public station every 25 km', top: [...pool].sort((x, y) => y.maxGapKm - x.maxGapKm).slice(0, a.limit).map((c) => ({ corridor: c.name, longestGapKm: c.maxGapKm, meanSpacingKm: c.meanSpacingKm, stationsToAdd: c.stationsToAdd })) };
    },
  }),
  tool({
    name: 'recommended_sites',
    description: 'Recommended new charging sites for a district or urban area (from the site-selection model): how many, by charger type, EVs they would cover, and how close they are to a substation.',
    input: PlaceIn,
    async run(store, a) {
      const pl = await resolve(store, a.place, a.state);
      if (pl.kind === 'india' || pl.kind === 'state') throw new ToolError('Sites are listed per district or urban area; name one.');
      const sites = (await Promise.all(pl.districtIds.map((id) => store.sites(id)))).flat();
      const byType: Record<string, number> = {};
      for (const s of sites) byType[s.chargerType] = (byType[s.chargerType] ?? 0) + 1;
      return { focus: pl.focus, area: pl.label, modelled: true, sites: sites.length, byType, evsCovered: sites.reduce((n, s) => n + s.evsCovered, 0), onCorridor: sites.filter((s) => s.corridor).length, medianSubstationKm: r1(q(sites.map((s) => s.nearestSubstationKm).filter((x) => x != null), 0.5)), gridNear: sites.filter((s) => s.gridReadiness === 'near').length };
    },
  }),
  tool({
    name: 'state_facts',
    description: 'Public facts that frame charging in a state, or India: EV electricity tariff (BEE), whether BEE lists a state EV policy, e-buses allocated (PM E-DRIVE, PM e-Bus Sewa), tourist visits, projected population, the measured EV fleet mix (2W/3W/4W), the share of oil-company stations working, and the most common mapped place types. All measured or official; nothing modelled.',
    input: z.object({ state: z.string().max(60).describe('A state or union territory, or "India".') }),
    async run(store, a) {
      if (!store.references) throw new ToolError('Reference facts need the SQLite store.');
      const india = /^(india|all india)$/i.test(a.state.trim());
      const st = india ? null : await store.state(a.state);
      if (!india && !st) throw new ToolError(`No state or union territory named "${a.state}".`);
      const rows = await store.references(st ? st.name : null);
      const of = (file: string) => rows.filter((r) => r.dataset.endsWith(file)).map((r) => r.data);
      const num = (v: string | undefined) => (v == null || v === '' ? null : Number(v.replace(/,/g, '')));
      const tariff = of('bee_state_ev_tariff.csv')[0];
      const policy = of('state_ev_policies/index.csv')[0];
      const bus = of('ebus_allocation_by_state_2026-07-22.csv')[0];
      const tour = of('state_tourist_visits_2024_2025.csv').find((r) => india ? /total/i.test(r.state) : true);
      const pop = of('state_population_projections_2011-2036.csv').filter((r) => !india || /^india$/i.test(r.state));
      const popIn = (y: number) => { const p = pop.filter((r) => Number(r.year) === y); return p.length ? p.reduce((n, r) => n + (num(r.persons) ?? 0), 0) : null; };
      const places = of('overture_places_counts_2026-11-18.csv').filter((r) => !india || !/unassigned/i.test(r.state));
      const byKind = new Map<string, number>();
      for (const r of places) byKind.set(r.kind, (byKind.get(r.kind) ?? 0) + (num(r.records) ?? 0));
      const n = india ? await store.national() : null;
      const mix = (india ? n?.fleetMix : st?.fleetMix) as Record<string, number> | undefined;
      const uptime = (india ? n?.omcStations : st?.uptime) as { share: number; asOf: string } | null | undefined;
      return {
        focus: st ? { state: st.name, label: st.name } : null, area: st?.name ?? 'India', measured: 'every figure here',
        evTariffRsPerUnit: num(tariff?.ev_tariff_rs_per_unit), evTariffLtRsPerUnit: num(tariff?.ev_tariff_lt_rs_per_unit), fixedChargeRsPerKwMonth: num(tariff?.fixed_charge_rs_per_kw_month),
        evPolicy: india ? null : policy ? 'listed by BEE' : 'none listed by BEE',
        eBusesAllocated: bus ? { pmEdrive: num(bus.pm_edrive_mhi), pmEbusSewa: num(bus.pm_ebus_sewa_mohua), other: num(bus.other), total: num(bus.total) } : null,
        touristVisits2025: tour ? { domestic: num(tour.dtv_2025), foreign: num(tour.ftv_2025) } : null,
        populationProjected: { 2026: popIn(2026), 2030: popIn(2030), 2036: popIn(2036) },
        fleetMixPct: mix ? { '2W': r1(mix['2W'] * 100), '3W': r1(mix['3W'] * 100), '4W': r1(mix['4W'] * 100) } : null,
        oilCompanyStationsWorkingPct: uptime ? r1(uptime.share * 100) : null,
        ...(india && n?.pmEdrive ? { pmEdriveChargers: { sanctioned: n.pmEdrive.sanctioned, installed: n.pmEdrive.installed, asOf: n.pmEdrive.asOf } } : {}),
        commonPlaces: [...byKind].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([kind, records]) => ({ kind: kind.replace(/_/g, ' '), records })),
        sources: 'BEE tariff annexure and state policy list; Lok Sabha reply on e-bus allocation (Jul 2026); India Tourism Statistics 2025; MoHFW population projections 2011-2036; Overture Maps places (Nov 2026); Parivahan vehicle-category export; PIB on oil-company stations',
      };
    },
  }),
];

export const TOOL_DEFS: ToolDef[] = TOOLS.map((t) => {
  const { $schema: _, ...parameters } = z.toJSONSchema(t.input, { io: 'input' }) as Row; // eslint-disable-line @typescript-eslint/no-unused-vars
  return { type: 'function', function: { name: t.name, description: t.description, parameters } };
});

/** Validate the model's arguments with Zod, then run. Bad arguments come back as an error the model can read. */
export async function runTool(store: Store, name: string, raw: unknown): Promise<unknown> {
  const t = TOOLS.find((x) => x.name === name);
  if (!t) return { error: `Unknown tool ${name}.` };
  const parsed = t.input.safeParse(raw);
  if (!parsed.success) return { error: `Bad arguments: ${z.prettifyError(parsed.error)}` };
  try { return await (t.run as (s: Store, a: unknown) => Promise<unknown>)(store, parsed.data); }
  catch (e) {
    const r = { error: (e as Error).message };
    if (!(e instanceof ToolError)) { console.error(`tool ${name}:`, e); unexpected.add(r); }
    return r;
  }
}

/** One human line per step, for the trace. Built from the arguments and result, never by the model. */
export function stepLabel(name: string, args: Row, r: Row): string {
  if (r?.error) return unexpected.has(r) ? 'Could not read that' : `Could not run ${name.replace(/_/g, ' ')}: ${r.error}`;
  switch (name) {
    case 'area_profile': return `Read the profile of ${r.area}`;
    case 'station_spacing': return `Measured spacing between ${r.stations.toLocaleString('en-IN')} stations in ${r.area}`;
    case 'distance_between': return `Measured ${r.from} to ${r.to}`;
    case 'compare_places': return `Compared ${r.a.area} with ${r.b.area}`;
    case 'stations_near': return `Counted stations around the centre of ${r.area}`;
    case 'rank_districts': return `Ranked ${r.ranked} districts in ${r.scope} by ${args.metric}`;
    case 'rank_states': return `Ranked ${r.ranked} states by ${args.metric}`;
    case 'state_facts': return `Read public facts for ${r.area}`;
    case 'ev_trend': return `Read yearly EV registrations for ${r.area}`;
    case 'corridor_gaps': return r.corridor ? `Checked spacing along ${r.corridor}` : `Ranked ${r.corridors} corridors${r.state ? ` through ${r.state}` : ''} by longest gap`;
    case 'recommended_sites': return `Listed ${r.sites} recommended sites in ${r.area}`;
    default: return name;
  }
}
