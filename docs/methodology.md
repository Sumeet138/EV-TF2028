# Methodology

How Chetak turns public data into district gaps, a 2030 need and recommended sites. Every figure here comes from a file in the repo; the file is named next to it. The full list of assumptions, with their sources and kind (measured, modelled, assumed, norm), is in `client/public/data/meta.json` and on the app's Method page.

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
| EV Charge India merged dataset (ev.reclaim.city; ChargeZone, Ather Grid, Bolt.Earth, Jio-bp, MG eHUB, Kia/Numocity, KSEB and others) | 30,568 | 2026-12-01 | ODbL 1.0 |
| OpenStreetMap (`amenity=charging_station`) | 611 | 2026-10-29 | ODbL |
| Zeon locator (pending, not counted) | 504 | 2026-10-30 | Scraped from public site |

The BEE file holds contact names and phone numbers. It is git-ignored and never published. The app's download and `/api/chargers` carry only id, position, source, operator, charger type and district (`docs/CONTRACT.md`). No published file carries a station name: `chargers.json` keeps an empty name slot on every row, and `data/processed/chargers_clean.csv` an empty name column, because listings can name a person or carry a phone number. The EV Charge India copy in `data/raw/` is written by `scripts/fetch_ev_charge_india.py`, which drops its phone, URL and address columns and its 33 private sites.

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
| EV fleet mix by vehicle category, 2014-2026 (RTO level in 6 states, state level in 30) | Parivahan analytics dashboard (manual export, 16 Dec 2026) | Govt open data |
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

1. 69,392 listings were collected from seven sources.
2. Points outside India were dropped: 69,380 listings remain.
3. Listings were merged into 45,361 stations.

**Rule.** Two listings are the same station when they are within 30 m, or within 100 m and their names match (one name's words contain the other's, or name similarity of 0.6 or more). A pair with an EV Charge India station uses that dataset's own rule: within 75 m, or within 150 m with matching names. Two EV Charge India stations never merge, because its makers already deduplicated them. Linked listings merge into one station. Its name and position come from the first source in this order: Tata Power, Statiq, BEE, OCM, operator locators, EV Charge India, OSM.

| Source | Listings | Stations it appears in | Stations it leads |
|---|---:|---:|---:|
| Tata Power | 2,572 | 2,415 | 2,415 |
| Statiq | 8,164 | 7,414 | 7,332 |
| BEE | 25,202 | 21,439 | 19,342 |
| OCM | 1,872 | 1,718 | 900 |
| Operators | 403 | 361 | 166 |
| EV Charge India | 30,568 | 30,126 | 15,199 |
| OSM | 611 | 523 | 7 |

EV Charge India adds 14,938 stations no other source lists, and confirms 15,188 we already had.

**Distances** are measured on India's national metric grid (EPSG:7755, good to about 2%). An earlier local formula sheared north-south offsets (100 m due north read as 118 m in Delhi); fixing it merged 55 more duplicates and moved the 5 km corridor buffer and 1.5 km site radius to true distances.

**Coverage.** 45,361 of 52,718 official = 86.0%. Per state, `coverageFactor = min(1, found / official state count)`, floored at 0.1. The official state count uses the 29 Jul 2026 annexure for 16 states (41,238) and the Dec 2025 state totals scaled by 1.920 for the other 20, so states sum to 52,718. Adjusted chargers = found / coverage factor.

**Low-coverage flag.** A state with a coverage factor under 40% gets `coverageLow: true` in `states.json`. Since the EV Charge India merge no state is under 40%; the lowest are Ladakh 48%, Lakshadweep 52%, Sikkim 61% and Telangana 62%. A flagged state's found counts are the least complete, so its gap scores lean most on the coverage adjustment. The flag adds no model step.

## 4. EV allocation (modelled)

Source: `meta.json` `ev-alloc`, `rto-crosswalk`; `02_gap.py`.

VAHAN gives EVs (ELECTRIC(BOV) + PURE EV) by state only. Each state's total is split into districts:

- **Proxy weight.** `0.4 x (2W + car households) + 0.3 x power-parity households + 0.3 x VIIRS night lights`, as a share of the state.
- **Districts with no RTO office** (30) take their proxy share of the state total and are flagged `evsSource: proxy`. Their vehicles are registered at an RTO in another district.
- **Districts with an RTO** (705) split the rest. Share `m` = placed RTO EVs / all RTO EVs in the state (2022-2026) follows each district's RTO registrations; the rest (`1 - m`) follows the proxy.

