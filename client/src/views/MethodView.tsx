import { Check, X } from 'lucide-react';
import { useData, useValidation } from '../lib/data';
import { formatCompactIN, formatErrorPct, formatIN, formatPct } from '../lib/format';
import { backtestReading, backtestRows, sourceCells, vahanHeadline, vahanNationalHeadline } from '../lib/validation';
import type { BacktestRow, Validation } from '../types';
import { ModelledTag } from '../ui';
import './MethodView.css';

const STEPS = [
  ['Collect', 'Charger locations from open operator and government sources, VAHAN registrations by state and RTO, Census 2011 population, night lights, substations, toll plazas and district boundaries.'],
  ['Integrate', 'Remove duplicate stations, assign every charger to a district, and attach population, area and grid points to each district.'],
  ['Find gaps', 'Score each district from 0 to 100 on EVs per charger, distance to the nearest charger and share of area inside the urban spacing norm. Divide charger counts by the state coverage factor, because our inventory is partial.'],
  ['Forecast', 'Allocate state EV registrations to districts, project 2027, 2030 and 2035 under low, base and high scenarios, then convert to chargers and energy demand.'],
  ['Corridors and sites', 'Trace each highway from MoRTH geometry, find stretches longer than the spacing norm, and choose the sites that cover the most unserved EVs (an exact covering model on the population grid).'],
] as const;

const SPOT_SOURCES = ['Tata Power', 'Statiq', 'BEE', 'OCM', 'Operators', 'EV Charge India', 'OSM'];
const METHOD_LABEL = {
  exact: 'District name', alias: 'District alias', manual: 'Placed by hand', 'office-full': 'Office town', 'office-spelling': 'Office town, spelling variant',
  contains: 'District name inside RTO name', 'office-part': 'Office town, part of name', 'office-small': 'Office town, small place',
  fuzzy: 'Fuzzy district name (0.8+)', none: 'Not placed',
} as const;

function BacktestTable({ caption, rows }: { caption: string; rows: BacktestRow[] }) {
  return (
    <div className="table-wrap"><table className="table">
      <caption>{caption}</caption>
      <thead><tr><th>Measure</th><th className="num">Predicted</th><th className="num">VAHAN</th><th className="num">Error</th></tr></thead>
      <tbody>{backtestRows(rows).map((r) => (
        <tr key={r.key}><td>{r.label}</td><td className="num">{r.predicted}</td><td className="num">{r.actual}</td>
          <td className="num"><strong>{r.error}</strong> <span className="dir">{r.over ? 'over' : 'under'}</span></td></tr>
      ))}</tbody>
    </table></div>
  );
}

