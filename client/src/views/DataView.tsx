import { useEffect, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { chargerRecords, toCsv } from '../lib/chargerRecords';
import { useChargers, useData, type DataShape } from '../lib/data';
import { formatDay, formatIN, formatPct, formatSnapshot } from '../lib/format';
import { PLAN_YEAR } from '../lib/horizon';
import { hrefFor } from '../lib/route';
import { Button, MixBar } from '../ui';
import { findSource } from '../lib/sources';
import { Doc, DocSection, type TocPart } from './Doc';
import './DataView.css';

/** The read-only API, with example addresses built from the data in hand: the state and district with the most EVs. */
function apiRoutes({ states, districts }: DataShape): { path: string; what: string }[] {
  const top = <T extends { evs: number }>(rows: T[]) => rows.reduce<T | undefined>((a, r) => (a && a.evs >= r.evs ? a : r), undefined);
  const [state, district] = [top(states), top(districts)];
  return [
    { path: '/api/health', what: 'Status, district count and data date' },
    { path: '/api/chargers', what: 'Every merged station, same fields as the download. Filter with ?state= or ?districtId=' },
    { path: '/api/national', what: `National EVs, chargers, official totals and ${PLAN_YEAR} need` },
    { path: '/api/states', what: 'All states' },
    ...(state ? [{ path: `/api/states/${encodeURIComponent(state.name)}`, what: 'One state with its district ids' }] : []),
    { path: '/api/districts', what: 'All districts. Filter with ?state= or ?band=' },
    ...(district ? [{ path: `/api/districts/${district.id}`, what: 'One district with its recommended sites' }] : []),
    { path: '/api/corridors', what: 'National highway corridors with gaps and stations to add' },
    { path: '/api/sites', what: 'Recommended sites; filter with ?districtId=' },
    { path: '/api/meta', what: 'Sources, assumptions, norms and validation checks' },
    { path: '/api/datasets/meta', what: 'Any whole dataset by name, as the app itself loads it' },
  ];
}

/** Copies the full URL of an API route; says "Copied" for a moment so the click visibly worked. */
function CopyUrl({ path }: { path: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 1500);
    return () => clearTimeout(t);
  }, [done]);
  const copy = () => navigator.clipboard?.writeText(new URL(path, window.location.origin).href).then(() => setDone(true), () => {});
  return (
    <button type="button" className="copy-url" onClick={copy} data-done={done || undefined} aria-label={done ? `Copied ${path}` : `Copy the URL of ${path}`}>
      {done ? <Check aria-hidden="true" size={14} /> : <Copy aria-hidden="true" size={14} />}
      <span aria-live="polite">{done ? 'Copied' : ''}</span>
    </button>
  );
}

function DownloadButton() {
  const [armed, setArmed] = useState(false);
  // The 1.65 MB charger file is fetched by the child's hook, so it mounts only once the user asks.
  return armed
    ? <ChargerDownload />
    : <Button variant="primary" onClick={() => setArmed(true)}><Download aria-hidden="true" size={16} /> Prepare CSV download</Button>;
}

function ChargerDownload() {
  const { districts } = useData();
  const chargers = useChargers();
  if (chargers.status === 'loading') return <p role="status" className="dl-loading">Loading charger file<span className="skeleton" aria-hidden="true" /></p>;
  if (chargers.status === 'error') return <p role="alert">Charger file did not load: {chargers.error.message}</p>;
  const save = () => {
    const blob = new Blob([toCsv(chargerRecords(chargers.data, districts))], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: 'ev-chargers-india.csv' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); // some browsers resolve the blob URL after click() returns
  };
  return (
    <Button variant="primary" onClick={save}>
      <Download aria-hidden="true" size={16} /> Download {formatIN(chargers.data.rows.length)} stations (CSV)
    </Button>
  );
}

