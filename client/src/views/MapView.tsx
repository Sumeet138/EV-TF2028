import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap, ExpressionSpecification, MapLayerMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { ExternalLink, X } from 'lucide-react';
import { useData, useChargers, useCities, useContextPoints, usePowerPlants, useSubstations } from '../lib/data';
import { setParams, useRoute, hrefFor } from '../lib/route';
import { formatCompactIN, formatIN, formatKm, formatPct, gapBandLabel, isUnscored } from '../lib/format';
import { bivariateBreaks, bivariateClass, bivariateMeaning, chargersPer1000, describeDistrict, type BivBreaks, type BivClass } from '../lib/bivariate';
import { googleMapsUrl, streetViewUrl } from '../lib/mapLinks';
import { effectiveChargers } from '../lib/planning';
import { Select, Milestone, ModelledTag } from '../ui';
import type { District, GapBand, Site } from '../types';
import './MapView.css';

type Mode = 'biv' | 'gap' | 'evpc';
type Basemap = 'light' | 'satellite' | 'none';
type Overlay = 'chargers' | 'substations' | 'corridors' | 'sites' | 'context' | 'power' | 'cities';
const MODES: [Mode, string][] = [['biv', 'EVs and chargers'], ['gap', 'Gap score'], ['evpc', 'EVs per charger']];
const BASEMAPS: [Basemap, string][] = [['light', 'Streets'], ['satellite', 'Satellite'], ['none', 'None']];
const OVERLAYS: [Overlay, string][] = [
  ['chargers', 'Chargers'], ['substations', 'Substations'], ['power', 'Power plants'], ['corridors', 'Corridors'],
  ['sites', 'Candidate sites'], ['context', 'Tourism, industry, airports'], ['cities', 'City outlines (Pune, Mumbai)'],
];
const CONTEXT_COLORS: Record<string, string> = { tourism: '--marigold', industrial: '--peacock-700', airport: '--rani' };
const CONTEXT_LABEL: Record<string, string> = { tourism: 'Tourism site', industrial: 'Industrial area', airport: 'Airport' };
const GRID_LABEL = { near: 'near a substation (2 km or less)', medium: 'medium distance to a substation (2 to 10 km)', far: 'far from a substation (over 10 km)' } as const;
const EVPC_STEPS = [50, 100, 200, 400]; // EVs per charger break points for the alternate layer
const LABEL_ZOOM = 6; // district names appear from here
const FILL_OPACITY: Record<Basemap, number> = { none: 1, light: 0.62, satellite: 0.4 };
const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const SRC_COLORS = ['--indigo-dye', '--parrot', '--peacock-700', '--sindoor', '--marigold', '--rani'];
const TYPE_LABEL: Record<Site['chargerType'], string> = { ac: 'AC', dc30: 'DC 30 kW', dc60: 'DC 60 kW', dc120: 'DC 120 kW' };
const BIV = [0, 1, 2].flatMap((e) => [0, 1, 2].map((c) => `${e}-${c}`));

// Keyless tiles. CARTO now watermarks keyless requests ("API KEY REQUIRED"), so the light map is Esri Light Gray.
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const ESRI_GRAY = 'Esri, HERE, Garmin, © OpenStreetMap contributors, and the GIS User Community';
const BASEMAP_SOURCES = {
  'bm-light': { type: 'raster', tileSize: 256, maxzoom: 16, tiles: [`${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`], attribution: `Tiles © ${ESRI_GRAY}` },
  'bm-satellite': { type: 'raster', tileSize: 256, maxzoom: 18, tiles: [`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`], attribution: 'Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community' },
  // Roads and highways on a transparent layer, drawn above the district colours so they stay readable.
  'bm-roads': { type: 'raster', tileSize: 256, maxzoom: 16, tiles: [`${ESRI}/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}`], attribution: `Roads © ${ESRI_GRAY}` },
} as const;

// Overlays whose file loads on first use: show progress beside the toggle until it arrives.
const LAZY_LAYER = { chargers: useChargers, substations: useSubstations, context: useContextPoints, power: usePowerPlants, cities: useCities };
function LayerLoading({ layer }: { layer: keyof typeof LAZY_LAYER }) {
  const status = LAZY_LAYER[layer]().status; // same hook for the life of this keyed instance; files are cached
  if (status === 'ready') return null;
  if (status === 'error') return <span className="layer-state map-warn">could not load</span>;
  return <span className="layer-state" role="status" aria-label="Loading layer"><span className="skeleton" /></span>;
}

function bounds(geom: unknown): [number, number, number, number] {
  const b: [number, number, number, number] = [180, 90, -180, -90];
  const walk = (c: unknown) => {
    const a = c as number[] | unknown[];
    if (typeof a[0] === 'number') {
      const [x, y] = a as number[];
      b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
    } else a.forEach(walk);
  };
  walk((geom as { coordinates: unknown }).coordinates);
  return b;
}

function hatch(): ImageData {
  const c = document.createElement('canvas'); c.width = c.height = 8;
  const g = c.getContext('2d')!;
  g.fillStyle = css('--gap-none'); g.fillRect(0, 0, 8, 8);
  g.strokeStyle = css('--ink-soft'); g.lineWidth = 1;
  g.beginPath(); g.moveTo(0, 8); g.lineTo(8, 0); g.stroke();
  return g.getImageData(0, 0, 8, 8);
}