function ValidationRecord() {
  const v = useValidation();
  if (v.status === 'loading') return <p role="status">Loading validation record</p>;
  if (v.status === 'error') return <p role="alert">Validation record did not load: {v.error.message}</p>;
  const { backtest: bt, vahan, spotCheck: sc, crosswalk: cw } = v.data;
  return (
    <>
      <h3>Forecast backtest <ModelledTag /></h3>
      <p>{bt.method} Base scenario, K = {formatCompactIN(bt.K)} EVs.</p>
      <BacktestTable caption="India, fitted on 2014-2023" rows={bt.national} />
      <BacktestTable caption="Maharashtra, same split" rows={bt.maharashtra} />
      <p>{backtestReading(bt.national, bt.maharashtra)}</p>

      <h3>District EVs against RTO registrations</h3>
      {vahan.status === 'ok' && vahan.national && (
        <>
          <p>{vahanNationalHeadline(vahan.national)}</p>
          <div className="table-wrap"><table className="table">
            <caption>States, modelled EVs against RTO counts (largest 12 by registrations)</caption>
            <thead><tr><th>State</th><th className="num">Modelled <ModelledTag /></th><th className="num">RTO count</th><th className="num">Error</th><th className="num">RTO EVs placed in a district</th></tr></thead>
            <tbody>{vahan.national.byState.slice(0, 12).map((r) => (
              <tr key={r.state}><td>{r.state}</td><td className="num">{formatIN(r.modelled)}</td><td className="num">{formatIN(r.actual)}</td>
                <td className="num">{formatErrorPct(r.errorPct)}</td><td className="num">{formatPct(r.evShareMatched)}</td></tr>
            ))}</tbody>
          </table></div>
        </>
      )}
      <p>{vahanHeadline(vahan)}</p>
      {vahan.status === 'ok' ? (
        <div className="table-wrap"><table className="table">
          <caption>Maharashtra districts, modelled against RTO counts</caption>
          <thead><tr><th>District</th><th className="num">Modelled</th><th className="num">RTO count</th><th className="num">Error</th></tr></thead>
          <tbody>{vahan.districts.map((d) => (
            <tr key={d.id}><td>{d.name}</td><td className="num">{formatIN(d.modelled)}</td><td className="num">{formatIN(d.actual)}</td>
              <td className="num">{formatErrorPct(d.errorPct)}</td></tr>
          ))}</tbody>
        </table></div>
      ) : <p className="pending">{vahan.note} Expected file: {vahan.expected}</p>}
      {vahan.status === 'ok' && <p>{vahan.note}</p>}

      <h3>Station spot-check</h3>
      <p>
        {sc.state}: {formatIN(sc.stateStations)} stations found against {formatIN(sc.official)} official ({sc.officialSource}), a coverage of {formatPct(sc.stateCoverage)}. {sc.note}
      </p>
      <div className="table-wrap"><table className="table">
        <caption>Merged stations by source</caption>
        <thead><tr><th>District</th><th className="num">Stations</th>{SPOT_SOURCES.map((s) => <th key={s} className="num">{s}</th>)}
          <th className="num">Estimated <ModelledTag /></th><th>Confirmed by eye</th></tr></thead>
        <tbody>{sc.districts.map((d) => (
          <tr key={d.id}><td>{d.name}</td><td className="num">{formatIN(d.stations)}</td>
            {sourceCells(d.bySource, SPOT_SOURCES).map((c, i) => <td key={SPOT_SOURCES[i]} className="num">{c}</td>)}
            <td className="num">{formatIN(d.adjusted)}</td><td>{d.confirmedByEye === 'pending' ? 'Pending' : d.confirmedByEye}</td></tr>
        ))}</tbody>
      </table></div>

      {v.data.spotCheckStates && <SpotCheckStates data={v.data.spotCheckStates} />}

      <h3>RTO to district crosswalk</h3>
      <p>
        {formatIN(cw.matched)} of {formatIN(cw.rtos)} RTOs ({formatPct(cw.rtoShareMatched)}) are placed in a 2021 district, by district name or by the office town in the GeoNames gazetteer, carrying {formatPct(cw.evShareMatched, 1)} of RTO EVs.
        In Maharashtra, {cw.maharashtra.matched} of {cw.maharashtra.rtos} RTOs are placed, carrying {formatPct(cw.maharashtra.evShareMatched, 1)} of its RTO EVs.
      </p>
      <div className="table-wrap"><table className="table">
        <caption>Matches by method, all India</caption>
        <thead><tr><th>Method</th><th className="num">RTOs</th><th className="num">Share of RTO EVs</th></tr></thead>
        <tbody>{cw.byMethod.map((m) => (
          <tr key={m.method}><td>{METHOD_LABEL[m.method]}</td><td className="num">{formatIN(m.rtos)}</td><td className="num">{formatPct(m.evShare, 1)}</td></tr>
        ))}</tbody>
      </table></div>
      <p>Known failure modes:</p>
      <ul className="limits">{cw.failureModes.map((f) => <li key={f}>{f}</li>)}</ul>
    </>
  );
}

/** Every state with stations: its highest- and lowest-gap district, counted against the operators' own maps. */
function SpotCheckStates({ data }: { data: NonNullable<Validation['spotCheckStates']> }) {
  const n = data.states.reduce((a, s) => a + s.districts.length, 0);
  return (
    <>
      <h3>Spot-check, every state</h3>
      <p>
        {formatIN(n)} districts in {formatIN(data.states.length)} states: the highest- and lowest-gap district of each, with stations found against the
        rows inside the district on the Tata Power and Statiq maps. {data.note}
      </p>
      <div className="table-wrap method-scroll"><table className="table">
        <caption>States, coverage and the two districts checked</caption>
        <thead><tr><th>State</th><th className="num">Official</th><th className="num">Found</th><th className="num">Coverage</th>
          <th>High-gap district</th><th className="num">Stations</th><th className="num">Operator map rows</th>
          <th>Low-gap district</th><th className="num">Stations</th><th className="num">Operator map rows</th></tr></thead>
        <tbody>{data.states.map((s) => {
          const [hi, lo] = [s.districts.find((d) => d.role === 'high-gap'), s.districts.find((d) => d.role === 'low-gap')];
          const cells = (d?: (typeof s.districts)[number]) => d
            ? <><td>{d.name}</td><td className="num">{formatIN(d.stations)}</td><td className="num">{formatIN(d.operatorMap.tataPower + d.operatorMap.statiq)}</td></>
            : <><td>–</td><td className="num">–</td><td className="num">–</td></>;
          return (
            <tr key={s.state}><td>{s.state}</td><td className="num">{formatIN(s.official)}</td><td className="num">{formatIN(s.stateStations)}</td>
              <td className="num">{formatPct(s.stateCoverage)}</td>{cells(hi)}{cells(lo)}</tr>
          );
        })}</tbody>
      </table></div>
      <p>Operator rows in the scraped files: Tata Power {formatIN(data.operatorRowsTotal.tataPower)}, Statiq {formatIN(data.operatorRowsTotal.statiq)}. Coverage above 100% means we found more stations than the official count, which is older.</p>
    </>
  );
}

