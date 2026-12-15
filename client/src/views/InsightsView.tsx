// Insights: India, a state or a district, chosen from one scope bar. Every figure, chart and table follows the scope,
// and the scope lives in the address (?s, ?d, ?by, ?band) so any view can be linked. The Decisions ask bar floats over
// it, knows the scope and options, and an answer's focus moves the scope.
import { useMemo, type ReactNode } from 'react';
import { MapPinned, SlidersHorizontal } from 'lucide-react';
import Decisions from '../decisions/Decisions';
import { useData } from '../lib/data';
import { useScreenOptions } from '../lib/screen';
import { PLAN_YEAR } from '../lib/horizon';
import { hrefFor, setParams, useRoute } from '../lib/route';
import { formatCompactIN, formatDay, formatIN, formatPct, gapBandLabel, isUnscored } from '../lib/format';
import { bandCounts, evsPerStation, median, ordinal } from '../lib/spotlight';
import { Button, EmptyState, MixBar, ModelledTag, Table, type Column } from '../ui';
import { BandBar, ChartTables, Meter, RangeBar, RatioChart, RegistrationsChart, SparkBars, StationsChart } from './InsightsCharts';
import type { District, FleetMix, FleetMixSource, GapBand, State, Uptime } from '../types';
import './InsightsView.css';

/* ---------- Metrics: one definition drives the ranking, the bars and the table's default sort ---------- */

type By = 'gap' | 'epc' | 'add' | 'evs';
const METRICS: Record<By, { label: string; short: string; district: (d: District) => number | null; state: (s: State) => number | null }> = {
  gap: { label: 'Gap score', short: 'Score', district: (d) => (isUnscored(d) ? null : d.gapScore), state: (s) => s.gapScore },
  epc: { label: 'EVs per charger', short: 'EVs per charger', district: (d) => d.evsPerCharger, state: (s) => s.evsPerCharger },
  add: { label: `Chargers to add by ${PLAN_YEAR}`, short: `Add by ${PLAN_YEAR}`, district: (d) => d.forecast[PLAN_YEAR].chargersToAdd, state: (s) => s.chargersToAdd2030 },
  evs: { label: 'EVs', short: 'EVs', district: (d) => d.evs, state: (s) => s.evs },
};
const BY_KEYS = Object.keys(METRICS) as By[];
const BANDS: GapBand[] = [5, 4, 3, 2, 1];
const fmtMetric = (by: By, v: number | null) => (v == null ? '–' : by === 'gap' ? formatIN(Math.round(v)) : by === 'evs' ? formatCompactIN(v) : formatIN(v));
const byNum = <T,>(f: (x: T) => number | null) => (a: T, b: T) => (f(a) ?? -1) - (f(b) ?? -1);

