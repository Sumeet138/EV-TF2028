import { Zap } from 'lucide-react';
import { hrefFor, isWorkspace, type Route, type View } from './lib/route';

// The four working screens, then the two reading pages. The bar is the same on every route: only the current link changes.
const TABS: { view: View; label: string }[] = [
  { view: 'map', label: 'Map' },
  { view: 'insights', label: 'Insights' },
  { view: 'planner', label: 'Planner' },
  { view: 'corridors', label: 'Corridors' },
];
const LINKS: { view: View; label: string }[] = [
  { view: 'data', label: 'Data' },
  { view: 'method', label: 'Method' },
];

/** The id of the slot the working screens fill with the coverage note (App.tsx portals into it). */
export const NAV_SLOT = 'nav-slot';

/** The one navbar, on every route. A district or state in focus carries across the working screens. */
export function SiteNav({ route }: { route: Route }) {
  const current = (v: View) => (route.view === v ? ('page' as const) : undefined);
  const keep = isWorkspace(route.view) ? { d: route.d, s: route.s } : {};
  return (
    <header className="site-nav">
      <div className="site-nav-in">
        <a className="site-brand" href={hrefFor('home')} aria-current={current('home')}><Zap aria-hidden="true" />EV Infra Map India</a>
        <nav className="site-tabs" aria-label="Views">
          {TABS.map(({ view, label }) => <a key={view} href={hrefFor(view, keep)} aria-current={current(view)}>{label}</a>)}
        </nav>
        <div id={NAV_SLOT} className="site-slot" />
        <nav className="site-links" aria-label="Reading">
          {LINKS.map(({ view, label }) => <a key={view} href={hrefFor(view)} aria-current={current(view)}>{label}</a>)}
        </nav>
      </div>
    </header>
  );
}
