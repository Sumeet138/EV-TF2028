# Methodology

How EV Infra Map India turns public data into district gaps, a 2030 need and recommended sites. Every figure here comes from a file in the repo; the file is named next to it. The full list of assumptions, with their sources and kind (measured, modelled, assumed, norm), is in `client/public/data/meta.json` and on the app's Method page.

Numbers use Indian grouping (1,08,35,574), as the app does.

## 1. Pipeline at a glance

| Step | Script | What it does |
|---|---|---|
| 0 | `scripts/build_data_csv.py` | Builds `data/data.csv`, one long table from `data/raw/` |
| 1 | `01_integrate.py` | Puts chargers, Census and night lights onto the 2021 district polygons; deduplicates chargers |
| 2 | `02_gap.py` | Allocates state EVs to districts (modelled), measures coverage, scores the gap |
| 3 | `03_forecast.py` | National EV curve, district EVs to 2035, energy, chargers needed |
| 4 | `04_corridors.py` | Highway corridors and recommended sites |
| 5 | `05_context.py` | Adds context layers, WorldPop, GHSL, uptime, PM E-DRIVE, city clips, grid readiness |
| 6 | `06_validation.py` | Backtest, RTO check, spot-check, crosswalk note. Changes no modelled figure |
| 7 | `07_export.py` | Joins everything into `client/public/data/` and runs the validation checks |

All scripts are in `scripts/pipeline/`. The output shapes are in `docs/CONTRACT.md`.

## 2. Sources

Source list from `meta.json` (`sources`, `integration.sources`, `charger-snapshots`).

### Chargers

| Source | Listings | Snapshot | Licence |
|---|---:|---|---|
| Tata Power EZ Charge map | 2,572 | 2026-10-29 | Scraped from public map |
| Statiq map | 8,164 | 2026-10-29 | Scraped from public map |
| BEE EV Yatra snapshot | 25,202 | 2024-12 | Unclear: public GitHub copy, no licence |
| Open Charge Map | 1,872 | 2026-10-29 | CC BY 4.0 (contributor data) |
| Ola, ChargeMOD and Relux locators | 403 | 2026-10-30 | Scraped from public sites |
| OpenStreetMap (`amenity=charging_station`) | 611 | 2026-10-29 | ODbL |
| Zeon locator (pending, not counted) | 504 | 2026-10-30 | Scraped from public site |

The BEE file holds contact names and phone numbers. It is git-ignored and never published. The app's download and `/api/chargers` carry only id, position, source, operator, charger type and district (`docs/CONTRACT.md`).

### Official figures

| Figure | Value | Source |
|---|---|---|
| Public charging stations | 52,718 (21 Jul 2026) | Lok Sabha Q.453 (BHEL portal) |
| Oil-company stations | 27,737 installed, 22,753 operational (1 Mar 2026) | PIB release 2246042 |
| PM E-DRIVE public chargers | 6,562 sanctioned, 0 installed (4 Aug 2026) | Lok Sabha reply, reported by Business Standard |
| State charger counts | 268 rows | Parliament replies and PIB |

### Other layers

| Layer | Source | Licence |
|---|---|---|
| EV registrations by state, 2014-2026 | VAHAN4 dashboard (MoRTH) | Govt open data |
| EV registrations by RTO, 2022-2026 | India Data Portal VAHAN | ODC-BY |
| RTO EVs for validation, 2014-2026 | Parivahan analytics dashboard (manual export) | Govt open data |
| District polygons (2021) | geoBoundaries gbOpen IND ADM2 | ODbL |
| National highways (June 2022) | MoRTH / PM GatiShakti | CC0 (India Geodata catalogue) |
| Toll plazas | MoRTH via PM GatiShakti | CC0 |
| Population, households, vehicles | Census 2011 | Govt open data |
| Population 2025 | WorldPop R2025A, 1 km | CC BY 4.0 |
| Urban extent and city outlines | GHSL GHS-SMOD 2025, GHS-UCDB R2024A | CC BY 4.0 |
| Night lights | VIIRS 2024 | Open |
| Substations, tourism, industrial areas | OpenStreetMap | ODbL |
| Airports | HOT OSM export | ODbL |
| Power plants | CEA data via INDIAN-SHAPEFILES | Open |
| Spacing norms | MoP charging guidelines (2022, amended 2023) | Govt document |
| Basemaps | CARTO Positron, Esri World Imagery | Attribution on the map |

Download routes for git-ignored raw files are in `data/README.md`.

## 3. Integration and dedupe

Source: `meta.json` `integration`, `01_integrate.py`.

1. 38,824 listings were collected from six sources.
2. Points outside India were dropped: 38,812 listings remain.
3. Listings were merged into 31,259 stations.