const KIND_LABEL ={ measured: 'Measured', norm: 'Norm', modelled: 'Modelled', assumed: 'Assumed' } as const;

export default function MethodView() {
  const { meta, national, districts, states } = useData();
  const covered = states.filter((s) => s.coverageFactor >= 0.5).length;
  return (
    <article className="method">
      <header>
        <h1>Method</h1>
        <p>How the numbers are made, what each one rests on, and where it can mislead. Generated {meta.generatedAt.slice(0, 10)}.</p>
      </header>

      <section aria-labelledby="m-pipe">
        <h2 id="m-pipe">How it works</h2>
        <ol className="steps">
          {STEPS.map(([t, d]) => <li key={t}><strong>{t}.</strong> {d}</li>)}
        </ol>
      </section>

      <section aria-labelledby="m-src">
        <h2 id="m-src">Data sources</h2>
        <div className="table-wrap"><table className="table">
          <caption className="sr-only">Data sources with layer, rows and licence</caption>
          <thead><tr><th>Source</th><th>Layer</th><th className="num">Rows</th><th>Licence</th></tr></thead>
          <tbody>{meta.sources.map((s) => (
            <tr key={s.name}>
              <td>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.name}</a> : s.name}</td>
              <td>{s.layer}</td><td className="num">{formatIN(s.rows)}</td><td>{s.licence}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </section>

      <section aria-labelledby="m-ass">
        <h2 id="m-ass">Assumptions</h2>
        <p>Every figure that is not a direct measurement is listed here with its kind.</p>
        <div className="table-wrap"><table className="table">
          <caption className="sr-only">Assumptions with value, source and kind</caption>
          <thead><tr><th>Assumption</th><th>Value</th><th>Source</th><th>Kind</th></tr></thead>
          <tbody>{meta.assumptions.map((a) => (
            <tr key={a.id}>
              <td>{a.label}</td><td>{a.value}</td><td>{a.source}</td>
              <td><span className={`kind kind-${a.kind}`}>{KIND_LABEL[a.kind]}</span></td>
            </tr>
          ))}</tbody>
        </table></div>
        <p>Norms: urban spacing {meta.norms.urbanSpacingKm} km, highway spacing {meta.norms.highwaySpacingKm} km. {meta.norms.source}</p>
      </section>

      <section aria-labelledby="m-val">
        <h2 id="m-val">Validation</h2>
        <p>Every check of the model in one place. The RTO check shares its RTO placement with the model, so it tests the district split, not the placement. The pipeline checks come first, then the backtest, the RTO check, the station spot-check and the crosswalk note.</p>
        <h3>Pipeline checks</h3>
        <ul className="checks">
          {meta.validation.map((v) => (
            <li key={v.check}>
              {v.pass ? <Check aria-hidden="true" size={16} className="ok" /> : <X aria-hidden="true" size={16} className="bad" />}
              <span><strong>{v.pass ? 'Pass' : 'Fail'}.</strong> {v.check}. {v.result}</span>
            </li>
          ))}
        </ul>
        <ValidationRecord />
      </section>

      <section aria-labelledby="m-lim">
        <h2 id="m-lim">Known limits</h2>
        <ul className="limits">
          <li>
            <strong>Coverage is partial.</strong> We found {formatIN(national.chargersFound)} stations against {formatIN(national.chargersOfficial)} officially reported
            as of {national.chargersOfficialAsOf}, a coverage of {formatPct(national.coverageShare)}. A district with no chargers here may have some we cannot see. Treat a gap as a place to check, not proof of absence.
          </li>
          <li>
            <strong>District EV counts are modelled.</strong> <ModelledTag /> State VAHAN totals are measured. We allocate them to {formatIN(districts.length)} districts using registrations at the RTOs placed in each district, or household and night-light indicators where a district has no RTO office, so district figures carry error even where state totals are exact.
          </li>
          <li>Coverage factors differ by state; {covered} of {states.length} states have a factor of 0.5 or more, so adjusted counts are least reliable elsewhere.</li>
          <li>Corridor paths use MoRTH highway geometry from June 2022. Holes in that layer are bridged with straight lines.</li>
          <li>District EVs use registrations at the RTOs whose office lies in the district. RTO areas are not district boundaries, and a vehicle may charge away from where it is registered.</li>
          <li>Census 2011 population is old. Split districts are apportioned by area.</li>
          <li>Site recommendations are candidates for survey, not approved locations. Land, ownership and grid capacity are not checked.</li>
        </ul>
      </section>
    </article>
  );
}
