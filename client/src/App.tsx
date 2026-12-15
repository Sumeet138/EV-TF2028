import { lazy, Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { DataProvider, useData } from './lib/data';
import { formatPct } from './lib/format';
import { here, hrefFor, interceptLinks, isUnknown, isWorkspace, renamed, replaceTo, TITLES, useRoute, type Route, type View } from './lib/route';
import { NAV_SLOT, SiteNav } from './SiteNav';
import './ui';

const Landing = lazy(() => import('./landing/Landing'));

const views: Record<Exclude<View, 'home'>, ReturnType<typeof lazy>> = {
  map: lazy(() => import('./views/MapView')),
  insights: lazy(() => import('./views/InsightsView')),
  planner: lazy(() => import('./views/PlannerView')),
  corridors: lazy(() => import('./views/CorridorsView')),
  data: lazy(() => import('./views/DataView')),
  method: lazy(() => import('./views/MethodView')),
};

const Loading = () => <div className="boot" role="status">Loading view<span className="skeleton" aria-hidden="true" /></div>;

/** The coverage share stays in sight on every working screen (docs/CONTRACT.md); it sits in the navbar's slot. */
function Coverage() {
  const { national } = useData();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById(NAV_SLOT)), []);
  if (!slot) return null;
  return createPortal(
    <p className="coverage" title="A gap may be missing data, not a missing charger.">
      <strong>{formatPct(national.coverageShare)}</strong> of official stations mapped
      <span className="sr-only">. A gap may be missing data, not a missing charger.</span>
    </p>, slot);
}

function Workspace({ route }: { route: Route }) {
  const View = views[route.view as Exclude<View, 'home'>];
  // A new view starts at its top, not at the scroll position the last view left behind.
  useEffect(() => { document.getElementById('main')?.scrollTo({ top: 0 }); }, [route.view]);
  return (
    <div className="shell">
      <Coverage />
      <main id="main">
        <Suspense fallback={<Loading />}><View /></Suspense>
      </main>
    </div>
  );
}

export default function App() {
  const route = useRoute();
  useEffect(interceptLinks, []);
  const { view } = route;
  const home = view === 'home';
  const deep = route.params.has('sec'); // a link to a section of a reading page scrolls itself

  // An address that names no view becomes the landing page's address, so the bar never shows a route we do not have.
  useEffect(() => {
    const moved = renamed(here());
    if (moved) replaceTo(moved);
    else if (isUnknown(here())) replaceTo(hrefFor('home'));
  }, [route]);
  useEffect(() => {
    document.title = home ? TITLES.home : `${TITLES[view]} · ${TITLES.home}`;
    if (!deep) window.scrollTo(0, 0);
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  const Page = home ? Landing : views[view];
  // The landing page paints at once and fills its figures in when the data arrives; every other page waits for the data.
  return (
    <>
      <SiteNav route={route} />
      <DataProvider eager={home}>
        {isWorkspace(view) ? <Workspace route={route} /> : <Suspense fallback={home ? null : <Loading />}><Page /></Suspense>}
      </DataProvider>
    </>
  );
}
