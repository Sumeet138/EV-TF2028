import { lazy, Suspense, useEffect } from 'react';
import { BarChart3, BookOpen, Database, Map as MapIcon, Route as RouteIcon, SlidersHorizontal, Zap, type LucideIcon } from 'lucide-react';
import { DataProvider, useData } from './lib/data';
import { formatPct } from './lib/format';
import { hrefFor, useRoute, type View } from './lib/route';
import './ui';

const views: Record<View, ReturnType<typeof lazy>> = {
  map: lazy(() => import('./views/MapView')),
  scorecard: lazy(() => import('./views/ScorecardView')),
  planner: lazy(() => import('./views/PlannerView')),
  corridors: lazy(() => import('./views/CorridorsView')),
  data: lazy(() => import('./views/DataView')),
  method: lazy(() => import('./views/MethodView')),
};

const NAV: { view: View; label: string; Icon: LucideIcon }[] = [
  { view: 'map', label: 'Map', Icon: MapIcon },
  { view: 'scorecard', label: 'Scorecard', Icon: BarChart3 },
  { view: 'planner', label: 'Planner', Icon: SlidersHorizontal },
  { view: 'corridors', label: 'Corridors', Icon: RouteIcon },
  { view: 'data', label: 'Data', Icon: Database },
  { view: 'method', label: 'Method', Icon: BookOpen },
];

function Shell() {
  const route = useRoute();
  const { national } = useData();
  const View = views[route.view];
  // A new view starts at its top, not at the scroll position the last view left behind.
  useEffect(() => { document.getElementById('main')?.scrollTo({ top: 0 }); }, [route.view]);
  return (
    <div className="shell">
      <aside className="rail on-dark">
        <a className="brand" href={hrefFor('map')} aria-label="EV Infra Map India, home">
          <Zap aria-hidden="true" />
          <span aria-hidden="true">EV Infra Map India</span>
        </a>
        <nav aria-label="Views">
          {NAV.map(({ view, label, Icon }) => (
            <a
              key={view}
              href={hrefFor(view, { d: route.d, s: route.s })}
              aria-current={route.view === view ? 'page' : undefined}
            >
              <Icon aria-hidden="true" />
              <span>{label}</span>
            </a>
          ))}
        </nav>
        <p className="coverage" title="A gap may be missing data, not a missing charger.">
          <strong>{formatPct(national.coverageShare)}</strong> <span>of official stations mapped</span>
          <span className="sr-only">. A gap may be missing data, not a missing charger.</span>
        </p>
      </aside>
      <main id="main">
        <Suspense fallback={<div className="boot" role="status">Loading view<span className="skeleton" aria-hidden="true" /></div>}>
          <View />
        </Suspense>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <DataProvider>
      <Shell />
    </DataProvider>
  );
}
