import { useSyncExternalStore } from 'react';

export type View = 'home' | 'map' | 'scorecard' | 'planner' | 'corridors' | 'data' | 'method';
export const VIEWS: View[] = ['home', 'map', 'scorecard', 'planner', 'corridors', 'data', 'method'];
/** The working screens: they share the navbar tabs and the district and state selection. */
export const WORKSPACE: View[] = ['map', 'scorecard', 'planner', 'corridors'];
export const isWorkspace = (v: View) => WORKSPACE.includes(v);
/** Tab title for each view. */
export const TITLES: Record<View, string> = {
  home: 'EV Infra Map India', map: 'Map', scorecard: 'Scorecard', planner: 'Planner', corridors: 'Corridors', data: 'Data', method: 'Method',
};

export interface Route {
  view: View;
  /** Selected district id (?d=) */
  d: string | null;
  /** Selected state name (?s=) */
  s: string | null;
  params: URLSearchParams;
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}
const snapshot = () => window.location.hash;

function parse(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const params = new URLSearchParams(query);
  const view = (VIEWS as string[]).includes(path) ? (path as View) : 'home'; // a bare or unknown address is the landing page
  return { view, d: params.get('d'), s: params.get('s'), params };
}

/** True when the address names no view we have, so the caller can rewrite it to the landing page. */
export function isUnknown(hash: string): boolean {
  const path = hash.replace(/^#\/?/, '').split('?')[0];
  return path !== '' && !(VIEWS as string[]).includes(path);
}

/** Build an href for a view. Pass params: { d: 'maharashtra-pune' } to carry a selection. */
export function hrefFor(view: View, params: Record<string, string | null | undefined> = {}): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  const qs = q.toString();
  return `#/${view === 'home' ? '' : view}${qs ? `?${qs}` : ''}`;
}

export function navigate(view: View, params: Record<string, string | null | undefined> = {}) {
  window.location.hash = hrefFor(view, params);
}

/** Update params on the current view without adding a history entry. Params not named are kept. */
export function setParams(params: Record<string, string | null | undefined>) {
  const r = parse(window.location.hash);
  const merged: Record<string, string | null | undefined> = { ...Object.fromEntries(r.params), ...params };
  history.replaceState(null, '', hrefFor(r.view, merged));
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, snapshot);
  return parse(hash); // cheap; views should depend on route.d / route.s / route.view strings
}