/** A point the user clicked: a site or a charger, shown with map links. */
interface PointInfo { title: string; lines: string[]; lat: number; lon: number }

function MapLinks({ lat, lon }: { lat: number; lon: number }) {
  return (
    <p className="map-links">
      <a href={googleMapsUrl(lat, lon)} target="_blank" rel="noreferrer">Open in Google Maps <ExternalLink aria-hidden="true" size={12} /></a>
      <a href={streetViewUrl(lat, lon)} target="_blank" rel="noreferrer">Street View <ExternalLink aria-hidden="true" size={12} /></a>
    </p>
  );
}

export default function MapView() {
  const data = useData();
  const route = useRoute();
  const { districts, districtById, geo, national, states, stateByName } = data;
  const el = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MLMap | null>(null);
  const [mode, setMode] = useState<Mode>('biv');
  const [basemap, setBasemap] = useState<Basemap>(() => (navigator.onLine === false ? 'none' : 'light'));
  const [tilesFailed, setTilesFailed] = useState(false);
  const [on, setOn] = useState<Record<Overlay, boolean>>({ chargers: false, substations: false, corridors: false, sites: false, context: false, power: false, cities: false });
  const [stateF, setStateF] = useState('');
  const [query, setQuery] = useState('');
  const [painted, setPainted] = useState(false);
  const [tip, setTip] = useState<{ x: number; y: number; d: District } | null>(null);
  const [point, setPoint] = useState<PointInfo | null>(null);
  const selected = route.d ? districtById.get(route.d) ?? null : null;
  const autoPicked = useRef<string | null>(null); // the seeded worst district keeps the national view

  const breaks: BivBreaks = useMemo(() => ({
    evs: bivariateBreaks(districts.map((d) => d.evs)),
    chargers: bivariateBreaks(districts.map(chargersPer1000)),
  }), [districts]);
  const bivOf = (d: District): BivClass => bivariateClass(d.evs, chargersPer1000(d), breaks);

  const fc = useMemo(() => ({
    ...geo,
    features: geo.features.map((f) => {
      const d = districtById.get(f.properties.id);
      const c = d ? bivariateClass(d.evs, chargersPer1000(d), breaks) : null;
      return { ...f, properties: { id: f.properties.id, state: d?.state ?? '', band: !d || isUnscored(d) ? 0 : d.gapBand, evpc: d?.evsPerCharger ?? -1, biv: c ? `${c.ev}-${c.ch}` : '' } };
    }),
  }), [geo, districtById, breaks]);
  const geomById = useMemo(() => new Map(geo.features.map((f) => [f.properties.id, f.geometry])), [geo]);

  const unscored = selected ? isUnscored(selected) : false;
  useEffect(() => {
    if (route.d) return;
    const worst = districts.filter((d) => !isUnscored(d)).sort((a, b) => b.gapScore - a.gapScore)[0];
    if (worst) { autoPicked.current = worst.id; setParams({ d: worst.id }); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (id: string | null) => setParams({ d: id });

  // init map once
  useEffect(() => {
    const m = new maplibregl.Map({
      container: el.current!,
      style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': css('--chalk') } }] },
      bounds: [68, 6, 98, 36.5], fitBoundsOptions: { padding: 20 }, attributionControl: { compact: true },
      minZoom: 2.5, maxZoom: 16,
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    // Basemap fallback: if tiles keep failing before any arrives, drop to the blank style.
    let tileErrors = 0, tileLoaded = false;
    m.on('error', (e) => {
      const id = (e as { sourceId?: string }).sourceId;
      if (!id?.startsWith('bm-') || tileLoaded) return;
      if (++tileErrors >= 4) { setBasemap('none'); setTilesFailed(true); }
    });
    m.on('data', (e) => {
      if ((e as { sourceId?: string; tile?: unknown }).tile && (e as { sourceId?: string }).sourceId?.startsWith('bm-')) tileLoaded = true;
    });
    m.on('load', () => {
      m.addImage('hatch', hatch());
      for (const [id, src] of Object.entries(BASEMAP_SOURCES)) m.addSource(id, src as never);
      for (const id of ['bm-light', 'bm-satellite']) m.addLayer({ id, type: 'raster', source: id, layout: { visibility: 'none' } });
      m.addSource('districts', { type: 'geojson', data: fc as never, promoteId: 'id' });
      m.addLayer({ id: 'district-fill', type: 'fill', source: 'districts', paint: { 'fill-color': css('--gap-none'), 'fill-opacity': 1 } });
      m.addLayer({ id: 'district-hatch', type: 'fill', source: 'districts', filter: ['==', ['get', 'band'], 0], paint: { 'fill-pattern': 'hatch' } });
      m.addLayer({ id: 'bm-roads', type: 'raster', source: 'bm-roads', minzoom: 5, layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.85 } });
      m.addLayer({ id: 'district-line', type: 'line', source: 'districts', paint: { 'line-color': css('--white'), 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.6, 7, 1.2, 10, 2] } });
      m.addLayer({ id: 'district-hover', type: 'line', source: 'districts', filter: ['==', ['get', 'id'], ''], paint: { 'line-color': css('--ink'), 'line-width': 1.5, 'line-opacity': 0.75 } });
      m.addLayer({ id: 'district-sel', type: 'line', source: 'districts', filter: ['==', ['get', 'id'], ''], paint: { 'line-color': css('--ink'), 'line-width': 2.5 } });
      let hovered = '';
      const hover = (id: string) => { if (id !== hovered) { hovered = id; m.setFilter('district-hover', ['==', ['get', 'id'], id]); } };
      const pointLayers = () => ['sites', 'ch-pt', 'ch-cluster', 'ctx', 'pp'].filter((l) => m.getLayer(l));
      m.on('click', 'district-fill', (e: MapLayerMouseEvent) => {
        if (pointLayers().length && m.queryRenderedFeatures(e.point, { layers: pointLayers() }).length) return; // a point was clicked
        const id = e.features?.[0]?.properties?.id as string | undefined;
        if (id) setParams({ d: id });
      });
      m.on('mousemove', 'district-fill', (e: MapLayerMouseEvent) => {
        m.getCanvas().style.cursor = 'pointer';
        const id = e.features?.[0]?.properties?.id as string | undefined;
        const d = id ? districtById.get(id) : undefined;
        hover(id ?? '');
        setTip(d ? { x: e.point.x, y: e.point.y, d } : null);
      });
      m.on('mouseleave', 'district-fill', () => { m.getCanvas().style.cursor = ''; hover(''); setTip(null); });
      m.on('movestart', () => setTip(null)); // wheel zoom moves the map under a still cursor
      setMap(m);
      m.once('idle', () => setPainted(true));
    });
    return () => { m.remove(); setMap(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // basemap visibility
  useEffect(() => {
    if (!map) return;
    map.setLayoutProperty('bm-light', 'visibility', basemap === 'light' ? 'visible' : 'none');
    map.setLayoutProperty('bm-satellite', 'visibility', basemap === 'satellite' ? 'visible' : 'none');
    map.setLayoutProperty('bm-roads', 'visibility', basemap === 'none' ? 'none' : 'visible');
  }, [map, basemap]);

  // fill colour by mode, state dim, opacity over the basemap
  useEffect(() => {
    if (!map) return;
    const g = [1, 2, 3, 4, 5].flatMap((b) => [b, css(`--gap-${b}`)]);
    const color: ExpressionSpecification = mode === 'biv'
      ? ['match', ['get', 'biv'], ...BIV.flatMap((k) => [k, css(`--biv-${k}`)]), css('--gap-none')] as never
      : mode === 'gap'
        ? ['match', ['get', 'band'], ...g, css('--gap-none')] as never
        : ['step', ['get', 'evpc'], css('--gap-none'), 0, css('--gap-1'), EVPC_STEPS[0], css('--gap-2'), EVPC_STEPS[1], css('--gap-3'), EVPC_STEPS[2], css('--gap-4'), EVPC_STEPS[3], css('--gap-5')] as never;
    map.setPaintProperty('district-fill', 'fill-color', color);
    map.setFilter('district-hatch', mode === 'gap' ? ['==', ['get', 'band'], 0] : mode === 'evpc' ? ['<', ['get', 'evpc'], 0] : ['==', ['get', 'biv'], '']);
    const base = FILL_OPACITY[basemap];
    map.setPaintProperty('district-fill', 'fill-opacity', stateF ? ['case', ['==', ['get', 'state'], stateF], base, Math.min(base, 0.2)] : base);
    map.setPaintProperty('district-line', 'line-color', css(basemap === 'satellite' ? '--marigold' : '--white'));
  }, [map, mode, stateF, basemap]);

  // selection highlight, fit, restore from URL
  useEffect(() => {
    if (!map) return;
    map.setFilter('district-sel', ['==', ['get', 'id'], selected?.id ?? '']);
    const g = selected && geomById.get(selected.id);
    if (g && autoPicked.current !== selected?.id) {
      const b = bounds(g);
      const narrow = window.innerWidth < 800;
      map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: narrow ? { top: 60, bottom: 280, left: 20, right: 20 } : { top: 40, bottom: 260, left: 40, right: 40 }, maxZoom: 9, duration: 600 });
    }
  }, [map, selected?.id, geomById]); // eslint-disable-line react-hooks/exhaustive-deps

  // state filter fit
  const chooseState = (s: string) => {
    setStateF(s);
    if (!map) return;
    if (!s) { map.fitBounds([68, 6, 98, 36.5] as never, { padding: 20 }); return; }
    const ids = new Set(districts.filter((d) => d.state === s).map((d) => d.id));
    const b: [number, number, number, number] = [180, 90, -180, -90];
    for (const f of geo.features) if (ids.has(f.properties.id)) {
      const x = bounds(f.geometry);
      b[0] = Math.min(b[0], x[0]); b[1] = Math.min(b[1], x[1]); b[2] = Math.max(b[2], x[2]); b[3] = Math.max(b[3], x[3]);
    }
    map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 40, duration: 600 });
  };

  const inState = useMemo(() => districts.filter((d) => !stateF || d.state === stateF), [districts, stateF]);
  const label = (d: District) => `${d.name}, ${d.state}`;
  const onSearch = (v: string) => {
    setQuery(v);
    const d = districts.find((x) => label(x).toLowerCase() === v.trim().toLowerCase());
    if (d) { pick(d.id); setQuery(''); }
  };
  const stateOpts = [{ value: '', label: 'All states' }, ...states.map((s) => ({ value: s.name, label: s.name }))];
  const distOpts = [{ value: '', label: 'Choose a district' }, ...inState.map((d) => ({ value: d.id, label: stateF ? d.name : label(d) }))];
  const selClass = selected ? bivOf(selected) : null;
  const selUptime = selected ? stateByName.get(selected.state)?.uptime : null;

  return (
    <div className="mapview">
      <div ref={el} className="map-canvas" aria-label="Map of India by district: EVs against chargers" />
      {!painted && <p className="map-loading" role="status">Drawing 735 districts</p>}
      {map && <DistrictLabels map={map} districts={districts} />}
      {map && <Overlays map={map} on={on} onPoint={setPoint} />}

      <div className="map-controls">
        <Select label="State" value={stateF} options={stateOpts} onChange={chooseState} />
        <Select label="District" value={selected?.id ?? ''} options={distOpts} onChange={(v) => pick(v || null)} />
        <div className="field">
          <label htmlFor="map-search">Search district</label>
          <input id="map-search" className="select" list="map-districts" value={query} placeholder="Type a district"
            onChange={(e) => onSearch(e.target.value)} autoComplete="off" />
          <datalist id="map-districts">{inState.map((d) => <option key={d.id} value={label(d)} />)}</datalist>
        </div>
        <fieldset className="map-layers">
          <legend>Colour districts by</legend>
          {MODES.map(([k, l]) => (
            <label key={k}><input type="radio" name="mode" checked={mode === k} onChange={() => setMode(k)} />{l}</label>
          ))}
        </fieldset>
        <fieldset className="map-layers">
          <legend>Background</legend>
          {BASEMAPS.map(([k, l]) => (
            <label key={k}><input type="radio" name="basemap" checked={basemap === k} onChange={() => { setBasemap(k); setTilesFailed(false); }} />{l}</label>
          ))}
        </fieldset>
        <fieldset className="map-layers">
          <legend>Layers</legend>
          {OVERLAYS.map(([k, l]) => (
            <label key={k}><input type="checkbox" checked={on[k]} onChange={(e) => setOn({ ...on, [k]: e.target.checked })} />{l}
              {on[k] && k in LAZY_LAYER && <LayerLoading key={k} layer={k as keyof typeof LAZY_LAYER} />}</label>
          ))}
        </fieldset>
      </div>

      <div className="map-legend">
        {mode === 'biv' ? <BivLegend breaks={breaks} /> : (
          <>
            <strong>{mode === 'gap' ? 'Charging gap' : 'EVs per charger'} {mode === 'evpc' && <ModelledTag />}</strong>
            <ul>
              {([1, 2, 3, 4, 5] as GapBand[]).map((b) => (
                <li key={b}><i className={`sw-${b}`} />
                  {mode === 'gap' ? gapBandLabel(b)
                    : b === 1 ? `Under ${EVPC_STEPS[0]}` : b === 5 ? `${EVPC_STEPS[3]}+` : `${EVPC_STEPS[b - 2]} to ${EVPC_STEPS[b - 1]}`}
                </li>
              ))}
              <li><i className="hatch" />No data</li>
            </ul>
          </>
        )}
        <OverlayLegend on={on} />
        <p className="map-coverage">
          Inventory covers {formatPct(national.coverageShare)} of {formatIN(national.chargersOfficial)} official stations. A gap is not proof there are no chargers.
        </p>
        <details className="map-coverage">
          <summary>About this map</summary>
          <p>Official station count as of {national.chargersOfficialAsOf}. District boundaries follow the official district dataset used for every figure (geoBoundaries, LGD-based, 2021), whatever the background map shows. District names appear when you zoom in.</p>
        </details>
        {tilesFailed && <p className="map-coverage map-warn" role="status">Background tiles did not load, so the map shows districts only.</p>}
      </div>

      {tip && (
        <div className="map-tip" role="presentation" style={{
          left: tip.x > (el.current?.clientWidth ?? 0) - 360 ? undefined : tip.x + 12,
          right: tip.x > (el.current?.clientWidth ?? 0) - 360 ? (el.current?.clientWidth ?? 0) - tip.x + 12 : undefined,
          top: tip.y > (el.current?.clientHeight ?? 0) - 140 ? undefined : tip.y + 12,
          bottom: tip.y > (el.current?.clientHeight ?? 0) - 140 ? (el.current?.clientHeight ?? 0) - tip.y + 12 : undefined,
        }}>
          {describeDistrict(tip.d, bivOf(tip.d))}
          {mode === 'gap' && (
            <> {isUnscored(tip.d) ? 'It has no gap score, because no Census record matched.' : `Gap score ${formatIN(tip.d.gapScore)} of 100, ${gapBandLabel(tip.d.gapBand).toLowerCase()}.`}</>
          )}
        </div>
      )}

      {point && (
        <aside className="map-point" aria-label={point.title}>
          <button className="map-sheet-x" onClick={() => setPoint(null)} aria-label="Close point details"><X size={16} /></button>
          <h3>{point.title}</h3>
          {point.lines.map((l) => <p key={l}>{l}</p>)}
          <MapLinks lat={point.lat} lon={point.lon} />
        </aside>
      )}

      {selected && (
        <aside className="map-sheet" aria-label={`${selected.name} detail`}>
          <button className="map-sheet-x" onClick={() => pick(null)} aria-label="Close district panel"><X size={18} /></button>
          <Milestone key={selected.id} cap={selected.code}
            reading={selected.evsPerCharger == null ? 'No chargers found' : formatIN(selected.evsPerCharger)}
            unit={selected.evsPerCharger == null ? 'in our inventory' : 'EVs per charger'}
            sub={`${selected.name}, ${selected.state}`} animate={false} />
          <div className="map-sheet-body">
            <h2>{selected.name} <ModelledTag note={selected.evsSource === 'rto' ? 'Modelled. State VAHAN total split using registrations at the RTOs matched to this district.' : 'Modelled. No RTO matched this district, so the state VAHAN total is split using district indicators.'} /></h2>
            {selClass && (
              <p className="map-band"><i style={{ background: `var(--biv-${selClass.ev}-${selClass.ch})` }} />
                {bivariateMeaning(selClass)}</p>
            )}
            <p className="map-band"><i className={`sw-${unscored ? 0 : selected.gapBand}`} />
              {unscored ? 'No data, not scored' : `${gapBandLabel(selected.gapBand)}, gap score ${formatIN(selected.gapScore)} of 100`}</p>
            {selected.gapDrivers.length > 0 && <ul className="map-drivers">{selected.gapDrivers.map((x) => <li key={x}>{x}</li>)}</ul>}
            <dl>
              <div><dt>EVs</dt><dd>{formatIN(selected.evs)} <ModelledTag /></dd></div>
              <div><dt>Chargers found</dt><dd>{formatIN(selected.chargers)}</dd></div>
              {selUptime && (
                <div><dt>Effective, oil-company stations only</dt>
                  <dd title={`Chargers found x ${formatPct(selUptime.share)}, the share of ${selected.state}'s oil-company stations that were working`}>
                    {formatIN(effectiveChargers(selected.chargers, selUptime))}</dd></div>
              )}
              <div><dt>Adjusted for coverage</dt><dd>{formatIN(selected.chargersAdjusted, 1)}</dd></div>
              <div><dt>To add by 2030</dt><dd>{formatIN(selected.forecast['2030'].chargersToAdd)} <ModelledTag /></dd></div>
              {selected.population2025 != null && <div><dt>Population 2025 (WorldPop)</dt><dd>{formatCompactIN(selected.population2025)} <ModelledTag note="Modelled. WorldPop 2025 spreads people by a model; dense cores such as Mumbai come out far below Census 2011, which inflates their per-person figures." /></dd></div>}
              {selected.chargersPerLakh != null && <div><dt>Chargers per lakh people</dt><dd>{formatIN(selected.chargersPerLakh, 1)}</dd></div>}
              {selected.chargersPer1000Evs != null && <div><dt>Chargers per 1,000 EVs</dt><dd>{formatIN(selected.chargersPer1000Evs, 1)}</dd></div>}
            </dl>
            {selected.evsPerCharger == null && <p className="map-note">We found no chargers here. The inventory is partial, so this may be a data gap, not an absence.</p>}
            <MapLinks lat={selected.lat} lon={selected.lon} />
            <a className="btn btn-primary" href={hrefFor('planner', { d: selected.id })}>Plan this district</a>
          </div>
        </aside>
      )}
    </div>
  );
}

function BivLegend({ breaks }: { breaks: BivBreaks }) {
  const rows = [2, 1, 0]; // chargers per EV high at the top
  const r = (v: number) => formatIN(v, 1);
  return (
    <>
      <strong>EVs against chargers <ModelledTag note="EVs are modelled; chargers are stations found in our inventory." /></strong>
      <div className="biv">
        <div className="biv-grid" role="img" aria-label="Three by three colour grid: EVs left to right, chargers per 1,000 EVs bottom to top">
          {rows.flatMap((c) => [0, 1, 2].map((e) => <i key={`${e}-${c}`} style={{ background: `var(--biv-${e}-${c})` }} />))}
        </div>
        <p className="biv-axes"><span>↑ Chargers per 1,000 EVs</span><span>→ EVs (modelled)</span></p>
      </div>
      <ul className="biv-names">
        <li><i className="biv-2-0" /><b>Under-served</b>: many EVs, few chargers for them</li>
        <li><i className="biv-0-2" /><b>Ahead of demand</b>: few EVs, many chargers for them</li>
        <li><i className="biv-2-2" /><b>Busy</b>: many EVs, chargers keeping up</li>
        <li><i className="biv-0-0" /><b>Early</b>: few EVs, few chargers</li>
      </ul>
      <p className="map-coverage">Thirds of all districts. EVs: up to {formatIN(breaks.evs[0])}, up to {formatIN(breaks.evs[1])}, more. Chargers per 1,000 EVs: up to {r(breaks.chargers[0])}, up to {r(breaks.chargers[1])}, more.</p>
    </>
  );
}

function OverlayLegend({ on }: { on: Record<Overlay, boolean> }) {
  const { sites } = useData();
  const ch = useChargers();
  if (!Object.values(on).some(Boolean)) return null;
  return (
    <ul className="map-overlay-legend">
      {on.chargers && (
        <li>
          <span><i className="dot k-chargers" /><b>Chargers</b>, numbered circles are clusters; click to zoom in</span>
          {ch.status === 'ready' && (
            <span className="src-keys">{ch.data.sources.map((s, i) => (
              <span key={s}><i className="dot sm" style={{ background: `var(${SRC_COLORS[i % SRC_COLORS.length]})` }} />{s}</span>
            ))}</span>
          )}
        </li>
      )}
      {on.substations && <li><span><i className="dot sm k-substations" /><b>Substations</b> (OpenStreetMap)</span></li>}
      {on.corridors && (
        <li><span><i className="line k-corridors" /><b>National highway corridors</b></span>
          <span><i className="line thick k-gap" />Stretch longer than the 25 km spacing norm</span></li>
      )}
      {on.sites && <li><span><i className="dot ring k-sites" /><b>Candidate sites</b> ({formatIN(sites.length)}), click for details</span></li>}
      {on.power && <li><span><i className="dot sq k-power" /><b>Power plants</b> (CEA), size by capacity</span></li>}
      {on.context && (
        <li><span><b>Demand generators</b> (OpenStreetMap)</span>
          <span className="src-keys">{Object.entries(CONTEXT_LABEL).map(([k, l]) => (
            <span key={k}><i className="dot sm" style={{ background: `var(${CONTEXT_COLORS[k]})` }} />{l}</span>
          ))}</span></li>
      )}
      {on.cities && <li><span><i className="line dash" /><b>City outlines</b>, GHSL urban centre</span></li>}
    </ul>
  );
}

/** District names as DOM text from LABEL_ZOOM, so they need no font tiles and survive a tile failure. */
function DistrictLabels({ map, districts }: { map: MLMap; districts: District[] }) {
  const [labels, setLabels] = useState<{ id: string; name: string; x: number; y: number }[]>([]);
  const byArea = useMemo(() => [...districts].sort((a, b) => b.areaKm2 - a.areaKm2), [districts]);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (map.getZoom() < LABEL_ZOOM) { setLabels([]); return; }
        const b = map.getBounds();
        // Greedy declutter: larger districts first, skip a name whose box would overlap one already placed.
        const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
        const out: { id: string; name: string; x: number; y: number }[] = [];
        for (const d of byArea) {
          if (!b.contains([d.lon, d.lat])) continue;
          const p = map.project([d.lon, d.lat]);
          const w = d.name.length * 3.6 + 4, box = { x0: p.x - w, x1: p.x + w, y0: p.y - 8, y1: p.y + 8 };
          if (placed.some((q) => box.x0 < q.x1 && box.x1 > q.x0 && box.y0 < q.y1 && box.y1 > q.y0)) continue;
          placed.push(box);
          out.push({ id: d.id, name: d.name, x: p.x, y: p.y });
        }
        setLabels(out);
      });
    };
    update();
    map.on('move', update);
    return () => { cancelAnimationFrame(frame); map.off('move', update); };
  }, [map, byArea]);
  return (
    <div className="map-labels" aria-hidden="true">
      {labels.map((l) => <span key={l.id} style={{ transform: `translate(${l.x}px, ${l.y}px) translate(-50%, -50%)` }}>{l.name}</span>)}
    </div>
  );
}

