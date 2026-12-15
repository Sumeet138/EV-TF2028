// Corridors: national highways checked against one public station every 25 km. Same shape as Insights: a scope bar
// (state, corridor, rank by) that lives in the address (?s, ?c, ?cby), figures for the scope, every road drawn as a strip
// of its gaps, the selected road in detail, and a table. The Decisions ask bar knows the scope and the road selected.
import { useMemo, type ReactNode } from 'react';
import { MapPinned } from 'lucide-react';
import Decisions from '../decisions/Decisions';
import { useData } from '../lib/data';
import { useScreenOptions } from '../lib/screen';
import { hrefFor, setParams, useRoute } from '../lib/route';
import { formatIN, formatKm } from '../lib/format';
import { sourceVintage } from '../lib/sources';
import { Button, EmptyState, Table, type Column } from '../ui';
import type { Corridor, Site } from '../types';
import './InsightsView.css';
import './CorridorsView.css';

/* ---------- Metrics ---------- */

type By = 'add' | 'maxgap' | 'spacing' | 'near';
const METRICS: Record<By, { label: string; short: string; value: (c: Corridor) => number; fmt: (v: number) => string; worstLow?: boolean }> = {
  add: { label: 'Stations to add', short: 'To add', value: (c) => c.stationsToAdd, fmt: formatIN },
  maxgap: { label: 'Longest gap', short: 'Longest gap', value: (c) => c.maxGapKm, fmt: formatKm },
  spacing: { label: 'Mean spacing', short: 'Mean spacing', value: (c) => c.meanSpacingKm, fmt: formatKm },
  near: { label: 'Stations per 100 km (fewest first)', short: 'Per 100 km', value: (c) => per100(c), fmt: (v) => formatIN(Math.round(v * 10) / 10), worstLow: true },
};
const BY_KEYS = Object.keys(METRICS) as By[];
const per100 = (c: Corridor) => (c.lengthKm ? (c.chargersNear / c.lengthKm) * 100 : 0);
const rankBy = (by: By) => (a: Corridor, b: Corridor) => (METRICS[by].worstLow ? METRICS[by].value(a) - METRICS[by].value(b) : METRICS[by].value(b) - METRICS[by].value(a));

/* ---------- Geometry: where along the road each gap sits ---------- */

const hav = (a: [number, number], b: [number, number]) => {
  const rad = Math.PI / 180, dLat = (b[1] - a[1]) * rad, dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};
type Gap = { a: number; b: number; km: number };
const gapCache = new WeakMap<Corridor, Gap[]>();
/** Each gap as [start, end] km along the road, the path's chainage scaled so its end equals lengthKm. */
function gapsOf(c: Corridor): Gap[] {
  const hit = gapCache.get(c);
  if (hit) return hit;
  const ch = [0];
  for (let i = 1; i < c.path.length; i++) ch.push(ch[i - 1] + hav(c.path[i - 1], c.path[i]));
  const k = ch[ch.length - 1] > 0 ? c.lengthKm / ch[ch.length - 1] : 1;
  const at = (p: [number, number]) => {
    let best = 0, bd = Infinity;
    const cos = Math.cos((p[1] * Math.PI) / 180); // a degree of longitude is shorter away from the equator
    c.path.forEach((v, i) => { const d = ((v[0] - p[0]) * cos) ** 2 + (v[1] - p[1]) ** 2; if (d < bd) { bd = d; best = i; } });
    return (ch[best] ?? 0) * k;
  };
  const gaps = c.gapSegments.map((g) => { const a = at(g.from), b = at(g.to); return { a: Math.min(a, b), b: Math.max(a, b), km: g.km }; }).sort((x, y) => x.a - y.a);
  gapCache.set(c, gaps);
  return gaps;
}