/** How far the checks reach across India: the counts behind every "validated" claim, as one ruled band. */
function Coverage() {
  const { national, states, districts, meta } = useData();
  const c = national.nationalCoverage;
  if (!c) return null;
  const mixSrc = findSource(meta, 'vehicle category');
  const count = (k: string) => districts.filter((d) => d.fleetMixSource === k).length;
  const rtoStates = states.filter((s) => s.fleetMixLevel === 'rto').map((s) => s.name);
  const low = c.lowCoverageStateNames.map((n) => states.find((s) => s.name === n)).filter((s) => s != null);
  return (
    <DocSection id="reach" title="How far the checks reach">
      <dl className="data-cov">
        <div><dd>{formatIN(c.statesWithRtoData)}</dd><dt>States and UTs with RTO counts</dt></div>
        <div><dd>{formatIN(c.statesValidated)}</dd><dt>States validated</dt>
          <p>{formatPct(c.validatedMinEvShare)} or more of their RTO EVs placed in a district</p></div>
        <div><dd>{formatIN(c.spotCheckedDistricts)}</dd><dt>Districts spot-checked</dt>
          <p>The highest- and lowest-gap district in {formatIN(c.spotCheckedStates)} states. <a href={hrefFor('method')}>See the method</a></p></div>
        <div><dd>{formatIN(c.citiesCovered)}</dd><dt>Urban centres</dt>
          <p>GHSL centres of {formatIN(c.cityMinPopulation / 1e5)} lakh people or more; some are dense rural belts</p></div>
      </dl>
      {national.fleetMix && (<>
        <h3>EV fleet mix</h3>
        <p>
          The share of two-, three- and four-wheelers sets the energy each EV needs, so it drives the forecast. It is measured from
          the {mixSrc ? <a href={mixSrc.url} target="_blank" rel="noreferrer">{mixSrc.name}</a> : 'Parivahan vehicle-category export'}:
          {' '}by RTO in {rtoStates.join(', ')}, by state total elsewhere. {formatIN(count('rto'))} districts use their own RTOs,
          {' '}{formatIN(count('state'))} their state's mix and {formatIN(count('national-fallback'))} the national mix (states under 200 EVs).
          Buses and other classes, {formatPct(national.fleetMixExcludedShare, 1)} of EVs, are left out.
        </p>
        <MixBar mix={national.fleetMix} source="national-fallback" note={`${formatIN(national.fleetMixEvs)} electric 2W, 3W and 4W registered 2014-2026, all India`} />
      </>)}
      {low.length > 0 && (<>
        <h3>Low coverage states</h3>
        <p>We found under {formatPct(c.lowCoverageThreshold)} of the official station count in {formatIN(c.lowCoverageStates)} states, so their charger figures are the least reliable.</p>
        <ul className="data-low">
          {low.map((s) => (
            <li key={s.name}><a href={hrefFor('map', { s: s.name })}>{s.name}</a><span className="data-bar" aria-hidden="true"><i style={{ width: `${Math.min(1, s.coverageFactor) * 100}%` }} /></span><b>{formatPct(s.coverageFactor)}</b></li>
          ))}
        </ul>
      </>)}
    </DocSection>
  );
}