/** Overlay layers; each child mounts only when toggled so lazy files load on demand. */
function Overlays({ map, on, onPoint }: { map: MLMap; on: Record<Overlay, boolean>; onPoint: (p: PointInfo) => void }) {
  return (
    <>
      {on.chargers && <ChargerLayer map={map} onPoint={onPoint} />}
      {on.substations && <SubstationLayer map={map} />}
      {on.corridors && <CorridorLayer map={map} />}
      {on.sites && <SiteLayer map={map} onPoint={onPoint} />}
      {on.context && <ContextLayer map={map} onPoint={onPoint} />}
      {on.power && <PowerLayer map={map} onPoint={onPoint} />}
      {on.cities && <CityLayer map={map} onPoint={onPoint} />}
    </>
  );
}

function useLayers(map: MLMap, add: () => (() => void) | void, ids: string[], sources: string[], deps: unknown[]) {
  useEffect(() => {
    const off = add();
    return () => {
      off?.();
      if (!map.getStyle()) return;
      ids.forEach((i) => map.getLayer(i) && map.removeLayer(i));
      sources.forEach((s) => map.getSource(s) && map.removeSource(s));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

function ChargerLayer({ map, onPoint }: { map: MLMap; onPoint: (p: PointInfo) => void }) {
  const { districts } = useData();
  const r = useChargers();
  const ready = r.status === 'ready' ? r.data : null;
  useLayers(map, () => {
    if (!ready) return;
    const colors = SRC_COLORS.map(css);
    map.addSource('chargers', {
      type: 'geojson', cluster: true, clusterRadius: 40, clusterMaxZoom: 9,
      data: { type: 'FeatureCollection', features: ready.rows.map((c) => ({ type: 'Feature', properties: { s: c[2], di: c[4] }, geometry: { type: 'Point', coordinates: [c[1], c[0]] } })) } as never,
    });
    map.addLayer({ id: 'ch-cluster', type: 'circle', source: 'chargers', filter: ['has', 'point_count'], paint: { 'circle-color': css('--peacock-700'), 'circle-opacity': 0.85, 'circle-radius': ['step', ['get', 'point_count'], 10, 50, 14, 500, 19], 'circle-stroke-color': css('--white'), 'circle-stroke-width': 1 } });
    map.addLayer({ id: 'ch-pt', type: 'circle', source: 'chargers', filter: ['!', ['has', 'point_count']], paint: { 'circle-color': ['match', ['get', 's'], ...ready.sources.flatMap((_, i) => [i, colors[i % colors.length]]), colors[0]] as never, 'circle-radius': 4, 'circle-stroke-color': css('--white'), 'circle-stroke-width': 0.8 } });
    const zoomIn = (e: MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      (map.getSource('chargers') as GeoJSONSource).getClusterExpansionZoom(f.properties.cluster_id).then((z) => map.easeTo({ center: (f.geometry as unknown as { coordinates: number[] }).coordinates as [number, number], zoom: z }));
    };
    const show = (e: MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const [lon, lat] = (f.geometry as unknown as { coordinates: [number, number] }).coordinates;
      const d = districts[f.properties.di as number];
      onPoint({ title: 'Charging station', lat, lon, lines: [`Listed by ${ready.sources[f.properties.s as number]}.`, d ? `${d.name}, ${d.state}.` : ''].filter(Boolean) });
    };
    map.on('click', 'ch-cluster', zoomIn);
    map.on('click', 'ch-pt', show);
    return () => { map.off('click', 'ch-cluster', zoomIn); map.off('click', 'ch-pt', show); };
  }, ['ch-cluster', 'ch-pt'], ['chargers'], [ready]);
  return null;
}

function SubstationLayer({ map }: { map: MLMap }) {
  const r = useSubstations();
  const ready = r.status === 'ready' ? r.data : null;
  useLayers(map, () => {
    if (!ready) return;
    map.addSource('subs', { type: 'geojson', data: { type: 'FeatureCollection', features: ready.map((s) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [s[1], s[0]] } })) } as never });
    map.addLayer({ id: 'subs', type: 'circle', source: 'subs', paint: { 'circle-color': css('--indigo-dye'), 'circle-radius': 2.5, 'circle-opacity': 0.7 } });
  }, ['subs'], ['subs'], [ready]);
  return null;
}

function CorridorLayer({ map }: { map: MLMap }) {
  const { corridors } = useData();
  useLayers(map, () => {
    const line = (f: (c: (typeof corridors)[number]) => [number, number][][]) => ({ type: 'FeatureCollection', features: corridors.flatMap((c) => f(c).map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: p } }))) });
    map.addSource('cor', { type: 'geojson', data: line((c) => [c.path]) as never });
    map.addSource('cor-gap', { type: 'geojson', data: line((c) => c.gapSegments.map((g) => [g.from, g.to])) as never });
    map.addLayer({ id: 'cor', type: 'line', source: 'cor', paint: { 'line-color': css('--peacock-900'), 'line-width': 2 } });
    map.addLayer({ id: 'cor-gap', type: 'line', source: 'cor-gap', paint: { 'line-color': css('--rani'), 'line-width': 4 } });
  }, ['cor', 'cor-gap'], ['cor', 'cor-gap'], [corridors]);
  return null;
}