District sums equal VAHAN state totals exactly.

**Crosswalk (RTO to district).** `02_gap.py`, `scripts/build_rto_offices.py`. 1,377 RTOs are placed in 2021 districts, most trusted method first:

| Method | RTOs | Share of RTO EVs |
|---|---:|---:|
| RTO carries a district's name (exact) | 552 | 56.9% |
| Listed alias of a district name | 19 | 8.9% |
| Placed by hand (`data/raw/rto/rto_manual_placements.csv`, one reason per row) | 63 | 2.6% |
| Office town found in the GeoNames gazetteer inside the state, whole name | 469 | 18.3% |
| Office town, spelling variant (similarity 0.86 or more, towns only) | 94 | 5.0% |
| A district name sits inside the RTO name | 29 | 4.3% |
| Office town, part of the RTO name (a town of 5,000+ people) | 29 | 2.7% |
| Office town, a smaller place whose name is unique in the state | 64 | 0.9% |
| Fuzzy district name (0.8 or above) | 13 | 0.3% |
| Not placed (statewide units such as Delhi's taxi and auto units, and small offices the gazetteer lacks) | 45 | 0.2% |

96.7% of RTOs and 99.8% of RTO EVs are placed (before the office-town step: 51% and 79%). An office town is put in the district polygon that holds its GeoNames point (CC BY 4.0).

**How reliable is the office-town step?** It was checked on the 509 RTOs that carry a district's name and were also found in the gazetteer, where the right district is known. A whole-name match agrees with it 98.9% of the time (440 RTOs), a part-name match 85% (48), and a place under 5,000 people about half the time, so small places are used only when the name is unique in the state. Three wrong spelling matches found by eye are blocked (Chintoor, Singroli, SBS Nagar). No official RTO-to-district list was used, and an office town is not a jurisdiction: Vashi (MH43) is placed in Mumbai Suburban though it serves Navi Mumbai.

A vehicle counts where it is registered, not where it charges. District EVs show registration, not charging demand.

## 5. Gap score (modelled)

Source: `meta.json` `gap-score`, `coverage-km`; `02_gap.py`.

```
gap score = 100 x ( 0.4 x pct-rank(EVs per adjusted charger)
                  + 0.3 x pct-rank(mean distance to nearest charger, km)
                  + 0.3 x pct-rank(modelled EVs outside 3 km of a charger) )
```

- Percentile ranks are across all 735 districts. A district with no chargers takes the worst rank on the first term.
- Weight sensitivity (Method page, recomputed live from `districts.json` by `client/src/lib/sensitivity.ts`): moving each weight up or down 20% keeps at least 89% of districts in their band (93% on average), no district moves more than one band, and 136 of the 147 Critical districts stay Critical in all six runs.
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
| Fleet mix 2W / 3W / 4W | Measured per district (below). National 57.4% / 35.0% / 7.6% |
| km per day 2W / 3W / 4W | 30 / 80 / 40 |
| kWh per 100 km 2W / 3W / 4W | 3.5 / 8 / 15 |
| Public charging share of energy | 15% (range 10-20%) |
| Utilisation (energy, share of 16 h at rated power) | 4.5% (2025), 6.6% (2027), 9.8% (2030), 15% (2035) |
| Operating hours | 16 per day |
| Rated power AC / DC30 / DC60 / DC120 | 7.4 / 30 / 60 / 120 kW |
| Type mix, urban | AC 35 / DC30 35 / DC60 20 / DC120 10% |
| Type mix, rural | AC 45 / DC30 40 / DC60 12 / DC120 3% |
| Connectors per station | 2.1 |

**Fleet mix (measured).** Energy per EV depends on the mix of two-, three- and four-wheelers, so each district carries its own measured mix in place of the earlier national assumption of 60 / 30 / 10 (`meta.json` `fc_mix`, `fc_mix_classes`, `fc_typemix_mix`; `03_forecast.py` `fleet_mix()`; `data/processed/fleetmix.json`).

- *Source.* Parivahan analytics, Vahan Public Report: Y = RTO or State, X = Vehicle Category Group, fuel ELECTRIC(BOV) + PURE EV, calendar years 2014-2026, exported 16 Dec 2026. RTO level for Uttar Pradesh, Karnataka, Delhi, Gujarat, Rajasthan and Tamil Nadu; state level for the other 30, because RTO-level queries for them timed out.
- *Classes.* 2W = Two Wheeler; 3W = Three Wheeler; 4W = Four Wheeler + Goods Vehicle (assumed: electric goods vehicles are mostly light, e-LCV, 4W-class). Left out of the public-charging mix: Bus (buses charge at depots), Public Service Vehicle, Ambulance/Hearses, Construction Equipment, Special Category, Tractor, Trailer. They are 0.23% of all EVs nationally (22,758 buses). The portal's Total counts a bus twice, because a bus is also a Public Service Vehicle (Maharashtra's Total exceeds its fuel-export EV count by exactly its buses), so all EVs = the sum of the columns minus Bus.
- *Districts.* In the six RTO-level states, RTOs are placed in districts with the same crosswalk and office-town placement as the RTO check (`common.rto_district_map`); a district with no placed RTO, or under 200 counted EVs, takes its state mix. In the other 30 states every district takes its state mix; a state under 200 EVs (Sikkim, Ladakh, Nagaland, Lakshadweep) takes the national mix. Result: 218 districts from their own RTOs, 499 from their state, 18 from the national mix (`fleetMixSource`).
- *Spread.* States run from 4% two-wheelers (Tripura, 95% three-wheelers) to 99% (Mizoram). Maharashtra is 83.7 / 5.45 / 10.85, Uttar Pradesh 23.9 / 73.45 / 2.65. Energy per EV a day, before the 15% public share: 3.30 kWh for the national mix, 1.88 for Maharashtra, 5.11 for Uttar Pradesh, against 3.15 under the old 60 / 30 / 10.
- *Held constant.* The mix is the stock of all registrations since 2014, held constant to 2035; the mix of new sales is not modelled.
- *Type split unchanged.* The AC / DC shares still depend on urban and rural area only. No source in our data ties public charger type to vehicle class (e-rickshaws also swap batteries or charge at depots), so no rule was added: the mix moves the number of chargers, not their split.
- *Check.* Per state, the category export's EVs (all columns minus Bus) are within 0.9% of the fuel export for every state with 1,000 or more EVs; only Lakshadweep differs (131 against 176).

