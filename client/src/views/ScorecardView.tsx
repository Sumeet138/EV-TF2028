import { useMemo } from 'react';
import { MapPinned, SlidersHorizontal, X } from 'lucide-react';
import { useData } from '../lib/data';
import { hrefFor, setParams, useRoute } from '../lib/route';
import { formatCompactIN, formatIN, formatPct, gapBandLabel, isUnscored } from '../lib/format';
import { MOTION } from '../lib/motion';
import {
  bandCounts, districtSpot, dotDomain, evsPerStation, ordinal, rankByGap, stateSpot, tallyByState,
  type DistrictSpot, type StateSpot,
} from '../lib/spotlight';
import { Button, EmptyState, Milestone, ModelledTag, Table, type Column } from '../ui';
import { BandBar, ChartTables, CountUp, Meter, RangeBar, RatioChart, RegistrationsChart, SparkBars, StationsChart } from './ScorecardCharts';
import type { District, GapBand, National, State } from '../types';
import './ScorecardView.css';
import { PLAN_YEAR } from '../lib/horizon';

const cmpN = (f: (s: State) => number | null) => (a: State, b: State) => (f(a) ?? -1) - (f(b) ?? -1);

function csvCell(v: string | number | null) {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Count-ups start once the hero has risen in, then step along the strip. */
const kpiDelay = (i: number) => MOTION.panel + i * MOTION.stagger;

function BandPill({ band, unscored }: { band: GapBand; unscored?: boolean }) {
  return <span className="sc-pill" data-b={unscored ? 0 : band}><i aria-hidden="true" />{unscored ? 'Not scored' : gapBandLabel(band)}</span>;
}

/* ---------- Hero ---------- */

function Hero({ nat, districts }: { nat: National; districts: District[] }) {
  const per = nat.chargersOfficial ? nat.evsCumulative / nat.chargersOfficial : null;
  const bands = useMemo(() => bandCounts(districts), [districts]);
  const crit = bands.filter((b) => b.band >= 4).reduce((s, b) => s + b.n, 0);
  const r = nat.chargersToAddRange;
  return (
    <header className="sc-hero sc-enter" data-step="0">
      <h1>India has {formatCompactIN(nat.evsCumulative)} EVs and one official public charging station for every {formatIN(per)} of them.</h1>
      <dl className="sc-kpis">
        <div className="sc-kpi">
          <dt>Registered EVs</dt>
          <dd className="sc-kpi-num"><CountUp value={nat.evsCumulative} fmt={formatCompactIN} delay={kpiDelay(0)} /></dd>
          <dd className="sc-kpi-viz"><SparkBars values={nat.evSeries.map((p) => p.evs)} partialLast /></dd>
          <dd className="sc-kpi-src">Yearly registrations since {nat.evSeries[0]?.year}</dd>
        </div>
        <div className="sc-kpi">
          <dt>Official public stations</dt>
          <dd className="sc-kpi-num"><CountUp value={nat.chargersOfficial} fmt={formatIN} delay={kpiDelay(1)} /></dd>
          <dd className="sc-kpi-viz"><Meter share={nat.coverageShare} tone="chargers" /></dd>
          <dd className="sc-kpi-src">{formatPct(nat.coverageShare)} mapped by us</dd>
        </div>
        <div className="sc-kpi">
          <dt>Districts Severe or Critical <ModelledTag /></dt>
          <dd className="sc-kpi-num"><CountUp value={crit} fmt={formatIN} delay={kpiDelay(2)} /><span className="sc-kpi-unit"> of {formatIN(districts.length)}</span></dd>
          <dd className="sc-kpi-viz"><BandBar counts={bands} /></dd>
          <dd className="sc-kpi-src">Districts by gap band</dd>
        </div>
        <div className="sc-kpi">
          <dt>Chargers to add by {PLAN_YEAR} <ModelledTag /></dt>
          <dd className="sc-kpi-num"><CountUp value={r?.base[PLAN_YEAR] ?? nat.chargersToAdd[PLAN_YEAR]} fmt={formatCompactIN} delay={kpiDelay(3)} /></dd>
          {r && <dd className="sc-kpi-viz"><RangeBar low={r.low[PLAN_YEAR]} base={r.base[PLAN_YEAR]} high={r.high[PLAN_YEAR]} /></dd>}
          <dd className="sc-kpi-src">{r ? <>Range {formatCompactIN(r.low[PLAN_YEAR])} to {formatCompactIN(r.high[PLAN_YEAR])}</> : 'Base case'}</dd>
        </div>
      </dl>
    </header>
  );
}

/* ---------- Spotlight ---------- */

/** Three labelled bars on one scale: the place against its medians. Values are always printed. */
function Compare({ rows }: { rows: { label: string; value: number | null; me?: boolean }[] }) {
  const max = Math.max(...rows.map((r) => r.value ?? 0), 1);
  return (
    <ul className="sc-compare">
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

function DistrictSpotlight({ spot, stateRow }: { spot: DistrictSpot<District>; stateRow: State | null }) {
  const d = spot.district;
  const f = d.forecast[PLAN_YEAR];
  const unscored = isUnscored(d);
  const t = f.byType;
  return (
    <section className="sc-spot panel sc-enter" data-step="1" aria-labelledby="sc-spot-h">
      <Milestone key={d.id} cap={d.code} unit="EVs per charger, modelled" sub={`${d.name}, ${d.state}`}
        reading={<CountUp value={d.evsPerCharger} fmt={formatIN} k={d.id} delay={MOTION.panel} />} />
      <div className="sc-spot-body">
        <header className="sc-spot-head">
          <h2 id="sc-spot-h">{d.name}<span>, {d.state}</span></h2>
          <BandPill band={d.gapBand} unscored={unscored} />
          <ModelledTag />
        </header>
        <div className="sc-facts">
          <div className="sc-fact">
            <p className="sc-fact-num">{spot.rankIndia ? ordinal(spot.rankIndia) : 'Not ranked'}</p>
            <p>{spot.rankIndia ? <>widest gap of {formatIN(spot.scoredIndia)} scored districts, score {Math.round(d.gapScore)} of 100</> : 'No census data to score this district'}</p>
            {spot.rankState && <p className="sc-fact-sub">{ordinal(spot.rankState)} of {formatIN(spot.scoredState)} in {d.state}</p>}
          </div>
          <div className="sc-fact">
            <p className="sc-fact-h">EVs per charger, modelled</p>
            <Compare rows={[
              { label: d.name, value: d.evsPerCharger, me: true },
              { label: `${d.state} median`, value: spot.medianState },
              { label: 'India median', value: spot.medianIndia },
            ]} />
            {stateRow?.coverageLow && <p className="sc-fact-sub">We found only {formatPct(stateRow.coverageFactor)} of {d.state}'s official stations.</p>}
          </div>
          <div className="sc-fact">
            <p className="sc-fact-num">+<CountUp value={f.chargersToAdd} fmt={formatIN} k={d.id} delay={MOTION.panel + MOTION.stagger} /></p>
            <p>chargers to add by {PLAN_YEAR}, for {formatCompactIN(f.evs)} EVs</p>
            <p className="sc-fact-sub">{formatIN(t.ac)} AC, {formatIN(t.dc30)} DC 30 kW, {formatIN(t.dc60)} DC 60 kW, {formatIN(t.dc120)} DC 120 kW</p>
          </div>
        </div>
        {d.gapDrivers.length > 0 && (
          <ul className="sc-drivers" aria-label="Why the gap">{d.gapDrivers.map((g) => <li key={g}>{g}</li>)}</ul>
        )}
        <div className="sc-spot-actions">
          <a className="btn btn-primary" href={hrefFor('map', { d: d.id })}><MapPinned aria-hidden="true" />Open on the map</a>
          <a className="btn btn-secondary" href={hrefFor('planner', { d: d.id })}><SlidersHorizontal aria-hidden="true" />Plan chargers here</a>
          <Button variant="ghost" onClick={() => setParams({ d: null })}><X aria-hidden="true" />Clear</Button>
        </div>
      </div>
    </section>
  );
}

function StateSpotlight({ spot }: { spot: StateSpot<State> }) {
  const s = spot.state;
  return (
    <section className="sc-spot sc-spot-state panel sc-enter" data-step="1" aria-labelledby="sc-spot-h">
      <div className="sc-spot-body">
        <header className="sc-spot-head">
          <h2 id="sc-spot-h">{s.name}</h2>
          <BandPill band={s.gapBand} />
          {s.coverageLow && <span className="sc-lowcov">Low coverage</span>}
        </header>
        <div className="sc-facts">
          <div className="sc-fact">
            <p className="sc-fact-num">{spot.rank ? ordinal(spot.rank) : 'Not ranked'}</p>
            <p>{spot.rank ? <>most stretched of {spot.ranked} states and union territories, by EVs per charger found</> : 'No chargers found to rank'}</p>
            <p className="sc-fact-sub">{formatIN(s.districts)} districts. We found {formatPct(s.coverageFactor)} of its official stations.</p>
          </div>
          <div className="sc-fact">
            <p className="sc-fact-h">EVs per charger found</p>
            <Compare rows={[{ label: s.name, value: s.evsPerCharger, me: true }, { label: 'Median state', value: spot.medianStates }]} />
          </div>
          <div className="sc-fact">
            <p className="sc-fact-num">+<CountUp value={s.chargersToAdd2030} fmt={formatIN} k={s.name} delay={MOTION.panel} /></p>
            <p>chargers to add by {PLAN_YEAR} <ModelledTag /></p>
            <p className="sc-fact-sub">{formatCompactIN(s.evs)} EVs registered, {formatIN(s.chargers)} chargers found</p>
          </div>
        </div>
        <div className="sc-spot-actions">
          <a className="btn btn-primary" href={hrefFor('map', { s: s.name })}><MapPinned aria-hidden="true" />Open on the map</a>
          <a className="btn btn-secondary" href={hrefFor('planner', { s: s.name })}><SlidersHorizontal aria-hidden="true" />Plan chargers here</a>
          <Button variant="ghost" onClick={() => setParams({ s: null })}><X aria-hidden="true" />Clear</Button>
        </div>
      </div>
    </section>
  );
}

/* ---------- Worst districts: ranked dot plot ---------- */

function WorstList({ districts, scopeState, selectedId }: { districts: District[]; scopeState: string | null; selectedId: string | null }) {
  const ranked = useMemo(() => rankByGap(districts.filter((d) => !scopeState || d.state === scopeState)), [districts, scopeState]);
  const top = ranked.slice(0, 15);
  const selIdx = ranked.findIndex((d) => d.id === selectedId);
  const extra = selIdx >= 15 ? ranked[selIdx] : null;
  const shown = extra ? [...top, extra] : top;
  const [lo, hi] = dotDomain(shown.map((d) => d.gapScore));
  const pos = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  const mid = Math.round((lo + hi) / 2);
  const tally = scopeState ? [] : tallyByState(top);
  const focusState = scopeState ?? districts.find((d) => d.id === selectedId)?.state ?? null;

  const row = (d: District, rank: number) => (
    <li key={d.id}>
      <a className="sc-wrow" href={hrefFor('map', { d: d.id })} aria-current={d.id === selectedId ? 'true' : undefined}
        data-instate={!scopeState && d.state === focusState ? '' : undefined}
        aria-label={`${ordinal(rank)}: ${d.name}, ${d.state}. Gap score ${Math.round(d.gapScore)}, ${gapBandLabel(d.gapBand)}, ${formatIN(d.evsPerCharger)} modelled EVs per charger. Open on the map.`}>
        <span className="rank">{rank}</span>
        <span className="name"><b>{d.name}</b><small>{d.state}</small></span>
        <span className="track" aria-hidden="true"><i className="stem" style={{ width: pos(d.gapScore) }} /><i className="dot" data-b={d.gapBand} style={{ left: pos(d.gapScore) }} /></span>
        <span className="score">{Math.round(d.gapScore)}</span>
      </a>
    </li>
  );

  return (
    <section className="panel sc-worst sc-enter" data-step="3" aria-labelledby="sc-worst-h">
      <header className="panel-head">
        <h2 id="sc-worst-h">Widest gaps, {scopeState ?? 'India'}</h2>
        <ModelledTag />
      </header>
      {tally.length > 1 && (
        <div className="sc-tally" role="group" aria-label="Filter by state">
          {tally.map((t) => (
            <button key={t.state} type="button" className="sc-chip" aria-pressed={t.state === focusState}
              onClick={() => setParams({ s: t.state })}>{t.state} <b>{t.n}</b></button>
          ))}
        </div>
      )}
      {top.length ? (
        <>
          <div className="sc-waxis" aria-hidden="true">
            <span className="track">
              <span style={{ left: '0%' }}>{lo}</span><span style={{ left: pos(mid) }}>{mid}</span><span style={{ left: '100%' }}>{hi}</span>
            </span>
            <span className="score">Score</span>
          </div>
          <ol className="sc-wlist" aria-label={`Districts ranked by gap score, axis ${lo} to ${hi}`}>
            {top.map((d, i) => row(d, i + 1))}
          </ol>
          {extra && (
            <ol className="sc-wlist sc-wextra" start={selIdx + 1} aria-label="Selected district">{row(extra, selIdx + 1)}</ol>
          )}
        </>
      ) : <EmptyState title="No districts">No scored districts for this selection.</EmptyState>}
    </section>
  );
}

/* ---------- View ---------- */

export default function ScorecardView() {
  const { states, districts, national: nat } = useData();
  const route = useRoute();
  const sel = route.s && states.some((s) => s.name === route.s) ? route.s : null;
  const dSpot = useMemo(() => districtSpot(districts, route.d), [districts, route.d]);
  const sSpot = useMemo(() => stateSpot(states, sel), [states, sel]);
  const highlightState = sel ?? dSpot?.district.state ?? null;
  const ratio = useMemo(() => evsPerStation(nat.evSeries, nat.officialSeries), [nat]);
  const maxEpc = useMemo(() => Math.max(1, ...states.map((s) => s.evsPerCharger ?? 0)), [states]);

  const columns: Column<State>[] = [
    {
      key: 'name', header: 'State', compare: (a, b) => b.name.localeCompare(a.name),
      render: (s) => <span className="sc-sname">{s.name}{s.coverageLow && <span className="sc-lowcov" title={`We found ${formatPct(s.coverageFactor)} of the official station count, under 40%: charger figures here are least reliable`}>Low coverage</span>}</span>,
    },
    {
      key: 'epc', header: 'EVs per charger', compare: cmpN((s) => s.evsPerCharger),
      render: (s) => (
        <span className="sc-epc">
          <span className="bar" aria-hidden="true"><i style={{ width: `${((s.evsPerCharger ?? 0) / maxEpc) * 100}%` }} /></span>
          <b>{formatIN(s.evsPerCharger)}</b>
        </span>
      ),
    },
    { key: 'band', header: 'Gap band', render: (s) => <BandPill band={s.gapBand} />, compare: (a, b) => a.gapScore - b.gapScore },
    { key: 'add', header: `Add by ${PLAN_YEAR}`, align: 'right', render: (s) => <b className="sc-strong">{formatIN(s.chargersToAdd2030)}</b>, compare: cmpN((s) => s.chargersToAdd2030) },
    { key: 'evs', header: 'EVs', align: 'right', render: (s) => formatIN(s.evs), compare: cmpN((s) => s.evs) },
    { key: 'ch', header: 'Chargers found', align: 'right', render: (s) => formatIN(s.chargers), compare: cmpN((s) => s.chargers) },
  ];

  const exportCsv = () => {
    const head = ['State', 'EVs', 'Chargers found', 'Chargers adjusted', 'EVs per charger', 'Gap band', `Chargers to add ${PLAN_YEAR}`];
    const lines = [head, ...states.map((s) => [s.name, s.evs, s.chargers, Math.round(s.chargersAdjusted), s.evsPerCharger == null ? null : Math.round(s.evsPerCharger), gapBandLabel(s.gapBand), s.chargersToAdd2030])]
      .map((r) => r.map(csvCell).join(','));
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'ev-infra-states.csv' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); // some browsers read the blob after click() returns
  };

  if (!states.length) return <div className="sc"><EmptyState title="No state data">The states file loaded but is empty.</EmptyState></div>;

  return (
    <div className="sc">
      <Hero nat={nat} districts={districts} />

      {dSpot ? <DistrictSpotlight spot={dSpot} stateRow={states.find((s) => s.name === dSpot.district.state) ?? null} />
        : sSpot ? <StateSpotlight spot={sSpot} /> : null}

      <section className="panel sc-trends sc-enter" data-step="2" aria-labelledby="sc-trends-h">
        <header className="panel-head"><h2 id="sc-trends-h">Registrations against official stations</h2></header>
        <RegistrationsChart series={nat.evSeries} />
        <div className="sc-pair">
          <StationsChart series={nat.officialSeries} asOf={nat.chargersOfficialAsOf} />
          <RatioChart pts={ratio} />
        </div>
        <ChartTables evSeries={nat.evSeries} stations={nat.officialSeries} ratio={ratio} />
      </section>

      <WorstList districts={districts} scopeState={sel} selectedId={dSpot?.district.id ?? null} />

      <section className="panel sc-states sc-enter" data-step="4" aria-labelledby="sc-states-h">
        <header className="panel-head">
          <h2 id="sc-states-h">States and union territories</h2>
          <div className="panel-actions"><Button variant="primary" onClick={exportCsv}>Export CSV</Button></div>
        </header>
        <Table className="sc-table" columns={columns} rows={states} rowKey={(s) => s.name} caption="States ranked by EVs per charger found"
          defaultSort={{ key: 'epc', dir: 'desc' }} selectedKey={highlightState}
          onRowSelect={(s) => setParams({ s: s.name === sel ? null : s.name, d: null })} />
      </section>
    </div>
  );
}