function SiteLayer({ map, onPoint }: { map: MLMap; onPoint: (p: PointInfo) => void }) {
  const { sites, districtById, corridors } = useData();
  useLayers(map, () => {
    map.addSource('sites', { type: 'geojson', data: { type: 'FeatureCollection', features: sites.map((s, i) => ({ type: 'Feature', properties: { i }, geometry: { type: 'Point', coordinates: [s.lon, s.lat] } })) } as never });
    map.addLayer({ id: 'sites', type: 'circle', source: 'sites', paint: { 'circle-color': css('--marigold'), 'circle-radius': 6, 'circle-stroke-color': css('--ink'), 'circle-stroke-width': 1.5 } });
    const show = (e: MapLayerMouseEvent) => {
      const s = sites[e.features?.[0]?.properties?.i as number];
      if (!s) return;
      const d = districtById.get(s.districtId);
      const cor = s.corridor ? corridors.find((c) => c.id === s.corridor) : null;
      onPoint({
        title: `Candidate site ${s.rank}${d ? `, ${d.name}` : ''}`, lat: s.lat, lon: s.lon,
        lines: [
          `${TYPE_LABEL[s.chargerType]}, ${s.connectors} connectors. Nearest substation ${formatKm(s.nearestSubstationKm)}${s.gridReadiness ? `, ${GRID_LABEL[s.gridReadiness]}` : ''}.`,
          ...(cor ? [`On ${cor.name}.`] : []),
          s.reason,
        ],
      });
    };
    const enter = () => { map.getCanvas().style.cursor = 'pointer'; };
    map.on('click', 'sites', show);
    map.on('mouseenter', 'sites', enter);
    return () => { map.off('click', 'sites', show); map.off('mouseenter', 'sites', enter); };
  }, ['sites'], ['sites'], [sites]);
  return null;
}