function csvDownload(name: string, rows: (string | number | null)[][]) {
  const cell = (v: string | number | null) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const url = URL.createObjectURL(new Blob([rows.map((r) => r.map(cell).join(',')).join('\n')], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000); // some browsers read the blob after click() returns
}

function BandPill({ band, unscored }: { band: GapBand; unscored?: boolean }) {
  return <span className="ins-pill" data-b={unscored ? 0 : band}><i aria-hidden="true" />{unscored ? 'Not scored' : gapBandLabel(band)}</span>;
}

/* ---------- Scope bar ---------- */

function ScopeBar({ states, inState, stateName, district, by, band }: {
  states: State[]; inState: District[]; stateName: string | null; district: District | null; by: By; band: GapBand | null;
}) {
  const sortedStates = useMemo(() => [...states].sort((a, b) => a.name.localeCompare(b.name)), [states]);
  const sortedDistricts = useMemo(() => [...inState].sort((a, b) => a.name.localeCompare(b.name)), [inState]);
  return (
    <div className="ins-scope" role="region" aria-label="Scope">
      <div className="ins-scope-fields">
        <label className="ins-field ins-field-state">
          <span>State</span>
          <select className="select" value={stateName ?? ''} onChange={(e) => setParams({ s: e.target.value || null, d: null })}>
            <option value="">All India</option>
            {sortedStates.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
          </select>
        </label>
        <label className="ins-field ins-field-district">
          <span>District</span>
          <select className="select" value={district?.id ?? ''} disabled={!stateName} onChange={(e) => setParams({ d: e.target.value || null, s: e.target.value ? null : stateName })}>
            <option value="">{stateName ? 'All districts' : 'Pick a state first'}</option>
            {sortedDistricts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        <label className="ins-field ins-field-by">
          <span>Rank by</span>
          <select className="select" value={by} onChange={(e) => setParams({ by: e.target.value === 'gap' ? null : e.target.value })}>
            {BY_KEYS.map((k) => <option key={k} value={k}>{METRICS[k].label}</option>)}
          </select>
        </label>
        <div className="ins-field" role="group" aria-label="Gap band">
          <span>Gap band</span>
          <div className="ins-seg">
            <button type="button" aria-pressed={band == null} onClick={() => setParams({ band: null })}>All</button>
            {BANDS.map((b) => (
              <button key={b} type="button" aria-pressed={band === b} onClick={() => setParams({ band: band === b ? null : String(b) })}>
                <i data-b={b} aria-hidden="true" />{gapBandLabel(b)}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Figures: the headline and four numbers for the scope ---------- */

type Kpi = { label: ReactNode; value: string; unit?: string; viz?: ReactNode; note: ReactNode };

function Figures({ title, sentence, kpis, drivers, actions, context }: { title: string; sentence: ReactNode; kpis: Kpi[]; drivers?: string[]; actions: ReactNode; context: ReactNode }) {
  return (
    <header className="ins-figures">
      <div className="ins-title"><h1>{title}</h1><div className="ins-actions">{actions}</div></div>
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
      {context}
      {drivers && drivers.length > 0 && <ul className="ins-drivers" aria-label="Why the gap">{drivers.map((g) => <li key={g}>{g}</li>)}</ul>}
    </header>
  );
}

/** Measured facts that frame the gap: what the fleet is made of, and whether chargers that exist actually work. */
function Context({ mix, mixSource, mixNote, uptime, uptimeWhere, pmEdrive }: {
  mix?: FleetMix | null; mixSource: FleetMixSource; mixNote: string; uptime?: Uptime | null; uptimeWhere: string;
  pmEdrive?: { sanctioned: number; installed: number; asOf: string } | null;
}) {
  return (
    <dl className="ins-context">
      {mix && (
        <div className="ins-ctx-mix">
          <dt>EV fleet mix</dt>
          <dd><MixBar mix={mix} source={mixSource} note={mixNote} /></dd>
        </div>
      )}
      {uptime && (
        <div>
          <dt>Oil-company stations working, {uptimeWhere}</dt>
          <dd><b>{formatPct(uptime.share)}</b> <span>{formatIN(uptime.operational)} of {formatIN(uptime.installed)}, {formatDay(uptime.asOf)}</span></dd>
        </div>
      )}
      {pmEdrive && (
        <div>
          <dt>PM E-DRIVE public chargers</dt>
          <dd><b>{formatIN(pmEdrive.installed)} installed</b> <span>of {formatIN(pmEdrive.sanctioned)} sanctioned, {formatDay(pmEdrive.asOf)}</span></dd>
        </div>
      )}
    </dl>
  );
}

/** The place against its medians, on one scale, values printed. */
function Compare({ rows }: { rows: { label: string; value: number | null; me?: boolean }[] }) {
  const max = Math.max(...rows.map((r) => r.value ?? 0), 1);
  return (
    <ul className="ins-compare">
      {rows.map((r) => (
        <li key={r.label} data-me={r.me || undefined}>
          <span className="lbl">{r.label}</span>
          <span className="bar" aria-hidden="true"><i style={{ width: `${((r.value ?? 0) / max) * 100}%` }} /></span>
          <span className="val">{formatIN(r.value)}</span>
        </li>
      ))}
    </ul>
  );
}

/* ---------- Ranking: top districts in scope by the chosen metric ---------- */

function Ranking({ rows, by, scopeLabel, selectedId, total, scoped }: { rows: District[]; by: By; scopeLabel: string; selectedId: string | null; total: number; scoped: boolean }) {
  const m = METRICS[by];
  const ranked = rows.filter((d) => m.district(d) != null);
  const top = ranked.slice(0, 12);
  const selIdx = ranked.findIndex((d) => d.id === selectedId);
  const shown = selIdx >= 12 ? [...top.map((d, i) => [d, i] as const), [ranked[selIdx], selIdx] as const] : top.map((d, i) => [d, i] as const);
  const max = Math.max(1, ...top.map((d) => m.district(d) ?? 0), selIdx >= 0 ? m.district(ranked[selIdx]) ?? 0 : 0);
  return (
    <section className="panel ins-rank" aria-labelledby="ins-rank-h">
      <header className="panel-head">
        <h2 id="ins-rank-h">Top districts by {m.label.toLowerCase()}, {scopeLabel}</h2>
        <ModelledTag />
      </header>
      <p className="ins-sub">{formatIN(Math.min(12, ranked.length))} of {formatIN(ranked.length)} districts{total !== ranked.length ? ` (${formatIN(total - ranked.length)} ${by === 'epc' ? 'with no chargers found' : 'not scored'})` : ''}. Select one to focus it.</p>
      {shown.length ? (
        <ol className="ins-rlist">
          {shown.map(([d, i]) => {
            const v = m.district(d);
            return (
              <li key={d.id} data-gap={i >= 12 ? '' : undefined}>
                <button type="button" className="ins-rrow" aria-current={d.id === selectedId ? 'true' : undefined} onClick={() => setParams({ d: d.id, s: null })}>
                  <span className="rank">{i + 1}</span>
                  <span className="name"><b>{d.name}</b>{!scoped && <small>{d.state}</small>}</span>
                  <span className="bar" aria-hidden="true"><i data-b={d.gapBand} style={{ width: `${((v ?? 0) / max) * 100}%` }} /></span>
                  <span className="val">{fmtMetric(by, v)}</span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : <EmptyState title="No districts">None match this scope and band.</EmptyState>}
    </section>
  );
}

/* ---------- View ---------- */

export default function InsightsView() {
  const { states, districts, districtById, national: nat } = useData();
  const route = useRoute();
  const district = route.d ? districtById.get(route.d) ?? null : null;
  const stateName = district?.state ?? (route.s && states.some((s) => s.name === route.s) ? route.s : null);
  const stateRow = stateName ? states.find((s) => s.name === stateName) ?? null : null;
  const by: By = (BY_KEYS as string[]).includes(route.params.get('by') ?? '') ? (route.params.get('by') as By) : 'gap';
  const bandN = Number(route.params.get('band'));
  const band = (BANDS as number[]).includes(bandN) ? (bandN as GapBand) : null;
  const m = METRICS[by];
  useScreenOptions({ by, band: band ?? undefined });

  const inState = useMemo(() => (stateName ? districts.filter((d) => d.state === stateName) : districts), [districts, stateName]);
  const filtered = useMemo(() => {
    const rows = band ? inState.filter((d) => !isUnscored(d) && d.gapBand === band) : inState;
    return [...rows].sort((a, b) => (m.district(b) ?? -Infinity) - (m.district(a) ?? -Infinity));
  }, [inState, band, m]);
  const scopeLabel = stateName ?? 'India';
  const ratio = useMemo(() => evsPerStation(nat.evSeries, nat.officialSeries), [nat]);
  const stateSeries = useMemo(
    () => (stateRow ? Object.entries(stateRow.evsByYear).map(([year, evs]) => ({ year: Number(year), evs })).sort((a, b) => a.year - b.year) : []),
    [stateRow],
  );
  const bands = useMemo(() => bandCounts(inState), [inState]);
  const severe = bands.filter((b) => b.band >= 4).reduce((s, b) => s + b.n, 0);

  const target = district ? { d: district.id } : stateName ? { s: stateName } : {};
  const actions = (
    <>
      <a className="btn btn-secondary" href={hrefFor('map', target)}><MapPinned aria-hidden="true" />Map</a>
      <a className="btn btn-secondary" href={hrefFor('planner', target)}><SlidersHorizontal aria-hidden="true" />Plan</a>
      <Button variant="ghost" onClick={() => onExport()}>Export CSV</Button>
    </>
  );

  /* Figures for the scope */
  let figures: ReactNode;
  if (district) {
    const f = district.forecast[PLAN_YEAR], t = f.byType, unscored = isUnscored(district);
    const scoredIndia = districts.filter((d) => !isUnscored(d)).sort((a, b) => b.gapScore - a.gapScore);
    const scoredState = scoredIndia.filter((d) => d.state === district.state);
    const rankIndia = unscored ? 0 : scoredIndia.findIndex((d) => d.id === district.id) + 1;
    const rankState = unscored ? 0 : scoredState.findIndex((d) => d.id === district.id) + 1;
    const epcs = (rows: District[]) => median(rows.map((d) => d.evsPerCharger).filter((v): v is number => v != null));
    figures = (
      <Figures
        title={`${district.name}, ${district.state}`}
        sentence={unscored ? 'No census data to score this district; its figures are shown unranked.'
          : <>{ordinal(rankIndia)} widest gap of {formatIN(scoredIndia.length)} districts in India, {ordinal(rankState)} of {formatIN(scoredState.length)} in {district.state}. <BandPill band={district.gapBand} /></>}
        kpis={[
          { label: <>EVs per charger <ModelledTag /></>, value: formatIN(district.evsPerCharger), viz: <Compare rows={[{ label: district.name, value: district.evsPerCharger, me: true }, { label: `${district.state} median`, value: epcs(inState) }, { label: 'India median', value: epcs(districts) }]} />, note: 'Against the state and India medians' },
          { label: <>EVs <ModelledTag /></>, value: formatCompactIN(district.evs), note: `Share of ${district.state}'s VAHAN count` },
          { label: 'Chargers found', value: formatIN(district.chargers), viz: stateRow && <Meter share={stateRow.coverageFactor} tone="chargers" />, note: stateRow ? `We found ${formatPct(stateRow.coverageFactor)} of ${district.state}'s official stations` : '' },
          { label: <>To add by {PLAN_YEAR} <ModelledTag /></>, value: `+${formatIN(f.chargersToAdd)}`, note: `${formatIN(t.ac)} AC, ${formatIN(t.dc30)} DC 30, ${formatIN(t.dc60)} DC 60, ${formatIN(t.dc120)} DC 120 kW` },
        ]}
        drivers={district.gapDrivers}
        actions={actions}
        context={<Context mix={district.fleetMix} mixSource={district.fleetMixSource} uptime={stateRow?.uptime} uptimeWhere={district.state}
          mixNote={`${formatIN(district.fleetMixEvs)} electric 2W, 3W and 4W registered 2014-2026 ${district.fleetMixSource === 'rto' ? "at this district's RTOs" : district.fleetMixSource === 'state' ? `in ${district.state}` : 'in India'}. Sets energy per EV in the forecast.`} />}
      />
    );
  } else if (stateRow) {
    const ranked = states.filter((s) => s.evsPerCharger != null).sort((a, b) => (b.evsPerCharger ?? 0) - (a.evsPerCharger ?? 0));
    const rank = ranked.findIndex((s) => s.name === stateRow.name) + 1;
    figures = (
      <Figures
        title={stateRow.name}
        sentence={<>{formatCompactIN(stateRow.evs)} EVs and {formatIN(stateRow.chargers)} chargers found: one for every {formatIN(stateRow.evsPerCharger)}.{rank ? <> {ordinal(rank)} most stretched of {formatIN(ranked.length)} states and union territories.</> : null} <BandPill band={stateRow.gapBand} /></>}
        kpis={[
          { label: 'Registered EVs', value: formatCompactIN(stateRow.evs), viz: <SparkBars values={stateSeries.map((p) => p.evs)} partialLast />, note: `VAHAN, yearly since ${stateSeries[0]?.year ?? ''}` },
          { label: 'Chargers found', value: formatIN(stateRow.chargers), viz: <Meter share={stateRow.coverageFactor} tone="chargers" />, note: <>{formatPct(stateRow.coverageFactor)} of official stations mapped{stateRow.coverageLow && <span className="ins-lowcov">Low coverage</span>}</> },
          { label: <>Districts Severe or Critical <ModelledTag /></>, value: formatIN(severe), unit: `of ${formatIN(inState.length)}`, viz: <BandBar counts={bands} />, note: 'Districts by gap band' },
          { label: <>Chargers to add by {PLAN_YEAR} <ModelledTag /></>, value: `+${formatIN(stateRow.chargersToAdd2030)}`, note: 'Sum of its districts, base case' },
        ]}
        actions={actions}
        context={<Context mix={stateRow.fleetMix} mixSource={stateRow.fleetMixSource} uptime={stateRow.uptime} uptimeWhere={stateRow.name}
          mixNote={stateRow.fleetMixSource === 'state' ? `Electric 2W, 3W and 4W registered in ${stateRow.name}, 2014-2026. Sets energy per EV in the forecast.` : 'Too few EVs to measure a state mix, so the national mix is used.'} />}
      />
    );
  } else {
    const per = nat.chargersOfficial ? nat.evsCumulative / nat.chargersOfficial : null;
    const r = nat.chargersToAddRange;
    figures = (
      <Figures
        title="India"
        sentence={<>{formatCompactIN(nat.evsCumulative)} EVs and one official public charging station for every {formatIN(per)} of them.</>}
        kpis={[
          { label: 'Registered EVs', value: formatCompactIN(nat.evsCumulative), viz: <SparkBars values={nat.evSeries.map((p) => p.evs)} partialLast />, note: `VAHAN, yearly since ${nat.evSeries[0]?.year}` },
          { label: 'Official public stations', value: formatIN(nat.chargersOfficial), viz: <Meter share={nat.coverageShare} tone="chargers" />, note: `${formatPct(nat.coverageShare)} mapped by us` },
          { label: <>Districts Severe or Critical <ModelledTag /></>, value: formatIN(severe), unit: `of ${formatIN(districts.length)}`, viz: <BandBar counts={bands} />, note: 'Districts by gap band' },
          { label: <>Chargers to add by {PLAN_YEAR} <ModelledTag /></>, value: formatCompactIN(r?.base[PLAN_YEAR] ?? nat.chargersToAdd[PLAN_YEAR]), viz: r && <RangeBar low={r.low[PLAN_YEAR]} base={r.base[PLAN_YEAR]} high={r.high[PLAN_YEAR]} />, note: r ? `Range ${formatCompactIN(r.low[PLAN_YEAR])} to ${formatCompactIN(r.high[PLAN_YEAR])}` : 'Base case' },
        ]}
        actions={actions}
        context={<Context mix={nat.fleetMix} mixSource="national-fallback" uptime={nat.omcStations} uptimeWhere="India" pmEdrive={nat.pmEdrive}
          mixNote={`${formatIN(nat.fleetMixEvs)} electric 2W, 3W and 4W registered 2014-2026; buses and other classes (${formatPct(nat.fleetMixExcludedShare)}) left out.`} />}
      />
    );
  }

  /* The table: states for India, districts for a state */
  const maxState = Math.max(1, ...states.map((s) => m.state(s) ?? 0));
  const maxDistrict = Math.max(1, ...filtered.map((d) => m.district(d) ?? 0));
  const bar = (v: number | null, max: number, b: number) => (
    <span className="ins-cellbar"><span className="bar" aria-hidden="true"><i data-b={b} style={{ width: `${((v ?? 0) / max) * 100}%` }} /></span><b>{fmtMetric(by, v)}</b></span>
  );
  const stateCols: Column<State>[] = [
    { key: 'name', header: 'State', compare: (a, b) => b.name.localeCompare(a.name), render: (s) => <span className="ins-name">{s.name}{s.coverageLow && <span className="ins-lowcov" title={`We found ${formatPct(s.coverageFactor)} of the official station count`}>Low coverage</span>}</span> },
    { key: 'm', header: m.short, compare: byNum(m.state), render: (s) => bar(m.state(s), maxState, s.gapBand) },
    { key: 'band', header: 'Gap band', compare: (a, b) => a.gapScore - b.gapScore, render: (s) => <BandPill band={s.gapBand} /> },
    ...(by !== 'epc' ? [{ key: 'epc', header: 'EVs per charger', align: 'right' as const, compare: byNum<State>((s) => s.evsPerCharger), render: (s: State) => formatIN(s.evsPerCharger) }] : []),
    ...(by !== 'evs' ? [{ key: 'evs', header: 'EVs', align: 'right' as const, compare: byNum<State>((s) => s.evs), render: (s: State) => formatIN(s.evs) }] : []),
    { key: 'ch', header: 'Chargers found', align: 'right', compare: byNum((s) => s.chargers), render: (s) => formatIN(s.chargers) },
    { key: 'cov', header: 'Coverage', align: 'right', compare: byNum((s) => s.coverageFactor), render: (s) => formatPct(s.coverageFactor) },
  ];
  const districtCols: Column<District>[] = [
    { key: 'name', header: 'District', compare: (a, b) => b.name.localeCompare(a.name), render: (d) => <span className="ins-name">{d.name}</span> },
    { key: 'm', header: m.short, compare: byNum(m.district), render: (d) => bar(m.district(d), maxDistrict, d.gapBand) },
    { key: 'band', header: 'Gap band', compare: (a, b) => a.gapScore - b.gapScore, render: (d) => <BandPill band={d.gapBand} unscored={isUnscored(d)} /> },
    ...(by !== 'epc' ? [{ key: 'epc', header: 'EVs per charger', align: 'right' as const, compare: byNum<District>((d) => d.evsPerCharger), render: (d: District) => formatIN(d.evsPerCharger) }] : []),
    ...(by !== 'evs' ? [{ key: 'evs', header: 'EVs', align: 'right' as const, compare: byNum<District>((d) => d.evs), render: (d: District) => formatIN(d.evs) }] : []),
    { key: 'ch', header: 'Chargers found', align: 'right', compare: byNum((d) => d.chargers), render: (d) => formatIN(d.chargers) },
    ...(by !== 'add' ? [{ key: 'add', header: `Add by ${PLAN_YEAR}`, align: 'right' as const, compare: byNum<District>((d) => d.forecast[PLAN_YEAR].chargersToAdd), render: (d: District) => formatIN(d.forecast[PLAN_YEAR].chargersToAdd) }] : []),
  ];
  const statesShown = band ? states.filter((s) => s.gapBand === band) : states;

  function onExport() {
    if (stateName) {
      csvDownload(`ev-infra-${stateName.toLowerCase().replace(/\W+/g, '-')}-districts.csv`, [
        ['District', 'State', 'Gap score', 'Gap band', 'EVs (modelled)', 'Chargers found', 'EVs per charger', `Chargers to add ${PLAN_YEAR}`],
        ...filtered.map((d) => [d.name, d.state, isUnscored(d) ? null : Math.round(d.gapScore), isUnscored(d) ? 'Not scored' : gapBandLabel(d.gapBand), d.evs, d.chargers, d.evsPerCharger == null ? null : Math.round(d.evsPerCharger), d.forecast[PLAN_YEAR].chargersToAdd]),
      ]);
    } else {
      csvDownload('ev-infra-states.csv', [
        ['State', 'EVs', 'Chargers found', 'Coverage', 'EVs per charger', 'Gap band', `Chargers to add ${PLAN_YEAR}`],
        ...statesShown.map((s) => [s.name, s.evs, s.chargers, Math.round(s.coverageFactor * 100) / 100, s.evsPerCharger == null ? null : Math.round(s.evsPerCharger), gapBandLabel(s.gapBand), s.chargersToAdd2030]),
      ]);
    }
  }

  if (!states.length) return <div className="ins"><EmptyState title="No state data">The states file loaded but is empty.</EmptyState></div>;

  return (
    <div className="ins">
      <ScopeBar states={states} inState={stateName ? inState : []} stateName={stateName} district={district} by={by} band={band} />
      <div className="ins-body">
        <div className="ins-main">
          {figures}

          <section className="panel ins-trends" aria-labelledby="ins-trends-h">
            <header className="panel-head"><h2 id="ins-trends-h">{stateRow ? `${stateRow.name}: new EVs each year` : 'Registrations against official stations'}</h2></header>
            {stateRow ? (
              <>
                <RegistrationsChart series={stateSeries} />
                <p className="ins-note">VAHAN registrations for the state.{district ? ` District counts are modelled from these, so ${district.name} follows the same curve.` : ''} Official station counts are published for India only.</p>
              </>
            ) : (
              <>
                <RegistrationsChart series={nat.evSeries} />
                <div className="ins-pair">
                  <StationsChart series={nat.officialSeries} asOf={nat.chargersOfficialAsOf} />
                  <RatioChart pts={ratio} />
                </div>
                <ChartTables evSeries={nat.evSeries} stations={nat.officialSeries} ratio={ratio} />
              </>
            )}
          </section>

          <Ranking rows={filtered} by={by} scopeLabel={scopeLabel} selectedId={district?.id ?? null} total={filtered.length} scoped={!!stateName} />

          <section className="panel ins-table" aria-labelledby="ins-table-h">
            <header className="panel-head">
              <h2 id="ins-table-h">{stateName ? `Every district in ${stateName}` : 'States and union territories'}</h2>
              <span className="ins-sub">{band ? `${gapBandLabel(band)} only. ` : ''}Sort any column; select a row to focus it.</span>
            </header>
            {stateName ? (
              filtered.length ? (
                <Table key={`d-${by}`} className="ins-tbl" columns={districtCols} rows={filtered} rowKey={(d) => d.id} caption={`Districts in ${stateName}`}
                  defaultSort={{ key: 'm', dir: 'desc' }} selectedKey={district?.id ?? null}
                  onRowSelect={(d) => setParams({ d: d.id === district?.id ? null : d.id, s: d.id === district?.id ? stateName : null })} />
              ) : <EmptyState title="No districts">None in this band.</EmptyState>
            ) : (
              <Table key={`s-${by}`} className="ins-tbl" columns={stateCols} rows={statesShown} rowKey={(s) => s.name} caption="States and union territories"
                defaultSort={{ key: 'm', dir: 'desc' }} selectedKey={null} onRowSelect={(s) => setParams({ s: s.name, d: null })} />
            )}
          </section>
        </div>

      </div>
      <Decisions />
    </div>
  );
}