/** A road as a line with its gaps on it. `scale` is the km the full width stands for, so strips can share one scale. */
function Strip({ c, norm, scale, detail }: { c: Corridor; norm: number; scale: number; detail?: boolean }) {
  const gaps = gapsOf(c);
  const W = 1000, PAD = detail ? 24 : 2, H = detail ? 76 : 18, Y = detail ? 16 : 9, bar = detail ? 16 : 10;
  const x = (km: number) => PAD + (km / Math.max(scale, 1)) * (W - 2 * PAD);
  const ticks: number[] = [];
  const step = norm * Math.max(1, Math.ceil(c.lengthKm / norm / 12));
  if (detail) for (let k = 0; k <= c.lengthKm; k += step) ticks.push(k);
  const label = `${c.name}: ${formatKm(c.lengthKm)}, ${gaps.filter((g) => g.km > norm).length} gaps longer than ${norm} km, longest ${formatKm(c.maxGapKm)}`;
  return (
    <svg className={detail ? 'cor-strip cor-strip-detail' : 'cor-strip'} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio={detail ? undefined : 'none'} role="img" aria-label={label}>
      <line x1={x(0)} x2={x(c.lengthKm)} y1={Y} y2={Y} className="cor-road" vectorEffect="non-scaling-stroke" />
      {gaps.map((g, i) => (
        <rect key={i} x={x(g.a)} y={Y - bar / 2} width={Math.max(x(g.b) - x(g.a), 2)} height={bar} rx={2} className="cor-gap">
          <title>{`${formatKm(g.km)} without a station, km ${Math.round(g.a)} to ${Math.round(g.b)}`}</title>
        </rect>
      ))}
      {detail && ticks.map((k) => (
        <g key={k}>
          <line x1={x(k)} x2={x(k)} y1={Y + 12} y2={Y + 20} className="cor-tick" vectorEffect="non-scaling-stroke" />
          <text x={x(k)} y={Y + 36} textAnchor="middle" className="cor-lab">{k}</text>
        </g>
      ))}
    </svg>
  );
}

/* ---------- Scope bar ---------- */