function ContextLayer({ map, onPoint }: { map: MLMap; onPoint: (p: PointInfo) => void }) {
  const { districts } = useData();
  const r = useContextPoints();
  const ready = r.status === 'ready' ? r.data : null;
  useLayers(map, () => {
    if (!ready) return;
    map.addSource('ctx', { type: 'geojson', data: { type: 'FeatureCollection', features: ready.rows.map((c, i) => ({ type: 'Feature', properties: { k: ready.kinds[c[2]], i }, geometry: { type: 'Point', coordinates: [c[1], c[0]] } })) } as never });
    map.addLayer({ id: 'ctx', type: 'circle', source: 'ctx', minzoom: 5, paint: {
      'circle-color': ['match', ['get', 'k'], ...Object.entries(CONTEXT_COLORS).flatMap(([k, v]) => [k, css(v)]), css('--ink')] as never,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 2.5, 10, 5], 'circle-stroke-color': css('--white'), 'circle-stroke-width': 0.8,
    } });
    const show = (e: MapLayerMouseEvent) => {
      const row = ready.rows[e.features?.[0]?.properties?.i as number]; if (!row) return;
      const d = districts[row[4]];
      onPoint({ title: row[3] || CONTEXT_LABEL[ready.kinds[row[2]]], lat: row[0], lon: row[1], lines: [`${CONTEXT_LABEL[ready.kinds[row[2]]]}${d ? `, ${d.name}, ${d.state}` : ''}.`] });
    };
    map.on('click', 'ctx', show);
    return () => { map.off('click', 'ctx', show); };
  }, ['ctx'], ['ctx'], [ready]);
  return null;
}