**Rule.** Two listings are the same station when they are within 30 m, or within 100 m and their names match (one name's words contain the other's, or name similarity of 0.6 or more). Linked listings merge into one station. Its name and position come from the first source in this order: Tata Power, Statiq, BEE, OCM, operator locators, OSM.

| Source | Listings | Stations it appears in | Stations it leads |
|---|---:|---:|---:|
| Tata Power | 2,572 | 2,474 | 2,474 |
| Statiq | 8,164 | 7,504 | 7,460 |
| BEE | 25,202 | 21,684 | 19,767 |
| OCM | 1,872 | 1,744 | 1,036 |
| Operators | 403 | 363 | 188 |
| OSM | 611 | 544 | 334 |

**Coverage.** 31,259 of 52,718 official = 59.3%. Per state, `coverageFactor = min(1, found / official state count)`, floored at 0.1. The official state count uses the 29 Jul 2026 annexure for 16 states (41,238) and the Dec 2025 state totals scaled by 1.920 for the other 20, so states sum to 52,718. Adjusted chargers = found / coverage factor.

## 4. EV allocation (modelled)

Source: `meta.json` `ev-alloc`, `rto-crosswalk`; `02_gap.py`.

VAHAN gives EVs (ELECTRIC(BOV) + PURE EV) by state only. Each state's total is split into districts in two parts:

- **RTO part.** Share `m` = matched RTO EVs / all RTO EVs in the state (2022-2026). This part follows each district's matched RTO registrations.
- **Proxy part.** The rest (`1 - m`) follows `0.4 x (2W + car households) + 0.3 x power-parity households + 0.3 x VIIRS night lights`.

District sums equal VAHAN state totals exactly. Districts with no matched RTO are flagged `evsSource: proxy`.

**Crosswalk.** 1,377 RTOs were matched to 2021 districts by normalised name inside the state (exact, then containment, then fuzzy at 0.8 or above). 51% of RTOs and 79% of RTO EVs matched. No official RTO-to-district list was used.

A vehicle counts where it is registered, not where it charges. District EVs show registration, not charging demand.

## 5. Gap score (modelled)

Source: `meta.json` `gap-score`, `coverage-km`; `02_gap.py`.

```
gap score = 100 x ( 0.4 x pct-rank(EVs per adjusted charger)
                  + 0.3 x pct-rank(mean distance to nearest charger, km)
                  + 0.3 x pct-rank(modelled EVs outside 3 km of a charger) )
```

- Percentile ranks are across all 735 districts. A district with no chargers takes the worst rank on the first term.
- Distance: about 300 area-uniform sample points per district, to the nearest found charger anywhere in India. Not population-weighted.
- Bands are quintiles: 1 Well served, 2 Adequate, 3 Stretched, 4 Severe, 5 Critical.
- The score is a relative ranking, not an absolute shortfall.

## 6. Map: EVs against chargers

Source: `client/src/lib/bivariate.ts`.

The default map is bivariate. Districts are split into thirds twice: by modelled EVs, and by chargers found per 1,000 EVs. That gives a 3 x 3 grid. The corners have names:

| Class | EVs | Chargers per 1,000 EVs |
|---|---|---|
| Under-served | top third | bottom third |
| Ahead of demand | bottom third | top third |
| Busy | top third | top third |
| Early | bottom third | bottom third |

Why a ratio and not raw charger counts: with raw counts, large Critical districts such as Amravati and Nagpur showed as Busy, which contradicted their gap score. The gap-score map stays as the second view.

## 7. Forecast to 2035

Source: `meta.json` `fc_*`; `03_forecast.py`; `scenarios.json`; `national.json`.

**National EV curve.** A logistic `S = K / (1 + exp(-r(t - t0)))`. Its yearly flow is fitted by least squares to VAHAN registrations 2014-2025. `K` is fixed per scenario because it cannot be identified before the inflection. Stock starts from the measured end-2025 stock of 79,39,817.

| Scenario | K (saturation) | EVs 2030 |
|---|---|---:|
| Low | 5 crore | 3,10,18,943 |
| Base | 10 crore | 3,93,07,407 |
| High | 20 crore | 4,49,73,764 |

Base fit: r = 0.39, t0 = 2031.5 (`meta.json` `fc_logistic`).

**To districts.** State shares drift by 2025 momentum over 5 years (clipped 0.5 to 2). Districts drift half-way to their state population share by 2035.

**EVs to chargers.**

