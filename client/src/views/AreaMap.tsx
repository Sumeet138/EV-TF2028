import { useMemo } from 'react';
import { useChargers, useData, type DistrictGeoJSON } from '../lib/data';
import { formatIN, gapBandLabel, isUnscored } from '../lib/format';
import type { City, District, Site } from '../types';

type Ring = [number, number][]; // [lon, lat]
type Box = [number, number, number, number]; // minLon, minLat, maxLon, maxLat

const polygons = (g: unknown): Ring[][] => {
  const x = g as { type?: string; coordinates?: unknown } | null;
  return x?.type === 'Polygon' ? [x.coordinates as Ring[]] : x?.type === 'MultiPolygon' ? (x.coordinates as Ring[][]) : [];
};
const boxOf = (ps: Ring[][]): Box => {
  const b: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of ps) for (const [lon, lat] of p[0] ?? []) {
    if (lon < b[0]) b[0] = lon; if (lat < b[1]) b[1] = lat; if (lon > b[2]) b[2] = lon; if (lat > b[3]) b[3] = lat;
  }
  return b;
};

// District shapes and their boxes, worked out once per loaded file.
const shapeCache = new WeakMap<DistrictGeoJSON, { id: string; polys: Ring[][]; box: Box }[]>();
const shapes = (geo: DistrictGeoJSON) => {
  let s = shapeCache.get(geo);
  if (!s) {
    s = geo.features.map((f) => { const polys = polygons(f.geometry); return { id: f.properties.id, polys, box: boxOf(polys) }; });
    shapeCache.set(geo, s);
  }
  return s;
};

const W = 480;
const KM_PER_DEG = 111.32;
const NICE_KM = [1, 2, 5, 10, 20, 50, 100, 200, 500];

