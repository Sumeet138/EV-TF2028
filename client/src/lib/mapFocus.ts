// Pure helpers for the map: state focus outline, headline takeaway, charger source groups, camera padding.
import { formatIN, formatPct, isUnscored } from './format';

type Ring = number[][];
interface Geom { type: string; coordinates: unknown }

/**
 * Outer boundary of a set of districts: every ring edge used by exactly one district in the set.
 * District polygons share vertices along common borders, so interior edges appear twice and cancel.
 * Returns MultiLineString coordinates (one 2-point line per boundary edge; MapLibre joins them visually).
 */
export function outlineOf(geoms: Geom[]): number[][][] {
  const count = new Map<string, { n: number; a: number[]; b: number[] }>();
  const key = (p: number[]) => `${p[0]},${p[1]}`;
  for (const g of geoms) {
    const polys = (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []) as Ring[][];
    for (const poly of polys) for (const ring of poly) for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1], b = ring[i];
      const ka = key(a), kb = key(b);
      if (ka === kb) continue;
      const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const e = count.get(k);
      if (e) e.n++; else count.set(k, { n: 1, a, b });
    }
  }
  // Borders whose two sides were simplified differently do not cancel. Keep an edge only when exactly one side of it
  // (a point about 1 km off its midpoint) lies inside the set: true boundary, not an interior seam.
  const polys = geoms.flatMap((g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []) as Ring[][]);
  const boxes = polys.map((p) => p[0].reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [180, 90, -180, -90]));
  const inside = (x: number, y: number) => polys.some((p, i) => {
    const b = boxes[i];
    return x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && inPolygon(x, y, p);
  });
  const out: number[][][] = [];
  for (const e of count.values()) {
    if (e.n !== 1) continue;
    const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], len = Math.hypot(dx, dy) || 1;
    const mx = (e.a[0] + e.b[0]) / 2, my = (e.a[1] + e.b[1]) / 2, nx = (-dy / len) * SIDE, ny = (dx / len) * SIDE;
    if (inside(mx + nx, my + ny) !== inside(mx - nx, my - ny)) out.push([e.a, e.b]);
  }
  return out;
}

const SIDE = 0.01; // degrees, about 1 km

/** Even-odd point in polygon (outer ring and holes). */
export function inPolygon(x: number, y: number, rings: Ring[]): boolean {
  let c = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

export interface HeadlineInput {
  districts: { state: string; gapBand: number; gapScore: number; confidence: string }[];
  national: { coverageShare: number };
  states: { name: string; chargers: number; coverageFactor: number; coverageLow?: boolean }[];
}

/** The map's one-line takeaway, for India or one state. */
export function mapHeadline({ districts, national, states }: HeadlineInput, state?: string | null): { lead: string; coverage: string; low: boolean } {
  const scope = state ? districts.filter((d) => d.state === state) : districts;
  const bad = scope.filter((d) => !isUnscored(d) && d.gapBand >= 4).length;
  const s = state ? states.find((x) => x.name === state) : undefined;
  const lead = `${state ? `${state}: ` : ''}${formatIN(bad)} of ${formatIN(scope.length)} districts are severe or critical`;
  // A state's coverageFactor is its stations found against its official count; India uses the national share.
  const share = s ? s.coverageFactor : national.coverageShare;
  const coverage = `${formatPct(share)} of official stations mapped`;
  return { lead, coverage, low: Boolean(s?.coverageLow) };
}

/**
 * Charger sources fold into three groups so the dots stay tellable apart on a choropleth
 * (a map compares every colour with every other; only three categorical hues pass that test).
 */
export const CHARGER_GROUPS = [
  { label: 'Operator maps', sources: ['Tata Power', 'Statiq', 'Operators'] },
  { label: 'Government (BEE)', sources: ['BEE'] },
  { label: 'Open data (OCM, OSM, EV Charge India)', sources: ['OCM', 'OSM', 'EV Charge India'] },
] as const;

/** Group index for a source label; unknown sources fall into open data. */
export function chargerGroup(source: string): 0 | 1 | 2 {
  const i = CHARGER_GROUPS.findIndex((g) => (g.sources as readonly string[]).includes(source));
  return (i < 0 ? 2 : i) as 0 | 1 | 2;
}

export interface Padding { top: number; right: number; bottom: number; left: number }

/** Camera padding so a fitted area clears the floating controls and the docked district sheet. */
export function cameraPadding(o: { width: number; sheet: boolean; sheetW: number; controls: boolean; controlsW: number }): Padding {
  if (o.width < 900) return { top: 80, right: 24, bottom: o.sheet ? 320 : 40, left: 24 };
  return {
    top: 96,
    right: (o.sheet ? o.sheetW + 24 : 0) + 64,
    bottom: 48,
    left: (o.controls ? o.controlsW + 24 : 0) + 40,
  };
}