| Parameter | Value |
|---|---|
| Fleet mix 2W / 3W / 4W | 60% / 30% / 10% |
| km per day 2W / 3W / 4W | 30 / 80 / 40 |
| kWh per 100 km 2W / 3W / 4W | 3.5 / 8 / 15 |
| Public charging share of energy | 15% (range 10-20%) |
| Utilisation (energy, share of 16 h at rated power) | 4.5% (2025), 6.6% (2027), 9.8% (2030), 15% (2035) |
| Operating hours | 16 per day |
| Rated power AC / DC30 / DC60 / DC120 | 7.4 / 30 / 60 / 120 kW |
| Type mix, urban | AC 35 / DC30 35 / DC60 20 / DC120 10% |
| Type mix, rural | AC 45 / DC30 40 / DC60 12 / DC120 3% |
| Connectors per station | 2.1 |

Chargers per type = daily public energy x type share / (power x 16 h x utilisation). A spacing floor applies: one charger per 2.6 x 3² km² of built-up area, with built-up area = urban population / 5,000 per km². Chargers to add = required - adjusted stations x 2.1.

**National result.** Chargers to add by 2030: 7,31,524 (base). Range from the sensitivity run: 2,92,821 (public 10%, utilisation 21%) to 21,33,618 (public 20%, utilisation 7.5%). The range varies demand inputs only; the EV path stays at base.

The planner in the app runs the same formula (`client/src/lib/estimator.ts`), so a user can change the assumptions.

## 8. Corridors

Source: `meta.json` `corridor-*`; `04_corridors.py`; `corridors.json`.

- 18 corridors: the longest NH numbers plus major trunk routes, 28,205 km in total.
- Path: existing segments of each NH from the MoRTH/GatiShakti layer (June 2022), sampled every 2 km, joined by a minimum spanning tree across holes up to 150 km. The corridor is the tree's longest path. Lengths run about 5 to 12% below published figures for NH 44, 48 and 27.
- A charger is "near" if within 5 km of the path.
- Norm: one station every 25 km (MoP guidelines). A station on either side counts, so the count is per corridor, not per side.
- Stations to add = sum over gaps longer than 25 km of `ceil(gap / 25) - 1`. Total across the 18 corridors: 219.

## 9. Site selection

Source: `meta.json` `site-*`; `04_corridors.py`; `sites.json`.

- **Urban sites.** In each of the 60 districts with the worst gap score, up to 4 sites by greedy maximal coverage. Candidates are OSM substations (grid proximity as a proxy for spare capacity) and toll plazas. Demand is the district's EVs spread over up to 300 random points around its centroid. A point within 1.5 km (half the 3 km grid) of a listed charger is served.
- **Corridor sites.** For the 3 longest gaps on each corridor, the highway point nearest the midpoint, moved to an OSM fuel station within 300 m of the road and 2 km of the midpoint when one exists.
- **Type.** Corridor sites DC60 (DC120 where the gap exceeds 3 x 25 km). Urban sites DC30 if they cover 150 or more EVs, else AC.
- **Grid readiness.** Distance to the nearest OSM substation: near within 2 km, medium within 10 km, far beyond. No data on spare capacity or voltage.
- **Context words.** Tourism sites, industrial areas, airports and power plants within 5 km are added to the site's reason. They do not change choice or rank.

Result: 256 sites in 99 districts (95 on corridors, 161 urban).

## 10. Context, population and uptime

Source: `meta.json`; `05_context.py`.

- **WorldPop 2025.** 1 km constrained raster summed per district. India total 1,45,63,74,921. Census 2011 stays in the gap score.
- **Per-capita.** Chargers per lakh people (WorldPop 2025) and per 1,000 modelled EVs. These use found stations, so they are lower bounds.
- **Urban extent.** Share of the district's GHS-SMOD 2025 cells in class 21 or above.
- **City clips.** GHSL urban centre cut to Pune district (Pune) and Mumbai City plus Mumbai Suburban (Mumbai). EVs inside = district EVs x the clip's share of WorldPop population.
- **Uptime.** Operational / installed oil-company (IOCL, BPCL, HPCL) stations per state, 1 Mar 2026. National 22,753 of 27,737 (82%). States range from 38% to 100%. It covers oil-company stations only and is used as the best public proxy.

## 11. Planner outputs

These are built in the planner (build item 5). They reuse the figures above and add no new model.

- **Fund these first.** Districts ranked by chargers to add by 2030 x gap band. The top 15 are shown with a line for their cumulative share of the national shortfall.
- **Effective chargers.** Found stations x state uptime. Labelled as oil-company stations only. Shown in the Scorecard, district panel and brief, not used in planner maths.
- **PM E-DRIVE.** 6,562 sanctioned, 0 installed, shown in the Scorecard headline.
- **City scope.** Pune and Mumbai, using the city clips.
- **Printable brief.** One A4 page per district: numbers, drivers, 2030 range and type split, top sites with map links, changed assumptions and sources.

## 12. Validation

Source: `validation.json`; `06_validation.py`. None of these checks changes a modelled figure.

