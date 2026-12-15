import { useEffect, useMemo, useState } from 'react';
import { Download, Printer, RotateCcw } from 'lucide-react';
import { useCities, useData } from '../lib/data';
import { useRoute, setParams } from '../lib/route';
import { formatIN, formatPct, formatKm, isUnscored } from '../lib/format';
import { CPS, estimate, scopeMix } from '../lib/estimator';
import { apportion, cityScope, effectiveChargers, phases, urgency, URGENCY } from '../lib/planning';
import { Button, Milestone, MixBar, ModelledTag, Panel, Select, Slider, Stat, Table, Tabs, type Column } from '../ui';
import type { Forecast, ScenarioKey, Site } from '../types';
import { FundFirst } from './FundFirst';
import { DistrictBrief } from './DistrictBrief';
import { AreaMap } from './AreaMap';
import './PlannerView.css';
import { forecastYears, PLAN_YEAR } from '../lib/horizon';

type Year = '2027' | '2030' | '2035';
const SCEN = [{ id: 'low' as const, label: 'Low' }, { id: 'base' as const, label: 'Base' }, { id: 'high' as const, label: 'High' }];
const TYPES = [['ac', 'AC'], ['dc30', 'DC 30 kW'], ['dc60', 'DC 60 kW'], ['dc120', 'DC 120 kW']] as const;
const ALL = '__all';
const CITY = 'city:'; // scope value prefix for a city, e.g. "city:pune"

const sumF = (fs: Forecast[]): Forecast =>
  fs.reduce<Forecast>((a, f) => ({
    evs: a.evs + f.evs, chargersRequired: a.chargersRequired + f.chargersRequired, chargersToAdd: a.chargersToAdd + f.chargersToAdd,
    byType: { ac: a.byType.ac + f.byType.ac, dc30: a.byType.dc30 + f.byType.dc30, dc60: a.byType.dc60 + f.byType.dc60, dc120: a.byType.dc120 + f.byType.dc120 },
    demandMWhPerDay: a.demandMWhPerDay + f.demandMWhPerDay,
  }), { evs: 0, chargersRequired: 0, chargersToAdd: 0, byType: { ac: 0, dc30: 0, dc60: 0, dc120: 0 }, demandMWhPerDay: 0 });

const csvCell = (v: string | number | null) => `"${String(v ?? '').replace(/"/g, '""')}"`;

