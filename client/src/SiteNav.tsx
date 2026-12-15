import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChartNoAxesCombined, Map as MapIcon, Route as RouteIcon, SlidersHorizontal, Zap, type LucideIcon } from 'lucide-react';
import { here, hrefFor, isWorkspace, type Route, type View } from './lib/route';

// The four working screens. They live in this bar, not in a side rail.
const DEMO: { view: View; label: string; Icon: LucideIcon }[] = [
  { view: 'map', label: 'Map', Icon: MapIcon },
  { view: 'insights', label: 'Insights', Icon: ChartNoAxesCombined },
  { view: 'planner', label: 'Planner', Icon: SlidersHorizontal },
  { view: 'corridors', label: 'Corridors', Icon: RouteIcon },
];

/** The id of the slot the working screens fill with the coverage note (App.tsx portals into it). */
export const NAV_SLOT = 'nav-slot';

/** The one navbar, on every route. In the demo it carries the four working screens; elsewhere Demo returns to the last one open. */
export function SiteNav({ route }: { route: Route }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);

  const inDemo = isWorkspace(route.view);
  const last = useRef<string | null>(null);
  if (inDemo) last.current = here();
  const demo = last.current ?? hrefFor('map');
  const current = (on: boolean) => (on ? 'page' as const : undefined);
  const keep = { d: route.d, s: route.s };

  return (
    <header className="site-nav" data-ruled={scrolled || route.view !== 'home' || undefined} data-wide={inDemo || undefined}>
      <div className="site-nav-in">
        <a className="site-brand" href={hrefFor('home')} aria-current={current(route.view === 'home')}><Zap aria-hidden="true" />EV Infra Map India</a>
        {inDemo && (
          <nav className="site-tabs" aria-label="Demo views">
            {DEMO.map(({ view, label, Icon }) => (
              <a key={view} href={hrefFor(view, keep)} aria-current={current(route.view === view)}><Icon aria-hidden="true" /><span>{label}</span></a>
            ))}
          </nav>
        )}
        <div id={NAV_SLOT} className="site-slot" />
        <nav className="site-links" aria-label="Site">
          {!inDemo && <a href={demo}>Demo</a>}
          <a href={hrefFor('data')} aria-current={current(route.view === 'data')}>Data</a>
          <a href={hrefFor('method')} aria-current={current(route.view === 'method')}>Method</a>
        </nav>
        {!inDemo && (
          <a className="btn btn-primary site-cta" href={demo} aria-label="Open the demo">
            <span className="site-cta-long" aria-hidden="true">Open the demo</span><span className="site-cta-short" aria-hidden="true">Demo</span><ArrowRight aria-hidden="true" />
          </a>
        )}
      </div>
    </header>
  );
}
