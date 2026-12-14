import { useEffect, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { chargerRecords, toCsv } from '../lib/chargerRecords';
import { useChargers, useData } from '../lib/data';
import { formatDay, formatIN, formatPct } from '../lib/format';
import { hrefFor } from '../lib/route';
import { Button } from '../ui';
import './DataView.css';

const SOURCE_LABEL: Record<string, string> = {
  'Tata Power': 'Tata Power EZ Charge map',
  Statiq: 'Statiq map',
  BEE: 'BEE EV Yatra snapshot',
  OCM: 'Open Charge Map',
  Operators: 'Ola, ChargeMOD and Relux locators',
  OSM: 'OpenStreetMap',
};

const API: { path: string; what: string }[] = [
  { path: '/api/health', what: 'Status, district count and data date' },
  { path: '/api/chargers', what: 'Every merged station, same fields as the download. Filter with ?state= or ?districtId=' },
  { path: '/api/national', what: 'National EVs, chargers, official totals and 2030 need' },
  { path: '/api/states', what: 'All states' },
  { path: '/api/states/Maharashtra', what: 'One state with its district ids' },
  { path: '/api/districts', what: 'All districts. Filter with ?state= or ?band=' },
  { path: '/api/districts/maharashtra-pune', what: 'One district with its recommended sites' },
  { path: '/api/corridors', what: 'National highway corridors with gaps and stations to add' },
  { path: '/api/sites', what: 'Recommended sites; filter with ?districtId=' },
  { path: '/api/meta', what: 'Sources, assumptions, norms and validation checks' },
];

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
  const { districts } = useData();
  const chargers = useChargers();
  const [armed, setArmed] = useState(false); // fetch the charger file only when asked
  if (!armed) {
    return <Button variant="primary" onClick={() => setArmed(true)}><Download aria-hidden="true" size={16} /> Prepare CSV download</Button>;
  }
  if (chargers.status === 'loading') return <p role="status" className="dl-loading">Loading charger file<span className="skeleton" aria-hidden="true" /></p>;
  if (chargers.status === 'error') return <p role="alert">Charger file did not load: {chargers.error.message}</p>;
  const save = () => {
    const blob = new Blob([toCsv(chargerRecords(chargers.data, districts))], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: 'ev-chargers-india.csv' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  return (
    <Button variant="primary" onClick={save}>
      <Download aria-hidden="true" size={16} /> Download {formatIN(chargers.data.rows.length)} stations (CSV)
    </Button>
  );
}

/** How far the checks reach across India: the counts behind every "validated" claim. */
function CoverageAside() {
  const { national, states } = useData();
  const c = national.nationalCoverage;
  if (!c) return null;
  const low = c.lowCoverageStateNames.map((n) => states.find((s) => s.name === n)).filter((s) => s != null);
  return (
    <aside className="data-aside" aria-labelledby="d-cov">
      <h2 id="d-cov">How far the checks reach</h2>
      <dl className="data-cov">
        <div><dt>States and UTs with RTO counts</dt><dd>{formatIN(c.statesWithRtoData)}</dd></div>
        <div><dt>States validated</dt><dd>{formatIN(c.statesValidated)}</dd>
          <p>{formatPct(c.validatedMinEvShare)} or more of their RTO EVs placed in a district</p></div>
        <div><dt>Districts spot-checked</dt><dd>{formatIN(c.spotCheckedDistricts)}</dd>
          <p>The highest- and lowest-gap district in {formatIN(c.spotCheckedStates)} states, against operator maps. <a href={hrefFor('method')}>See the method</a></p></div>
        <div><dt>Urban centres</dt><dd>{formatIN(c.citiesCovered)}</dd>
          <p>GHSL urban centres of {formatIN(c.cityMinPopulation / 1e5)} lakh people or more; some are dense rural belts</p></div>
      </dl>
      <h3>Low coverage states</h3>
      <p>We found under {formatPct(c.lowCoverageThreshold)} of the official station count in {formatIN(c.lowCoverageStates)} states, so their charger figures are the least reliable.</p>
      <ul className="data-low">
        {low.map((s) => (
          <li key={s.name}><a href={hrefFor('map', { s: s.name })}>{s.name}</a><span className="data-bar" aria-hidden="true"><i style={{ width: `${Math.min(1, s.coverageFactor) * 100}%` }} /></span><b>{formatPct(s.coverageFactor)}</b></li>
        ))}
      </ul>
    </aside>
  );
}

export default function DataView() {
  const { meta, national } = useData();
  const ig = meta.integration;
  const official = national.chargersOfficial;
  return (
    <article className="data">
      <header className="data-head">
        <h1>Data</h1>
        <p>
          The unified charger list: what it is built from, how duplicates were merged, and how to take it away.
          {' '}{formatIN(national.chargersFound)} stations against {formatIN(official)} officially reported as of {formatDay(national.chargersOfficialAsOf)} ({formatPct(national.coverageShare)}).
        </p>
        {national.chargersMhi && (
          <p className="data-foot">
            The Ministry of Heavy Industries counted {formatIN(national.chargersMhi.chargers)} installed EV chargers on {formatDay(national.chargersMhi.asOf)}, including {formatIN(national.chargersMhi.swapping)} battery-swapping chargers
            (<a href={national.chargersMhi.url} target="_blank" rel="noreferrer">{national.chargersMhi.source}</a>).
            That counts charge points, not stations, so it is not compared with the station total.
          </p>
        )}
      </header>

      <CoverageAside />

      <div className="data-main">
      {ig && (
        <section aria-labelledby="d-src">
          <h2 id="d-src">Charger sources</h2>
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
                <td>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{SOURCE_LABEL[s.name] ?? s.name}</a> : SOURCE_LABEL[s.name] ?? s.name}</td>
                <td>{s.snapshot}</td>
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
        </section>
      )}

      {ig && (
        <section aria-labelledby="d-dedupe">
          <h2 id="d-dedupe">How duplicates were merged</h2>
          <ol className="funnel">
            <li><strong>{formatIN(ig.listingsRaw)}</strong> listings from {ig.sources.length} sources</li>
            <li><strong>{formatIN(ig.listingsInIndia)}</strong> inside India ({formatIN(ig.listingsRaw - ig.listingsInIndia)} dropped as off the map)</li>
            <li><strong>{formatIN(ig.stations)}</strong> stations after merging ({formatIN(ig.listingsInIndia - ig.stations)} duplicates folded in)</li>
          </ol>
          <p>{ig.rule}</p>
        </section>
      )}

      {ig && ig.pending.length > 0 && (
        <section aria-labelledby="d-pending">
          <h2 id="d-pending">Collected, not yet included</h2>
          <ul className="limits">
            {ig.pending.map((p) => (
              <li key={p.name}><strong>{p.name}</strong>, {formatIN(p.rows)} stations, collected {p.snapshot}. {p.reason}</li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="d-dl">
        <h2 id="d-dl">Download</h2>
        <p>
          One row per merged station: id, latitude, longitude, source, operator, district and state.
          Station names, phone numbers and contact details are left out, because some listings carry them.
          Operator is filled only where the source is the operator's own map (Tata Power, Statiq). No source publishes charger type, so it is not in the file.
        </p>
        <DownloadButton />
      </section>

      <section aria-labelledby="d-api">
        <h2 id="d-api">Read-only API</h2>
        <p>The same data as JSON, no key needed. Every route answers GET only.</p>
        <ul className="api">
          {API.map((r) => (
            <li key={r.path}>
              <span className="api-route"><a href={r.path} target="_blank" rel="noreferrer"><code>{r.path}</code></a><CopyUrl path={r.path} /></span>
              <span>{r.what}</span>
            </li>
          ))}
        </ul>
      </section>
      </div>
    </article>
  );
}