Chargers per type = daily public energy x type share / (power x 16 h x utilisation). A spacing floor applies: one charger per 2.6 x 3² km² of built-up area, with built-up area = urban population / 5,000 per km². Chargers to add = required - adjusted stations x 2.1.

**National result.** Chargers to add by 2030: 7,77,030 (base). Range from the sensitivity run: 3,14,434 (public 10%, utilisation 21%) to 22,56,276 (public 20%, utilisation 7.5%). The range varies demand inputs only; the EV path stays at base. Under the earlier assumed 60 / 30 / 10 mix the base was 7,30,214: the measured mix adds 6% nationally but moves need between states, down in two-wheeler states (Maharashtra 79,435 to 41,452) and up in three-wheeler states (Uttar Pradesh 1,38,794 to 2,33,087; Bihar 44,470 to 76,403).

The planner in the app runs the same formula (`client/src/lib/estimator.ts`), so a user can change the assumptions. Its fleet-mix sliders start at the selected district's measured mix, or the EV-weighted mix of the districts in a state or city; moving them sets one mix for every district in scope.


## 8. Corridors

Source: `meta.json` `corridor-*`; `04_corridors.py`; `corridors.json`.

- 18 corridors: the longest NH numbers plus major trunk routes, 28,346 km in total.
- Path: existing segments of each NH from the MoRTH/GatiShakti layer (June 2022), sampled every 2 km, joined by a minimum spanning tree across holes up to 150 km. The corridor is the tree's longest path. Lengths run about 5 to 12% below published figures for NH 44, 48 and 27.
- A charger is "near" if within 5 km of the path.
- Norm: one station every 25 km (MoP guidelines). A station on either side counts, so the count is per corridor, not per side.
- Stations to add = sum over gaps longer than 25 km of `ceil(gap / 25) - 1`. Total across the 18 corridors: 166.

## 9. Site selection