### Forecast backtest

The same logistic, re-fitted on 2014-2023, predicting 2024 and 2025. Error = (predicted - VAHAN) / VAHAN.

| | 2024 | 2025 |
|---|---:|---:|
| National EV stock | +16.7% | +47.0% |
| National yearly registrations | +46.0% | +118.9% |
| Maharashtra EV stock | +15.6% | +49.2% |
| Maharashtra share of national stock | -1.0% | +1.5% |

Cut at 2023, the curve expected faster growth than happened. Maharashtra's share is close, so the error sits in the national curve, not the state split. The backtest tests the method; the live fit also uses 2024 and 2025. Plan with the low to high range, not the base alone.

### Modelled district EVs against real RTO counts

RTO EVs (ELECTRIC(BOV) + PURE EV, 2014-2026) exported by hand from the Parivahan analytics dashboard, mapped with the crosswalk. Used for validation only, not in the model. Error = (modelled - actual) / actual. WAPE = sum of absolute errors / sum of actuals.

| | All India | Maharashtra |
|---|---:|---:|
| RTOs | 1,412 | 58 |
| RTO EVs placed in districts | 79% | 78% |
| Actual EVs | 1,13,22,158 | 12,79,077 |
| Modelled EVs | 1,08,35,574 | 12,18,821 |
| Total error | -4.3% | -4.7% |
| Districts compared | 610 | 30 |
| WAPE | 19.4% | 15.5% |
| Median district error | 15.4% | 20.5% |

Maharashtra examples: Pune +7.8%, Nagpur +8.7%, Amravati +14.7%, Thane +46.6%, Gadchiroli +103.8%. District actuals undercount where RTOs are unmatched (for example Vasai, Kalyan, Panvel), so some positive errors are partly a matching artefact.

### Station spot-check (Maharashtra)

Maharashtra: 4,887 stations found against 6,985 official (BHEL portal, 29 Jul 2026), 70.0%.

| District | Stations | Listings | Seen in 2+ sources |
|---|---:|---:|---:|
| Pune | 1,802 | 2,136 | 99 |
| Nagpur | 169 | 237 | 39 |
| Amravati | 35 | 40 | 2 |

The official figure exists only per state, so districts are compared through the state coverage share. Confirmation by eye against operator maps is pending for all three.

### Crosswalk note

51% of RTOs and 78.7% of RTO EVs match a district. Exact name matches carry 57% of RTO EVs. Known failure modes:

- RTOs named for a town or city zone match nothing (Vasai MH48, Srirampur MH17, Ichalkaranji MH51, Kalyan MH5, Panvel MH46).
- Renamed towns need an alias in the boundary file's spelling: MH16 Ahilyanagar is aliased to Ahmednagar, but the file spells Ahmadnagar.
- Fuzzy matching can pick the wrong district: MH41 Malegaon (Nashik) matches Jalgaon at 0.80.
- One RTO can serve parts of two districts, and districts carved out after 2011 share the parent's RTO.

### Export checks

`07_export.py` runs 20 checks on every build (Method page). Examples: 735 districts and 735 polygons; district chargers sum to 31,259; state EV totals equal district totals; gap scores, bands and forecasts unchanged from the committed files; every site in a known district.

## 13. Known limits

- **Partial charger coverage.** We find 59% of official stations. Adjusted chargers and the coverage factor correct the gap score, but per-capita figures are lower bounds. The BEE snapshot is Dec 2024 and may hold closed stations.
- **District EVs are modelled.** They are checked against RTO counts (WAPE 19.4% all India) but not built from them.
- **Registration is not charging.** EVs are counted at their RTO, often a dealer or fleet city.
- **RTO matching.** By name only. Odisha's export uses the old OR codes, which are read as the crosswalk's OD codes with the same numbers (88% of its RTO EVs placed). Goa, Meghalaya, Sikkim, Lakshadweep and Andaman and Nicobar are also at 0%. Kerala, Arunachal Pradesh, West Bengal, Himachal Pradesh and Andhra Pradesh are below 40%.
- **Modelled population.** WorldPop and GHSL spread people and built-up area by a model. Mumbai City plus Mumbai Suburban get 40,46,863 people in WorldPop 2025 against 1,24,42,373 in Census 2011, so per-lakh figures there run high.
- **Census 2011** is still the base for households and the gap score proxy.
- **Forecast.** The backtest over-predicts by 47% at two years out. K is assumed. Utilisation and public share are the largest levers.
- **Uptime** covers oil-company stations only.
- **Grid readiness** is distance only. No substation load or spare capacity data is public.
- **Highways.** The road layer is June 2022 and has holes; bridged stretches are straight lines.
- **Boundaries** follow the official 2021 district dataset whatever the basemap shows.
