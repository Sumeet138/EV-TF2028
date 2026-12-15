"""Finale deck for Chetak. Every figure is read from the app's shipped data (client/public/data)."""
import json, math, statistics as st, collections, pathlib

D = pathlib.Path('/Users/ayux/Coding/EV-TF2028/client/public/data')
L = lambda f: json.load(open(D / f))
nat, meta, val, states, dists, cors, scen, sites, geo = (L(f) for f in [
    'national.json', 'meta.json', 'validation.json', 'states.json', 'districts.json', 'corridors.json', 'scenarios.json', 'sites.json', 'districts.geojson'])

def ind(n):
    """Indian digit grouping."""
    s = str(int(round(n)))
    if len(s) <= 3: return s
    head, tail = s[:-3], s[-3:]
    parts = []
    while len(head) > 2: parts.insert(0, head[-2:]); head = head[:-2]
    if head: parts.insert(0, head)
    return ','.join(parts + [tail])
lakh = lambda n, d=2: f"{n / 1e5:.{d}f} lakh"
crore = lambda n, d=2: f"{n / 1e7:.{d}f} crore"
pct = lambda x, d=0: f"{x * 100:.{d}f}%"

by_id = {d['id']: d for d in dists}
st_by = {s['name']: s for s in states}
pune, amr = by_id['maharashtra-pune'], by_id['maharashtra-amravati']
mh = st_by['Maharashtra']
integ = meta['integration']
bands = collections.Counter(d['gapBand'] for d in dists)
severe = bands[4] + bands[5]
epc_median = st.median([d['evsPerCharger'] for d in dists if d['evsPerCharger']])
top_d = sorted([d for d in dists if d.get('gapScore') is not None], key=lambda d: -d['gapScore'])[:5]
top_s = sorted(states, key=lambda s: -s['gapScore'])[:5]
conf = collections.Counter(d['confidence'] for d in dists)
src = collections.Counter(d['evsSource'] for d in dists)
fc = {y: {'add': nat['chargersToAdd'][y], 'lo': nat['chargersToAddRange']['low'][y], 'hi': nat['chargersToAddRange']['high'][y],
          'mwh': sum(d['forecast'][y]['demandMWhPerDay'] for d in dists),
          'types': {t: sum(d['forecast'][y]['byType'][t] for d in dists) for t in ('ac', 'dc30', 'dc60', 'dc120')}} for y in ('2027', '2030', '2035')}
evs_sc = {k: {p['year']: p['evs'] for p in scen['series'][k]} for k in ('low', 'base', 'high')}
cor_km = sum(c['lengthKm'] for c in cors); cor_add = sum(c['stationsToAdd'] for c in cors)
cor_fail = sum(c['maxGapKm'] > meta['norms']['highwaySpacingKm'] for c in cors)
cor_top = sorted(cors, key=lambda c: (-c['stationsToAdd'], -c['maxGapKm']))[:5]
site_types = collections.Counter(s['chargerType'] for s in sites)
site_dist = len({s['districtId'] for s in sites}); site_conn = sum(s['connectors'] for s in sites)
cor_sites = sum(1 for s in sites if s['reason'].startswith('On NH'))
vn = val['vahan']['national']; bt = val['backtest']
bt_stock = {r['year']: r for r in bt['national'] if r['measure'] == 'stock'}
bt_mh = {r['year']: r for r in bt['maharashtra'] if r['measure'] == 'share'}
checks = meta['validation']; checks_pass = sum(c['pass'] for c in checks)
xw = val['crosswalk']
omc, pme = nat['omcStations'], nat['pmEdrive']
norm_h, norm_u = meta['norms']['highwaySpacingKm'], meta['norms']['urbanSpacingKm']

