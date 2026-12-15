// The data store behind the API. Every route in index.ts reads through this interface, so the JSON files
// can be swapped for a SQL database by writing one more implementation of Store (each method is one query)
// and changing the single line in index.ts that picks it. Methods are async for that reason.
import fs from 'node:fs';
import path from 'node:path';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

/** Dataset name -> file. Same names as client/src/lib/source.ts. */
export const DATASETS = {
  geo: 'districts.geojson',
  districts: 'districts.json',
  states: 'states.json',
  national: 'national.json',
  corridors: 'corridors.json',
  sites: 'sites.json',
  scenarios: 'scenarios.json',
  meta: 'meta.json',
  chargers: 'chargers.json',
  substations: 'substations.json',
  context: 'context.json',
  powerplants: 'powerplants.json',
  cities: 'cities.json',
  validation: 'validation.json',
} as const;
export type Dataset = keyof typeof DATASETS;
/** Sources that are an operator's own map: the operator is known there only. Client copy: client/src/lib/chargerRecords.ts. */
export const OPERATOR_SOURCES = new Set(['Tata Power', 'Statiq']);
export const isDataset = (name: string): name is Dataset => Object.hasOwn(DATASETS, name);

export interface ChargerRecord {
  id: string; lat: number; lon: number; source: string; operator: string; districtId: string; district: string; state: string;
}

export interface Store {
  /** A whole dataset, in the shape the client loads. Station names are never included. */
  dataset(name: Dataset): Promise<unknown>;
  national(): Promise<Row>;
  meta(): Promise<Row>;
  states(): Promise<Row[]>;
  state(name: string): Promise<(Row & { districtList: string[] }) | null>;
  districts(filter?: { state?: string; band?: string }): Promise<Row[]>;
  district(id: string): Promise<(Row & { sites: Row[] }) | null>;
  chargers(filter?: { state?: string; districtId?: string }): Promise<ChargerRecord[]>;
  corridors(): Promise<Row[]>;
  sites(districtId?: string): Promise<Row[]>;
  /** Reference facts for a state (and India totals) from public sources, by category; only the SQLite store has them. */
  references?(state: string | null, category?: string): Promise<{ category: string; dataset: string; state: string | null; data: Record<string, string> }[]>;
  /** Changes whenever the underlying data changes (a re-seed), so caches built on the store know to rebuild. */
  revision(): number;
}

/** The store over the pipeline's JSON files. Loaded once; a missing file stops the server with the file name. */
export function jsonStore(dir: string): Store {
  const cache = new Map<Dataset, unknown>();
  const read = <T,>(name: Dataset): T => {
    if (!cache.has(name)) cache.set(name, JSON.parse(fs.readFileSync(path.join(dir, DATASETS[name]), 'utf8')));
    return cache.get(name) as T;
  };
  const districts = read<Row[]>('districts');
  const states = read<Row[]>('states');
  const sites = read<Row[]>('sites');
  const districtById = new Map(districts.map((d) => [d.id, d]));

  // Station names are not served: some hold phone numbers or a person's name.
  type ChargersFile = { sources: string[]; rows: [number, number, number, string | null, number][] };
  const file = read<ChargersFile>('chargers');
  const chargersPublic: ChargersFile = { ...file, rows: file.rows.map(([lat, lon, si, , di]) => [lat, lon, si, null, di]) };
  cache.set('chargers', chargersPublic);
  // Privacy-safe charger rows: same fields and order as the Data page download (client/src/lib/chargerRecords.ts).
  // Operator is filled only where the source is the operator's own map.
  const meta = read<Row>('meta');
  const records: ChargerRecord[] = file.rows.map(([lat, lon, si, , di], i) => {
    const source = file.sources[si];
    const d = districts[di];
    return {
      id: `ch${String(i + 1).padStart(5, '0')}`,
      lat, lon, source,
      operator: OPERATOR_SOURCES.has(source) ? source : '',
      districtId: d.id, district: d.name, state: d.state,
    };
  });
  for (const name of ['national', 'corridors'] as const) read(name);

  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  return {
    revision: () => 0, // the files are read once
    dataset: async (name) => read(name),
    national: async () => read<Row>('national'),
    meta: async () => meta,
    states: async () => states,
    state: async (name) => {
      const s = states.find((x) => same(x.name, name));
      return s ? { ...s, districtList: districts.filter((d) => d.state === s.name).map((d) => d.id) } : null;
    },
    districts: async ({ state, band } = {}) => {
      let out = districts;
      if (state) out = out.filter((d) => same(d.state, state));
      if (band) out = out.filter((d) => String(d.gapBand) === band);
      return out;
    },
    district: async (id) => {
      const d = districtById.get(id);
      return d ? { ...d, sites: sites.filter((s) => s.districtId === d.id) } : null;
    },
    chargers: async ({ state, districtId } = {}) => {
      let out = records;
      if (state) out = out.filter((c) => same(c.state, state));
      if (districtId) out = out.filter((c) => c.districtId === districtId);
      return out;
    },
    corridors: async () => read<Row[]>('corridors'),
    sites: async (districtId) => (districtId ? sites.filter((s) => s.districtId === districtId) : sites),
  };
}
