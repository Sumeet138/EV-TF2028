// The one place the client reads data from. Every view goes through loadDataset(), so moving from the
// static files to a database only changes this file: set VITE_DATA_SOURCE=api and the same datasets
// are read from the server's /api/datasets/<name>, whatever store the server has behind it.

/** Dataset name -> static file under public/data. The server serves the same names. */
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

// The API (SQLite) is the source by default, so the screen shows exactly what the database holds.
// VITE_DATA_SOURCE=static reads the exported files instead, for a build hosted without the server.
const FROM_API = import.meta.env.VITE_DATA_SOURCE !== 'static';
const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api';

const urlFor = (name: Dataset) =>
  FROM_API ? `${API_BASE}/datasets/${name}` : `${import.meta.env.BASE_URL}data/${DATASETS[name]}`;

export async function loadDataset<T>(name: Dataset): Promise<T> {
  const res = await fetch(urlFor(name));
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  try {
    return (await res.json()) as T;
  } catch {
    throw new Error(`${name}: not valid JSON`);
  }
}
