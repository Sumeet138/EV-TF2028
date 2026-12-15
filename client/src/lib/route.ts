import { useSyncExternalStore } from 'react';

export type View = 'home' | 'map' | 'insights' | 'planner' | 'corridors' | 'data' | 'method';
export const VIEWS: View[] = ['home', 'map', 'insights', 'planner', 'corridors', 'data', 'method'];
/** The working screens: they share the navbar tabs and the district and state selection. */
export const WORKSPACE: View[] = ['map', 'insights', 'planner', 'corridors'];
export const isWorkspace = (v: View) => WORKSPACE.includes(v);
/** Tab title for each view. */
export const TITLES: Record<View, string> = {
  home: 'EV Infra Map India', map: 'Map', insights: 'Insights', planner: 'Planner', corridors: 'Corridors', data: 'Data', method: 'Method',
};

export interface Route {
  view: View;
  /** Selected district id (?d=) */
  d: string | null;
  /** Selected state name (?s=) */
  s: string | null;
  params: URLSearchParams;
}

// History routing: real paths (/map?d=...), not #/map. Pushes and replaces announce themselves with this event,
// since the browser fires popstate only for back and forward.
const CHANGE = 'routechange';
function subscribe(cb: () => void) {
  window.addEventListener('popstate', cb);
  window.addEventListener(CHANGE, cb);
  return () => { window.removeEventListener('popstate', cb); window.removeEventListener(CHANGE, cb); };
}
/** The current address as the router sees it: path plus query. */
export const here = () => window.location.pathname + window.location.search;
const snapshot = here;

/** Old view names that still work as links: /scorecard became /insights. */
const RENAMED: Record<string, View> = { scorecard: 'insights' };

function parse(addr: string): Route {
  const [path, query = ''] = addr.split('?');
  const params = new URLSearchParams(query);
  const bare = path.replace(/^\/+|\/+$/g, '');
  const name = RENAMED[bare] ?? bare;
  const view = (VIEWS as string[]).includes(name) && name !== 'home' ? (name as View) : 'home'; // a bare or unknown address is the landing page
  return { view, d: params.get('d'), s: params.get('s'), params };
}

/** The current name for an address under an old view name, query kept; null when it is already current. */
export function renamed(addr: string): string | null {
  const [path, query] = addr.split('?');
  const to = RENAMED[path.replace(/^\/+|\/+$/g, '')];
  return to ? `/${to}${query ? `?${query}` : ''}` : null;
}

/** True when the address names no view we have, so the caller can rewrite it to the landing page. */
export function isUnknown(addr: string): boolean {
  const name = addr.split('?')[0].replace(/^\/+|\/+$/g, '');
  return name !== '' && !(name in RENAMED) && (name === 'home' || !(VIEWS as string[]).includes(name));
}

/** Build an href for a view. Pass params: { d: 'maharashtra-pune' } to carry a selection. */
export function hrefFor(view: View, params: Record<string, string | null | undefined> = {}): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  const qs = q.toString();
  return `/${view === 'home' ? '' : view}${qs ? `?${qs}` : ''}`;
}

function go(href: string, replace: boolean) {
  if (href === here()) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', href);
  window.dispatchEvent(new Event(CHANGE));
}

export function navigate(view: View, params: Record<string, string | null | undefined> = {}) {
  go(hrefFor(view, params), false);
}

/** The route right now, for code that outlives a render (an answer that lands after the user moved on). */
export const currentRoute = (): Route => parse(here());

/** Update params on the current view without adding a history entry. Params not named are kept. */
export function setParams(params: Record<string, string | null | undefined>) {
  const r = parse(here());
  go(hrefFor(r.view, { ...Object.fromEntries(r.params), ...params }), true);
}

/** Replace the address outright (used to send an unknown path to the landing page). */
export const replaceTo = (href: string) => go(href, true);

/**
 * Plain <a href="/map"> links stay plain links (open in new tab, copy link, crawlable), but a normal click on one
 * that points inside the app is handled here instead of reloading the page. Installed once, from App.
 */
export function interceptLinks() {
  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element | null)?.closest?.('a');
    if (!a || a.target || a.hasAttribute('download') || a.getAttribute('rel')?.includes('external')) return;
    const url = new URL(a.href, window.location.href);
    if (url.origin !== window.location.origin || url.pathname.startsWith('/api/') || /\.[a-z0-9]+$/i.test(url.pathname)) return;
    e.preventDefault();
    if (url.hash && url.pathname === window.location.pathname && url.search === window.location.search) { document.querySelector(url.hash)?.scrollIntoView(); return; }
    go(url.pathname + url.search, false);
  };
  document.addEventListener('click', onClick);
  return () => document.removeEventListener('click', onClick);
}

export function useRoute(): Route {
  const addr = useSyncExternalStore(subscribe, snapshot);
  return parse(addr); // cheap; views should depend on route.d / route.s / route.view strings
}
