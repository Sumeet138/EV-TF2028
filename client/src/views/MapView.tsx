import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap, ExpressionSpecification, MapLayerMouseEvent, MapMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Box, ChevronDown, ExternalLink, Layers, TriangleAlert, X } from 'lucide-react';
import { useData, useChargers, useCities, useContextPoints, usePowerPlants, useSubstations } from '../lib/data';
import { setParams, useRoute, hrefFor } from '../lib/route';
import { formatCompactIN, formatDay, formatIN, formatKm, formatPct, gapBandLabel, isUnscored } from '../lib/format';
import { bivariateBreaks, bivariateCells, bivariateClass, bivariateMeaning, bivariateName, chargersPer1000, describeDistrict, type BivBreaks, type BivClass } from '../lib/bivariate';
import { cameraPadding, CHARGER_GROUPS, chargerGroup, mapHeadline, outlineOf } from '../lib/mapFocus';
import { easeOut, MOTION, reducedMotion } from '../lib/motion';
import { googleMapsUrl, streetViewUrl } from '../lib/mapLinks';
import { useScreenOptions } from '../lib/screen';
import { effectiveChargers } from '../lib/planning';
import { Select, Milestone, MixBar, ModelledTag } from '../ui';
import type { District, GapBand, Site } from '../types';
import './MapView.css';
import Decisions from '../decisions/Decisions';
import { PLAN_YEAR } from '../lib/horizon';
import { sourceVintage } from '../lib/sources';

type Mode = 'biv' | 'gap' | 'evpc';
type Basemap = 'light' | 'satellite' | 'none';
type Overlay = 'chargers' | 'substations' | 'corridors' | 'sites' | 'context' | 'power' | 'cities';
/** Zoom levels to step back after framing a place: 0.25 shows about 16% more around it. */
const FOCUS_ZOOM_OUT = 0.25;
const MODES: [Mode, string][] = [['biv', 'EVs and chargers'], ['gap', 'Gap score'], ['evpc', 'EVs per charger']];
const BASEMAPS: [Basemap, string][] = [['light', 'Streets'], ['satellite', 'Satellite'], ['none', 'None']];
const CONTEXT_COLORS: Record<string, string> = { tourism: '--cat-1', industrial: '--cat-2', airport: '--cat-3' };
const CONTEXT_LABEL: Record<string, string> = { tourism: 'Tourism site', industrial: 'Industrial area', airport: 'Airport' };
const GRID_LABEL = { near: 'near a substation (2 km or less)', medium: 'medium distance to a substation (2 to 10 km)', far: 'far from a substation (over 10 km)' } as const;
const EVPC_STEPS = [50, 100, 200, 400]; // EVs per charger break points for the alternate layer
const LABEL_ZOOM = 6; // district names appear from here
const FILL_OPACITY: Record<Basemap, number> = { none: 1, light: 0.58, satellite: 0.42 };
const MASK_OPACITY = 0.78; // context districts fade toward the page ground when a state is in focus
const EXTRUDE_M = 420; // metres per sqrt(EV) at national zoom; heights taper as you zoom in (see the 3D effect)
const INDIA: [number, number, number, number] = [68, 6, 98, 36.5];
const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const TYPE_LABEL: Record<Site['chargerType'], string> = { ac: 'AC', dc30: 'DC 30 kW', dc60: 'DC 60 kW', dc120: 'DC 120 kW' };
const BIV = [0, 1, 2].flatMap((e) => [0, 1, 2].map((c) => `${e}-${c}`));
const px = (n: string) => parseFloat(css(n)) || 0;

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
function LayerState({ status }: { status: 'loading' | 'ready' | 'error' }) {
  if (status === 'ready') return null;
  if (status === 'error') return <span className="layer-state map-warn">could not load</span>;
  return <span className="layer-state" role="status" aria-label="Loading layer"><span className="skeleton" /></span>;
}
// One component per file so each calls its own hook unconditionally; files are cached.
const LAZY_LAYER = {
  chargers: () => <LayerState status={useChargers().status} />,
  substations: () => <LayerState status={useSubstations().status} />,
  context: () => <LayerState status={useContextPoints().status} />,
  power: () => <LayerState status={usePowerPlants().status} />,
  cities: () => <LayerState status={useCities().status} />,
};

type BBox = [number, number, number, number];
function bounds(geom: unknown, b: BBox = [180, 90, -180, -90]): BBox {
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
const lngLatBounds = (b: BBox): [[number, number], [number, number]] => [[b[0], b[1]], [b[2], b[3]]];

function hatch(): ImageData {
  const c = document.createElement('canvas'); c.width = c.height = 8;
  const g = c.getContext('2d')!;
  g.fillStyle = css('--gap-none'); g.fillRect(0, 0, 8, 8);
  g.strokeStyle = css('--ink-soft'); g.lineWidth = 1;
  g.beginPath(); g.moveTo(0, 8); g.lineTo(8, 0); g.stroke();
  return g.getImageData(0, 0, 8, 8);
}

/** Fill colour for a mode, shared by the flat fills and the 3D extrusion. */
function colorFor(mode: Mode): ExpressionSpecification {
  const g = [1, 2, 3, 4, 5].flatMap((b) => [b, css(`--gap-${b}`)]);
  return (mode === 'biv'
    ? ['match', ['get', 'biv'], ...BIV.flatMap((k) => [k, css(`--biv-${k}`)]), css('--gap-none')]
    : mode === 'gap'
      ? ['match', ['get', 'band'], ...g, css('--gap-none')]
      : ['step', ['get', 'evpc'], css('--gap-none'), 0, css('--gap-1'), EVPC_STEPS[0], css('--gap-2'), EVPC_STEPS[1], css('--gap-3'), EVPC_STEPS[2], css('--gap-4'), EVPC_STEPS[3], css('--gap-5')]) as never;
}

/** A point the user clicked: a site or a charger, shown with map links. */
interface PointInfo { title: string; lines: string[]; lat: number; lon: number }

/** Hover note state lives outside MapView so a mouse move re-renders only <MapTip>, never the map's controls. */
type Tip = { x: number; y: number; d: District } | null;
function createTipStore() {
  let tip: Tip = null, next: Tip = null, raf = 0;
  const subs = new Set<() => void>();
  const emit = () => subs.forEach((f) => f());
  return {
    subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
    get: () => tip,
    set(t: Tip) {
      if (!t) { cancelAnimationFrame(raf); raf = 0; if (tip) { tip = null; emit(); } return; }
      next = t;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; tip = next; emit(); }); // one update per frame
    },
  };
}
type TipStore = ReturnType<typeof createTipStore>;