function PowerLayer({ map, onPoint }: { map: MLMap; onPoint: (p: PointInfo) => void }) {
  const { districts } = useData();
  const r = usePowerPlants();
  const ready = r.status === 'ready' ? r.data : null;
  useLayers(map, () => {
    if (!ready) return;
    map.addSource('pp', { type: 'geojson', data: { type: 'FeatureCollection', features: ready.rows.map((p, i) => ({ type: 'Feature', properties: { mw: p[4] ?? 0, i }, geometry: { type: 'Point', coordinates: [p[1], p[0]] } })) } as never });
    map.addLayer({ id: 'pp', type: 'circle', source: 'pp', paint: {
      'circle-color': css('--ink'), 'circle-opacity': 0.8, 'circle-stroke-color': css('--white'), 'circle-stroke-width': 1,
      'circle-radius': ['interpolate', ['linear'], ['get', 'mw'], 0, 3, 1000, 6, 4000, 10],
    } });
    const show = (e: MapLayerMouseEvent) => {
      const p = ready.rows[e.features?.[0]?.properties?.i as number]; if (!p) return;
      const d = districts[p[5]];
      onPoint({ title: p[3], lat: p[0], lon: p[1], lines: [`${ready.types[p[2]].replace(/_/g, ' ')} power plant${p[4] != null ? `, ${formatIN(p[4])} MW` : ''}.`, d ? `${d.name}, ${d.state}.` : ''].filter(Boolean) });
    };
    map.on('click', 'pp', show);
    return () => { map.off('click', 'pp', show); };
  }, ['pp'], ['pp'], [ready]);
  return null;
}