function ScopeBar({ states, corridors, stateName, corridor, by }: { states: string[]; corridors: Corridor[]; stateName: string | null; corridor: Corridor | null; by: By }) {
  return (
    <div className="ins-scope" role="region" aria-label="Scope">
      <div className="ins-scope-fields">
        <label className="ins-field ins-field-state">
          <span>State</span>
          <select className="select" value={stateName ?? ''} onChange={(e) => setParams({ s: e.target.value || null, c: null })}>
            <option value="">All India</option>
            {states.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="ins-field ins-field-district">
          <span>Corridor</span>
          <select className="select" value={corridor?.id ?? ''} onChange={(e) => setParams({ c: e.target.value || null })}>
            <option value="">{stateName ? `All through ${stateName}` : 'All corridors'}</option>
            {corridors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="ins-field ins-field-by">
          <span>Rank by</span>
          <select className="select" value={by} onChange={(e) => setParams({ cby: e.target.value === 'add' ? null : e.target.value })}>
            {BY_KEYS.map((k) => <option key={k} value={k}>{METRICS[k].label}</option>)}
          </select>
        </label>
      </div>
    </div>
  );
}

/* ---------- View ---------- */

type Kpi = { label: ReactNode; value: string; unit?: string; viz?: ReactNode; note: ReactNode };

function csvDownload(name: string, rows: (string | number)[][]) {
  const cell = (v: string | number) => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const url = URL.createObjectURL(new Blob([rows.map((r) => r.map(cell).join(',')).join('\n')], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A share of a whole, as a thin bar: the norm against the gap, or what exists against what is needed. */
const Bar = ({ share, over }: { share: number; over?: boolean }) => (
  <span className="cor-meter" aria-hidden="true"><i data-over={over || undefined} style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }} /></span>
);

export default function CorridorsView() {
  const { corridors: all, meta, sites, districtById } = useData();
  const route = useRoute();
  const norm = meta.norms.highwaySpacingKm;
  const roads = sourceVintage(meta, 'National Highways');

  const states = useMemo(() => [...new Set(all.flatMap((c) => c.states))].sort(), [all]);
  const stateName = route.s && states.includes(route.s) ? route.s : null;
  const by: By = (BY_KEYS as string[]).includes(route.params.get('cby') ?? '') ? (route.params.get('cby') as By) : 'add';
  const m = METRICS[by];
  const inScope = useMemo(() => (stateName ? all.filter((c) => c.states.includes(stateName)) : all), [all, stateName]);
  const ranked = useMemo(() => [...inScope].sort(rankBy(by)), [inScope, by]);
  const corridor = inScope.find((c) => c.id === route.params.get('c')) ?? null;
  const byName = useMemo(() => [...inScope].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })), [inScope]);
  useScreenOptions({ c: corridor?.id, cby: by });

  const scale = Math.max(1, ...inScope.map((c) => c.lengthKm));
  const scopeLabel = stateName ? `through ${stateName}` : 'in India';
  const mapHref = hrefFor('map', { layers: 'corridors', s: stateName });

  /* Figures */
  let title: string, sentence: ReactNode, kpis: Kpi[];
  if (corridor) {
    const gaps = gapsOf(corridor), over = gaps.filter((g) => g.km > norm);
    title = corridor.name;
    sentence = <>{formatKm(corridor.lengthKm)} through {corridor.states.join(', ')}. {over.length ? <>{formatIN(over.length)} {over.length === 1 ? 'stretch runs' : 'stretches run'} longer than {norm} km without a station; the longest is {formatKm(corridor.maxGapKm)}.</> : <>No stretch runs longer than {norm} km without a station.</>}</>;
    kpis = [
      { label: 'Length', value: formatKm(corridor.lengthKm), note: `Across ${formatIN(corridor.states.length)} states and union territories` },
      { label: 'Stations near the road', value: formatIN(corridor.chargersNear), note: `${formatIN(Math.round(per100(corridor) * 10) / 10)} per 100 km, within 5 km of it` },
      { label: 'Longest gap', value: formatKm(corridor.maxGapKm), viz: <Bar share={norm / Math.max(corridor.maxGapKm, norm)} over={corridor.maxGapKm > norm} />, note: corridor.maxGapKm > norm ? `${(corridor.maxGapKm / norm).toFixed(1)} times the ${norm} km norm (bar: the norm)` : `Within the ${norm} km norm` },
      { label: 'Stations to add', value: `+${formatIN(corridor.stationsToAdd)}`, note: `To close every gap longer than ${norm} km` },
    ];
  } else {
    const km = inScope.reduce((s, c) => s + c.lengthKm, 0);
    const near = inScope.reduce((s, c) => s + c.chargersNear, 0);
    const add = inScope.reduce((s, c) => s + c.stationsToAdd, 0);
    const longest = [...inScope].sort((a, b) => b.maxGapKm - a.maxGapKm)[0];
    const failing = inScope.filter((c) => c.maxGapKm > norm).length;
    title = stateName ? `Corridors through ${stateName}` : 'Highway corridors';
    sentence = longest ? <>{formatIN(inScope.length)} national highways, {formatKm(km)}, checked against one public station every {norm} km. {formatIN(failing)} of them have a longer gap; {longest.name} has the longest, {formatKm(longest.maxGapKm)}.</> : 'No corridor in scope.';
    kpis = [
      { label: 'Corridors checked', value: formatIN(inScope.length), note: `${formatKm(km)} of national highway` },
      { label: 'Stations near the road', value: formatIN(near), note: `Within 5 km, ${formatIN(Math.round((near / Math.max(km, 1)) * 1000) / 10)} per 100 km` },
      { label: `Gaps over ${norm} km`, value: formatIN(failing), unit: `of ${formatIN(inScope.length)} roads`, viz: <Bar share={failing / Math.max(inScope.length, 1)} over />, note: longest ? `Longest: ${longest.name}, ${formatKm(longest.maxGapKm)}` : '' },
      { label: 'Stations to add', value: `+${formatIN(add)}`, note: `To meet the ${norm} km norm on every road ${scopeLabel}` },
    ];
  }

  /* Candidate sites within 5 km of the selected road */
  const roadSites = useMemo(() => (corridor ? sites.filter((s: Site) => s.corridor === corridor.id) : []), [sites, corridor]);
  const siteDistricts = useMemo(() => {
    const n = new Map<string, number>();
    for (const s of roadSites) n.set(s.districtId, (n.get(s.districtId) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [roadSites]);

  const cols: Column<Corridor>[] = [
    { key: 'name', header: 'Corridor', render: (r) => <span className="ins-name">{r.name}</span>, compare: (a, b) => b.name.localeCompare(a.name, 'en', { numeric: true }) },
    { key: 'len', header: 'Length', align: 'right', render: (r) => formatKm(r.lengthKm), compare: (a, b) => a.lengthKm - b.lengthKm },
    { key: 'near', header: 'Stations near', align: 'right', render: (r) => formatIN(r.chargersNear), compare: (a, b) => a.chargersNear - b.chargersNear },
    { key: 'sp', header: 'Mean spacing', align: 'right', render: (r) => formatKm(r.meanSpacingKm), compare: (a, b) => a.meanSpacingKm - b.meanSpacingKm },
    { key: 'gap', header: 'Longest gap', align: 'right', render: (r) => <span className={r.maxGapKm > norm ? 'cor-over' : undefined}>{formatKm(r.maxGapKm)}</span>, compare: (a, b) => a.maxGapKm - b.maxGapKm },
    { key: 'req', header: 'Needed', align: 'right', render: (r) => formatIN(r.stationsRequired), compare: (a, b) => a.stationsRequired - b.stationsRequired },
    { key: 'add', header: 'To add', align: 'right', render: (r) => <b>{formatIN(r.stationsToAdd)}</b>, compare: (a, b) => a.stationsToAdd - b.stationsToAdd },
    { key: 'states', header: 'States', render: (r) => <span className="cor-states">{r.states.join(', ')}</span> },
  ];

  function onExport() {
    csvDownload(`ev-infra-corridors${stateName ? `-${stateName.toLowerCase().replace(/\W+/g, '-')}` : ''}.csv`, [
      ['Corridor', 'Length km', 'Stations within 5 km', 'Mean spacing km', 'Longest gap km', `Stations needed (one per ${norm} km)`, 'Stations to add', 'States'],
      ...ranked.map((c) => [c.name, c.lengthKm, c.chargersNear, c.meanSpacingKm, c.maxGapKm, c.stationsRequired, c.stationsToAdd, c.states.join('; ')]),
    ]);
  }

  if (!all.length) return <div className="ins"><EmptyState title="No corridors">The corridors file loaded but is empty.</EmptyState></div>;
  const max = Math.max(1, ...ranked.map((c) => m.value(c)));

  return (
    <div className="ins cor">
      <ScopeBar states={states} corridors={byName} stateName={stateName} corridor={corridor} by={by} />
      <div className="ins-body">
        <div className="ins-main">
          <header className="ins-figures">
            <div className="ins-title">
              <h1>{title}</h1>
              <div className="ins-actions">
                {corridor && <Button variant="ghost" onClick={() => setParams({ c: null })}>All corridors</Button>}
                <a className="btn btn-secondary" href={mapHref}><MapPinned aria-hidden="true" />Map</a>
                <Button variant="ghost" onClick={onExport}>Export CSV</Button>
              </div>
            </div>
            <p className="ins-sentence">{sentence}</p>
            <dl className="ins-kpis">
              {kpis.map((k, i) => (
                <div className="ins-kpi" key={i}>
                  <dt>{k.label}</dt>
                  <dd className="ins-kpi-num">{k.value}{k.unit && <span className="ins-kpi-unit"> {k.unit}</span>}</dd>
                  <dd className="ins-kpi-viz">{k.viz}</dd>
                  <dd className="ins-kpi-src">{k.note}</dd>
                </div>
              ))}
            </dl>
          </header>

          {corridor && (
            <section className="panel cor-detail" aria-labelledby="cor-detail-h">
              <header className="panel-head"><h2 id="cor-detail-h">{corridor.name}, start to end</h2></header>
              <p className="ins-sub">Each red block is a stretch longer than {norm} km with no station within 5 km of the road. Ticks every {Math.max(1, Math.ceil(corridor.lengthKm / norm / 12)) * norm} km.</p>
              <Strip c={corridor} norm={norm} scale={corridor.lengthKm} detail />
              <div className="cor-split">
                <div>
                  <h3>Longest stretches</h3>
                  <ol className="cor-gaps">
                    {[...gapsOf(corridor)].sort((a, b) => b.km - a.km).slice(0, 6).map((g, i) => (
                      <li key={i}><b>{formatKm(g.km)}</b><span>km {formatIN(Math.round(g.a))} to {formatIN(Math.round(g.b))}</span><span>+{formatIN(Math.ceil(g.km / norm) - 1)} to add</span></li>
                    ))}
                  </ol>
                </div>
                <div>
                  <h3>Candidate sites within 5 km</h3>
                  {roadSites.length ? (
                    <>
                      <p className="cor-sites"><b>{formatIN(roadSites.length)}</b> recommended sites, {formatIN(roadSites.filter((s) => s.chargerType === 'dc60' || s.chargerType === 'dc120').length)} of them DC 60 kW or faster. Most in:</p>
                      <ul className="cor-sitelist">
                        {siteDistricts.map(([id, n]) => (
                          <li key={id}><a href={hrefFor('planner', { d: id })}>{districtById.get(id)?.name ?? id}</a><span>{formatIN(n)}</span></li>
                        ))}
                      </ul>
                    </>
                  ) : <p className="ins-sub">No recommended site lies within 5 km of this road.</p>}
                </div>
              </div>
            </section>
          )}

          <section className="panel cor-rank" aria-labelledby="cor-rank-h">
            <header className="panel-head"><h2 id="cor-rank-h">Corridors {scopeLabel}, by {m.label.toLowerCase()}</h2></header>
            <p className="ins-sub">Every road drawn to one scale; each red block is a stretch longer than {norm} km without a station. Select one to see it in detail.</p>
            <ol className="cor-rlist">
              {ranked.map((c, i) => (
                <li key={c.id}>
                  <button type="button" className="cor-rrow" aria-current={c.id === corridor?.id ? 'true' : undefined} onClick={() => setParams({ c: c.id === corridor?.id ? null : c.id })}>
                    <span className="rank">{i + 1}</span>
                    <span className="name"><b>{c.name}</b><small>{formatKm(c.lengthKm)}</small></span>
                    <Strip c={c} norm={norm} scale={scale} />
                    <span className="bar" aria-hidden="true"><i style={{ width: `${(m.value(c) / max) * 100}%` }} /></span>
                    <span className="val">{m.fmt(m.value(c))}</span>
                  </button>
                </li>
              ))}
            </ol>
          </section>

          <section className="panel ins-table" aria-labelledby="cor-table-h">
            <header className="panel-head">
              <h2 id="cor-table-h">Every corridor {scopeLabel}</h2>
              <span className="ins-sub">Sort any column; select a row to see it.</span>
            </header>
            <Table key={by} className="ins-tbl" columns={cols} rows={ranked} rowKey={(c) => c.id} caption={`Corridors ${scopeLabel}`}
              defaultSort={{ key: 'add', dir: 'desc' }} selectedKey={corridor?.id ?? null} onRowSelect={(c) => setParams({ c: c.id === corridor?.id ? null : c.id })} />
          </section>

          <p className="ins-note">Paths are the MoRTH GatiShakti national highway layer{roads ? ` (${roads})` : ''}; holes in it are bridged, so lengths run 5 to 12% short. Stations counted are those in our inventory, which holds 86% of the official count, so a gap may be a station we have not found. Norm: one public station every {norm} km ({meta.norms.source}).</p>
        </div>
      </div>
      <Decisions />
    </div>
  );
}