function MapTip({ store, wrap, mode, breaks, sheet }: { store: TipStore; wrap: React.RefObject<HTMLDivElement | null>; mode: Mode; breaks: BivBreaks; sheet: boolean }) {
  const tip = useSyncExternalStore(store.subscribe, store.get);
  if (!tip) return null;
  const w = wrap.current?.clientWidth ?? 0, h = wrap.current?.clientHeight ?? 0;
  const rightEdge = w - (sheet ? px('--sheet-w') + 24 : 0);
  const flipX = tip.x > rightEdge - 360, flipY = tip.y > h - 160;
  return (
    <div className="map-tip" role="presentation" style={{
      left: flipX ? undefined : tip.x + 14,
      right: flipX ? w - tip.x + 14 : undefined,
      top: flipY ? undefined : tip.y + 14,
      bottom: flipY ? h - tip.y + 14 : undefined,
    }}>
      {describeDistrict(tip.d, bivariateClass(tip.d.evs, chargersPer1000(tip.d), breaks))}
      {mode === 'gap' && (
        <> {isUnscored(tip.d) ? 'It has no gap score, because no Census record matched.' : `Gap score ${formatIN(tip.d.gapScore)} of 100, ${gapBandLabel(tip.d.gapBand).toLowerCase()}.`}</>
      )}
    </div>
  );
}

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
  // ?layers=corridors,sites opens the map with those layers on (Corridors links here).
  const [on, setOn] = useState<Record<Overlay, boolean>>(() => {
    const asked = new Set((route.params.get('layers') ?? '').split(','));
    const all: Overlay[] = ['chargers', 'substations', 'corridors', 'sites', 'context', 'power', 'cities'];
    return Object.fromEntries(all.map((k) => [k, asked.has(k)])) as Record<Overlay, boolean>;
  });
  const [threeD, setThreeD] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [painted, setPainted] = useState(false);
  const [tipStore] = useState(createTipStore);
  const [point, setPoint] = useState<PointInfo | null>(null);
  const selected = route.d ? districtById.get(route.d) ?? null : null;
  // ?s= is the focused state; an unknown name is ignored.
  const stateF = route.s && stateByName.has(route.s) ? route.s : '';
  const fitState = useRef(false); // set when the user picks a state, so the camera frames it even with a district open
  const threeDRef = useRef(false);
  const heightT = useRef(0);
  const pointRef = useRef<PointInfo | null>(null);
  const tiles = useRef({ errors: 0, loaded: false });
  const basemapRef = useRef(basemap);
  basemapRef.current = basemap;
  pointRef.current = point;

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
      return { ...f, properties: { id: f.properties.id, state: d?.state ?? '', evs: d?.evs ?? 0, band: !d || isUnscored(d) ? 0 : d.gapBand, evpc: d?.evsPerCharger ?? -1, biv: c ? `${c.ev}-${c.ch}` : '' } };
    }),
  }), [geo, districtById, breaks]);
  const geomById = useMemo(() => new Map(geo.features.map((f) => [f.properties.id, f.geometry])), [geo]);
  const headline = useMemo(() => mapHeadline({ districts, national, states }, stateF || null), [districts, national, states, stateF]);

  const padding = (sheet = Boolean(route.d)) => cameraPadding({
    width: el.current?.clientWidth ?? window.innerWidth, sheet, sheetW: px('--sheet-w'), controls: true, controlsW: px('--controls-w'),
  });
  const duration = (ms: number) => (reducedMotion() ? 0 : ms);

  useScreenOptions({ colour: mode, layers: (Object.keys(on) as Overlay[]).filter((k) => on[k]) });
  const pick = (id: string | null) => setParams({ d: id });

  // init map once
  useEffect(() => {
    const m = new maplibregl.Map({
      container: el.current!,
      style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': css('--chalk') } }] },
      bounds: INDIA, fitBoundsOptions: { padding: 20 }, attributionControl: { compact: true },
      minZoom: 2.5, maxZoom: 16, maxPitch: 60,
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), 'top-right');
    // Credits stay one tap away behind the (i) button (the tile licences require them), but start folded on every screen.
    const foldCredit = () => {
      const c = el.current?.querySelector('.maplibregl-ctrl-attrib');
      c?.removeAttribute('open');
      c?.classList.remove('maplibregl-compact-show');
    };
    m.once('load', foldCredit);
    m.once('idle', foldCredit);
    // Basemap fallback: if tiles keep failing before any arrives, drop to the blank style.
    // Counts are per active basemap and reset when the user picks one (see chooseBasemap), so one failure never latches.
    m.on('error', (e) => {
      const id = (e as { sourceId?: string }).sourceId;
      const t = tiles.current;
      if (id !== `bm-${basemapRef.current}` || t.loaded) return;
      if (++t.errors >= 4) { t.errors = 0; setBasemap('none'); setTilesFailed(true); }
    });
    m.on('data', (e) => {
      if ((e as { tile?: unknown }).tile && (e as { sourceId?: string }).sourceId === `bm-${basemapRef.current}`) tiles.current.loaded = true;
    });
    m.on('load', () => {
      const fade = { duration: duration(MOTION.crossfade), delay: 0 };
      m.addImage('hatch', hatch());
      for (const [id, src] of Object.entries(BASEMAP_SOURCES)) m.addSource(id, src as never);
      for (const id of ['bm-light', 'bm-satellite']) m.addLayer({ id, type: 'raster', source: id, layout: { visibility: 'none' } });
      m.addSource('districts', { type: 'geojson', data: fc as never, promoteId: 'id' });
      // Two fill layers so a colour-mode switch can crossfade: paint transitions do not run on data-driven colours.
      for (const id of ['district-fill-a', 'district-fill-b']) {
        m.addLayer({ id, type: 'fill', source: 'districts', paint: { 'fill-color': css('--gap-none'), 'fill-opacity': 0 } });
        m.setPaintProperty(id, 'fill-opacity-transition', fade);
      }
      m.addLayer({ id: 'district-hatch', type: 'fill', source: 'districts', filter: ['==', ['get', 'biv'], ''], paint: { 'fill-pattern': 'hatch' } });
      m.addLayer({ id: 'bm-roads', type: 'raster', source: 'bm-roads', minzoom: 5, layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.85 } });
      m.addLayer({ id: 'district-line', type: 'line', source: 'districts', paint: { 'line-color': css('--white'), 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.5, 7, 1, 10, 1.8] } });
      // Focus and context: districts outside the focused state fade toward the page ground, roads included.
      m.addLayer({ id: 'focus-mask', type: 'fill', source: 'districts', filter: ['==', ['get', 'id'], ''], paint: { 'fill-color': css('--chalk'), 'fill-opacity': 0 } });
      m.setPaintProperty('focus-mask', 'fill-opacity-transition', fade);
      m.addLayer({
        id: 'district-3d', type: 'fill-extrusion', source: 'districts', layout: { visibility: 'none' },
        paint: { 'fill-extrusion-color': css('--gap-none'), 'fill-extrusion-height': 0, 'fill-extrusion-opacity': 0, 'fill-extrusion-vertical-gradient': true },
      });
      m.setPaintProperty('district-3d', 'fill-extrusion-opacity-transition', fade);
      m.addSource('state-outline', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      m.addLayer({ id: 'state-outline-case', type: 'line', source: 'state-outline', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': css('--white'), 'line-width': 6, 'line-opacity': 0.9 } });
      m.addLayer({ id: 'state-outline', type: 'line', source: 'state-outline', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': css('--ink'), 'line-width': 2.5 } });
      m.addLayer({ id: 'district-hover', type: 'line', source: 'districts', filter: ['==', ['get', 'id'], ''], paint: { 'line-color': css('--ink'), 'line-width': 1.5, 'line-opacity': 0.75 } });
      m.addLayer({ id: 'district-sel-case', type: 'line', source: 'districts', filter: ['==', ['get', 'id'], ''], layout: { 'line-join': 'round' }, paint: { 'line-color': css('--ink'), 'line-width': 5 } });
      m.addLayer({ id: 'district-sel', type: 'line', source: 'districts', filter: ['==', ['get', 'id'], ''], layout: { 'line-join': 'round' }, paint: { 'line-color': css('--marigold'), 'line-width': 2.5 } });

      let hovered = '';
      const hover = (id: string) => { if (id !== hovered) { hovered = id; m.setFilter('district-hover', ['==', ['get', 'id'], id]); } };
      const pointLayers = () => ['sites', 'ch-pt', 'ch-cluster', 'ctx', 'pp'].filter((l) => m.getLayer(l));
      // In 3D the visible surface is the extrusion, so hit-test that; flat, the ground fill.
      const districtAt = (e: MapMouseEvent) => {
        const f = m.queryRenderedFeatures(e.point, { layers: [threeDRef.current ? 'district-3d' : 'district-fill-a'] })[0];
        return f?.properties?.id as string | undefined;
      };
      m.on('click', (e) => {
        if (pointLayers().length && m.queryRenderedFeatures(e.point, { layers: pointLayers() }).length) return; // a point was clicked
        const id = districtAt(e);
        if (id) setParams({ d: id });
      });
      m.on('mousemove', (e) => {
        const id = districtAt(e);
        const d = id ? districtById.get(id) : undefined;
        m.getCanvas().style.cursor = d ? 'pointer' : '';
        hover(id ?? '');
        // The hover note stays away while a clicked point's card is open, so the two never stack.
        tipStore.set(d && !pointRef.current ? { x: e.point.x, y: e.point.y, d } : null);
      });
      m.on('mouseout', () => { m.getCanvas().style.cursor = ''; hover(''); tipStore.set(null); });
      m.on('movestart', () => tipStore.set(null)); // wheel zoom moves the map under a still cursor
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
    map.setPaintProperty('district-line', 'line-color', css(basemap === 'satellite' ? '--marigold' : '--white'));
  }, [map, basemap]);

  // Colour mode: paint the hidden fill, then crossfade the two.
  const activeFill = useRef<'a' | 'b' | null>(null);
  const paintedMode = useRef<Mode | null>(null);
  useEffect(() => {
    if (!map) return;
    const base = FILL_OPACITY[basemap];
    const cur = activeFill.current;
    if (cur && paintedMode.current === mode) {
      map.setPaintProperty(`district-fill-${cur}`, 'fill-opacity', base);
    } else {
      const next = cur === 'a' ? 'b' : 'a';
      map.setPaintProperty(`district-fill-${next}`, 'fill-color', colorFor(mode));
      map.setPaintProperty(`district-fill-${next}`, 'fill-opacity', base);
      if (cur) map.setPaintProperty(`district-fill-${cur}`, 'fill-opacity', 0);
      activeFill.current = next;
      paintedMode.current = mode;
    }
    map.setFilter('district-hatch', mode === 'gap' ? ['==', ['get', 'band'], 0] : mode === 'evpc' ? ['<', ['get', 'evpc'], 0] : ['==', ['get', 'biv'], '']);
  }, [map, mode, basemap]);

  // Frame a box, then step back a little: a tight fit on a small district (Mumbai, Pune) reads as too close.
  // The camera centre already allows for the padding (as in fitBounds), so easeTo gets none and none persists.
  const frame = (b: BBox, pad: ReturnType<typeof padding>, ease: boolean) => {
    if (!map) return;
    const pitch = threeDRef.current ? 48 : 0, bearing = threeDRef.current ? -12 : 0;
    const cam = map.cameraForBounds(lngLatBounds(b), { padding: pad, maxZoom: 8 });
    if (!cam || cam.zoom == null) return;
    map.easeTo({ center: cam.center, zoom: ease ? cam.zoom - FOCUS_ZOOM_OUT : cam.zoom, pitch, bearing, duration: duration(MOTION.camera), easing: easeOut });
  };

  // State focus: mask the rest of India, outline the state, fly to it.
  useEffect(() => {
    if (!map) return;
    map.setFilter('focus-mask', stateF ? ['!=', ['get', 'state'], stateF] : ['==', ['get', 'id'], '']);
    map.setPaintProperty('focus-mask', 'fill-opacity', stateF ? MASK_OPACITY : 0);
    const ids = new Set(districts.filter((d) => d.state === stateF).map((d) => d.id));
    const geoms = stateF ? geo.features.filter((f) => ids.has(f.properties.id)).map((f) => f.geometry as { type: string; coordinates: unknown }) : [];
    (map.getSource('state-outline') as GeoJSONSource).setData({ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: outlineOf(geoms) } } as never);
    // A district picked by hand (or in the link) keeps the camera; the selection effect frames it.
    const chosen = fitState.current;
    fitState.current = false;
    if (!chosen && selected) return;
    const b = stateF ? geoms.reduce<BBox>((acc, g) => bounds(g, acc), [180, 90, -180, -90]) : INDIA;
    frame(b, padding(), Boolean(stateF));
  }, [map, stateF]); // eslint-disable-line react-hooks/exhaustive-deps

  // Selection: outline it, then fly so it sits clear of the docked sheet.
  useEffect(() => {
    if (!map) return;
    const f: ExpressionSpecification = ['==', ['get', 'id'], selected?.id ?? ''];
    map.setFilter('district-sel', f);
    map.setFilter('district-sel-case', f);
    const g = selected && geomById.get(selected.id);
    if (g) {
      // Frame the district with its neighbours around it: focus, but keep context.
      const [x0, y0, x1, y1] = bounds(g), mx = (x1 - x0) * 0.6, my = (y1 - y0) * 0.6;
      frame([x0 - mx, y0 - my, x1 + mx, y1 + my], padding(true), true);
    }
  }, [map, selected?.id, geomById]); // eslint-disable-line react-hooks/exhaustive-deps

  // 3D: tilt the camera and raise districts by EVs, coloured by the active mode.
  useEffect(() => {
    threeDRef.current = threeD;
    if (!map) return;
    const color = colorFor(mode);
    const dim = css('--gap-none');
    map.setPaintProperty('district-3d', 'fill-extrusion-color', stateF ? ['case', ['==', ['get', 'state'], stateF], color, dim] : color);
  }, [map, mode, stateF, threeD]);
  useEffect(() => {
    if (!map) return;
    // Heights shrink as you zoom in, so a district stays readable as a block rather than a wall.
    const h = (k: number) => ['*', ['sqrt', ['get', 'evs']], k];
    const height = (t: number) => ['interpolate', ['linear'], ['zoom'], 4, h(EXTRUDE_M * t), 7, h(70 * t), 10, h(12 * t)] as ExpressionSpecification;
    const instant = reducedMotion();
    let raf = 0;
    // Ramp on from wherever an interrupted ramp stopped, so a mid-animation toggle does not pop.
    const grow = (to: number, done?: () => void) => {
      const from = heightT.current;
      if (instant) { heightT.current = to; map.setPaintProperty('district-3d', 'fill-extrusion-height', height(to)); done?.(); return; }
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / MOTION.camera);
        heightT.current = from + (to - from) * easeOut(t);
        map.setPaintProperty('district-3d', 'fill-extrusion-height', height(heightT.current));
        if (t < 1) raf = requestAnimationFrame(step); else done?.();
      };
      raf = requestAnimationFrame(step);
    };
    // Let an in-flight fit finish first: easeTo would cancel it and strand the camera.
    let go: (() => void) | null = null;
    const tilt = (pitch: number, bearing: number) => {
      go = () => { go = null; map.easeTo({ pitch, bearing, duration: duration(MOTION.camera), easing: easeOut }); };
      if (map.isMoving()) map.once('moveend', go); else go();
    };
    if (threeD) {
      map.setLayoutProperty('district-3d', 'visibility', 'visible');
      map.setPaintProperty('district-3d', 'fill-extrusion-opacity', 0.92);
      tilt(48, -12);
      grow(1);
    } else if (map.getLayoutProperty('district-3d', 'visibility') === 'visible') {
      map.setPaintProperty('district-3d', 'fill-extrusion-opacity', 0);
      tilt(0, 0);
      grow(0, () => map.setLayoutProperty('district-3d', 'visibility', 'none'));
    }
    return () => { cancelAnimationFrame(raf); if (go) map.off('moveend', go); };
  }, [map, threeD]);

  // A clicked point's card replaces the hover note.
  useEffect(() => { if (point) tipStore.set(null); }, [point, tipStore]);

  const chooseState = (s: string) => {
    // Picking a state starts fresh inside it: keep a selection only if it is in that state.
    const keep = selected && (!s || selected.state === s) ? selected.id : null;
    fitState.current = true;
    setParams({ s: s || null, d: keep });
  };

  const inState = useMemo(() => districts.filter((d) => !stateF || d.state === stateF), [districts, stateF]);
  const label = (d: District) => `${d.name}, ${d.state}`;
  // Exact "Name, State" (a datalist pick) or a name that is unique jumps at once; Enter takes the best prefix or substring match.
  const find = (v: string, loose: boolean) => {
    const q = v.trim().toLowerCase();
    if (!q) return undefined;
    const exact = districts.filter((x) => label(x).toLowerCase() === q);
    if (exact.length) return exact[0];
    const named = districts.filter((x) => x.name.toLowerCase() === q);
    if (named.length === 1) return named[0];
    if (!loose) return undefined;
    return inState.find((x) => x.name.toLowerCase().startsWith(q)) ?? inState.find((x) => label(x).toLowerCase().includes(q));
  };
  const go = (d: District | undefined) => { if (d) { pick(d.id); setQuery(''); } };
  const onSearch = (v: string) => { setQuery(v); go(find(v, false)); };
  const stateOpts = [{ value: '', label: 'All of India' }, ...states.map((s) => ({ value: s.name, label: s.coverageLow ? `${s.name} (low coverage)` : s.name }))];
  const layersOn = Object.values(on).filter(Boolean).length;

  return (
    <div className="mapview" data-sheet={selected ? '' : undefined} data-controls={controlsOpen ? 'open' : 'closed'} data-3d={threeD ? '' : undefined}>
      <div ref={el} className="map-canvas" role="region" aria-label="Map of India by district: EVs against chargers" />
      {!painted && <p className="map-loading" role="status">Drawing {formatIN(districts.length)} districts</p>}
      {map && <DistrictLabels map={map} districts={districts} state={stateF} />}
      {map && <Overlays map={map} on={on} onPoint={setPoint} />}

      <div className="map-side">
      <section className="map-controls" aria-label="Map controls">
        <button type="button" className="map-controls-head" aria-expanded={controlsOpen} aria-controls="map-controls-body" onClick={() => setControlsOpen((v) => !v)}>
          <span>Filter and layers</span>
          <ChevronDown aria-hidden="true" size={16} />
        </button>
        {headline.low && <p className="map-lowcov map-lowcov-chip" role="status"><TriangleAlert aria-hidden="true" size={14} />Low coverage: under 40% of official stations found</p>}
        <div className="map-controls-collapse" data-open={controlsOpen || undefined}>
          <div id="map-controls-body" className="map-controls-body" inert={!controlsOpen}>
            <Select label="Focus state" value={stateF} options={stateOpts} onChange={chooseState} />
            <div className="field">
              <label htmlFor="map-search">Find a district</label>
              <input id="map-search" className="select" list="map-districts" value={query} placeholder={stateF ? `Type a district in ${stateF}` : 'Type a district'}
                onChange={(e) => onSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') go(find(query, true)); }} autoComplete="off" />
              <datalist id="map-districts">{inState.map((d) => <option key={d.id} value={label(d)} />)}</datalist>
            </div>
            <fieldset className="map-seg">
              <legend>Colour districts by</legend>
              <div>
                {MODES.map(([k, l]) => (
                  <label key={k}><input type="radio" name="mode" checked={mode === k} onChange={() => setMode(k)} /><span>{l}</span></label>
                ))}
              </div>
            </fieldset>
            <details className="map-more">
              <summary><Layers aria-hidden="true" size={16} />Background and layers{layersOn ? ` (${layersOn} on)` : ''}</summary>
              <fieldset className="map-layers">
                <legend>Background</legend>
                {BASEMAPS.map(([k, l]) => (
                  <label key={k}><input type="radio" name="basemap" checked={basemap === k} onChange={() => { tiles.current = { errors: 0, loaded: false }; setBasemap(k); setTilesFailed(false); }} />{l}</label>
                ))}
              </fieldset>
              <fieldset className="map-layers">
                <legend>Layers</legend>
                {([
                  ['chargers', 'Chargers'], ['substations', 'Substations'], ['power', 'Power plants'], ['corridors', 'Highway corridors'],
                  ['sites', 'Candidate sites'], ['context', 'Tourism, industry, airports'],
                  ['cities', national.nationalCoverage ? `Urban centres (${national.nationalCoverage.citiesCovered})` : 'Urban centres'],
                ] as [Overlay, string][]).map(([k, l]) => (
                  <label key={k}><input type="checkbox" checked={on[k]} onChange={(e) => setOn({ ...on, [k]: e.target.checked })} />{l}
                    {on[k] && k in LAZY_LAYER && (() => { const L = LAZY_LAYER[k as keyof typeof LAZY_LAYER]; return <L key={k} />; })()}</label>
                ))}
              </fieldset>
            </details>
          </div>
        </div>
      </section>
      <MapLegend mode={mode} breaks={breaks} on={on} threeD={threeD} tilesFailed={tilesFailed} />
      </div>

      <button type="button" className="map-3d" aria-pressed={threeD} onClick={() => setThreeD((v) => !v)}
        title={threeD ? 'Back to the flat map' : 'Tilt the map and raise each district by its modelled EVs'}>
        <Box aria-hidden="true" size={16} />{threeD ? 'Flat' : '3D'}
      </button>


      <MapTip store={tipStore} wrap={el} mode={mode} breaks={breaks} sheet={Boolean(selected)} />

      {point && (
        <aside className="map-point" aria-label={point.title}>
          <button className="map-sheet-x" onClick={() => setPoint(null)} aria-label="Close point details"><X size={16} /></button>
          <h3>{point.title}</h3>
          {point.lines.map((l) => <p key={l}>{l}</p>)}
          <MapLinks lat={point.lat} lon={point.lon} />
        </aside>
      )}

      <Decisions />

      {selected && <DistrictSheet d={selected} cls={bivOf(selected)} onClose={() => pick(null)} />}
    </div>
  );
}

/** The docked district sheet. Mounts once per opening (slides in after the camera); content crossfades per district. */
function DistrictSheet({ d, cls, onClose }: { d: District; cls: BivClass; onClose: () => void }) {
  const { stateByName } = useData();
  const st = stateByName.get(d.state);
  const uptime = st?.uptime;
  const unscored = isUnscored(d);
  const epc = d.evsPerCharger, evs = d.evs, found = d.chargers, add = d.forecast[PLAN_YEAR].chargersToAdd;
  const ctx = d.context;
  const [moreId, setMoreId] = useState<string | null>(null); // keyed by district so a new one opens collapsed
  const more = moreId === d.id;
  return (
    <aside className="map-sheet" aria-label={`${d.name} detail`}>
      <button className="map-sheet-x" onClick={onClose} aria-label="Close district panel"><X size={18} /></button>
      <div key={d.id} className="map-sheet-body">
        <div className="map-sheet-head">
          <Milestone cap={d.code}
            reading={d.evsPerCharger == null ? 'None' : formatIN(epc)}
            unit={d.evsPerCharger == null ? 'chargers found in our inventory' : 'EVs per charger'} animate={false} />
          <div>
            <h2>{d.name}</h2>
            <p className="map-sheet-state">{d.state}</p>
            <ModelledTag note={d.evsSource === 'rto' ? 'Modelled. State VAHAN total split using registrations at the RTOs matched to this district.' : 'Modelled. No RTO matched this district, so the state VAHAN total is split using district indicators.'} />
          </div>
        </div>
        <p className="map-band"><i className={`sw-${unscored ? 0 : d.gapBand}`} />
          {unscored ? 'No data, not scored' : `${gapBandLabel(d.gapBand)}, gap score ${formatIN(d.gapScore)} of 100`}</p>
        <dl className="map-keys">
          <div><dt>EVs <ModelledTag /></dt><dd>{formatIN(evs)}</dd></div>
          <div><dt>Chargers found</dt><dd>{formatIN(found)}</dd></div>
          <div className="map-key-lead"><dt>To add by {PLAN_YEAR} <ModelledTag /></dt><dd>{formatIN(add)}</dd></div>
        </dl>
        <div className="map-actions">
          <a className="btn btn-primary" href={hrefFor('planner', { d: d.id })}>Plan this district</a>
          <button type="button" className="map-more-toggle" aria-expanded={more} aria-controls="map-sheet-more" onClick={() => setMoreId(more ? null : d.id)}>
            {more ? 'Fewer details' : 'More details'}<ChevronDown aria-hidden="true" size={14} />
          </button>
        </div>
        {more && (
          <div id="map-sheet-more" className="map-sheet-more">
        <p className="map-band"><i className={`biv-${cls.ev}-${cls.ch}`} />{bivariateMeaning(cls)}</p>
        {d.gapDrivers.length > 0 && <ul className="map-drivers">{d.gapDrivers.map((x) => <li key={x}>{x}</li>)}</ul>}
        {d.fleetMix && (
          <div className="map-mix">
            <h3>EV fleet mix</h3>
            <MixBar mix={d.fleetMix} source={d.fleetMixSource}
              note={`${formatIN(d.fleetMixEvs)} electric 2W, 3W and 4W registered 2014-2026 ${d.fleetMixSource === 'rto' ? "at this district's RTOs" : d.fleetMixSource === 'state' ? `in ${d.state}` : 'in India'} (Parivahan vehicle-category export). Sets energy per EV in the forecast.`} />
          </div>
        )}
        {st?.coverageLow && (
          <p className="map-lowcov map-lowcov-block"><TriangleAlert aria-hidden="true" size={14} />
            Low coverage: we found {formatPct(st.coverageFactor)} of {d.state}'s official stations, so chargers here are undercounted.</p>
        )}
        <dl className="map-facts">
          {uptime && (
            <div><dt>Effective, oil-company stations only</dt>
              <dd title={`Chargers found x ${formatPct(uptime.share)}, the share of ${d.state}'s oil-company stations that were working`}>
                {formatIN(effectiveChargers(d.chargers, uptime))}</dd></div>
          )}
          <div><dt>Adjusted for coverage</dt><dd>{formatIN(d.chargersAdjusted, 1)}</dd></div>
          {d.population2025 != null && <div><dt>Population 2025 <ModelledTag note="Modelled. WorldPop 2025 spreads people by a model; dense cores such as Mumbai come out far below Census 2011, which inflates their per-person figures." /></dt><dd>{formatCompactIN(d.population2025)}</dd></div>}
          {d.chargersPerLakh != null && <div><dt>Chargers per lakh people</dt><dd>{formatIN(d.chargersPerLakh, 1)}</dd></div>}
          {d.urbanExtentShare != null && <div><dt>Urban extent (GHSL 2025)</dt><dd title="Share of the district's 1 km cells that GHSL classes as urban cluster or urban centre">{formatPct(d.urbanExtentShare)}</dd></div>}
          {d.chargersPer1000Evs != null && <div><dt>Chargers per 1,000 EVs</dt><dd>{formatIN(d.chargersPer1000Evs, 1)}</dd></div>}
        </dl>
        {ctx && (
          <div className="map-ctx">
            <h3>Demand and supply nearby</h3>
            <ul>
              <li><b>{formatIN(ctx.tourism)}</b> tourism sites</li>
              <li><b>{formatIN(ctx.industrial)}</b> industrial areas</li>
              <li><b>{formatIN(ctx.airports)}</b> {ctx.airports === 1 ? 'airport' : 'airports'}</li>
              <li><b>{formatIN(ctx.powerPlants)}</b> power {ctx.powerPlants === 1 ? 'plant' : 'plants'}</li>
            </ul>
            <p className="map-note">OpenStreetMap and CEA points inside the district.</p>
          </div>
        )}
        {d.evsPerCharger == null && <p className="map-note">We found no chargers here. The inventory is partial, so this may be a data gap, not an absence.</p>}
        <MapLinks lat={d.lat} lon={d.lon} />
          </div>
        )}
      </div>
    </aside>
  );
}

function MapLegend({ mode, breaks, on, threeD, tilesFailed }: { mode: Mode; breaks: BivBreaks; on: Record<Overlay, boolean>; threeD: boolean; tilesFailed: boolean }) {
  const { national, meta } = useData();
  const boundaries = sourceVintage(meta, 'geoBoundaries');
  const [open, setOpen] = useState(false);
  const r = (v: number) => formatIN(v, 1);
  return (
    <section className="map-legend" aria-label="Legend" data-open={open || undefined}>
      {mode === 'biv' ? (
        <div className="leg-biv">
          <div className="biv-key">
            <div className="biv-grid" role="img" aria-label="Three by three colour grid: modelled EVs rise upward, chargers per EV rise to the right">
              {bivariateCells().map((c) => <i key={`${c.ev}-${c.ch}`} className={`biv-${c.ev}-${c.ch}`} />)}
            </div>
            <span className="biv-y" aria-hidden="true">EVs</span>
            <span className="biv-x" aria-hidden="true">Chargers per EV</span>
          </div>
          <div>
            <strong>EVs against chargers <ModelledTag note="EVs are modelled; chargers are stations found in our inventory." /></strong>
            <ul className="leg-line">
              <li><i className="biv-2-0" />Rani: many EVs, few chargers</li>
              <li><i className="biv-0-2" />Blue: chargers ahead of EVs</li>
              <li><i className="biv-2-2" />Dark: many of both</li>
            </ul>
          </div>
        </div>
      ) : (
        <div>
          <strong>{mode === 'gap' ? 'Charging gap' : 'EVs per charger'} {mode === 'evpc' && <ModelledTag />}</strong>
          <ol className="leg-ramp">
            {([1, 2, 3, 4, 5] as GapBand[]).map((b) => (
              <li key={b}><i className={`sw-${b}`} />
                {mode === 'gap' ? gapBandLabel(b)
                  : b === 1 ? `<${EVPC_STEPS[0]}` : b === 5 ? `${EVPC_STEPS[3]}+` : `${EVPC_STEPS[b - 2]}-${EVPC_STEPS[b - 1]}`}
              </li>
            ))}
            <li><i className="hatch" />No data</li>
          </ol>
        </div>
      )}
      {threeD && <p className="leg-note">Height: modelled EVs (square root, so small districts stay visible).</p>}
      <OverlayLegend on={on} />
      <button type="button" className="leg-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? 'Fewer details' : mode === 'biv' ? 'All nine classes and thresholds' : 'About this map'}<ChevronDown aria-hidden="true" size={14} />
      </button>
      {open && (
        <div className="leg-more">
          {mode === 'biv' && (
            <>
              <ul className="biv-names">
                {bivariateCells().map((c) => (
                  <li key={`${c.ev}-${c.ch}`}><i className={`biv-${c.ev}-${c.ch}`} /><span><b>{bivariateName(c)}</b>: {bivariateMeaning(c).split(': ')[1].replace(/\.$/, '')}</span></li>
                ))}
              </ul>
              <p className="map-coverage">Thirds of all districts. EVs: up to {formatIN(breaks.evs[0])}, up to {formatIN(breaks.evs[1])}, more. Chargers per 1,000 EVs: up to {r(breaks.chargers[0])}, up to {r(breaks.chargers[1])}, more.</p>
            </>
          )}
          <p className="map-coverage">
            Inventory covers {formatPct(national.coverageShare)} of {formatIN(national.chargersOfficial)} official stations (as of {formatDay(national.chargersOfficialAsOf)}). A gap is not proof there are no chargers.
            District boundaries follow the official district dataset (geoBoundaries, LGD-based{boundaries ? `, ${boundaries}` : ''}), whatever the background map shows.
          </p>
        </div>
      )}
      {tilesFailed && <p className="map-coverage map-warn" role="status">Background tiles did not load, so the map shows districts only.</p>}
    </section>
  );
}

function OverlayLegend({ on }: { on: Record<Overlay, boolean> }) {
  const { sites } = useData();
  if (!Object.values(on).some(Boolean)) return null;
  return (
    <ul className="map-overlay-legend">
      {on.chargers && (
        <li>
          <span><i className="dot k-cluster" /><b>Chargers</b>: numbered circles are clusters, click to zoom</span>
          <span className="src-keys">{CHARGER_GROUPS.map((g, i) => (
            <span key={g.label} title={g.sources.join(', ')}><i className={`dot sm k-cat-${i + 1}`} />{g.label}</span>
          ))}</span>
        </li>
      )}
      {on.substations && <li><span><i className="dot sm k-substations" /><b>Substations</b> (OpenStreetMap)</span></li>}
      {on.corridors && (
        <li><span><i className="line k-corridors" /><b>National highways</b></span>
          <span><i className="line thick k-gap" />Stretch over the 25 km spacing norm</span></li>
      )}
      {on.sites && <li><span><i className="dot ring k-sites" /><b>Candidate sites</b> ({formatIN(sites.length)}), click for details</span></li>}
      {on.power && <li><span><i className="dot sq k-power" /><b>Power plants</b> (CEA), size by capacity</span></li>}
      {on.context && (
        <li><span><b>Demand generators</b> (OpenStreetMap)</span>
          <span className="src-keys">{Object.entries(CONTEXT_LABEL).map(([k, l], i) => (
            <span key={k}><i className={`dot sm k-cat-${i + 1}`} />{l}</span>
          ))}</span></li>
      )}
      {on.cities && <li><span><i className="line dash" /><b>Urban centres</b>: GHSL, 10 lakh people or more; some are dense rural belts</span></li>}
    </ul>
  );
}

/** District names as DOM text from LABEL_ZOOM, so they need no font tiles and survive a tile failure. */
function DistrictLabels({ map, districts, state }: { map: MLMap; districts: District[]; state: string }) {
  const [labels, setLabels] = useState<{ id: string; name: string; x: number; y: number }[]>([]);
  // With a state in focus, only its districts are named; the rest is context.
  const byArea = useMemo(() => districts.filter((d) => !state || d.state === state).sort((a, b) => b.areaKm2 - a.areaKm2), [districts, state]);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (map.getZoom() < LABEL_ZOOM || map.getPitch() > 10) { setLabels([]); return; }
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
      {on.cities && <CityLayer map={map} onPoint={onPoint} />}
      {on.substations && <SubstationLayer map={map} />}
      {on.corridors && <CorridorLayer map={map} />}
      {on.power && <PowerLayer map={map} onPoint={onPoint} />}
      {on.context && <ContextLayer map={map} onPoint={onPoint} />}
      {on.sites && <SiteLayer map={map} onPoint={onPoint} />}
      {on.chargers && <ChargerLayer map={map} onPoint={onPoint} />}
    </>
  );
}

/** Overlay layers, bottom to top: the order of <Overlays>. */
const OVERLAY_ORDER = ['cities-fill', 'cities', 'subs', 'cor', 'cor-gap-case', 'cor-gap', 'pp', 'ctx', 'sites', 'ch-cluster', 'ch-pt'];

function useLayers(map: MLMap, add: () => (() => void) | void, ids: string[], sources: string[], deps: unknown[]) {
  useEffect(() => {
    const off = add();
    // Keep the overlays in their fixed stacking order whichever loads or is toggled first.
    ids.forEach((id) => {
      if (!map.getLayer(id)) return;
      const above = OVERLAY_ORDER.slice(OVERLAY_ORDER.indexOf(id) + 1).find((o) => map.getLayer(o));
      map.moveLayer(id, above);
    });
    return () => {
      off?.();
      if (!map.getStyle()) return;
      ids.forEach((i) => map.getLayer(i) && map.removeLayer(i));
      sources.forEach((s) => map.getSource(s) && map.removeSource(s));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

const pointer = (map: MLMap, layer: string) => {
  const enter = () => { map.getCanvas().style.cursor = 'pointer'; };
  map.on('mouseenter', layer, enter);
  return () => map.off('mouseenter', layer, enter);
};

function ChargerLayer({ map, onPoint }: { map: MLMap; onPoint: (p: PointInfo) => void }) {
  const { districts } = useData();
  const r = useChargers();
  const ready = r.status === 'ready' ? r.data : null;
  useLayers(map, () => {
    if (!ready) return;
    const groupOf = ready.sources.map(chargerGroup);
    map.addSource('chargers', {
      type: 'geojson', cluster: true, clusterRadius: 44, clusterMaxZoom: 9,
      data: { type: 'FeatureCollection', features: ready.rows.map((c) => ({ type: 'Feature', properties: { s: c[2], g: groupOf[c[2]], di: c[4] }, geometry: { type: 'Point', coordinates: [c[1], c[0]] } })) } as never,
    });
    // Clusters in ink with a white ring read on every fill colour; counts are DOM text (no glyph server).
    map.addLayer({ id: 'ch-cluster', type: 'circle', source: 'chargers', filter: ['has', 'point_count'], paint: {
      'circle-color': css('--ink'), 'circle-opacity': 0.88,
      'circle-radius': ['step', ['get', 'point_count'], 11, 50, 14, 500, 18, 2000, 22], 'circle-stroke-color': css('--white'), 'circle-stroke-width': 1.5,
    } });
    map.addLayer({ id: 'ch-pt', type: 'circle', source: 'chargers', filter: ['!', ['has', 'point_count']], paint: {
      'circle-color': ['match', ['get', 'g'], 0, css('--cat-1'), 1, css('--cat-2'), css('--cat-3')] as never,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 3.5, 12, 6], 'circle-stroke-color': css('--white'), 'circle-stroke-width': 1.2,
    } });
    let live = true;
    const zoomIn = (e: MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      (map.getSource('chargers') as GeoJSONSource | undefined)?.getClusterExpansionZoom(f.properties.cluster_id)
        .then((z) => { if (live) map.easeTo({ center: (f.geometry as unknown as { coordinates: number[] }).coordinates as [number, number], zoom: z }); })
        .catch(() => {});
    };
    const show = (e: MapLayerMouseEvent) => {
      const f = e.features?.[0]; if (!f) return;
      const [lon, lat] = (f.geometry as unknown as { coordinates: [number, number] }).coordinates;
      const d = districts[f.properties.di as number];
      onPoint({ title: 'Charging station', lat, lon, lines: [`Listed by ${ready.sources[f.properties.s as number]}.`, d ? `${d.name}, ${d.state}.` : ''].filter(Boolean) });
    };
    map.on('click', 'ch-cluster', zoomIn);
    map.on('click', 'ch-pt', show);
    const offA = pointer(map, 'ch-cluster'), offB = pointer(map, 'ch-pt');
    return () => { live = false; map.off('click', 'ch-cluster', zoomIn); map.off('click', 'ch-pt', show); offA(); offB(); };
  }, ['ch-cluster', 'ch-pt'], ['chargers'], [ready]);
  return ready ? <ClusterCounts map={map} /> : null;
}

/** Cluster counts as DOM text over the circles: the map style has no glyph source, so a symbol layer cannot draw them. */
function ClusterCounts({ map }: { map: MLMap }) {
  const [items, setItems] = useState<{ id: number; n: string; x: number; y: number }[]>([]);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!map.getLayer('ch-cluster')) return;
        const seen = new Set<number>();
        const out: { id: number; n: string; x: number; y: number }[] = [];
        for (const f of map.queryRenderedFeatures({ layers: ['ch-cluster'] })) {
          const id = f.properties.cluster_id as number;
          if (seen.has(id)) continue;
          seen.add(id);
          const p = map.project((f.geometry as unknown as { coordinates: [number, number] }).coordinates);
          out.push({ id, n: String(f.properties.point_count_abbreviated ?? f.properties.point_count), x: p.x, y: p.y });
        }
        setItems(out);
      });
    };
    update();
    map.on('move', update);
    map.on('idle', update);
    map.on('sourcedata', update);
    return () => { cancelAnimationFrame(frame); map.off('move', update); map.off('idle', update); map.off('sourcedata', update); };
  }, [map]);
  return (
    <div className="map-counts" aria-hidden="true">
      {items.map((c) => <span key={c.id} style={{ transform: `translate(${c.x}px, ${c.y}px) translate(-50%, -50%)` }}>{c.n}</span>)}
    </div>
  );
}