function CityLayer({ map, onPoint }: { map: MLMap; onPoint: (p: PointInfo) => void }) {
  const r = useCities();
  const ready = r.status === 'ready' ? r.data : null;
  useLayers(map, () => {
    if (!ready) return;
    map.addSource('cities', { type: 'geojson', data: { type: 'FeatureCollection', features: ready.map((c, i) => ({ type: 'Feature', properties: { i }, geometry: c.outline })) } as never });
    map.addLayer({ id: 'cities-fill', type: 'fill', source: 'cities', paint: { 'fill-color': css('--marigold'), 'fill-opacity': 0.12 } });
    map.addLayer({ id: 'cities', type: 'line', source: 'cities', paint: { 'line-color': css('--ink'), 'line-width': 2, 'line-dasharray': [2, 1] } });
    const show = (e: MapLayerMouseEvent) => {
      const c = ready[e.features?.[0]?.properties?.i as number]; if (!c) return;
      onPoint({ title: `${c.name} urban area`, lat: e.lngLat.lat, lon: e.lngLat.lng, lines: [
        `${formatIN(c.areaKm2)} km². About ${formatCompactIN(c.evsModelled)} EVs (modelled) and ${formatIN(c.chargers)} chargers found inside.`,
        `GHSL urban centre (${c.ucdbName}), cut to the city's districts.`,
      ] });
    };
    map.on('click', 'cities-fill', show);
    return () => { map.off('click', 'cities-fill', show); };
  }, ['cities', 'cities-fill'], ['cities'], [ready]);
  return null;
}