Source: `meta.json` `site-*`; `04_corridors.py`; `sites.json`.

- **Urban sites: an exact covering model.** Site choice is the Maximal Covering Location Problem (Church and ReVelle, 1974): choose at most `p` candidates so that the most unserved EVs lie within 1.5 km (half the 3 km grid) of a chosen site. It is solved to proven optimality as a mixed-integer program with the open HiGHS solver (`scipy.optimize.milp`), one problem per district, for all 439 Stretched, Severe and Critical districts.
  - *Sites scale with need.* `p` = one site per 500 chargers to add by 2030 (base forecast), no fewer than 4 and no more than 12. Pune gets 12, Nagpur 8, Amravati 4; 322 districts stay at 4. The 500 and the cap are assumed: they set how many first sites a district gets, not its total need. The budgets use the forecast with the measured fleet mix (16 Dec 2026).
  - *Demand.* The district's modelled EVs spread over WorldPop 2025 1 km cells by population. A cell within 1.5 km of a listed charger is served and carries no demand.
  - *Candidates.* OSM substations (grid proximity as a proxy for spare capacity), toll plazas, OSM fuel stations and OSM industrial areas inside the district. Equal coverage is settled in favour of a substation, then a toll plaza, fuel station, industrial area.
  - *Against the earlier greedy pick.* On the same inputs greedy covers 3,65,479 EVs and the optimal sets 3,66,207, 0.2% more: greedy was already close, so the gain is the proof of optimality and the inputs (real population cells in place of random points, four candidate kinds in place of two).
  - *What the first sites can do.* The 2,094 sites reach 3,66,207 of 54,80,404 unserved EVs in these districts (6.7%). A 1.5 km radius is small, so these are the first sites to build, not the whole need; the 2030 figures size the rest.
  - *It scales.* Each district is its own problem, so the work splits cleanly: 439 problems solve in 6 seconds on one laptop core, the largest with 2,159 variables. All 735 districts, a finer grid or more candidates stay within minutes.
- **Corridor sites.** For the 3 longest gaps on each corridor, the highway point nearest the midpoint, moved to an OSM fuel station within 300 m of the road and 2 km of the midpoint when one exists.
- **Type.** Corridor sites DC60 (DC120 where the gap exceeds 3 x 25 km). Urban sites DC30 if they cover 150 or more EVs, else AC; DC60 at a toll plaza or within 5 km of a corridor.
- **Grid readiness.** Distance to the nearest OSM substation: near within 2 km, medium within 10 km, far beyond. No data on spare capacity or voltage.
- **Context words.** Tourism sites, industrial areas, airports and power plants within 5 km are added to the site's reason. Fuel stations and industrial areas are candidates; the other layers do not change choice or rank.
- **Corridor words.** An urban site within 5 km of a corridor also names it, with that corridor's longest stretch without a listed charger and the 25 km norm (590 sites). Position, type and rank are unchanged.

Result: 2,140 sites in 447 districts: 2,094 urban (590 of them also within 5 km of a corridor) and 46 at corridor gap midpoints. The app counts all 636 sites tied to a corridor as corridor sites, and the other 1,504 as urban.

## 10. Context, population and uptime

Source: `meta.json`; `05_context.py`.

- **WorldPop 2025.** 1 km constrained raster summed per district. India total 1,45,63,74,938. Census 2011 stays in the gap score.
- **Per-capita.** Chargers per lakh people (WorldPop 2025) and per 1,000 modelled EVs. These use found stations, so they are lower bounds.
- **Urban extent.** Share of the district's GHS-SMOD 2025 cells in class 21 or above.
- **City clips.** Every GHSL urban centre in India with 10 lakh or more people in 2025 (GHS-UCDB R2024A): 77 cities, named by the UCDB main name. Each is cut to the districts holding at least 1% of its area. Two are set by hand: Pune district only (Pune) and Mumbai City plus Mumbai Suburban (Mumbai; Thane and Navi Mumbai left out). EVs inside = district EVs x the clip's share of WorldPop population. GHSL counts any dense contiguous 1 km area as an urban centre, so a few are dense rural belts named after a town (Hajipur, Maharajganj, Bibhutpur and Mehsi in Bihar), and New Delhi spans the NCR districts of Haryana and Uttar Pradesh.
- **Uptime.** Operational / installed oil-company (IOCL, BPCL, HPCL) stations per state, 1 Mar 2026. National 22,753 of 27,737 (82%). States range from 38% to 100%. It covers oil-company stations only and is used as the best public proxy.

