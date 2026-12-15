import { useData } from '../lib/data';
import { CPS, estimate, type Overrides } from '../lib/estimator';
import { formatCoord, formatDay, formatIN, formatKm, formatPct, gapBandLabel } from '../lib/format';
import { googleMapsUrl } from '../lib/mapLinks';
import { effectiveChargers, urgency } from '../lib/planning';
import type { District } from '../types';
import { PLAN_YEAR } from '../lib/horizon';
import { AreaMap } from './AreaMap';

const TYPES = [['ac', 'AC'], ['dc30', 'DC 30 kW'], ['dc60', 'DC 60 kW'], ['dc120', 'DC 120 kW']] as const;
/** Source layers a district brief rests on. */
const BRIEF_LAYERS = /EV registrations|Chargers|Official|Population|Spacing|Grid|Oil-company/;

/**
 * One-page A4 district brief. Hidden on screen, shown only by the print stylesheet (PlannerView.css).
 * Always 2030: low, base and high scenarios under the planner's current assumptions.
 */
export function DistrictBrief({ d, overrides, changed }: { d: District; overrides: Overrides; changed: string[] }) {
  const { scenarios, sites, meta, stateByName } = useData();
  const st = stateByName.get(d.state);
  const eff = effectiveChargers(d.chargers, st?.uptime);
  const range = { low: estimate(d, PLAN_YEAR, 'low', overrides, scenarios), base: estimate(d, PLAN_YEAR, 'base', overrides, scenarios), high: estimate(d, PLAN_YEAR, 'high', overrides, scenarios) };
  const urg = urgency(range.base, d.chargersAdjusted * CPS, d.evs);
  const top = sites.filter((s) => s.districtId === d.id).sort((a, b) => a.rank - b.rank).slice(0, 5);
  const sources = meta.sources.filter((s) => BRIEF_LAYERS.test(s.layer) && !/pending/i.test(s.name)).map((s) => s.name);
  const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <article className="brief">
      <header className="brief-head">
        <span className="brief-cap">{d.code}</span>
        <div>
          <h1>{d.name}, {d.state}</h1>
          <p>EV charging brief, {PLAN_YEAR}. Printed {today} from EV Infra Map India. Figures marked (M) are modelled, not measured.</p>
        </div>
      </header>

      <section>
        <h2>Today</h2>
        <div className="brief-today">
        <div>
        <dl className="brief-nums">
          <div><dt>Registered EVs (M)</dt><dd>{formatIN(d.evs)}</dd></div>
          <div><dt>Chargers found</dt><dd>{formatIN(d.chargers)}</dd></div>
          <div><dt>Effective chargers, oil-company stations only</dt><dd>{eff == null ? 'No state figure' : formatIN(eff)}</dd></div>
          <div><dt>EVs per charger (M)</dt><dd>{formatIN(d.evsPerCharger)}</dd></div>
          <div><dt>Gap</dt><dd>{gapBandLabel(d.gapBand)}, {Math.round(d.gapScore)} of 100</dd></div>
          {d.population2025 != null && <div><dt>Population 2025 (M)</dt><dd>{formatIN(d.population2025)}</dd></div>}
        </dl>
        {eff != null && st?.uptime && (
          <p className="brief-small">Effective chargers = chargers found x {formatPct(st.uptime.share)}, the share of {d.state}'s oil-company stations that were working on {formatDay(st.uptime.asOf)}. It covers oil-company stations only and is not used in the estimates below.</p>
        )}
        <h3>Why this district rates {gapBandLabel(d.gapBand)}</h3>
        <ul>{d.gapDrivers.map((g) => <li key={g}>{g}</li>)}</ul>
        </div>
        <AreaMap focus={[d]} sites={top} />
        </div>
      </section>

      <section>
        <h2>{PLAN_YEAR} need (M)</h2>
        <table className="brief-table">
          <thead><tr><th>Scenario</th><th>EVs</th><th>Chargers required</th><th>Chargers to add</th><th>Energy, MWh per day</th></tr></thead>
          <tbody>
            {(['low', 'base', 'high'] as const).map((k) => (
              <tr key={k} className={k === 'base' ? 'brief-base' : undefined}>
                <th>{k === 'base' ? 'Base' : k === 'low' ? 'Low' : 'High'}</th>
                <td>{formatIN(range[k].evs)}</td><td>{formatIN(range[k].chargersRequired)}</td>
                <td>{formatIN(range[k].chargersToAdd)}</td><td>{formatIN(range[k].demandMWhPerDay, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="brief-small">
          Urgency, base: <strong>{urg.label}</strong>. {formatPct(urg.inPlace)} of the {PLAN_YEAR} need is in place; {formatIN(urg.per1000Now, 1)} charge points per 1,000 EVs today, {formatIN(urg.per1000Needed, 1)} needed in {PLAN_YEAR}.
        </p>
        <p className="brief-small">Type split, base: {TYPES.map(([k, l]) => `${l} ${formatIN(range.base.byType[k])}`).join(', ')}.</p>
      </section>

      <section>
        <h2>Top sites for survey (M)</h2>
        {top.length ? (
          <table className="brief-table brief-sites">
            <thead><tr><th>#</th><th>Type</th><th>Connectors</th><th>EVs covered</th><th>Substation</th><th>Why here</th><th>Map</th></tr></thead>
            <tbody>
              {top.map((s) => (
                <tr key={s.id}>
                  <td>{s.rank}</td><td>{TYPES.find((t) => t[0] === s.chargerType)?.[1]}</td><td>{s.connectors}</td>
                  <td>{formatIN(s.evsCovered)}</td><td>{formatKm(s.nearestSubstationKm)}</td><td>{s.reason}</td>
                  <td><a href={googleMapsUrl(s.lat, s.lon)}>{formatCoord(s.lat, s.lon)}</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p>No candidate sites: sites are placed only in Stretched, Severe and Critical districts and on highway gaps. Use the {PLAN_YEAR} figures above to size a tender here.</p>}
        <p className="brief-small">Candidates for survey. Land and grid capacity are not checked. Coordinates open in Google Maps.</p>
      </section>

      <section>
        <h2>Assumptions changed from the defaults</h2>
        {changed.length ? <ul>{changed.map((c) => <li key={c}>{c}</li>)}</ul> : <p>None. The estimates use the default assumptions.</p>}
      </section>

      <footer className="brief-small brief-foot">
        <strong>Sources:</strong> {sources.join('; ')}. The charger inventory covers part of the official station count, so a gap may be missing data, not a missing charger. Method and every assumption: the Method page.
      </footer>
    </article>
  );
}