/** Stations found in the districts in view. Its own component so chargers.json loads only when a map asks for the dots. */
function ChargerDots({ ids, at }: { ids: Set<string>; at: (lon: number, lat: number) => [number, number] }) {
  const { districts } = useData();
  const chargers = useChargers();
  const pts = useMemo(() => {
    if (chargers.status !== 'ready') return [];
    const idx = new Set<number>();
    districts.forEach((d, i) => { if (ids.has(d.id)) idx.add(i); });
    return chargers.data.rows.filter((r) => idx.has(r[4])).map((r) => at(r[1], r[0]));
  }, [chargers, districts, ids, at]);
  return <g className="areamap-chargers">{pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.6" />)}</g>;
}

export interface AreaMapProps {
  /** Districts the plan covers: shaded by gap band, and the frame fits them. */
  focus: District[];
  city?: City | null;
  /** Recommended sites to mark. Numbered by rank when one district is in view. */
  sites: Site[];
  /** Selecting a district on a state map. Leave out for a still picture (the printed brief). */
  onOpen?: (districtId: string) => void;
}

/**
 * The area being planned, drawn as plain SVG from the district shapes: no tiles, so it prints as it looks.
 * Equirectangular, longitude scaled by cos(latitude) at the middle of the frame.
 */
export function AreaMap({ focus, city, sites, onOpen }: AreaMapProps) {
  const { geo, districtById } = useData();
  const focusIds = useMemo(() => new Set(focus.map((d) => d.id)), [focus]);
  const single = focus.length === 1;

  const view = useMemo(() => {
    const all = shapes(geo);
    const inFocus = all.filter((s) => focusIds.has(s.id));
    if (!inFocus.length) return null;
    const b = inFocus.reduce<Box>((a, s) => [Math.min(a[0], s.box[0]), Math.min(a[1], s.box[1]), Math.max(a[2], s.box[2]), Math.max(a[3], s.box[3])], [Infinity, Infinity, -Infinity, -Infinity]);
    const k = Math.cos(((b[1] + b[3]) / 2) * (Math.PI / 180));
    const pad = Math.max(b[2] - b[0], b[3] - b[1]) * 0.06;
    const box: Box = [b[0] - pad / k, b[1] - pad, b[2] + pad / k, b[3] + pad];
    const spanX = (box[2] - box[0]) * k, spanY = box[3] - box[1];
    const H = Math.round(Math.min(W * 1.15, Math.max(W * 0.55, (W * spanY) / spanX)));
    const scale = Math.min(W / spanX, H / spanY); // px per degree of latitude
    const ox = (W - spanX * scale) / 2, oy = (H - spanY * scale) / 2;
    const at = (lon: number, lat: number): [number, number] => [ox + (lon - box[0]) * k * scale, oy + (box[3] - lat) * scale];
    const path = (ps: Ring[][]) => ps.map((p) => p.map((ring) => ring.map(([lon, lat], i) => { const [x, y] = at(lon, lat); return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`; }).join('') + 'Z').join('')).join('');
    // What the frame really shows, so neighbours fill the corners.
    const seen: Box = [box[0] - ox / (k * scale), box[1] - oy / scale, box[2] + ox / (k * scale), box[3] + oy / scale];
    const near = all.filter((s) => !focusIds.has(s.id) && s.box[0] < seen[2] && s.box[2] > seen[0] && s.box[1] < seen[3] && s.box[3] > seen[1]);
    const km = NICE_KM.filter((n) => (n / KM_PER_DEG) * scale <= W * 0.3).pop() ?? 1;
    return {
      H, at, km, barPx: (km / KM_PER_DEG) * scale,
      near: near.map((s) => ({ id: s.id, d: path(s.polys) })),
      focus: inFocus.map((s) => ({ id: s.id, d: path(s.polys) })),
      city: city ? path(polygons(city.outline)) : null,
    };
  }, [geo, focusIds, city]);

  if (!view) return null;
  const name = city ? `${city.name} and its districts` : single ? focus[0].name : focus[0]?.state ?? '';
  const band = (id: string) => { const d = districtById.get(id); return !d || isUnscored(d) ? 'none' : String(d.gapBand); };

  return (
    <figure className="areamap">
      <svg viewBox={`0 0 ${W} ${view.H}`} role="img"
        aria-label={`Map of ${name}: ${focus.length === 1 ? 'the district' : `${focus.length} districts`} shaded by gap band, with ${sites.length} recommended ${sites.length === 1 ? 'site' : 'sites'}.`}>
        <rect width={W} height={view.H} className="areamap-ground" />
        {view.near.map((s) => <path key={s.id} d={s.d} className="areamap-near" />)}
        {view.focus.map((s) => {
          const d = districtById.get(s.id);
          const pick = onOpen && !single ? () => onOpen(s.id) : undefined;
          return (
            <path key={s.id} d={s.d} className={`areamap-focus${pick ? ' is-link' : ''}`} data-b={band(s.id)} onClick={pick}>
              {d && <title>{`${d.name}: ${isUnscored(d) ? 'no census data' : gapBandLabel(d.gapBand)}, ${formatIN(d.chargers)} chargers found${pick ? '. Select to plan it' : ''}`}</title>}
            </path>
          );
        })}
        {focus.length <= 2 && <ChargerDots ids={focusIds} at={view.at} />}
        {view.city && <><path d={view.city} className="areamap-city-case" /><path d={view.city} className="areamap-city" /></>}
        <g className="areamap-sites">
          {sites.map((s) => {
            const [x, y] = view.at(s.lon, s.lat);
            return single
              ? <g key={s.id}><circle cx={x} cy={y} r="8" /><text x={x} y={y + 3.5} textAnchor="middle">{s.rank}</text></g>
              : <circle key={s.id} cx={x} cy={y} r="4.5" />;
          })}
        </g>
        <g className="areamap-scale" transform={`translate(12,${view.H - 12})`}>
          <path d={`M0,-5V0H${view.barPx.toFixed(1)}V-5`} />
          <text x={view.barPx + 6} y="0">{view.km} km</text>
        </g>
      </svg>
      <figcaption className="areamap-key">
        {single
          ? <span><i className="areamap-sw" data-b={band(focus[0].id)} />{isUnscored(focus[0]) ? 'No census data' : `${gapBandLabel(focus[0].gapBand)} gap`}</span>
          : <span className="areamap-ramp">{gapBandLabel(1)}{([1, 2, 3, 4, 5] as const).map((b) => <i key={b} className="areamap-sw" data-b={b} />)}{gapBandLabel(5)}</span>}
        {focus.length <= 2 && <span><i className="areamap-dot" />Charger found</span>}
        {sites.length > 0 && <span><i className="areamap-dot is-site" />Recommended site{single ? ', by rank' : ''}</span>}
        {city && <span><i className="areamap-line" />Urban centre</span>}
      </figcaption>
    </figure>
  );
}