export default function DataView() {
  const data = useData();
  const { meta, national } = data;
  const ig = meta.integration;
  const official = national.chargersOfficial;
  const mhi = national.chargersMhi;
  // The charger list names its sources in short; the source log carries the full name for the same address.
  const label = (s: { name: string; url: string }) => meta.sources.find((m) => m.url === s.url)?.name ?? s.name;
  const pending = ig != null && ig.pending.length > 0;

  const toc: TocPart[] = [
    ...(ig ? [{ part: 'The charger list', items: [
      { id: 'sources', label: 'Charger sources' },
      { id: 'merge', label: 'How duplicates were merged' },
      ...(pending ? [{ id: 'pending', label: 'Collected, not yet included' }] : []),
    ] }] : []),
    { part: 'Take it away', items: [{ id: 'download', label: 'Download' }, { id: 'api', label: 'Read-only API' }] },
    ...(national.nationalCoverage ? [{ part: 'Reach', items: [{ id: 'reach', label: 'How far the checks reach' }] }] : []),
  ];

  return (
    <Doc
      title="Data"
      lead="The unified charger list: what it is built from, how duplicates were merged, and how to take it away."
      facts={[
        { value: formatIN(national.chargersFound), label: 'stations in the list', note: `after merging ${ig ? formatIN(ig.listingsRaw) : ''} listings` },
        { value: formatIN(official), label: 'officially reported', note: `as of ${formatDay(national.chargersOfficialAsOf)}` },
        { value: formatPct(national.coverageShare), label: 'of the official count found', note: 'A gap may be missing data, not a missing charger' },
        { value: formatIN(meta.sources.length), label: 'sources logged', note: `data built ${formatDay(meta.generatedAt.slice(0, 10))}` },
      ]}
      toc={toc}
      next={{ view: 'method', label: 'Method: how the numbers are made' }}
      className="data"
    >
      {ig && (
        <DocSection id="sources" title="Charger sources">
          <p>
            Each source's share of the official total counts the merged stations it appears in, so shares overlap and do not add up.
            Stations it supplies are the ones whose position comes from that source after merging.
          </p>
          <div className="table-wrap"><table className="table">
            <caption className="sr-only">Charger sources with listings, stations, snapshot date and share of the official total</caption>
            <thead><tr>
              <th>Source</th><th>Snapshot</th><th className="num">Listings</th><th className="num">Stations it appears in</th>
              <th className="num">Share of official {formatIN(official)}</th><th className="num">Stations it supplies</th>
            </tr></thead>
            <tbody>{ig.sources.map((s) => (
              <tr key={s.name}>
                <td>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{label(s)}</a> : label(s)}</td>
                <td className="nowrap">{formatSnapshot(s.snapshot)}</td>
                <td className="num">{formatIN(s.listings)}</td>
                <td className="num">{formatIN(s.stations)}</td>
                <td className="num">{formatPct(s.stations / official)}</td>
                <td className="num">{formatIN(s.primary)}</td>
              </tr>
            ))}</tbody>
            <tfoot><tr>
              <td>All sources, merged</td><td />
              <td className="num">{formatIN(ig.listingsRaw)}</td>
              <td className="num">{formatIN(ig.stations)}</td>
              <td className="num">{formatPct(ig.stations / official)}</td>
              <td className="num">{formatIN(ig.stations)}</td>
            </tr></tfoot>
          </table></div>
          {mhi && (
            <p className="data-foot">
              The Ministry of Heavy Industries counted {formatIN(mhi.chargers)} installed EV chargers on {formatDay(mhi.asOf)}, including {formatIN(mhi.swapping)} battery-swapping chargers
              (<a href={mhi.url} target="_blank" rel="noreferrer">{mhi.source}</a>).
              That counts charge points, not stations, so it is not compared with the station total.
            </p>
          )}
        </DocSection>
      )}

      {ig && (
        <DocSection id="merge" title="How duplicates were merged">
          <ol className="funnel">
            <li><strong>{formatIN(ig.listingsRaw)}</strong><span>listings from {ig.sources.length} sources</span></li>
            <li><strong>{formatIN(ig.listingsInIndia)}</strong><span>inside India ({formatIN(ig.listingsRaw - ig.listingsInIndia)} dropped as off the map)</span></li>
            <li><strong>{formatIN(ig.stations)}</strong><span>stations after merging ({formatIN(ig.listingsInIndia - ig.stations)} duplicates folded in)</span></li>
          </ol>
          <p>{ig.rule}</p>
        </DocSection>
      )}

      {ig && pending && (
        <DocSection id="pending" title="Collected, not yet included">
          <ul className="limits">
            {ig.pending.map((p) => (
              <li key={p.name}><strong>{p.name}</strong>, {formatIN(p.rows)} stations, collected {formatSnapshot(p.snapshot)}. {p.reason}</li>
            ))}
          </ul>
        </DocSection>
      )}

      <DocSection id="download" title="Download">
        <p>
          One row per merged station: id, latitude, longitude, source, operator, district and state.
          Station names, phone numbers and contact details are left out, because some listings carry them.
          Operator is filled only where the source is the operator's own map. No source publishes charger type, so it is not in the file.
        </p>
        <DownloadButton />
      </DocSection>

      <DocSection id="api" title="Read-only API">
        <p>The same data as JSON, no key needed. Every route answers GET only.</p>
        <ul className="api">
          {apiRoutes(data).map((r) => (
            <li key={r.path}>
              <span className="api-route"><a href={r.path} target="_blank" rel="noreferrer"><code>{r.path}</code></a><CopyUrl path={r.path} /></span>
              <span>{r.what}</span>
            </li>
          ))}
        </ul>
      </DocSection>

      <Coverage />
    </Doc>
  );
}