## 11. Planner outputs

These are built in the planner (build item 5). They reuse the figures above and add no new model.

- **Fund these first.** Districts ranked by chargers to add by 2030 x gap band. The top 15 are shown with a line for their cumulative share of the national shortfall.
- **Effective chargers.** Found stations x state uptime. Labelled as oil-company stations only. Shown in Insights, district panel and brief, not used in planner maths.
- **PM E-DRIVE.** 6,562 sanctioned, 0 installed, shown in the Insights headline.
- **City scope.** Any of the 77 city clips.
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

RTO EVs (ELECTRIC(BOV) + PURE EV, 2014-2026) exported by hand from the Parivahan analytics dashboard, mapped with the crosswalk. This export is used for validation only; the model's RTO shares come from the India Data Portal file (2022-2026). Both use the same RTO placement, so this check tests the district split and the two VAHAN sources against each other, not the placement (that is checked in section 4). Error = (modelled - actual) / actual. WAPE = sum of absolute errors / sum of actuals.

| | All India | Maharashtra |
|---|---:|---:|
| RTOs | 1,412 | 58 |
| RTO EVs placed in districts | 99.8% | 100% |
| Actual EVs | 1,13,22,158 | 12,79,077 |
| Modelled EVs | 1,08,35,574 | 12,18,821 |
| Total error | -4.3% | -4.7% |
| Districts compared | 712 | 36 |
| WAPE | 5.6% | 4.7% |
| Median district error | 5.3% | 4.8% |

Maharashtra examples: Pune -4.7%, Nagpur -3.0%, Amravati -2.6%, Thane -3.2%, Gadchiroli -2.6%. Before the office-town placement the all-India WAPE was 19.4% over 610 districts and Maharashtra's 15.5% over 30, because unplaced RTOs (Vasai, Kalyan, Panvel) left their districts on the proxy. The errors that remain sit close to the -4.3% gap between the two VAHAN sources (India Data Portal against the Parivahan export). Read the drop with care: the model now rests on the same RTO placement as this check, so it shows the split is consistent, not that every RTO is in the right district.

### Station spot-check (Maharashtra)

Maharashtra: 6,505 stations found against 6,985 official (BHEL portal, 29 Jul 2026), 93.1%.

| District | Stations | Listings | Seen in 2+ sources |
|---|---:|---:|---:|
| Pune | 2,299 | 3,243 | 540 |
| Nagpur | 239 | 390 | 98 |
| Amravati | 52 | 70 | 14 |

The official figure exists only per state, so districts are compared through the state coverage share. Confirmation by eye against operator maps is pending for all three.

### Station spot-check (all states)

The same method for every state with found stations: its highest- and lowest-gap scored district (`validation.json` `spotCheckStates`). 70 districts in 36 states; Chandigarh and Lakshadweep have one scored district each. Each row gives stations found, the district's share of the official state count, and the raw rows of the scraped Tata Power and Statiq maps inside the district (479 of 2,572 Tata Power rows and 741 of 8,164 Statiq rows fall in these districts). The official count is the 29 Jul 2026 annexure where it lists the state, else the 16 Dec 2025 state total.

| State | High-gap district: stations (Tata Power / Statiq rows) | Low-gap district: stations (Tata Power / Statiq rows) |
|---|---|---|
| Maharashtra | Amravati: 52 (2 / 7) | Mumbai Suburban: 600 (276 / 40) |
| Karnataka | Dharwad: 85 (4 / 15) | Bangalore Rural: 340 (3 / 61) |
| Uttar Pradesh | Bahraich: 18 (0 / 2) | Baghpat: 27 (1 / 4) |
| Telangana | Sangareddy: 104 (10 / 29) | Jangaon: 29 (1 / 4) |

Confirmation by eye is pending for all 70.

### National coverage of the checks

`national.json` `nationalCoverage`, shown on the Data page:

| | Count |
|---|---:|
| States and UTs with RTO data | 36 |
| States validated (the crosswalk places at least 50% of their RTO EVs in districts) | 36 |
| Cities covered (GHSL urban centres of 10 lakh or more) | 77 |
| Districts spot-checked | 70 (36 states) |
| Low-coverage states (under 40%) | 0 |

