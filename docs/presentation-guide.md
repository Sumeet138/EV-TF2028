# Chetak: presentation guide

A walk through every tab of the app, tied to the problem statement (PS). For each tab: what it answers in the PS, what is on screen, how to show it (clicks), how it works, what we did that is unusual, what to say, and what judges may ask.

All numbers below were checked against `client/public/data/` on 16 Dec 2026, after the pipeline re-run with the measured fleet mix. If the screen shows a different number after a data refresh, **say the number on screen**.

---

## Contents

1. [The 30-second pitch](#1-the-30-second-pitch)
2. [Problem statement cheat sheet](#2-problem-statement-cheat-sheet)
3. [Before you go on stage](#3-before-you-go-on-stage)
4. [The 4-minute demo flow (click by click)](#4-the-4-minute-demo-flow-click-by-click)
5. [Tab 1: Map](#5-tab-1-map)
6. [Tab 2: Data](#6-tab-2-data)
7. [Tab 3: Corridors](#7-tab-3-corridors)
8. [Tab 4: Planner](#8-tab-4-planner)
9. [Tab 5: Insights](#9-tab-5-insights)
10. [Tab 6: Method](#10-tab-6-method)
11. [What we built: the pipeline behind the screens](#11-what-we-built-the-pipeline-behind-the-screens)
12. [The "crazy" list: things worth bragging about](#12-the-crazy-list-things-worth-bragging-about)
13. [Number card](#13-number-card)
14. [Judge Q&A bank](#14-judge-qa-bank)
15. [Word rules and "do not say"](#15-word-rules-and-do-not-say)
16. [Fix before stage](#16-fix-before-stage)
17. [References](#17-references)

---

## 1. The 30-second pitch

> India's charger data is split across government portals, operator apps and open maps, so nobody can see whether chargers are where the EVs are. We merged seven public sources into one list of 45,361 stations (86% of the official count), set them against VAHAN registrations for all 735 districts, scored each district's gap, forecast the chargers needed by 2030, and picked candidate sites with an exact optimisation model. Every number says whether it is measured or modelled, and every assumption is on screen. We show it on Maharashtra: Pune against Amravati, the worst-served district in India.

---

## 2. Problem statement cheat sheet

The PS (Challenge 1, "EV Infra Map India") is in `docs/problem-statement.md`. Use its words on stage, then show the tab.

### PS objectives, and where we answer them

| PS objective (their words) | Our answer | Tab |
|---|---|---|
| "Integrates and maps existing public EV charging infrastructure across India" | 7 sources, 69,392 listings, merged to 45,361 stations | Data, Map |
| "Uses VAHAN vehicle registration data to assess the relationship between EV population and charging availability" | VAHAN state totals split to districts by RTO registrations; map colours EVs against chargers per 1,000 EVs | Map |
| "Identifies underserved areas and charging infrastructure gaps" | Gap score 0 to 100 for every district; highway gaps against the 25 km norm | Map, Corridors, Insights |
| "Estimates future charging infrastructure requirements across different regions" | 2027, 2030 and 2035 need by state, district, city and corridor, with a low to high range | Planner, Corridors |
| "Supports evidence-based planning by MHI, ICAT, state governments" | "Fund these first" ranking, candidate sites, one-page printable district brief, CSV and API | Planner, Insights, Data |

### PS data layers: all seven covered

| PS layer | What we used |
|---|---|
| EV population and vehicle registration | VAHAN4 by state and fuel, 2014 to 2026; India Data Portal VAHAN by RTO (1,377 RTOs); Parivahan RTO export for validation (1,412 RTOs) |
| Existing charging infrastructure | Tata Power, Statiq, BEE EV Yatra, Open Charge Map, OpenStreetMap, Ola/ChargeMOD/Relux, EV Charge India; official counts from Parliament and PIB as the check |
| Geographic and administrative boundaries | geoBoundaries ADM2 (LGD-based, 2021): 735 districts |
| Road and mobility network | MoRTH / PM GatiShakti National Highways (10,317 segments), 677 toll plazas |
| Demographic and economic activity | Census 2011, WorldPop 2025 (1 km), GHSL urban extent and urban centres, VIIRS night lights 2024 |
| Electricity infrastructure | 16,960 OSM substations, 534 power plants (CEA) |
| Supporting contextual information | OSM fuel stations (18,527), industrial areas (5,706), tourism (2,394), airports (2,710) |

### PS deliverables, and where they are

| PS deliverable | Where |
|---|---|
| Functional prototype or web platform with a unified view | The whole app (React + MapLibre, Express API) |
| Interactive national GIS map: existing chargers, coverage, gaps | **Map** tab |
| Analytical methodology document | **Method** tab + `docs/methodology.md` |
| Charger requirement estimation and recommendation module for states, districts, cities or corridors | **Planner** (states, districts, 77 cities) + **Corridors** |
| Decision-support dashboard | **Insights** tab |
| Presentation or demo video for at least one representative geography | Maharashtra demo (this guide, `docs/demo-script.md`), deck, backup video in `video/` |
| Scalability roadmap | `docs/roadmap.md` (10 steps), closing slide |

### Two PS lines to quote

- *"Where live or detailed datasets are unavailable, teams may use... synthetic datasets."* **We used no synthetic data.** Everything is public and sourced.
- *"All data sources and assumptions must be clearly documented."* The Method tab lists 29 sources and 57 assumptions, each tagged measured, modelled, assumed or norm.

---

## 3. Before you go on stage

1. `npm run build`, then `npm start`. Open `http://localhost:5050/map`.
2. Background: **Streets**. If the venue network fails, switch Background to **None**. Everything else runs offline (data is local JSON).
3. Pre-open tabs in the browser so you never type a URL live:
   - `/map?d=maharashtra-amravati`
   - `/data`
   - `/corridors`
   - `/planner?d=maharashtra-amravati`
   - `/insights`
   - `/method`
4. The backup video (`video/`) covers a full failure.
5. Zoom the browser to 100% or 110% so tables fit on a projector.

---

## 4. The 4-minute demo flow (click by click)

Geography: **Maharashtra**. Pune (best-served large district) against Amravati (worst gap score in India). NH 53 for highways.

| Time | Screen | Click | PS objective | Say (short version) |
|---|---|---|---|---|
| 0:00 | Map, Amravati open | nothing; the numbers show at once | Problem | "574 modelled EVs share each charger in Amravati, against a district median of 156." |
| 0:30 | Data | point at the funnel, click **Prepare CSV download**, open `/api/chargers` | O1 Integrate | "Seven sources, 69,392 listings, 45,361 stations. 86% of the official count." |
| 1:00 | Map | Colour by **EVs and chargers**; hover Pune, then Amravati | O2 VAHAN vs chargers | "VAHAN gives state totals. We split them by RTO registrations. Pune 116 per charger, Amravati 574." |
| 1:20 | Method, Validation | scroll to "District EVs against RTO registrations" | O2 trust | "Checked against real RTO counts: 5.6% error all India, 4.7% in Maharashtra." |
| 1:40 | Map | Colour by **Gap score**; read Amravati's drivers | O3 Gaps | "Gap score 89.8, worst in India. 13.6 km to the nearest charger on average." |
| 2:00 | Corridors | pick **NH 53** in Corridor | O3 Highway gaps | "1,722 km, longest gap 75 km against a 25 km norm, 8 stations to add." |
| 2:10 | Map | Layers: **Candidate sites**; click Amravati site 2 | O3 → O5 | "2,140 sites, chosen by an exact optimisation. Site 2 is next to a substation on NH 53." |
| 2:20 | Planner, Amravati, 2030 | move **Public charging share** slider | O4 Need | "1,390 chargers to add by 2030, range 1,072 to 1,606. Fleet mix measured: 84% two-wheelers." |
| 2:50 | Planner, "Fund these first" | point at the line chart | O5 Planning | "Top 15 districts hold 15% of India's 7,77,030 shortfall, 10 of them in Uttar Pradesh. Nagpur 26th, Pune 39th, Amravati 140th." |
| 3:00 | Planner, "PM E-DRIVE" panel | point at the district bars | O5 Schemes | "The plan adapts to current schemes. Split by need, Maharashtra ranks 6th for PM E-DRIVE's 6,562 chargers; Pune 47, Amravati 12." |
| 3:05 | Ask (any page) | click **Compare Pune and Amravati** | O5 AI | "A side-by-side table, built by code from the data. The model only writes the words." |
| 3:10 | Insights | point at the KPIs, then pick a state | O5 Dashboard | "Installed is not working: 82% of oil-company stations work. PM E-DRIVE: 0 of 6,562 installed." |
| 3:20 | Planner | pick **Pune** under Urban centres; then Amravati → **Print district brief** | O5 Output | "One A4 page a district officer can take into a meeting." |
| 3:30 | Deck | "What we do not claim", then roadmap | Roadmap | "Same method, better inputs: RTO jurisdictions, monthly refresh, site submissions." |

The full spoken script is in `docs/demo-script.md`. The sections below give each tab in depth.

---

## 5. Tab 1: Map

**PS hook.** *"Interactive national GIS map showing existing chargers, infrastructure coverage, and identified gaps"* and *"assess the relationship between EV population and charging availability."*

### What is on screen

- **Headline strip**: "293 of 735 districts are severe or critical" and "86.0% of official stations mapped". With a state in focus it switches to that state's numbers, and warns if coverage is under 40%.
- **Filter and layers** panel (top left):
  - **Focus state**: fades the rest of India, outlines the state, flies the camera in.
  - **Find a district**: type-ahead over all 735.
  - **Colour districts by**: three modes.
    - **EVs and chargers** (default): 3 x 3 bivariate grid. Rows are thirds of modelled EVs, columns are thirds of chargers per 1,000 EVs. Rani pink = **Under-served** (many EVs, few chargers). Blue = ahead of demand. Dark = many of both.
    - **Gap score**: five bands, Well served, Adequate, Stretched, Severe, Critical.
    - **EVs per charger**: steps at 50, 100, 200, 400.
  - **Background and layers**: Streets, Satellite or None, plus seven overlays:

    | Layer | What | Count |
    |---|---|---|
    | Chargers | Clustered dots, coloured by source group (operator maps, government BEE, open data) | 45,361 |
    | Substations | OSM `power=substation` | 16,960 |
    | Power plants | CEA, sized by MW | 534 |
    | Highway corridors | NH paths; gap stretches over 25 km in marigold | 18 corridors |
    | Candidate sites | Optimised sites, click for type, connectors, substation distance, reason | 2,140 |
    | Tourism, industry, airports | Demand generators | about 10,800 |
    | Urban centres | GHSL urban centres of 10 lakh+ people | 77 |

- **Legend** (bottom left): the bivariate key, with "All nine classes and thresholds" to expand.
- **3D button**: tilts the map and raises each district by the square root of its modelled EVs.
- **Hover**: one plain sentence, e.g. "Amravati, Maharashtra has about 32,029 EVs (modelled) and 52 chargers found, 574 EVs per charger. Under-served."
- **District sheet** (click a district, right side):
  - Big number: EVs per charger (counts up).
  - "Modelled" tag that explains how the EV count was made (RTO-based or proxy).
  - Bivariate class and gap band with score.
  - Gap drivers, in words.
  - EVs, chargers found, chargers to add by 2030.
  - EV fleet mix: a 2W / 3W / 4W bar, measured from VAHAN vehicle categories, tagged with its source (RTO, state or national).
  - Effective chargers (oil-company working share), adjusted for coverage, population 2025, chargers per lakh people, urban extent, chargers per 1,000 EVs.
  - "Demand and supply nearby": tourism sites, industrial areas, airports, power plants in the district.
  - **Open in Google Maps**, **Street View**, **Plan this district**.

### How to show it

1. Open `/map?d=maharashtra-amravati`. The camera frames Amravati, the sheet slides in.
2. Hover Pune, then Amravati. Read the hover sentences.
3. Switch **Colour districts by** to **Gap score**. The colours crossfade.
4. Focus state: Maharashtra. The rest of India fades.
5. Open Background and layers. Tick **Chargers** (zoom into Pune to see clusters split), then **Candidate sites**, click a site.
6. Optional wow moment: press **3D**. Uttar Pradesh and Maharashtra rise like towers.
7. Toggle **Satellite**, then back to **Streets**. Roads stay drawn above the district colours.

### How it works

- District colours come from `districts.json` (735 records) on top of `districts.geojson`. Rendering is MapLibre GL, with no paid map key.
- Bivariate classes: `client/src/lib/bivariate.ts`. Breaks are the thirds of all districts.
- Gap score: `100 x (0.4 x rank of EVs per adjusted charger + 0.3 x rank of mean distance to nearest charger + 0.3 x rank of EVs outside 3 km)`. Ranks are percentiles across all 735 districts. Bands are quintiles.
- State and district live in the URL (`?s=Maharashtra&d=maharashtra-amravati`), so any view is a shareable link.

### What we did that is unusual

- **We changed our own map after it misled us.** The first version used raw charger counts. Amravati and Nagpur, both Critical, showed as "Busy" because they had 35+ chargers. We switched the axis to chargers per 1,000 EVs and wrote down why (`bivariate.ts`, methodology §6).
- **The state outline is computed in the browser.** Shared borders between districts appear twice and cancel. A second test checks a point 1 km either side of each edge so borders simplified differently still drop out (`mapFocus.ts`).
- **It survives a dead network.** If four background tiles fail before any loads, the map drops to plain districts and says so. District names and cluster counts are page text, not map fonts, so no font server is needed.
- **Mode changes crossfade.** MapLibre cannot animate data-driven colours, so two fill layers swap opacity.
- **Honesty is built into the screen.** Every EV count carries "Modelled". A district with no chargers says "may be a data gap, not an absence". Coverage stays visible.

### Say this (about 40 seconds)

> "The PS asks for a national GIS map of existing chargers, coverage and gaps, and asks us to relate VAHAN EV population to charging. This is it. Every district is coloured by EVs against chargers per thousand EVs. Pink means many EVs, few chargers. Amravati: 574 modelled EVs per charger, against a district median of 156. Pune: 116. Click a district and you get the numbers behind the colour, and every EV figure says *modelled*, because VAHAN only publishes states."

### Likely questions

- *Why not show raw charger counts?* It made Amravati look fine. We caught it and changed the axis.
- *Are district EVs real?* Modelled from state VAHAN totals, split by RTO registrations. Checked against real RTO counts: 5.6% weighted error all India.
- *Could a gap be missing data?* Yes. That is why the 86% coverage share is always on screen and why it is a gap *score*.

---

## 6. Tab 2: Data

**PS hook.** The PS problem itself: *"information on installed chargers is distributed across multiple applications and databases. This fragmentation limits the ability to develop a unified view."* Objective 1: *"Integrates and maps existing public EV charging infrastructure."*

### What is on screen

1. **Header**: 45,361 stations against 52,718 officially reported (21 Jul 2026, Lok Sabha), 86.0%. A footnote explains why the MHI figure (67,657 charge points, 7 Aug 2026) is not compared: it counts charge points, not stations.
2. **How far the checks reach** (side panel): 36 states with RTO counts, 36 validated, 70 districts spot-checked, 77 urban centres, 0 low-coverage states.
3. **Charger sources table**: each source's listings, stations it appears in, share of official, stations it supplies.

   | Source | Listings | Appears in | Supplies |
   |---|---:|---:|---:|
   | Tata Power EZ Charge map | 2,572 | 2,415 | 2,415 |
   | Statiq map | 8,164 | 7,414 | 7,332 |
   | BEE EV Yatra snapshot (Dec 2024) | 25,202 | 21,439 | 19,342 |
   | Open Charge Map | 1,872 | 1,718 | 900 |
   | Ola, ChargeMOD, Relux | 403 | 361 | 166 |
   | EV Charge India (1 Dec 2026) | 30,568 | 30,126 | 15,199 |
   | OpenStreetMap | 611 | 523 | 7 |

4. **How duplicates were merged**: a three-step funnel.
   - 69,392 listings from 7 sources
   - 69,380 inside India (12 dropped as off the map)
   - 45,361 stations (24,019 duplicates folded in)
5. **Collected, not yet included**: Zeon locator, 504 stations, with the reason.
6. **Download**: one CSV of all stations, built in the browser.
7. **Read-only API**: 10 routes, GET only, no key, copy buttons. `/api/chargers` returns the same rows as the CSV.

### How to show it

1. Point at the header number and the funnel.
2. Click **Prepare CSV download**, then **Download 45,361 stations (CSV)**.
3. Click `/api/chargers` (opens JSON in a new tab). "Same rows."
4. Optional: `/api/districts/maharashtra-pune` shows one district with its sites.

### How it works

- `scripts/pipeline/01_integrate.py` reads every source, drops points outside India, and links listings that are the same station:
  - within 30 m, **or** within 100 m with matching names (one name's words inside the other's, or similarity 0.6+);
  - a pair with an EV Charge India station uses that dataset's own rule (75 m, or 150 m with names); two EV Charge India stations never merge, because its makers already deduplicated them.
- Linked listings become one station. Its position comes from the most trusted source, in the order Tata Power, Statiq, BEE, OCM, operators, EV Charge India, OSM.
- Coverage per state = found / official state count, used later to adjust gap scores.

### What we did that is unusual

- **Fragmentation in one number.** Adding the EV Charge India open dataset (ChargeZone, Ather Grid, Bolt.Earth, Jio-bp, MG eHUB, KSEB and more) raised coverage from **59.3% to 86.0%**. It added 14,938 stations no other source had and confirmed 15,188 we already had.
- **We found a bug in our own distances and fixed it.** Our early flat-earth formula stretched north-south offsets: 100 m due north read as 118 m in Delhi. We moved every distance to India's national metric grid (EPSG:7755). That merged 55 more duplicates and moved the headline from 86.1% to 86.0%. We re-baselined instead of hiding it.
- **Privacy by design.** The BEE file holds names and phone numbers. It is git-ignored and never published. The CSV and API carry only id, position, source, operator and district. No published file carries a station name, and a build check fails if one does.
- **We say what we left out and why.** Zeon is collected but pending. Paid (Dataful) and CAPTCHA-locked (data.gov.in) sources are listed as "dug into, not used" in the README.

### Say this (about 35 seconds)

> "The PS says charger data is fragmented across applications and databases. We pulled seven public sources: operator maps, the government's EV Yatra, open data. 69,392 listings became 45,361 unique stations: two listings are one station within 30 metres, or 100 with a matching name. That is 86.0% of the 52,718 the government reports. The same rows are in this CSV and this API, with no names or phone numbers."

### Likely questions

- *Why not 100%?* Some operators publish no feed. The share stays on screen, per state too.
- *How do you know two listings are the same?* Distance plus name rule, shown on the page.
- *Why not use the MHI 67,657?* It counts charge points, not stations.
- *Can others reuse it?* Yes: CSV, API and the pipeline are open; licences are listed per source.

---

## 7. Tab 3: Corridors

**PS hook.** The data layer *"Road and mobility network: national highways, major roads and transport corridors"* and the deliverable *"recommendation module for... transport corridors."*

### What is on screen

- **Scope bar**: **State** (only corridors through it), **Corridor**, **Rank by** (stations to add, longest gap, mean spacing, stations per 100 km). All in the URL (`?s=`, `?c=`, `?cby=`).
- **Figures** for the scope: corridors checked and km, stations within 5 km, roads with a gap over 25 km, stations to add. With a corridor picked: its length, stations near, longest gap against the norm, stations to add.
- **Ranking**: every road drawn to one scale as a strip, each red block a stretch longer than 25 km without a station, with the chosen metric beside it. Click a road to open it.
- **Selected corridor**: its strip from start to end with km ticks, the six longest stretches (km from, km to, stations to add), and the recommended sites within 5 km by district, each linking to the Planner.
- **Table** of every corridor in scope, sortable, **Export CSV**; **Map** opens the map with the corridor layer on.
- **Ask** bar: knows the scope and the selected road, so "What is this page showing?" explains it.
- Note: paths are MoRTH GatiShakti geometry from June 2022; holes are bridged, so lengths run 5 to 12% short; stations counted are from our inventory (86% of the official count).

### Key corridors

| Corridor | Length | Chargers near | Longest gap | To add | Use it for |
|---|---:|---:|---:|---:|---|
| NH 27 (East-West, Porbandar to Silchar) | 3,375 km | 1,080 | 129 km | 19 | worst big corridor |
| NH 2 (Northeast) | 859 km | 96 | **202 km** | 19 | longest single gap |
| NH 53 (Maharashtra spine: Jalgaon, Akola, Amravati) | 1,722 km | 548 | 75 km | 8 | the demo corridor |
| NH 48 (Delhi, Mumbai, Chennai) | 2,673 km | 5,010 | 28 km | 2 | a well-served contrast |
| NH 16 (east coast) | 1,622 km | 972 | 22 km | 0 | already meets the norm |

All 18 corridors: 28,346 km, **166 stations to add**.

### How to show it

1. Open `/corridors`. Point at the strips: NH 2 is mostly red, NH 48 almost clear.
2. Pick **Maharashtra** in State, then **NH 53** in Corridor (or open `/corridors?s=Maharashtra&c=nh-53`). Read the figures and the longest stretches.
3. Contrast: pick **NH 48**. Two short red blocks.
4. Click **Map**: the corridor layer is on, marigold stretches are the gaps.

### How it works

- `04_corridors.py` samples each NH every 2 km from the MoRTH layer, joins pieces across holes up to 150 km with a minimum spanning tree, and keeps the tree's longest path as the corridor.
- A charger counts as "near" within 5 km of the path, on either side.
- Norm: one station every 25 km (Ministry of Power guidelines, 2022, amended 2023).
- Stations to add = sum over gaps longer than 25 km of `ceil(gap / 25) - 1`.
- Corridor sites: for the three longest gaps on each corridor, the highway point nearest the gap's midpoint, moved to a fuel station within 300 m of the road when one exists. DC 60 kW, DC 120 kW if the gap is over 75 km.

### What we did that is unusual

- **Real government highway geometry, not a drawn line.** 10,317 MoRTH segments rebuilt into continuous corridors with a spanning-tree method that bridges holes.
- **The count is per corridor, not per side**, so it does not double the need.
- **We say lengths are lower bounds** (5 to 12% short of published lengths for NH 44, 48, 27).

### Say this (about 30 seconds)

> "The PS lists road and mobility networks as a layer and asks for corridor recommendations. We rebuilt 18 national highways from MoRTH GatiShakti geometry and measured them against the 25 km norm. NH 53, Maharashtra's east-west spine through Amravati: 1,722 km, longest stretch without a charger 75 km, 8 stations to add. Across all 18, India needs 166 more. NH 27 and NH 2 need the most, 19 each, and the worst single gap is 202 km on NH 2 in the Northeast."

### Likely questions

- *Why 25 km?* Ministry of Power guidelines (2022, amended 2023). The norm is a setting in `meta.json`.
- *Why June 2022 roads?* It is the latest open MoRTH geometry. Holes in it are bridged with straight lines, so we call lengths lower bounds.
- *Do you use traffic?* Not yet. Roadmap step 10 adds the flow-refuelling model (Kuby and Lim, 2005).

---

## 8. Tab 4: Planner

**PS hook.** *"Estimates future charging infrastructure requirements across different regions"*, the deliverable *"charger requirement estimation and recommendation module for selected states, districts, cities, or transport corridors"*, and *"supports evidence-based planning by MHI, ICAT, state governments."*

### What is on screen

- **Inputs** panel:
  - **State or urban centre**: 36 states and UTs, plus 77 urban centres grouped by state; a type-ahead city search.
  - **District (optional)**.
  - **Year**: 2027, 2030, 2035.
  - **Scenario**: Low, Base, High.
  - **Adjust assumptions** (sliders): public charging share (default 15%), charger utilisation 2035 target (default 15%), two-wheelers and three-wheelers in the fleet (default: the measured mix of the district, or the EV-weighted mix of the state or city; four-wheelers take the rest). Above the sliders a bar shows that measured 2W / 3W / 4W mix with its source tag (Measured, VAHAN RTO / state / national).
  - **Assumptions changed**: a live list of every slider you moved, and **Reset to defaults**.
- **Output** panel: chargers to add, chargers required, EVs, energy demand (MWh per day), all tagged Modelled. Chargers found today and effective chargers. **Type split**: AC, DC 30, DC 60, DC 120 kW.
- **Next stops in [state]**: the four districts needing the most chargers, as NH-milestone cards; click one to plan it.
- **Site recommendations**: up to 12 sites in scope, with type, connectors, EVs covered, nearest substation, reason. **Export plan CSV** (the file starts with a line listing every changed assumption).
- **Fund these first**: national top 15 districts ranked by chargers to add x gap band, with a cumulative-share line chart.
- **Print district brief** (when one district is picked): a one-page A4 brief.

### Example: Amravati and Pune, 2030, base

| | Amravati | Pune |
|---|---:|---:|
| EVs in 2030 (modelled) | 1,16,180 | 8,78,027 |
| Fleet mix 2W / 3W / 4W (measured, Maharashtra state mix) | 84% / 5% / 11% | 84% / 5% / 11% |
| Chargers to add | **1,390** (1,072 to 1,606) | **5,590** (3,319 to 7,143) |
| Chargers required | 1,507 | 10,774 |
| Type split (AC / DC30 / DC60 / DC120) | 1,177 / 268 / 52 / 10 | 8,277 / 1,946 / 452 / 99 |
| Energy demand, MWh per day | 32.7 | 247.4 |
| Candidate sites | 4 | 12 |
| Fund-first rank | 140th | 39th |

Pune urban centre (pick "Pune" under Urban centres in Maharashtra): 1,723 stations, 52 modelled EVs per charger, against 116 for the whole district.

### How to show it

1. Open `/planner?d=maharashtra-amravati`. Year 2030, Base.
2. Read **Chargers to add**, then switch the scenario to Low and High to show the range.
3. Open **Adjust assumptions**, move **Public charging share**. The numbers update and "Assumptions changed" lists the change.
4. Scroll to **Site recommendations**. Read site 2: DC 60 kW, next to a substation, within 5 km of NH 53.
5. Scroll to **Fund these first**. Point at the line: 15% at the 15th district.
6. Back up: State selector, Urban centres in Maharashtra, **Pune**.
7. Pick Amravati again, click **Print district brief**, and show the print preview.

### How it works

- Forecast (`03_forecast.py`):
  - National EV stock follows a logistic S-curve fitted to VAHAN 2014 to 2025. Saturation K is fixed per scenario: 5, 10 and 20 crore EVs (Low, Base, High).
  - State shares drift by 2025 momentum; districts drift halfway to their population share by 2035.
- EVs to chargers, per district and year:
  - daily public energy = EVs x fleet mix x km per day x kWh per 100 km x public share;
  - chargers per type = energy x type share / (rated power x 16 h x utilisation);
  - a spacing floor of one charger per 2.6 x 3 squared km of built-up area;
  - chargers to add = required minus adjusted stations x 2.1 connectors.
- The browser runs the **same formula** (`client/src/lib/estimator.ts`), so sliders recompute instantly with no server.
- Fund-first (`client/src/lib/planning.ts`): score = chargers to add by 2030 x gap band (1 to 5).
- Sites: an exact covering model; see the Map tab and section 12.

### What we did that is unusual

- **Every assumption is a slider, and the change is recorded.** The brief and the CSV both print what you changed, so a planner cannot accidentally present a tweaked number as the default.
- **Never a base figure without a range.** Low, base and high are always one click away, and the brief prints all three.
- **City scope.** 77 GHSL urban centres, cut to their districts, so you can plan "Pune city", not only Pune district.
- **Fund-first is one honest sentence**: big need in a badly served district comes first. It shows why Amravati (worst gap, smaller need) is 140th while Lucknow (Critical, 14,814 to add) is 1st.
- **The district brief is a real deliverable**: numbers, drivers, the 2030 range and type split, top sites with Google Maps links, changed assumptions, sources. It is made for an MHI or state officer's meeting.

### Say this (about 40 seconds)

> "The PS asks us to estimate future charger needs for states, districts, cities and corridors. Amravati needs 1,390 chargers added by 2030, modelled, with a range of 1,072 to 1,606, on its measured fleet mix: 84% two-wheelers, not the 60% we assumed in Round 1. Every assumption is a slider. Move one, and it is listed, and that list goes into the export and the printed brief. For funding, we rank by need times gap: the top 15 districts hold 15% of India's 7,77,030 shortfall, led by Uttar Pradesh's e-rickshaw districts. Pune is 39th; Amravati is 140th: worst gap, but a smaller absolute need. And this is the one-page brief a district officer can take into a meeting."

### Likely questions

- *Why does utilisation matter so much?* It is the biggest lever: higher utilisation means fewer chargers. We start at 4.5% (2025) and ramp to 15% (2035).
- *Is the forecast reliable?* The backtest over-predicts (Method tab), so read the base as upper-leaning and plan with the range.
- *Why only 4 sites in Amravati?* One site per 500 chargers to add, minimum 4, maximum 12. These are the first sites to survey, not the whole need.

---

## 9. Tab 5: Insights

**PS hook.** The deliverable *"decision-support dashboard presenting relevant indicators and planning insights."*

### What is on screen

1. **Scope bar** at the top: **State**, **District**, **Rank by** (gap score, EVs per charger, chargers to add, EVs) and a gap-band filter. Every choice is in the URL (`?s=`, `?d=`, `?by=`, `?band=`), so any view can be linked or reloaded.
2. **Figures** for the scope (India, a state or a district): one sentence, four KPIs, and buttons to open it on the Map or Planner or export CSV.
   - India: 1.08 crore EVs, one official public station for every 206; 293 of 735 districts Severe or Critical; 7.8 lakh chargers to add by 2030 (range 3.1 to 22.6 lakh); PM E-DRIVE **0 of 6,562 sanctioned** installed (Lok Sabha, 4 Aug 2026).
3. **Context strip**: the measured fleet mix (2W, 3W, 4W), the share of oil-company stations working, and PM E-DRIVE.
4. **Ranking**: the top 12 by the chosen metric, plus the selected district. Click a row to scope to it.
5. **Trends**: EV registrations per year for a state, or the three national charts (registrations, official stations, EVs per station), each with a data table.
6. **Table**: states for India, districts for a state, sorted by the chosen metric. **Export CSV** follows the scope.
7. **Ask** bar at the bottom, the same as on the map. It knows the scope and options, so "What is this page showing?" explains the current view.

### How to show it

1. Open `/insights`. Read the sentence; point at **PM E-DRIVE 0 of 6,562**.
2. Pick **Maharashtra** in State. Figures, ranking and table switch to its districts.
3. Set Rank by to **EVs per charger**, then pick **Amravati** in District (or open `/insights?s=Maharashtra&d=maharashtra-amravati`).
4. Ask "What is this page showing?" in the ask bar.

### What we did that is unusual

- **"Installed is not working."** We bring in the oil-company uptime figure (22,753 of 27,737 working, 82%; Maharashtra 79.6%) and show **effective chargers**: Amravati's 52 stations are about 41 effective. We label it "oil-company stations only" and never feed it into the planner maths.
- **Policy reality on the dashboard**: PM E-DRIVE sanctioned 6,562 public chargers and had installed 0 by August 2026.
- **Every chart has its numbers printed or in a table**, so meaning never depends on colour alone (WCAG AA).

### Say this (about 25 seconds)

> "The PS asks for a decision-support dashboard. One sentence: India has 1.08 crore EVs and one official public station for every 206. 293 districts are Severe or Critical. And two facts planners rarely see side by side: only 82% of oil-company stations were working in March, and PM E-DRIVE had installed none of its 6,562 sanctioned chargers by August."

### Likely questions

- *Why is "effective" not used in the forecast?* It is measured only for oil-company stations; applying it everywhere would be a guess.
- *Assam is worst, not Maharashtra?* By EVs per charger found, yes: 596. Maharashtra is 174.

---

## 10. Tab 6: Method

**PS hook.** *"Analytical methodology document explaining the approach used for integration, gap assessment, and estimation"* and *"All data sources and assumptions must be clearly documented."*

### What is on screen

1. **How it works**: five steps (Collect, Integrate, Find gaps, Forecast, Corridors and sites).
2. **Data sources**: 29 sources with layer, rows and licence.
3. **Assumptions**: 57 rows with value, source and kind: **Measured**, **Modelled**, **Assumed** or **Norm**.
4. **Validation**:
   - **Pipeline checks**: 30 checks, all passing (735 districts and 735 polygons, chargers sum to 45,361, state EV totals equal district totals, no phone numbers in names, fleet mix shares sum to 1, and more).
   - **Forecast backtest**: the curve refitted on 2014 to 2023, predicting 2024 and 2025.
   - **District EVs against RTO registrations**: modelled against real RTO counts, by state and for Maharashtra's districts.
   - **Station spot-check**: Maharashtra (Pune, Nagpur, Amravati) by source, then every state's highest- and lowest-gap district (70 districts).
   - **RTO to district crosswalk**: how each RTO was placed, by method.
5. **Known limits**: partial coverage, modelled district EVs, old corridor geometry, Census 2011, sites are candidates for survey.

### Validation numbers to quote

| Check | Result |
|---|---|
| Backtest, national EV stock | +16.7% (2024), +47.0% (2025): over-predicts |
| Backtest, Maharashtra share of national stock | within 1.5% |
| Modelled district EVs against RTO counts, all India | WAPE **5.6%** over 712 districts; total -4.3% |
| Same, Maharashtra | WAPE **4.7%** over 36 districts; total -4.7% |
| RTO EVs placed in a district | **99.8%** (was 79% before the office-town step) |
| Office-town placement, where the right district is known | agrees **98.9%** of the time |
| Pipeline checks | 30 of 30 pass |

### How to show it

1. Open `/method`, scroll to **Validation**.
2. Point at the green ticks (30 checks).
3. Scroll to **District EVs against RTO registrations**. Read 5.6% and 4.7%.
4. Scroll back to **Assumptions** and point at the Kind column.

### What we did that is unusual

- **We kept a promise from Round 1.** We said we would check modelled EVs against real RTO counts. We exported 1,412 RTOs by hand from the Parivahan dashboard and did it.
- **RTO office-town placement.** VAHAN's RTO names are not district names. We found each RTO's office town in the GeoNames gazetteer and placed it in the district polygon containing it, with 63 placed by hand (one reason per row). RTO EVs placed went from **79% to 99.8%**; error fell from 19.4% to 5.6%.
- **We state the catch ourselves.** The model and the check share the same RTO placement, so the check proves the split is consistent, not that every RTO is in the right district. The placement is tested separately (98.9%).
- **The backtest shows our own weakness.** At two years out the curve over-predicts by 47%. We show it and tell planners to use the range.
- **The pipeline checks itself on every build.** 30 checks; a deliberate input change has to be declared with a reason (`EXPORT_REBASELINE`).
- **A boundary bug fixed**: two 2021 polygons are both named Balrampur. One is in Chhattisgarh (created 2012). Step 01 now assigns same-name polygons the state of their neighbours.

### Say this (about 30 seconds)

> "The PS asks for a methodology and for every source and assumption to be documented. Here are 29 sources and 57 assumptions, each tagged measured, modelled, assumed or norm. In Round 1 we promised to check our district EVs against real RTO counts. We did: 5.6% weighted error across 712 districts, 4.7% in Maharashtra. And we show our weak spot: cut at 2023, the forecast ran 47% high by 2025, so plan with the range."

### Likely questions

- *Is 5.6% too good?* The check shares the RTO placement with the model, and we say so. The placement itself agrees 98.9% where the answer is known.
- *Why is the backtest so far off?* EV growth slowed after 2023 against the curve's trend. The state split held (within 1.5%), so the error is national, not in how we split it.

---

## 11. What we built: the pipeline behind the screens

Python pipeline in `scripts/pipeline/`, run by `run_all.py`. It writes `client/public/data/`, which the app and API read.

| Step | Script | What it does |
|---|---|---|
| 0 | `scripts/build_data_csv.py` | One long table (`data/data.csv`, 1,07,620 rows) from `data/raw/` |
| 1 | `01_integrate.py` | Chargers, Census and night lights onto 2021 district polygons; deduplicates chargers |
| 2 | `02_gap.py` | Splits state EVs to districts (RTO-based), measures coverage, scores the gap |
| 3 | `03_forecast.py` | National EV curve, district EVs to 2035, energy, chargers needed |
| 4 | `04_corridors.py` | Highway corridors, corridor sites, urban sites (exact covering model) |
| 5 | `05_context.py` | WorldPop, GHSL, context layers, uptime, PM E-DRIVE, city clips, grid readiness |
| 6 | `06_validation.py` | Backtest, RTO check, spot-checks, crosswalk note; changes no modelled figure |
| 7 | `07_export.py` | Joins everything into the app's files and runs 30 checks |

Supporting scripts: `scripts/build_rto_offices.py` (RTO office towns from GeoNames), `scripts/fetch_ev_charge_india.py` (fetches and strips contact fields), `scripts/check_official_updates.py`.

App: React 19 + Vite (client), Express 5 read-only API (server), MapLibre GL map, TypeScript. Checks in `client/src/lib/*.check.ts`.

---

## 12. The "crazy" list: things worth bragging about

Pick three or four for the talk; keep the rest for questions.

1. **Seven sources merged into one station list**, 59.3% to 86.0% coverage after adding EV Charge India.
2. **99.8% of RTO EVs placed in a district** by finding each RTO's office town in a gazetteer (from 79%).
3. **District EVs validated against real RTO counts**: 5.6% WAPE across 712 districts.
4. **Sites chosen by an exact optimisation, not by hand.** The Maximal Covering Location Problem (Church and ReVelle, 1974), solved to proven optimality with the open HiGHS solver (`scipy.optimize.milp`).
   - Demand: modelled EVs spread over WorldPop 1 km population cells; cells within 1.5 km of a listed charger are already served.
   - Candidates: substations, toll plazas, fuel stations, industrial areas.
   - Sites scale with need: one per 500 chargers to add by 2030, 4 to 12 per district (Pune 12, Nagpur 8, Amravati 4).
   - **439 district problems solve in 6 seconds on one laptop core**, so it scales to every district.
   - Result: 2,140 sites in 447 districts, every one tagged near, medium or far from a substation.
5. **We found and fixed our own distance bug** (sheared north-south distances), moved to India's metric grid EPSG:7755, and re-baselined the headline.
6. **We changed the main map when it misled**, from raw counts to chargers per 1,000 EVs.
7. **Measured vs modelled everywhere.** Every modelled number carries a tag; 57 assumptions are tagged by kind.
8. **Installed is not working**: effective chargers from oil-company uptime; PM E-DRIVE 0 of 6,562.
9. **Self-checking pipeline**: 30 checks on every build; changes need a declared reason.
10. **No synthetic data, no paid data, no personal data published.**
11. **Works offline**: local data files, a fallback when map tiles fail, a backup video.
12. **One-page district brief** a planner can print and defend.

---

## 13. Number card

Say "modelled" for EVs, gap scores and forecasts. Say "measured" for stations, VAHAN state totals, RTO counts and Census.

| What | Number | Kind |
|---|---|---|
| Listings collected | 69,392 (69,380 in India) | measured |
| Stations after merging | **45,361** | measured |
| Official public stations | 52,718 (Lok Sabha, 21 Jul 2026) | measured |
| Coverage | **86.0%** | measured |
| EVs in India (VAHAN) | 1,08,35,574 (1.08 crore) | measured |
| Official stations per EV | 1 per 206 EVs | measured |
| Districts | 735 | |
| Severe or Critical districts | 293 | modelled |
| Median EVs per charger, by district | 156 | modelled |
| Chargers to add by 2030, India | **7,77,030** (3,14,434 to 22,56,276) | modelled |
| EV fleet mix, India (2W / 3W / 4W) | 57% / 35% / 8% of 1.13 crore EVs (VAHAN vehicle categories; buses left out) | measured |
| Corridors | 18, 28,346 km, **166 stations to add** | measured lengths, norm-based need |
| Candidate sites | **2,140** in 447 districts (1,504 urban, 636 corridor) | modelled |
| Fund-first top 15 | 15% of the 2030 shortfall (10 of 15 in Uttar Pradesh) | modelled |
| Oil-company stations working | 82% (22,753 of 27,737, 1 Mar 2026) | measured |
| PM E-DRIVE | 0 of 6,562 installed (Aug 2026) | measured |
| Maharashtra | 12,18,821 EVs; 6,505 stations (93.1% coverage); 41,452 to add by 2030; fleet mix 84% / 5% / 11% | mixed |
| Pune | 2,86,888 EVs; 2,299 stations; 116 per charger; gap 52.3 (Stretched); add 5,590 (3,319 to 7,143); fund-first 39th | mixed |
| Pune city (urban centre) | 1,723 stations; 52 EVs per charger | mixed |
| Nagpur | 1,17,145 EVs; 239 stations; 456 per charger; gap 78.5 (Critical); add 3,930; fund-first 26th | mixed |
| Amravati | 32,029 EVs; 52 stations; **574 per charger**; gap **89.8** (worst in India); 13.6 km to nearest charger; 5% of area within 3 km; add **1,390** (1,072 to 1,606); 4 sites; about 41 effective; fund-first 140th | mixed |
| NH 53 | 1,722 km; 548 chargers near; longest gap 75 km; 8 to add | |
| NH 27 | 3,375 km; longest gap 129 km; 19 to add | |
| NH 2 | 859 km; longest gap 202 km; 19 to add | |
| Validation | WAPE 5.6% all India (712 districts), 4.7% Maharashtra (36); 99.8% RTO EVs placed; backtest +16.7% / +47.0% | |

---

## 14. Judge Q&A bank

| Question | Answer |
|---|---|
| Where do district EVs come from? | VAHAN publishes states only. We split each state by registrations at the RTOs placed in each district; 30 districts with no RTO take a proxy share (households, two-wheeler and car ownership, night lights). District sums equal state totals exactly. |
| How accurate is that? | Against 1,412 real RTO counts: 5.6% weighted error all India, 4.7% in Maharashtra. The check shares the RTO placement with the model; the placement itself agrees 98.9% where the right district is known. |
| Why only 86% of chargers? | Some operators publish no feed. We show coverage everywhere and adjust gap scores by each state's coverage. |
| Are BEE stations still open? | The snapshot is Dec 2024 and may include closed stations. We say so; the effective-charger figure shows the scale of the problem. |
| Why is Amravati worst but 140th to fund? | Fund-first is need x gap. Amravati has the worst gap but needs 1,390; Pune needs 5,590, Lucknow 14,814. |
| Why does Uttar Pradesh lead the 2030 need? | Its EVs are 73% three-wheelers (measured), mostly e-rickshaws running about 80 km a day, so each needs about six times the daily energy of a two-wheeler. Maharashtra is 84% two-wheelers. |
| How are sites chosen? | An exact covering model: pick up to p sites so the most unserved EVs are within 1.5 km. Solved to proven optimality with HiGHS, per district, in seconds. |
| Do you check grid capacity? | Distance to a substation only (near, medium, far). No public substation load data exists; the roadmap adds DISCOM headroom. |
| Why 3 km and 25 km? | Ministry of Power public charging guidelines, 2022, amended 2023. |
| What about the forecast's error? | The backtest over-predicts by 47% at two years. We always show low to high, and the base reads as upper-leaning. |
| Is the gap score an absolute shortfall? | No, a relative ranking across 735 districts. The absolute shortfall is the 2030 chargers-to-add figure. |
| Can it scale nationally? | It already runs for all 735 districts. The roadmap adds owner PIN-code VAHAN data, a monthly refresh, a site-submission layer and grid headroom. |
| Synthetic data? | None. |
| Licences? | Listed per source on the Data and Method tabs. BEE's public copy has no licence, so we never republish its rows' contact fields. |
| Why Esri and not Google basemaps? | Keyless and free. CARTO watermarks keyless tiles. Boundaries are official whatever the basemap shows. |

---

## 15. Word rules and "do not say"

**Always**

- Say **modelled** with every district EV count, gap score or forecast.
- Say **measured** for stations, VAHAN state totals, RTO counts and Census.
- Give a 2030 figure **with its range**.
- Say "found" or "listed" chargers, not "there are".

**Never**

- "There are no chargers in Amravati." We listed 52; the official list may hold more.
- "2025 guidelines." They are the 2022 guidelines, amended in 2023.
- "Effective chargers" as a count of working chargers. It applies the oil-company working share to all found stations.
- Mumbai per-capita figures as fact. WorldPop puts Mumbai near 40 lakh, far below Census 2011.
- "Confirmed by eye" for the station spot-check. That step is still pending.
- "We have every charger in India." Say 86% of the official count.

---

## 16. Fix before stage

Found while writing this guide. These are in the repo, not in the app.

1. **`docs/methodology.md` sources table** still lists "CARTO Positron" as a basemap, which was dropped for Esri.
2. **The claude.ai deck** is not updated to the latest figures (per `docs/specs/finale-handoff.md`).
3. **The backup video** (`video/`) captions are updated, but its screens were captured before the re-run: re-run `npm run capture` and `npm run render` so the screens match.
4. **Spot-check by eye** for Pune, Nagpur and Amravati is still pending (team task).
5. **`methodology.md` facts about foreign tools** (AFIR 60 km, UK DfT quarterly release, Overture licence) are from general knowledge: verify before the jury.

---

## 17. References

### In this repo

| File | What |
|---|---|
| `docs/problem-statement.md` | The PS, Challenge 1 |
| `docs/demo-script.md` | Timed spoken script |
| `docs/methodology.md` | Full method, about 3,000 words |
| `docs/roadmap.md` | Scalability roadmap, 10 steps |
| `docs/CONTRACT.md` | Shapes of the data files and API |
| `README.md`, `data/README.md` | Every source, licence, and dead end |
| `PRODUCT.md`, `DESIGN.md` | Users, evidence rules, design system |
| `client/public/data/meta.json` | Sources, 57 assumptions, norms, 30 checks |
| `client/public/data/validation.json` | Backtest, RTO check, spot-checks, crosswalk |
| `client/src/views/*.tsx` | One file per tab |
| `client/src/lib/estimator.ts` | Planner formula in the browser |
| `client/src/lib/bivariate.ts` | Map classes |
| `client/src/lib/planning.ts` | Fund-first and effective chargers |
| `scripts/pipeline/` | Python pipeline, steps 01 to 07 |
| `video/` | Backup demo video (Remotion) |

### Data sources (public)

- VAHAN4 dashboard, MoRTH: state x fuel registrations, 2014 to 2026.
- India Data Portal: VAHAN by RTO (ODC-BY).
- Parivahan analytics, Vahan Public Report "RTO Wise and Fuel Data": validation export.
- GeoNames India gazetteer (CC BY 4.0): RTO office towns.
- Tata Power EZ Charge map: https://ezcharge.tatapower.com/evselfcare
- Statiq: https://www.statiq.in/ev-charging-station
- BEE EV Yatra: https://evyatra.beeindia.gov.in (Dec 2024 snapshot)
- Open Charge Map: https://openchargemap.org (CC BY 4.0)
- OpenStreetMap via Overpass (ODbL): chargers, substations, fuel, industrial, tourism.
- EV Charge India merged dataset (ODbL 1.0): https://github.com/reclaimchennai/india-ev-charging-dataset, ev.reclaim.city
- geoBoundaries gbOpen IND ADM2 (ODbL): district polygons.
- MoRTH / PM GatiShakti National Highways and toll plazas.
- Census 2011 district tables; india-geodata district splits and renames.
- WorldPop 2025 R2025A, 1 km (CC BY 4.0).
- GHSL GHS-SMOD 2025 and Urban Centre Database R2024A, European Commission JRC (CC BY 4.0).
- VIIRS night lights 2024.
- CEA power plants (via INDIAN-SHAPEFILES).

### Official figures

- Lok Sabha Q.453, 21 Jul 2026 (BHEL portal): 52,718 public charging stations.
- PIB release 2246042, 1 Mar 2026: oil-company stations, 27,737 installed, 22,753 operational. https://www.pib.gov.in/PressReleasePage.aspx?PRID=2246042
- PM E-DRIVE, Lok Sabha reply reported by Business Standard, 4 Aug 2026: 6,562 sanctioned, 0 installed. https://www.business-standard.com/industry/auto/pm-ev-drive-scheme-charges-stations-approved-infra-lok-sabha-sales-126080401097_1.html
- MHI release reported by ANI, 12 Aug 2026: 67,657 charge points incl. 1,139 swapping. https://www.aninews.in/news/business/indias-ev-charging-network-expands-to-67657-1672-lakh-evs-sold-under-fame-ii20260812142901/
- Ministry of Power, Guidelines for public EV charging infrastructure, 2022, amended 2023 (`data/raw/docs/mop_ev_charging_guidelines_2022_amended_2023.pdf`): 3 km urban grid, 25 km highway spacing.

### Methods

- Church, R. and ReVelle, C. (1974). *The maximal covering location problem.* Papers of the Regional Science Association 32, 101 to 118. Used for site choice.
- HiGHS open-source MILP solver, via `scipy.optimize.milp`.
- Kuby, M. and Lim, S. (2005). *The flow-refueling location problem for alternative-fuel vehicles.* Socio-Economic Planning Sciences 39, 125 to 145. Roadmap step 10.
- Logistic (S-curve) adoption model for the national EV forecast.
- EPSG:7755 (WGS 84 / India NSF LCC), India's national metric grid, for all distances.