function SubstationLayer({ map }: { map: MLMap }) {
  const r = useSubstations();
  const ready = r.status === 'ready' ? r.data : null;
  useLayers(map, () => {
    if (!ready) return;
    map.addSource('subs', { type: 'geojson', data: { type: 'FeatureCollection', features: ready.map((s) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [s[1], s[0]] } })) } as never });
    map.addLayer({ id: 'subs', type: 'circle', source: 'subs', paint: { 'circle-color': css('--indigo-dye'), 'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 1.2, 9, 3], 'circle-opacity': 0.7 } });
  }, ['subs'], ['subs'], [ready]);
  return null;
}

function CorridorLayer({ map }: { map: MLMap }) {
  const { corridors } = useData();
  useLayers(map, () => {
    const line = (f: (c: (typeof corridors)[number]) => [number, number][][]) => ({ type: 'FeatureCollection', features: corridors.flatMap((c) => f(c).map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: p } }))) });
    map.addSource('cor', { type: 'geojson', data: line((c) => [c.path]) as never });
    map.addSource('cor-gap', { type: 'geojson', data: line((c) => c.gapSegments.map((g) => [g.from, g.to])) as never });
    const w = (a: number, b: number) => ['interpolate', ['linear'], ['zoom'], 4, a, 9, b] as never;
    map.addLayer({ id: 'cor', type: 'line', source: 'cor', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': css('--peacock-900'), 'line-width': w(1.2, 2.5), 'line-opacity': 0.8 } });
    // Gap stretches: marigold cased in ink, the NH milestone's colours, distinct from the rani district gap.
    map.addLayer({ id: 'cor-gap-case', type: 'line', source: 'cor-gap', layout: { 'line-cap': 'round' }, paint: { 'line-color': css('--ink'), 'line-width': w(3, 8) } });
    map.addLayer({ id: 'cor-gap', type: 'line', source: 'cor-gap', layout: { 'line-cap': 'round' }, paint: { 'line-color': css('--corridor-gap'), 'line-width': w(1.5, 5) } });
  }, ['cor', 'cor-gap-case', 'cor-gap'], ['cor', 'cor-gap'], [corridors]);
  return null;
}