export default function PlannerView() {
  const { districts, states, sites, scenarios, national, districtById, stateByName } = useData();
  const citiesFile = useCities();
  const cities = citiesFile.status === 'ready' ? citiesFile.data : [];
  const route = useRoute();
  const def = scenarios.defaults;

  const topState = () => [...states].filter((s) => districts.some((d) => d.state === s.name && !isUnscored(d))).sort((a, b) => b.chargersToAdd2030 - a.chargersToAdd2030)[0]?.name ?? '';
  // `area` is a state name, or CITY + city id for a city scope.
  const routeArea = () => {
    const d = route.d ? districtById.get(route.d) : undefined;
    const c = route.params.get('c');
    return { area: c ? CITY + c : d?.state ?? route.s ?? topState(), dist: d?.id ?? ALL };
  };
  const [area, setArea] = useState(() => routeArea().area);
  const [dist, setDist] = useState(() => routeArea().dist);
  // Resync when the hash changes under a mounted planner (nav tab, pasted URL).
  useEffect(() => { const r = routeArea(); setArea(r.area); setDist(r.dist); }, [route.s, route.params.get('c'), route.d]); // eslint-disable-line react-hooks/exhaustive-deps
  const [year, setYear] = useState<Year>(PLAN_YEAR);
  const [scen, setScen] = useState<ScenarioKey>('base');
  const [share, setShare] = useState(def.publicShare);
  const [util, setUtil] = useState(def.utilisation);
  // Fleet mix: null = each district's measured mix; the sliders set one mix for every district in scope.
  const [mixSet, setMixSet] = useState<{ '2W': number; '3W': number } | null>(null);

  const [cityQuery, setCityQuery] = useState('');
  // Urban centres grouped under their state, alphabetical, for the picker; "Pune, Maharashtra" for the search.
  const cityState = (c: { districtIds: string[] }) => districtById.get(c.districtIds[0])?.state ?? 'Other';
  const citiesByState = useMemo(() => {
    const m = new Map<string, typeof cities>();
    for (const c of cities) m.set(cityState(c), [...(m.get(cityState(c)) ?? []), c]);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([s, cs]) => [s, [...cs].sort((a, b) => a.name.localeCompare(b.name))] as const);
  }, [cities]); // eslint-disable-line react-hooks/exhaustive-deps
  const cityOptions = useMemo(() => cities.map((c) => ({ id: c.id, label: `${c.name}, ${cityState(c)}` })), [cities]); // eslint-disable-line react-hooks/exhaustive-deps

  const city = area.startsWith(CITY) ? cities.find((c) => CITY + c.id === area) ?? null : null;
  const state = city ? districtById.get(city.districtIds[0])?.state ?? '' : area.startsWith(CITY) ? '' : area;
  // An unscored district stays out of the state totals, but one picked by name (?d=) is planned on its own modelled forecast.
  const inState = useMemo(() => districts.filter((d) => d.state === state && (!isUnscored(d) || (!city && d.id === dist))), [districts, state, dist, city]);
  const unscored = districts.filter((d) => d.state === state && isUnscored(d) && !inState.includes(d)).length;
  const scope = useMemo(
    () => (city ? inState.filter((d) => city.districtIds.includes(d.id)) : dist === ALL ? inState : inState.filter((d) => d.id === dist)),
    [inState, dist, city],
  );
  // Default mix for the scope: the district's measured mix, or the EV-weighted mix of the districts in a state or city.
  const mixDefault = useMemo(() => (scope.length === 1 ? scope[0].fleetMix : scopeMix(scope)) ?? def.fleetMix, [scope, def.fleetMix]);
  const mixSource = scope.length === 1 ? scope[0].fleetMixSource
    : scope.some((d) => d.fleetMixSource === 'rto') ? 'rto-weighted' as const
    : scope.every((d) => d.fleetMixSource === 'national-fallback') && scope.length ? 'national-fallback' as const : 'state' as const;
  const m2 = mixSet?.['2W'] ?? mixDefault['2W'];
  const m3 = mixSet?.['3W'] ?? mixDefault['3W'];
  const m4 = Math.max(0, 1 - m2 - m3);
  const mixChanged = mixSet != null && (Math.abs(m2 - mixDefault['2W']) > 1e-9 || Math.abs(m3 - mixDefault['3W']) > 1e-9);
  const overrides = useMemo(
    () => ({ publicShare: share, utilisation: util, ...(mixChanged ? { fleetMix: { '2W': m2, '3W': m3, '4W': m4 } } : {}) }),
    [share, util, mixChanged, m2, m3, m4],
  );
  const per = useMemo(
    () => inState.map((d) => ({ d, f: estimate(d, year, scen, overrides, scenarios) })),
    [inState, year, scen, overrides, scenarios],
  );
  const inScope = useMemo(() => per.filter((p) => scope.includes(p.d)), [per, scope]);
  const cityView = useMemo(() => (city ? cityScope(city, inScope) : null), [city, inScope]);
  const total = useMemo(() => cityView?.forecast ?? sumF(inScope.map((p) => p.f)), [cityView, inScope]);
  const found = city ? city.chargers : scope.reduce((a, d) => a + d.chargers, 0);
  // Urgency: how much of the year's need is already in place, and charge points per 1,000 EVs today against the need.
  const urg = useMemo(() => {
    const k = cityView?.share ?? 1;
    const existing = scope.reduce((a, d) => a + d.chargersAdjusted, 0) * CPS * k;
    return urgency(total, existing, cityView?.evsNow ?? scope.reduce((a, d) => a + d.evs, 0));
  }, [total, scope, cityView]);
  // Build phases: the same scope, scenario and assumptions in every forecast year.
  const years = useMemo(() => forecastYears(national) as Year[], [national]);
  const build = useMemo(() => phases(years.map((y) => {
    const fs = scope.map((d) => ({ d, f: estimate(d, y, scen, overrides, scenarios) }));
    return { year: y, toAdd: city ? cityScope(city, fs).forecast.chargersToAdd : sumF(fs.map((x) => x.f)).chargersToAdd };
  })), [years, scope, city, scen, overrides, scenarios]);
  const buildMax = Math.max(...build.map((b) => b.add), 1);
  const typeMax = Math.max(...TYPES.map(([k]) => total.byType[k]), 1);
  const uptime = stateByName.get(state)?.uptime;
  const effective = effectiveChargers(found, uptime);
  const briefDistrict = !city && dist !== ALL ? districtById.get(dist) : undefined;
  const next = useMemo(() => per.filter((p) => !isUnscored(p.d)).sort((a, b) => b.f.chargersToAdd - a.f.chargersToAdd).slice(0, 4), [per]);
  // PM E-DRIVE: the sanctioned public chargers split by need. States by their scored districts' chargers to add in the
  // chosen year and scenario, then the state's share across its districts the same way. Same assumptions as above.
  const pm = national.pmEdrive;
  const pmPlan = useMemo(() => {
    if (!pm) return null;
    const need = new Map<string, number>();
    for (const d of districts) if (!isUnscored(d)) need.set(d.state, (need.get(d.state) ?? 0) + estimate(d, year, scen, overrides, scenarios).chargersToAdd);
    const names = [...need.keys()], split = apportion(pm.sanctioned, names.map((n) => need.get(n)!));
    const rank = names.map((n, i) => ({ n, v: split[i] })).sort((a, b) => b.v - a.v);
    const mine = split[names.indexOf(state)] ?? 0, place = rank.findIndex((r) => r.n === state) + 1;
    const ds = per.filter((p) => !isUnscored(p.d));
    const dsplit = apportion(mine, ds.map((p) => p.f.chargersToAdd));
    const top = ds.map((p, i) => ({ d: p.d, n: dsplit[i], need: p.f.chargersToAdd })).sort((a, b) => b.n - a.n).slice(0, 5);
    return { mine, place, states: rank.length, top, needAll: [...need.values()].reduce((a, b) => a + b, 0) };
  }, [pm, districts, year, scen, overrides, scenarios, state, per]);
  const pmMax = Math.max(...(pmPlan?.top.map((t) => t.n) ?? [1]), 1);
  const scopeIds = useMemo(() => new Set(scope.map((d) => d.id)), [scope]);
  const allSites = useMemo(
    () => sites.filter((s) => scopeIds.has(s.districtId)).sort((a, b) => a.rank - b.rank || b.evsCovered - a.evsCovered),
    [sites, scopeIds],
  );
  const picks = useMemo(() => allSites.slice(0, 12), [allSites]); // the table and map show the top 12; the CSV has every site in scope

  const changed = [
    share !== def.publicShare && `Public charging share ${formatPct(def.publicShare)} to ${formatPct(share)}`,
    util !== def.utilisation && `Utilisation ${formatPct(def.utilisation)} to ${formatPct(util)}`,
    mixChanged &&
      `Fleet mix 2W ${formatPct(mixDefault['2W'])}, 3W ${formatPct(mixDefault['3W'])}, 4W ${formatPct(mixDefault['4W'])} (measured) to ${formatPct(m2)}, ${formatPct(m3)}, ${formatPct(m4)}`,
  ].filter(Boolean) as string[];

  const reset = () => { setShare(def.publicShare); setUtil(def.utilisation); setMixSet(null); };
  const pickState = (s: string) => {
    const c = s.startsWith(CITY) ? s.slice(CITY.length) : null;
    setArea(s); setDist(ALL); setParams({ s: c ? null : s, c, d: null });
  };
  // Keep the state in the URL too, so clearing the district does not fall back to the default state.
  const pickDist = (id: string) => { setDist(id); setParams({ s: area, d: id === ALL ? null : id }); };
  const openDistrict = (id: string) => {
    const d = districtById.get(id);
    if (!d) return;
    setArea(d.state); setDist(id); setParams({ s: d.state, c: null, d: id });
    document.getElementById('main')?.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const scopeName = city ? `${city.name} city` : dist === ALL ? state : districtById.get(dist)?.name ?? state;

  const exportCsv = () => {
    const head = ['district', 'state', 'year', 'scenario', 'site_rank', 'charger_type', 'connectors', 'evs_covered_modelled', 'nearest_substation_km', 'corridor', 'reason'];
    const rows = allSites.map((s) => {
      const d = districtById.get(s.districtId);
      return [d?.name ?? s.districtId, d?.state ?? state, year, scen, s.rank, s.chargerType, s.connectors, s.evsCovered, s.nearestSubstationKm, s.corridor, s.reason];
    });
    const note = [`# Modelled plan. Overrides: ${changed.length ? changed.join('; ') : 'none (defaults)'}. Charger inventory is partial.`];
    const csv = [note.join('\n'), head.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n');
    const a = document.createElement('a');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.href = url;
    a.download = `ev-plan-${state.toLowerCase().replace(/\s+/g, '-')}-${year}-${scen}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); // some browsers resolve the blob URL after click() returns
  };

  const siteCols: Column<Site>[] = [
    // Rank is within a district, so it only reads as an order (and matches the map numbers) when one district is in scope.
    ...(scope.length === 1 ? [{ key: 'k', header: 'Rank', align: 'right', render: (s) => s.rank } satisfies Column<Site>] : []),
    { key: 'd', header: 'District', render: (s) => districtById.get(s.districtId)?.name ?? s.districtId },
    { key: 't', header: 'Type', render: (s) => TYPES.find((t) => t[0] === s.chargerType)?.[1] ?? s.chargerType },
    { key: 'c', header: 'Connectors', align: 'right', render: (s) => formatIN(s.connectors) },
    { key: 'e', header: 'EVs covered', align: 'right', render: (s) => <>{formatIN(s.evsCovered)} <ModelledTag /></> },
    { key: 's', header: 'Nearest substation', align: 'right', render: (s) => formatKm(s.nearestSubstationKm) },
    { key: 'r', header: 'Why here', render: (s) => s.reason },
  ];

  return (
    <div className="plan">
      <header className="plan-head">
        <h1>Planner</h1>
        <p>Estimate the chargers a state or district needs to {years.join(', ')}, then see where to build first. The plan adapts to current government schemes: PM E-DRIVE&rsquo;s sanctioned chargers are allocated below by need.</p>
      </header>

      <div className="plan-grid">
        <div className="plan-side">
        <Panel title="Inputs" className="plan-in" actions={<Button variant="ghost" onClick={reset} disabled={!changed.length}><RotateCcw aria-hidden="true" /> Reset to defaults</Button>}>
          <div className="plan-fields">
            <div className="field">
              <label htmlFor="plan-area">State or urban centre</label>
              <select id="plan-area" className="select" value={area} onChange={(e) => pickState(e.target.value)}>
                <optgroup label="States and union territories">
                  {states.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
                </optgroup>
                {citiesByState.map(([st, cs]) => (
                  <optgroup key={st} label={`Urban centres in ${st}`}>
                    {cs.map((c) => <option key={c.id} value={CITY + c.id}>{c.name}</option>)}
                  </optgroup>
                ))}
              </select>
            </div>
            {cities.length > 0 && (
              <div className="field">
                <label htmlFor="plan-city">Find an urban centre ({cities.length})</label>
                <input id="plan-city" className="select" list="plan-cities" value={cityQuery} placeholder="Type a city, e.g. Nagpur" autoComplete="off"
                  onChange={(e) => {
                    const v = e.target.value;
                    setCityQuery(v);
                    const c = cityOptions.find((o) => o.label.toLowerCase() === v.trim().toLowerCase());
                    if (c) { pickState(CITY + c.id); setCityQuery(''); }
                  }} />
                <datalist id="plan-cities">{cityOptions.map((o) => <option key={o.id} value={o.label} />)}</datalist>
              </div>
            )}
            {!city && <Select label="District (optional)" value={dist}
              options={[{ value: ALL, label: 'All districts' }, ...inState.map((d) => ({ value: d.id, label: d.name }))]} onChange={pickDist} />}
            <Select label="Year" value={year} options={years.map((y) => ({ value: y, label: y }))} onChange={setYear} />
          </div>
          <Tabs id="plan-scen" label="Scenario" value={scen} items={SCEN} onChange={setScen} />
          <div className="plan-mix">
            <h3>EV fleet mix, {scope.length === 1 ? scope[0].name : city ? `${city.name} districts` : state}</h3>
            <MixBar mix={mixDefault} source={mixSource}
              note={scope.length === 1
                ? `${formatIN(scope[0].fleetMixEvs)} electric 2W, 3W and 4W registered 2014-2026 (Parivahan vehicle-category export)`
                : 'Average of the measured district mixes, weighted by their EVs (Parivahan vehicle-category export, 2014-2026)'} />
            {mixChanged && <p className="plan-sub">Overridden below: 2W {formatPct(m2)}, 3W {formatPct(m3)}, 4W {formatPct(m4)}.</p>}
          </div>
          <details className="plan-adjust">
            <summary>Adjust assumptions{changed.length ? ` (${changed.length} changed)` : ''}</summary>
          <div className="plan-sliders">
            <Slider label="Public charging share" value={share} min={0.05} max={0.8} step={0.01} onChange={setShare} format={(v) => formatPct(v)} />
            <Slider label="Charger utilisation, 2035 target" value={util} min={0.03} max={0.5} step={0.01} onChange={setUtil} format={(v) => formatPct(v)} />
            <Slider label="Two-wheelers in fleet" value={m2} min={0} max={1 - m3} step={0.01} onChange={(v) => setMixSet({ '2W': v, '3W': m3 })} format={(v) => formatPct(v)} />
            <Slider label="Three-wheelers in fleet" value={m3} min={0} max={1 - m2} step={0.01} onChange={(v) => setMixSet({ '2W': m2, '3W': v })} format={(v) => formatPct(v)} />
            <p className="plan-sub">Four-wheelers take the rest: {formatPct(m4)}.</p>
          </div>
          </details>
          <div className="plan-changed" aria-live="polite">
            <h3>Assumptions changed</h3>
            {changed.length ? <ul>{changed.map((c) => <li key={c}>{c}</li>)}</ul> : <p>None. Using the defaults.</p>}
          </div>
        </Panel>
        {scope.length > 0 && (
          <Panel title={`Area: ${scopeName}`}>
            <AreaMap focus={scope} city={city} sites={picks} onOpen={openDistrict} />
            {!city && dist === ALL && <p className="plan-sub">Select a district on the map to plan it.</p>}
          </Panel>
        )}
        </div>

        <div className="plan-out" role="tabpanel" id="plan-scen-panel" aria-labelledby={`plan-scen-${scen}`}>
          <Panel title={`${scopeName} in ${year}, ${scen} scenario`}
            actions={briefDistrict && <Button variant="ghost" onClick={() => window.print()}><Printer aria-hidden="true" /> Print district brief</Button>}>
            <dl className="plan-stats">
              <Stat label="Chargers to add" value={formatIN(total.chargersToAdd)} modelled />
              <Stat label="Chargers required" value={formatIN(total.chargersRequired)} modelled />
              <Stat label="EVs" value={formatIN(total.evs)} modelled />
              <Stat label="Energy demand" value={formatIN(total.demandMWhPerDay, 1)} unit="MWh per day" modelled />
            </dl>
            {city && cityView && (
              <p className="plan-sub">
                Inside the {city.name} urban centre ({formatIN(city.areaKm2)} km²): {formatIN(cityView.population2025)} people and{' '}
                {formatIN(cityView.evsNow)} EVs today, both modelled; {formatIN(cityView.chargers)} chargers found,{' '}
                {cityView.evsPerCharger == null ? 'no' : formatIN(cityView.evsPerCharger)} EVs per charger. {year} figures are the district totals
                {' '}times {formatPct(cityView.share)}, the city's share of its districts' modelled EVs.
              </p>
            )}
            <div className="plan-urg" data-u={urg.level}>
              <h3 className="plan-h3">
                Urgency <span className="plan-urg-chip"><i aria-hidden="true" />{urg.label}</span> <ModelledTag />
              </h3>
              <dl className="plan-stats">
                <Stat label={`Of the ${year} need in place`} value={formatPct(urg.inPlace)} />
                <Stat label="Charge points per 1,000 EVs today" value={formatIN(urg.per1000Now, 1)} />
                <Stat label={`Needed per 1,000 EVs in ${year}`} value={formatIN(urg.per1000Needed, 1)} />
              </dl>
              <p className="plan-sub">
                Urgency follows the share of the {year} need already in place:{' '}
                {URGENCY.filter((u) => u.under < 1).map((u) => `under ${formatPct(u.under)} ${u.label}`).join(', ')}, otherwise {URGENCY.find((u) => u.under === 1)?.label}.
              </p>
              <ul className="plan-split plan-build" aria-label="Chargers to add by build phase">
                {build.map((b, i) => (
                  <li key={b.year}>
                    <span>{['Now', 'Next', 'Later'][i] ?? 'Later'}, {b.from ? `${b.from} to ${b.year}` : `by ${b.year}`}</span>
                    <span className="plan-bar"><i style={{ width: `${(b.add / buildMax) * 100}%` }} /></span>
                    <b>{formatIN(b.add)}</b>
                  </li>
                ))}
              </ul>
            </div>
            <dl className="plan-stats plan-today">
              <Stat label="Chargers found today" value={formatIN(found)} />
              <Stat label="Effective chargers" value={effective == null ? 'No figure' : formatIN(effective)} unit="oil-company stations only" />
            </dl>
            <details className="plan-adjust plan-types">
              <summary>
                Type split <ModelledTag />
                <span className="plan-types-sum">{TYPES.map(([k, label]) => `${label} ${formatIN(total.byType[k])}`).join(', ')}</span>
              </summary>
              <ul className="plan-split">
                {TYPES.map(([k, label]) => (
                  <li key={k}><span>{label}</span><span className="plan-bar"><i style={{ width: `${(total.byType[k] / typeMax) * 100}%` }} /></span><b>{formatIN(total.byType[k])}</b></li>
                ))}
              </ul>
            </details>
          </Panel>

          <Panel title={`Next stops in ${state}`}>
            {unscored > 0 && <p className="plan-sub">{unscored} {unscored === 1 ? 'district has' : 'districts have'} no census data and {unscored === 1 ? 'is' : 'are'} left out.</p>}
            <p className="plan-sub">Districts needing the most new chargers; pick one to plan it. <ModelledTag /></p>
            <div className="plan-stops">
              {next.map(({ d, f }) => (
                <button key={`${d.id}-${year}-${scen}`} type="button" className="plan-stop" onClick={() => openDistrict(d.id)}
                  aria-label={`${d.name}: ${formatIN(f.chargersToAdd)} chargers to add, modelled. Plan this district`}>
                  <Milestone cap={d.code} reading={formatIN(f.chargersToAdd)} unit="chargers to add" sub={d.name} />
                </button>
              ))}
            </div>
          </Panel>
        </div>
      </div>

      {pm && pmPlan && state && (
        <Panel title="PM E-DRIVE: where the sanctioned chargers would go">
          <p className="plan-sub">
            The scheme has sanctioned {formatIN(pm.sanctioned)} public chargers; {formatIN(pm.installed)} were installed as of{' '}
            {new Date(pm.asOf).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}{' '}
            (<a href={pm.url} target="_blank" rel="noreferrer">{pm.source}</a>). Split by each state&rsquo;s chargers to add by {year},{' '}
            {scen} scenario, they cover {formatPct(pm.sanctioned / Math.max(pmPlan.needAll, 1))} of the national need. <ModelledTag />
          </p>
          <dl className="plan-stats">
            <Stat label={`${state}'s share`} value={formatIN(pmPlan.mine)} unit="chargers" modelled />
            <Stat label="Rank among states" value={`${pmPlan.place} of ${pmPlan.states}`} />
          </dl>
          {pmPlan.mine > 0 && (
            <ul className="plan-split plan-pm" aria-label={`PM E-DRIVE chargers by district in ${state}`}>
              {pmPlan.top.map((t) => (
                <li key={t.d.id}>
                  <button type="button" className="plan-pm-name" onClick={() => openDistrict(t.d.id)}>{t.d.name}</button>
                  <span className="plan-bar"><i style={{ width: `${(t.n / pmMax) * 100}%` }} /></span>
                  <b>{formatIN(t.n)}</b>
                </li>
              ))}
            </ul>
          )}
          <p className="plan-sub">An allocation by need from this model, not the ministry&rsquo;s list. It follows the year, scenario and assumptions above.</p>
        </Panel>
      )}

      <Panel title="Site recommendations" actions={<Button variant="primary" onClick={exportCsv} disabled={!allSites.length}><Download aria-hidden="true" /> Export plan CSV</Button>}>
        {picks.length ? (
          <Table caption="Recommended sites" columns={siteCols} rows={picks} rowKey={(s) => s.id} />
        ) : <p className="plan-sub">No candidate sites for this selection. Sites are placed only in Stretched, Severe and Critical districts and on highway gaps.</p>}
        <p className="plan-sub">
          Candidates for survey. Land and grid capacity are not checked.
          {allSites.length > picks.length && ` Showing the top ${picks.length} of ${formatIN(allSites.length)} sites; the CSV has all of them.`}
          {city && ` Sites cover the whole of ${city.districtIds.map((id) => districtById.get(id)?.name ?? id).join(' and ')}, not only the urban area.`}
        </p>
      </Panel>

      <FundFirst onOpen={openDistrict} />

      {briefDistrict && <DistrictBrief d={briefDistrict} overrides={overrides} changed={changed} />}
    </div>
  );
}