### Crosswalk note

96.7% of RTOs and 99.8% of RTO EVs are placed in a district (method table in section 4). Known failure modes:

- An RTO named for a town is placed by its office town, which is not its jurisdiction: Vashi (MH43) and Borivali (MH47) fall in Mumbai Suburban.
- Statewide units have no home district and stay unplaced (Delhi's taxi and auto units, Haryana's head office): 0.2% of RTO EVs.
- Fuzzy district names are the last resort (13 RTOs, 0.3% of RTO EVs). The earlier errors are fixed: MH41 Malegaon is now in Nashik by office town, OD25 Nayagada in Nayagarh by hand.
- One RTO can serve parts of two districts, and districts carved out after 2011 share the parent's RTO.

### Boundary note

Two 2021 polygons are named Balrampur. Census 2011 has that name only in Uttar Pradesh, so both were first put there; the one at 23.6°N, 83.4°E is the Chhattisgarh district created in 2012. Step 01 now gives polygons that share a name the state most of their neighbours are in, among the states the district lists know that name in. Uttar Pradesh's Balrampur is back to its Census population (21,48,665) and the other is `chhattisgarh-balrampur`.

### Export checks

`07_export.py` runs 30 checks on every build (Method page). Examples: 735 districts and 735 polygons; district chargers sum to 45,361; state EV totals equal district totals; gap scores, bands and forecasts unchanged from the committed files (a deliberate input change, such as a new source, is accepted for one run with `EXPORT_REBASELINE=<reason>`, which the check prints); every site in a known district; no charger name holds a phone-like or 7+ digit run, and BEE, OCM, EV Charge India and OSM rows carry no name; every GHSL urban centre of 10 lakh or more has a city clip; the low-coverage flag matches the 40% threshold; every state with stations has its spot-check; fleet mix shares sum to 1 in every district, every district names its mix source, and the category export is within 2% of the fuel export per state (1,000+ EVs).

## 13. Known limits

- **Partial charger coverage.** We find 86% of official stations. Adjusted chargers and the coverage factor correct the gap score, but per-capita figures are lower bounds. The BEE snapshot is Dec 2024 and may hold closed stations.
- **District EVs are modelled.** They follow registrations at the RTOs placed in each district (99.8% of RTO EVs), scaled to the state VAHAN total. Against the Parivahan RTO export the WAPE is 5.6% all India, but that check shares the RTO placement with the model.
- **Registration is not charging.** EVs are counted at their RTO, often a dealer or fleet city.
- **RTO placement.** By district name, else by office town (GeoNames), else by hand. An office town is not a jurisdiction, one RTO can serve parts of two districts, and a district carved out after 2011 can share its parent's RTO. The 30 districts with no RTO office take a proxy share. Odisha's export uses the old OR codes, read as OD with the same numbers. The lowest state is Lakshadweep at 85% of RTO EVs placed.
- **Modelled population.** WorldPop and GHSL spread people and built-up area by a model. Mumbai City plus Mumbai Suburban get 40,46,864 people in WorldPop 2025 against 1,24,42,373 in Census 2011, so per-lakh figures there run high.
- **Census 2011** is still the base for households and the gap score proxy.
- **Forecast.** The backtest over-predicts by 47% at two years out. K is assumed. Utilisation and public share are the largest levers.
- **Fleet mix.** Measured, but by RTO in only 6 states; the other 30 use one state mix for every district. It is the stock since 2014, held constant to 2035. Three-wheelers (mostly e-rickshaws) carry the most energy per vehicle, so three-wheeler states such as Uttar Pradesh and Bihar now lead the 2030 need; how much of that energy goes through public chargers, rather than depots or swapping, is not measured.
- **Uptime** covers oil-company stations only.
- **Sites.** Coverage is straight-line distance, not by road. Demand follows where people live, not where they drive or park. The first sites (4 to 12 per district) reach about 7% of unserved EVs.
- **Grid readiness** is distance only. No substation load or spare capacity data is public.
- **Highways.** The road layer is June 2022 and has holes; bridged stretches are straight lines.
- **Boundaries** follow the official 2021 district dataset whatever the basemap shows.
