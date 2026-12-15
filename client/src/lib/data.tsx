import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type {
  Chargers, City, ContextPoints, Corridor, PowerPlants, District, DistrictId, Meta, National, Scenarios, Site, State, SubstationRow, Validation,
} from '../types';
import { loadDataset, type Dataset } from './source';

/** FeatureCollection with properties.id = DistrictId. */
export interface DistrictGeoJSON {
  type: 'FeatureCollection';
  features: { type: 'Feature'; properties: { id: DistrictId } & Record<string, unknown>; geometry: unknown }[];
}

export interface DataShape {
  geo: DistrictGeoJSON;
  districts: District[];
  states: State[];
  national: National;
  corridors: Corridor[];
  sites: Site[];
  scenarios: Scenarios;
  meta: Meta;
  districtById: Map<DistrictId, District>;
  stateByName: Map<string, State>;
}

async function loadAll(): Promise<DataShape> {
  const [geo, districts, states, national, corridors, sites, scenarios, meta] = await Promise.all([
    loadDataset<DistrictGeoJSON>('geo'),
    loadDataset<District[]>('districts'),
    loadDataset<State[]>('states'),
    loadDataset<National>('national'),
    loadDataset<Corridor[]>('corridors'),
    loadDataset<Site[]>('sites'),
    loadDataset<Scenarios>('scenarios'),
    loadDataset<Meta>('meta'),
  ]);
  return {
    geo, districts, states, national, corridors, sites, scenarios, meta,
    districtById: new Map(districts.map((d) => [d.id, d])),
    stateByName: new Map(states.map((s) => [s.name, s])),
  };
}

const Ctx = createContext<DataShape | null>(null);

/** Everything except chargers and substations. Only call under <DataProvider>. */
export function useData(): DataShape {
  const v = useContext(Ctx);
  if (!v) throw new Error('useData must be used inside <DataProvider>');
  return v;
}

/** Same data, or null while it is still loading. For the landing page, which paints before the data arrives. */
export const useDataMaybe = (): DataShape | null => useContext(Ctx);

// Lazy datasets: fetched once on first use, cached for the session.
const lazy = new Map<string, Promise<unknown>>();
export type Lazy<T> = { status: 'loading' } | { status: 'error'; error: Error } | { status: 'ready'; data: T };

function useLazy<T>(file: Dataset): Lazy<T> {
  const [state, setState] = useState<Lazy<T>>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    let p = lazy.get(file) as Promise<T> | undefined;
    if (!p) {
      p = loadDataset<T>(file);
      lazy.set(file, p);
      p.catch(() => lazy.delete(file)); // allow retry on next mount
    }
    p.then((data) => live && setState({ status: 'ready', data }))
      .catch((e: Error) => live && setState({ status: 'error', error: e }));
    return () => { live = false; };
  }, [file]);
  return state;
}
export const useChargers = () => useLazy<Chargers>('chargers');
export const useSubstations = () => useLazy<SubstationRow[]>('substations');
export const useContextPoints = () => useLazy<ContextPoints>('context');
export const usePowerPlants = () => useLazy<PowerPlants>('powerplants');
export const useCities = () => useLazy<City[]>('cities');
export const useValidation = () => useLazy<Validation>('validation');

function DataError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div className="boot" role="alert">
      <h1>Data did not load</h1>
      <p>{error.message}. Check that the data files are in place, then try again.</p>
      <button className="btn btn-primary" onClick={onRetry}>Retry</button>
    </div>
  );
}

/** On the landing page a failed load is a small banner over the page: its figures stay as dashes, the rest still reads. */
function DataBanner({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="data-banner" role="alert">
      <span>Live figures did not load.</span>
      <button type="button" className="btn btn-secondary" onClick={onRetry}>Retry</button>
    </div>
  );
}

/** `eager` renders children while the data loads (they read useDataMaybe); otherwise a loading screen holds the place. */
export function DataProvider({ children, eager = false }: { children: ReactNode; eager?: boolean }) {
  const [state, setState] = useState<Lazy<DataShape>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => { setState({ status: 'loading' }); setAttempt((n) => n + 1); }, []);

  useEffect(() => {
    let live = true;
    loadAll()
      .then((data) => live && setState({ status: 'ready', data }))
      .catch((e: Error) => live && setState({ status: 'error', error: e }));
    return () => { live = false; };
  }, [attempt]);

  const value = useMemo(() => (state.status === 'ready' ? state.data : null), [state]);

  if (eager && state.status === 'error') return <><DataBanner onRetry={retry} /><Ctx.Provider value={null}>{children}</Ctx.Provider></>;
  if (state.status === 'error') return <DataError error={state.error} onRetry={retry} />;
  if (eager && state.status !== 'ready') return <Ctx.Provider value={null}>{children}</Ctx.Provider>;
  if (state.status === 'loading') {
    return <div className="boot" role="status" aria-live="polite"><span><span className="boot-dot" />Loading district data</span><span className="skeleton" aria-hidden="true" /></div>;
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