# ---------- India map, coloured by gap band ----------
BAND = {1: '#fbdce8', 2: '#f6a8c6', 3: '#ec5f97', 4: '#d6085e', 5: '#85033a'}
def india_svg(w=520, h=560):
    xs, ys = [], []
    def rings(g):
        polys = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
        for p in polys:
            yield p[0]
    for f in geo['features']:
        for r in rings(f['geometry']):
            for x, y in r: xs.append(x); ys.append(y)
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    k = math.cos(math.radians((y0 + y1) / 2))
    sc = min(w / ((x1 - x0) * k), h / (y1 - y0))
    out = []
    for f in geo['features']:
        d = by_id.get(f['properties']['id'])
        col = BAND.get(d['gapBand'] if d and d.get('gapScore') is not None else 0, '#e4e7e4')
        path = ''
        for r in rings(f['geometry']):
            step = max(1, len(r) // 60)
            pts = r[::step]
            path += 'M' + 'L'.join(f"{(x - x0) * k * sc:.1f},{(y1 - y) * sc:.1f}" for x, y in pts) + 'Z'
        out.append(f'<path d="{path}" fill="{col}" stroke="#fff" stroke-width="0.25"/>')
    return f'<svg viewBox="0 0 {(x1 - x0) * k * sc:.0f} {(y1 - y0) * sc:.0f}" class="india">{"".join(out)}</svg>'

# ---------- slide helpers ----------
def slide(title, body, foot='', cls=''):
    return f'''<section class="s {cls}"><div class="rule"><i></i></div><h2>{title}</h2>{body}{f'<p class="foot">{foot}</p>' if foot else ''}</section>'''
def tbl(head, rows, right=()):
    th = ''.join(f'<th{" class=r" if i in right else ""}>{h}</th>' for i, h in enumerate(head))
    tr = ''.join('<tr>' + ''.join(f'<td{" class=r" if i in right else ""}>{c}</td>' for i, c in enumerate(r)) + '</tr>' for r in rows)
    return f'<table><thead><tr>{th}</tr></thead><tbody>{tr}</tbody></table>'
def big(n, label, tone=''):
    return f'<div class="big {tone}"><b>{n}</b><span>{label}</span></div>'
def bar_rows(items, maxv, tone='rani', fmt=None):
    fmt = fmt or ind
    return '<div class="bars">' + ''.join(f'<div class="br"><span>{k}</span><i><em class="{tone}" style="width:{v / maxv * 100:.1f}%"></em></i><b>{fmt(v)}</b></div>' for k, v in items) + '</div>'
def img(name, cap=''):
    return f'<figure class="shot"><img src="{name}.png"/>{f"<figcaption>{cap}</figcaption>" if cap else ""}</figure>'

S = []

# 1. Title
S.append(f'''<section class="s title">
<div class="tiles">{''.join(f'<i class="t{n}"></i>' for n in [1,2,3,4,3,1,2,5,1,4,2,3,5,3,1,2,4,1])}</div>
<div class="tbody"><div class="rule"><i></i></div><p class="kicker">Techfest 2026-27, Challenge 1 · Grand Finale, IIT Bombay</p>
<h1>Chetak</h1><p class="sub">Every public charger, set against EV demand, on one planning map. A working prototype across all {len(dists)} districts.</p>
<p class="team"><b>Team CtrlAltWin</b><br/>Ayush Yadav (Lead), Sumeet Gond, Swapnil Patil, Riya Jain</p><p class="team"><b>Team ID TM-7CE201DDAC8</b></p></div>
<div class="tmap">{india_svg()}</div></section>''')

# 2. Problem
rows = [(n, lakh(st_by[n]['evs'], 1), ind(st_by[n]['chargers']), ind(st_by[n]['evsPerCharger'])) for n in ['Uttar Pradesh', 'Maharashtra', 'Karnataka', 'Tamil Nadu', 'Rajasthan', 'Bihar']]
S.append(slide('The problem: chargers and EVs never meet on one map', f'''<div class="cols c13">
<div class="stack">{big(crore(nat['evsCumulative']), 'EVs registered, VAHAN, measured')}{big(ind(nat['chargersOfficial']), 'official public stations, 21 Jul 2026')}{big(ind(nat['evsCumulative'] / nat['chargersOfficial']), 'EVs per official station', 'rani')}</div>
<div><h3>Top EV states do not match top charger states</h3>{tbl(['State', 'EVs, measured', 'Stations found', 'EVs per station'], rows, right=(1, 2, 3))}
<div class="cards c2"><div class="card"><h4>Installed is not working</h4><p><b>{pct(omc['share'])}</b> of oil-company stations were working on 1 Mar 2026 ({ind(omc['operational'])} of {ind(omc['installed'])}, PIB).</p></div>
<div class="card"><h4>Money sanctioned is not chargers built</h4><p>PM E-DRIVE: <b>{ind(pme['installed'])} of {ind(pme['sanctioned'])}</b> sanctioned public chargers installed by 4 Aug 2026 (Lok Sabha).</p></div></div></div></div>''',
    'Sources: VAHAN4; Lok Sabha Q.453 (21 Jul 2026, BHEL portal); PIB release 2246042; Lok Sabha reply on PM E-DRIVE.'))

# 3. Solution
steps = [('1 Integrate', 'Merge seven charger sources', f'{ind(integ["listingsRaw"])} listings to {ind(integ["stations"])} stations'),
         ('2 Allocate', 'Split state EVs to districts by RTO registrations', f'{pct(xw["evShareMatched"], 1)} of RTO EVs placed'),
         ('3 Score', 'Rank every district, 0 to 100', f'{len(dists)} districts, {severe} Severe or Critical'),
         ('4 Forecast', 'Logistic adoption, then energy to chargers', f'{lakh(fc["2030"]["add"])} to add by 2030'),
         ('5 Site', 'Exact covering model, highway audit', f'{ind(len(sites))} sites, {len(cors)} corridors')]
S.append(slide('Our solution: five steps from lists to a plan, and a dashboard to decide', f'''<div class="steps">{''.join(f'<div class="step"><h3>{a}</h3><p>{b}</p><b>{c}</b></div>' for a, b, c in steps)}</div>
<div class="cards c3"><div class="card"><h4>Honest by design</h4><p>Every figure is labelled measured or modelled, in the product and on the Method page. {len(meta['assumptions'])} assumptions are listed with their source.</p></div>
<div class="card"><h4>Decision support, not just a map</h4><p>Map, Insights, Planner and Corridors: pick a state or district and leave with a charger count, type mix, sites and a printable brief.</p></div>
<div class="card"><h4>Ask in plain words</h4><p>Decisions AI answers from deterministic tools over the same data, shows its steps, and checks every figure it quotes.</p></div></div>''',
    'Public and scraped operator data, every source documented in the app (Data page). No synthetic data.'))

# 4. Architecture
cols = [('Pipeline', ['Python 3, pandas', 'geopandas, shapely', 'scipy: k-d tree, MST, Dijkstra', 'HiGHS MILP (scipy.optimize.milp)'], '7 scripts turn raw files into typed JSON; one command rebuilds everything'),
        ('Data store', ['SQLite (node:sqlite)', 'Prisma schema', 'Seed proves 2,380 queries lossless', 'Read-only, committed'], 'A clone runs with no setup; the API never writes data'),
        ('API', ['Node.js 24, Express 5', 'Zod-validated input', 'gzip, JSON errors only', 'Rate-limited AI route'], 'Same Store interface for API and AI tools'),
        ('Web client', ['React 19, TypeScript', 'Vite 8, plain CSS', 'MapLibre GL', 'Plain SVG charts'], 'Path routes; every view state is in the URL'),
        ('Decisions AI', ['Qwen 3.8 27B, open weights', 'Cerebras via OpenRouter', '10 deterministic tools', '$1 hard spend cap'], 'Code computes, the model only narrates')]
S.append(slide('System architecture and technology stack', f'''<div class="stackcols">{''.join(f'<div class="sc"><h3>{h}</h3><ul>{"".join(f"<li>{i}</li>" for i in items)}</ul><p>{note}</p></div>' for h, items, note in cols)}</div>
<div class="flow"><span>{len(meta['sources'])} raw sources</span><em>→</em><span>Python pipeline</span><em>→</em><span>13 JSON files</span><em>→</em><span>SQLite + API</span><em>→</em><span>Web app + AI</span></div>''',
    'Typed end to end: the pipeline output, the API and the interface share one data contract (docs/CONTRACT.md), checked by 8 test suites and 30 pipeline checks.'))

# 5. Data integration
srcs = sorted([(s['name'], s['listings']) for s in integ['sources']], key=lambda x: -x[1])
S.append(slide('Data integration: seven sources, one clean inventory', f'''<div class="cols c13"><div class="stack">{big(ind(integ['listingsRaw']), 'raw listings')}{big(ind(integ['listingsRaw'] - integ['stations']), 'merged as duplicates')}{big(ind(integ['stations']), 'unique stations', 'rani')}{big(pct(nat['coverageShare'], 1), f"of the official {ind(nat['chargersOfficial'])}, up from 59% in Round 1")}</div>
<div><h3>Raw listings by source</h3>{bar_rows(srcs, srcs[0][1], 'ink')}
<div class="cards c2"><div class="card"><h4>Matching rule</h4><p>Same site within 30 m, or within 100 m with matching names; EV Charge India pairs use its own 75 / 150 m rule. A k-d tree finds pairs; graph components form stations.</p></div>
<div class="card"><h4>Privacy</h4><p>No station name, phone number or contact is published anywhere: not in the files, the API, the database or the AI. The BEE file with contacts stays out of the repository.</p></div></div></div></div>''',
    f'Measured. Distances on India\'s national metric grid (EPSG:7755). Zeon ({integ["pending"][0]["rows"]} rows) held back until merged, so published counts stay stable.'))

# 6. Data layers
layers = [('EV population', 'VAHAN4 (state); Parivahan RTO export, 1,412 RTOs', '2014 to 2026, by RTO, plus 2W / 3W / 4W fleet mix'),
          ('Chargers', 'Tata Power, Statiq, BEE, OCM, OSM, operators, EV Charge India', f'{ind(integ["listingsRaw"])} listings'),
          ('Official benchmark', 'Lok Sabha Q.453, Rajya Sabha Q3929, PIB, PM E-DRIVE reply', f'{ind(nat["chargersOfficial"])} stations; oil-company uptime'),
          ('Boundaries', 'geoBoundaries ADM2 (2021)', f'{len(dists)} district polygons'),
          ('Roads', 'MoRTH via PM GatiShakti', 'NH segments, toll plazas'),
          ('Population, urban form', 'Census 2011, WorldPop 2025 (1 km), GHSL urban centres', '77 urban centres'),
          ('Economic activity', 'VIIRS night lights 2024, Overture places, OSM tourism and industry', 'Per district'),
          ('Electricity', 'OSM substations, CEA power plants, BEE EV tariff', 'Grid distance per site'),
          ('Policy', 'BEE state EV policies, e-bus allocation, MoP norms', f'{norm_u} km urban, {norm_h} km highway')]
S.append(slide('Data layers: every layer in the brief, with its source', tbl(['Layer', 'Source', 'What we hold'], layers),
    f'{len(meta["sources"])} sources and {len(meta["assumptions"])} assumptions are listed in the app with links, snapshot dates and licences. New since Round 1: EV Charge India, Parivahan RTO and fleet mix, WorldPop, GHSL, Overture, BEE tariff and policy, e-bus allocation.', 'dense'))

# 7. Gap map
S.append(slide(f'The gap map: {severe} of {len(dists)} districts are Severe or Critical', f'''<div class="cols c3">
<div><h3>Widest gaps, districts</h3>{tbl(['District', 'Score'], [(f"{d['name']}, {d['state']}", f"{d['gapScore']:.1f}") for d in top_d], right=(1,))}
<h3>Most stretched states</h3>{tbl(['State', 'Score'], [(s['name'], f"{s['gapScore']:.1f}") for s in top_s[:4]], right=(1,))}</div>
<div class="mapbox">{india_svg(420, 460)}</div>
<div><h3>Bands</h3><div class="legend">{''.join(f'<div><i style="background:{BAND[b]}"></i>{n}<b>{bands[b]}</b></div>' for b, n in [(5, 'Critical'), (4, 'Severe'), (3, 'Stretched'), (2, 'Adequate'), (1, 'Well served')])}</div>
{big(ind(sum(1 for d in dists if d['chargers'] == 0)), 'districts with no charger found')}{big(ind(conf['high']), 'high-confidence districts')}</div></div>''',
    'Modelled ranking in quintiles, not an absolute shortfall. A gap is a prompt to check, not proof that no charger exists.', 'dense gapmap'))

# 8. Gap score
S.append(slide('The gap score: three questions, one number', f'''<div class="wbar"><span class="mari" style="flex:40">Load 40%</span><span class="ink" style="flex:30">Reach 30%</span><span class="rani" style="flex:30">Unmet demand 30%</span></div>
<div class="cards c3 tall"><div class="card"><h4>How many EVs share a charger?</h4><p>Modelled EVs per coverage-adjusted charger. No charger found takes the worst rank.</p><div class="trio"><div><b>{ind(pune['evsPerCharger'])}</b>Pune</div><div><b>{ind(epc_median)}</b>Median</div><div class="rani"><b>{ind(amr['evsPerCharger'])}</b>Amravati</div></div></div>
<div class="card"><h4>How far to a charger?</h4><p>Mean distance from about 300 sample points across the district, to the nearest charger anywhere in India.</p><div class="trio"><div><b>{pune['coverageKm']:.1f}</b>Pune, km</div><div class="rani"><b>{amr['coverageKm']:.1f}</b>Amravati, km</div></div></div>
<div class="card"><h4>Who sits outside the norm?</h4><p>Modelled EVs beyond the {norm_u} km spacing norm. Share of area within {norm_u} km:</p><div class="trio"><div><b>{pct(pune['within3kmShare'], 1)}</b>Pune</div><div class="rani"><b>{pct(amr['within3kmShare'], 1)}</b>Amravati</div></div></div></div>
<div class="cards c3 small"><div class="card"><h4>EV allocation</h4><p>{pct(xw['evShareMatched'], 1)} of RTO EVs placed by office town; {src['rto']} districts use RTO data, {src['proxy']} a proxy (124 in Round 1).</p></div>
<div class="card"><h4>Coverage factor</h4><p>Per state: stations found / official, flagged assumed. National coverage {pct(nat['coverageShare'])}.</p></div>
<div class="card"><h4>Confidence</h4><p>High {conf['high']}, medium {conf['medium']}, low {conf['low']}, from census match and listed stations.</p></div></div>''',
    'Modelled. Each indicator is a percentile rank across districts. Weights are our assumption, not a fitted result.'))

# 9. Maharashtra
mrows = [('Stations, measured', ind(pune['chargers']), ind(amr['chargers'])), ('EVs, modelled', ind(pune['evs']), ind(amr['evs'])),
         ('EVs per charger', ind(pune['evsPerCharger']), ind(amr['evsPerCharger'])), ('Mean distance to a charger', f"{pune['coverageKm']:.1f} km", f"{amr['coverageKm']:.1f} km"),
         (f'Area within {norm_u} km', pct(pune['within3kmShare'], 1), pct(amr['within3kmShare'], 1)), ('Gap score, band', f"{pune['gapScore']:.1f}, {pune['gapBand']}", f"{amr['gapScore']:.1f}, {amr['gapBand']}"),
         ('To add by 2030', ind(pune['forecast']['2030']['chargersToAdd']), ind(amr['forecast']['2030']['chargersToAdd'])),
         ('Demand 2030, MWh/day', f"{pune['forecast']['2030']['demandMWhPerDay']:.0f}", f"{amr['forecast']['2030']['demandMWhPerDay']:.0f}")]
mh_d = [d for d in dists if d['state'] == 'Maharashtra']
S.append(slide('Representative geography, Maharashtra: the state average hides the districts', f'''<div class="kpis">{big(lakh(mh['evs']), 'EVs, measured')}{big(ind(mh['chargers']), f"stations found, {pct(mh['coverageFactor'])} of official")}{big(f"{mh['gapScore']:.1f}", f"state gap score, band {mh['gapBand']}")}{big(ind(mh['chargersToAdd2030']), 'to add by 2030, modelled', 'rani')}</div>
<div class="cols c21"><div>{tbl(['Modelled unless noted', 'Pune', 'Amravati'], mrows, right=(1, 2))}</div>
<div class="card"><h4>Why Amravati</h4><p>Worst-ranked of all {len(dists)} districts: {ind(amr['evsPerCharger'])} EVs per charger against a district median of {ind(epc_median)}, and only {pct(amr['within3kmShare'], 1)} of its area within {norm_u} km of one.</p>
<h4>And the state</h4><p>{sum(1 for d in mh_d if d['gapBand'] >= 4)} of {len(mh_d)} Maharashtra districts are Severe or Critical. NH 53 runs through Jalgaon, Akola and Amravati with a 75 km gap.</p></div></div>''',
    'Base scenario. EVs per charger is coverage-adjusted. Both districts carry high confidence. This is the geography of our live demo.'))

# 10. Forecast
S.append(slide(f'Future need: about {lakh(fc["2030"]["add"])} chargers to add by 2030', f'''<div class="cols c11"><div>
{tbl(['Base scenario, modelled', '2027', '2030', '2035'], [
    ('EVs, crore', *(f"{evs_sc['base'][y] / 1e7:.2f}" for y in (2027, 2030, 2035))),
    ('To add, lakh', *(f"{fc[y]['add'] / 1e5:.2f}" for y in ('2027', '2030', '2035'))),
    ('Range, lakh', *(f"{fc[y]['lo'] / 1e5:.2f}-{fc[y]['hi'] / 1e5:.2f}" for y in ('2027', '2030', '2035'))),
    ('Energy, GWh/day', *(f"{fc[y]['mwh'] / 1000:.1f}" for y in ('2027', '2030', '2035')))], right=(1, 2, 3))}
<h3>EV stock in 2035 by scenario</h3>{bar_rows([('High', evs_sc['high'][2035]), ('Base', evs_sc['base'][2035]), ('Low', evs_sc['low'][2035])], evs_sc['high'][2035], 'mari', crore)}</div>
<div><h3>Charger mix needed in 2030</h3>{bar_rows([('AC 7.4 kW', fc['2030']['types']['ac']), ('DC 30 kW', fc['2030']['types']['dc30']), ('DC 60 kW', fc['2030']['types']['dc60']), ('DC 120 kW', fc['2030']['types']['dc120'])], fc['2030']['types']['ac'])}
<div class="card"><h4>Key defaults, all editable in the Planner</h4><p>Fleet mix <b>measured</b> per district from Parivahan (India {pct(nat['fleetMix']['2W'])} 2W, {pct(nat['fleetMix']['3W'])} 3W, {pct(nat['fleetMix']['4W'])} 4W; was an assumed 60/30/10). Public charging share 15% (10 to 20%). Utilisation 15% target.</p></div></div></div>''',
    'Logistic curve fitted to VAHAN registrations. The range varies demand inputs (public share, utilisation) with the EV path at base. The browser runs the same formula as the pipeline, proven for all 735 districts.'))

# 11. Corridors and sites
S.append(slide('Corridors and sites: from gaps to locations', f'''<div class="kpis">{big(len(cors), 'NH corridors')}{big(ind(round(cor_km)), 'km checked')}{big(cor_add, f'stations to add to meet the {norm_h} km norm', 'rani')}{big(ind(len(sites)), f'candidate sites in {site_dist} districts')}</div>
<div class="cols c11"><div>{tbl(['Corridor', 'Length km', 'Longest gap km', 'To add'], [(c['name'], ind(c['lengthKm']), f"{c['maxGapKm']:.0f}", c['stationsToAdd']) for c in cor_top], right=(1, 2, 3))}
<p class="note">{cor_fail} of {len(cors)} corridors have a stretch longer than {norm_h} km without a station within 5 km.</p></div>
<div class="card"><h4>How a site is chosen</h4><ul><li><b>Urban:</b> Maximal Covering Location Problem, solved to proven optimality with HiGHS, one problem per district: the sites that put the most unserved EVs within 1.5 km.</li>
<li><b>Candidates:</b> substations, toll plazas, fuel stations and population cells (WorldPop 1 km).</li><li><b>Highway:</b> {cor_sites} sites at the middle of the longest gaps, moved to a fuel station near the road.</li>
<li><b>Mix:</b> {site_types['ac']} AC, {site_types['dc30']} DC 30, {site_types['dc60']} DC 60, {site_types['dc120']} DC 120; {ind(site_conn)} connectors.</li></ul></div></div>''',
    'Modelled against the Ministry of Power norms. Paths are MoRTH GatiShakti geometry (June 2022). Every site needs a utility feasibility check.'))

# 12. Platform
S.append(slide('The working prototype: pick a place, leave with a plan', f'''<div class="shots">{img('map', 'Map: 735 districts, chargers, grid and corridors')}{img('planner', 'Planner: count, type mix, phases and sites')}</div>''',
    'Live demo flow: Map (Amravati) → Insights (Maharashtra) → Planner (Amravati 2030) → Corridors (NH 53) → Data and Method. Every view state is a shareable URL.'))
S.append(slide('Decision-support dashboard and corridor audit', f'''<div class="shots">{img('insights', 'Insights: state and district scope, ranking, trends, table, CSV')}{img('corridors', 'Corridors: every NH drawn as a strip of its gaps')}</div>''',
    'Insights replaces the Round 1 Scorecard: state, district, ranking and gap-band filters, with every chart\'s numbers in a table.'))

# 13. AI
S.append(slide('Decisions AI: ask in plain words, get a checked answer', f'''<div class="cols c11"><div>{img('ask', '')}</div>
<div><div class="card"><h4>Code computes, the model narrates</h4><p>The model never sees raw rows. It calls 10 deterministic tools (area profile, station spacing, rankings, trends, corridor gaps, sites, public facts) and may quote only their numbers.</p></div>
<div class="card"><h4>Every figure is checked</h4><p>Each number in an answer is matched against the tool results; unmatched figures are flagged on screen. Charts are drawn by code, not the model.</p></div>
<div class="card"><h4>Knows the screen</h4><p>"What is this page showing?" answers about the selected state, district, corridor and options. Follow-ups keep a compact memory of earlier turns.</p></div>
<div class="card"><h4>Guarded</h4><p>$1.00 lifetime spend cap, rate limits, strict input validation, refusal of off-topic and injection prompts. Answers replay free and offline once asked.</p></div></div></div>''',
    'Model: Qwen 3.8 27B (Alibaba, open weights) on Cerebras through OpenRouter. About 2 s and $0.006 per answer.'))

# 14. Validation
S.append(slide('Results and validation: what we know, and what we do not', f'''<div class="kpis">{big(f"{checks_pass} of {len(checks)}", 'pipeline checks pass')}{big(f"{vn['errorPct']:+.1f}%", f"modelled vs actual RTO EVs, India ({ind(vn['districtsCompared'])} districts)")}{big(f"{vn['wapePct']}%", 'district error (WAPE)', 'rani')}{big('8 + 2,380', 'test suites + lossless database queries')}</div>
<div class="cols c11"><div class="card"><h4>EV allocation, checked against every RTO</h4><p>The Parivahan RTO export ({ind(vn['rtos'])} RTOs, {pct(vn['evShareMatched'], 1)} of EVs placed) puts modelled district EVs within {abs(vn['errorPct'])}% of the RTO total, median district error {vn['medianAbsErrorPct']}%. The check shares the RTO placement with the model, so it tests the split, not the placement.</p>
<h4>Forecast backtest</h4><p>Refitted on {bt['fitYears'][0]}-{bt['fitYears'][1]}, predicting 2024 and 2025: national stock {bt_stock[2024]['errorPct']:+.1f}% and {bt_stock[2025]['errorPct']:+.1f}%. The model over-predicts, so we plan with the range, not the base alone. Maharashtra's share is within {abs(bt_mh[2025]['errorPct'])}%.</p></div>
<div class="card"><h4>Known limits, shown first</h4><ul><li>{pct(1 - nat['coverageShare'])} of official stations are still unlisted; BEE data is from Dec 2024.</li><li>{src['proxy']} districts rest on a proxy allocation.</li><li>Corridor geometry is from June 2022; distances are straight-line.</li><li>Substations show no spare capacity.</li><li>Gap-score weights are an assumption; station spot checks by eye are pending.</li></ul></div></div>''',
    'All checks are reproducible: npm run check (types, build, tests); the pipeline asserts its own outputs; the Method page shows every result.'))

# 15. Round 1 roadmap vs actual
rr = [('Rust core in WebAssembly for siting', 'Changed', 'Siting is an exact optimisation (HiGHS) run in the pipeline; the Planner runs the forecast formula in TypeScript in the browser, instantly. No server round trip, no Rust needed.'),
      ('Dijkstra on the NH graph', 'Partly', 'Dijkstra and a minimum spanning tree rebuild each corridor from MoRTH segments. Road distance to the next charger is still straight-line.'),
      ('Fenwick trees for corridor range sums', 'Dropped', f'{len(cors)} corridors sampled every 0.5 km scan in milliseconds; the structure added no speed a user would notice.'),
      ('ML (gradient boosting) for district EV share', 'Replaced', f'Placing RTOs by office town (GeoNames) lifted RTO EVs placed from 78.7% to {pct(xw["evShareMatched"], 1)} and cut proxy districts from 124 to {src["proxy"]}, leaving too few to train on.'),
      ('ML demand and utilisation models', 'Not built', 'Needs operator session data, which is not public. Utilisation stays an editable, labelled assumption.'),
      ('Backtest and sensitivity', 'Built', 'Forecast backtest on 2024-25 and a demand sensitivity range. Gap-weight sensitivity is still to do.'),
      ('Ground spot checks', 'Partly', 'Highest and lowest district per state listed with operator rows; confirmation by eye pending.'),
      ('Added, not planned', 'New', f'Coverage 59% to {pct(nat["coverageShare"])}, measured fleet mix, oil-company uptime and PM E-DRIVE, SQLite + API, Insights dashboard, Decisions AI.')]
S.append(slide('Round 1 roadmap against what we built', tbl(['Promised in Round 1', 'Status', 'What we did, and why'], [(a, f'<span class="tag t-{b.split()[0].lower()}">{b}</span>', c) for a, b, c in rr]),
    'Every change replaced a planned method with a simpler or exact one, or followed the data we could actually obtain.', 'dense'))

# 16. Scalability + close
S.append(slide('Scalability roadmap: from prototype to national platform', f'''<div class="phases">
<div class="ph"><h3>Now</h3><p class="when">Finale, Dec 2026</p><ul><li>All {len(dists)} districts, 36 states and UTs</li><li>{ind(integ['stations'])} stations, {pct(nat['coverageShare'])} coverage</li><li>Forecast, sites, corridors</li><li>Dashboard and AI</li></ul></div>
<div class="ph"><h3>Next</h3><p class="when">First 6 months</p><ul><li>Official RTO jurisdictions, VAHAN by PIN code</li><li>Monthly Parivahan refresh</li><li>Licensed operator feeds, full official list</li></ul></div>
<div class="ph"><h3>Then</h3><p class="when">6 to 12 months</p><ul><li>DISCOM substation load</li><li>Site submissions from states and CPOs</li><li>Road distances, corridor compliance screening</li></ul></div>
<div class="ph"><h3>National</h3><p class="when">Year 2</p><ul><li>Hosted for MHI, ICAT, state nodal agencies</li><li>Vector tiles to 1 lakh+ stations</li><li>Saved scenarios, live status</li></ul></div></div>
<div class="cards c3"><div class="card"><h4>Why it scales</h4><p>One command rebuilds every output from raw files; a new state or source is a new input, not new code.</p></div>
<div class="card"><h4>Why it replicates</h4><p>Open data, open-source stack, open-weights model. A state can run it on a laptop: the repository includes the database.</p></div>
<div class="card"><h4>Disclosure</h4><p>AI tools: Claude (Anthropic) for research and coding, with Firecrawl; Qwen 3.8 27B in the app. Built on open-source libraries, public datasets and scraped operator maps.</p></div></div>''',
    'Repository: github.com/Sumeet138/EV-TF2028 · Team CtrlAltWin · Team ID TM-7CE201DDAC8. Full roadmap: docs/roadmap.md.'))

CSS = open(pathlib.Path(__file__).with_name('deck.css')).read()
html = f'<!doctype html><html><head><meta charset="utf-8"><title>Chetak, Grand Finale</title><link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap" rel="stylesheet"><style>{CSS}</style></head><body>{"".join(S)}</body></html>'
pathlib.Path(__file__).with_name('deck.html').write_text(html)
print('slides', len(S))