function SiteLayer({ map, onPoint }: { map: MLMap; onPoint: (p: PointInfo) => void }) {
  const { sites, districtById, corridors } = useData();
  useLayers(map, () => {
    map.addSource('sites', { type: 'geojson', data: { type: 'FeatureCollection', features: sites.map((s, i) => ({ type: 'Feature', properties: { i }, geometry: { type: 'Point', coordinates: [s.lon, s.lat] } })) } as never });
    // Small at national zoom so they do not bury the districts; full size once a district fills the view.
    map.addLayer({ id: 'sites', type: 'circle', source: 'sites', paint: {
      'circle-color': css('--marigold'),
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 2.5, 7, 4.5, 10, 7],
      'circle-stroke-color': css('--ink'), 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 4, 0.6, 8, 1.5],
    } });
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
    map.on('click', 'sites', show);
    const off = pointer(map, 'sites');
    return () => { map.off('click', 'sites', show); off(); };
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
    const off = pointer(map, 'ctx');
    return () => { map.off('click', 'ctx', show); off(); };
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
    const off = pointer(map, 'pp');
    return () => { map.off('click', 'pp', show); off(); };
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
    map.addLayer({ id: 'cities', type: 'line', source: 'cities', paint: { 'line-color': css('--ink'), 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 1, 9, 2], 'line-dasharray': [2, 1] } });
    const show = (e: MapLayerMouseEvent) => {
      const c = ready[e.features?.[0]?.properties?.i as number]; if (!c) return;
      onPoint({ title: `${c.name} urban centre`, lat: e.lngLat.lat, lon: e.lngLat.lng, lines: [
        `${formatIN(c.areaKm2)} km². About ${formatCompactIN(c.evsModelled)} EVs (modelled) and ${formatIN(c.chargers)} chargers found inside.`,
        `GHSL urban centre (${c.ucdbName}), cut to the city's districts. Some GHSL centres are dense rural belts, not one city.`,
      ] });
    };
    map.on('click', 'cities-fill', show);
    return () => { map.off('click', 'cities-fill', show); };
  }, ['cities', 'cities-fill'], ['cities'], [ready]);
  return null;
}
