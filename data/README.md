# Data

- `data.csv` – everything in one long table (one row = one value). Built from `raw/` by `scripts/build_data_csv.py`.
- `india_districts.geojson` – district polygons (geoBoundaries ADM2, 2021, LGD-based). Geometry, so kept outside the CSV.
- `raw/` – original downloads, untouched. Sources and licences: see **Data sources** in the root README.

## `data.csv` columns

| Column | Meaning |
|---|---|
| `layer` | `charger`, `charger_official`, `ev_registrations`, `ev_registrations_rto`, `demographics`, `economy`, `grid`, `roads`, `context` |
| `source` | Where the row came from |
| `level` | `point` (has lat/lon), `district`, `state`, `national` |
| `state`, `district` | Upper-case names (blank for points without them; spatial-join on lat/lon) |
| `name`, `lat`, `lon` | Point features only |
| `year` | Calendar year, `cumulative` for VAHAN till-today, or a date for national charger totals |
| `metric`, `value` | e.g. `registrations_PURE EV` / count, `station` / 1, `connectors` / n, `Population` / n |
| `detail` | Free text: status, address, voltage, operator, NH number |

EV count = `registrations_ELECTRIC(BOV)` + `registrations_PURE EV`. `registrations_TOTAL` = all fuels.

## Rebuild

```sh
uv run --no-project --with pandas --with pyarrow --with openpyxl python scripts/build_data_csv.py
```

## Git-ignored raw files

Fetch these into `data/raw/` before running the build and pipeline. Source details are in the **Data sources** section of the root README.

| File | Why it is not in git | Needed by |
|---|---|---|
| `raw/chargers/bee_evyatra_snapshot_2024-12.csv` | Holds contact names and phone numbers; no licence on the public GitHub copy | `scripts/build_data_csv.py` (contact columns are not merged) |
| `raw/vahan_rto/fuel.csv` | Large (India Data Portal, ODC-BY). Exclude RTO code `HR207`: it is an all-India total | `scripts/build_data_csv.py`, pipeline step 02 |
| `raw/vahan_rto/india_rto_2014-2026.csv` (used) plus the six `parivahan_rto_fuel_2014-2026_g*.csv` it is built from; `maharashtra_rto_2014-2026.csv` (fallback) | Manual export from the Parivahan analytics dashboard (CAPTCHA), see **RTO export (validation)** below. Optional: without it the VAHAN RTO check stays `pending` | pipeline step 06 |
| `raw/vahan_rto/parivahan_rto_vehcat_ev_2014-2026_g1_UP_KA.csv`, `..._g2_DL_GJ_RJ_TN.csv`, `parivahan_state_vehcat_ev_2014-2026_remaining30.csv` | Manual export from the Parivahan analytics dashboard (CAPTCHA), see **Fleet mix export** below. Required: the forecast's fleet mix comes from them | pipeline step 03 |
| `raw/roads/morth_national_highways.parquet` | Large (59 MB). PM GatiShakti / MoRTH national highways, June 2022 data, 10,317 rows, CC0, via the India Geodata catalogue. Download https://github.com/yashveeeeeeer/india-geodata/releases/download/infra/national-highways/GatiShakti_MORTH_National_Highways.parquet and save it as `data/raw/roads/morth_national_highways.parquet` (column names already match) | pipeline step 04 |
| `raw/worldpop/ind_pop_2025_CN_1km_R2025A_UA_v1.tif` | Large raster (16 MB). WorldPop 2025 India, constrained, 1 km, R2025A. CC BY 4.0. Downloaded 2026-12-15 from https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/2025/IND/v1/1km_ua/constrained/ind_pop_2025_CN_1km_R2025A_UA_v1.tif | pipeline step 05 |
| `raw/ghsl/GHS_SMOD_E2025_GLOBE_R2023A_54009_1000_V2_0.zip` | Large (28 MB). GHSL settlement model (degree of urbanisation), 2025, 1 km, Mollweide. CC BY 4.0 (European Commission, JRC). Downloaded 2026-12-15 from https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_SMOD_GLOBE_R2023A/GHS_SMOD_E2025_GLOBE_R2023A_54009_1000/V2-0/GHS_SMOD_E2025_GLOBE_R2023A_54009_1000_V2_0.zip | pipeline step 05 |
| `raw/ghsl/GHS_UCDB_REGION_CENTRAL_AND_SOUTHERN_ASIA_R2024A_V1_2.zip` | Large (71 MB). GHSL Urban Centre Database R2024A, Central and Southern Asia. CC BY 4.0 (European Commission, JRC). Downloaded 2026-12-15 from https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_UCDB_GLOBE_R2024A/GHS_UCDB_REGION_R2024A/GHS_UCDB_REGION_CENTRAL_AND_SOUTHERN_ASIA_R2024A/V1-2/GHS_UCDB_REGION_CENTRAL_AND_SOUTHERN_ASIA_R2024A_V1_2.zip | pipeline step 05 |

Without them the build stops at those inputs. Step 05 reads the WorldPop and GHSL files from `data/raw/`, or from the folder in the `RAW_DIR` environment variable (useful in a git worktree: point it at the main checkout's `data/raw`). The zips are read as they are, no unzipping needed.

`charger_pending` holds Zeon stations collected after the Round 1 figures were fixed. The pipeline skips this layer until it is promoted to `charger`.

## EV Charge India (charger source)

`raw/chargers/ev_charge_india_2026-12-01.csv` is the EV Charge India merged dataset (https://github.com/reclaimchennai/india-ev-charging-dataset, ev.reclaim.city, compiled 1 Dec 2026, ODbL 1.0): 12 sources, among them ChargeZone, Ather Grid, Bolt.Earth, Jio-bp, MG eHUB, Kia/Numocity and KSEB. `scripts/fetch_ev_charge_india.py` (standard library only) downloads it and writes this copy without the phone, URL and address columns, with 7+ digit runs removed from names and the 33 private sites left out: 30,568 stations. Attribution required by ODbL: *EV Charge India dataset, ev.reclaim.city*. In `data.csv` its rows are layer `charger`, source `EV Charge India merged dataset Dec 2026`, with operator, peak kW, charge points and the original sources in `detail`.

It was added after the BEE file left this machine, so its rows were inserted into `data.csv` where `build_data_csv.py` puts them (after the operator locators, before `charger_pending`); a full rebuild gives the same rows.

## RTO export (validation)

Step 06 compares modelled district EVs with real RTO registrations. It uses `data/raw/vahan_rto/india_rto*.csv` when one exists (all states), else `maharashtra_rto*.csv` / `.xlsx`; the newest matching file wins. The file in use is `india_rto_2014-2026.csv` (1,412 RTOs, exported 15 Dec 2026).

How it was exported, by hand, from the Parivahan analytics portal, Vahan Public Report (https://analytics.parivahan.gov.in/analytics/vahanpublicreport):

1. Report **RTO Wise and Fuel Data**; filters: vehicle category all, calendar years 2014 to 2026, all fuels shown as columns.
2. The portal asks for a CAPTCHA before each query, and an all-India query times out, so states were queried in six groups and each table downloaded as CSV:
   - `parivahan_rto_fuel_2014-2026_g1_UP_KA.csv`
   - `..._g2_DL_GJ_RJ_TN.csv`
   - `..._g3_BR_HR_KL_MP.csv`
   - `..._g4_AP_OR_PB_TG_WB.csv`
   - `..._g5_AS_CH_CG_GA_HP_JK_JH_UK.csv`
   - `..._g6_MH_NE_UTs.csv` (AN, AR, LA, LD, MH, MN, ML, MZ, NL, PY, SK, TR, DD)

   Each group file has a title line, a blank line, then one row per RTO (`RTO` as `NAME - XX<n>`, one column per fuel, a total). Every file lists all RTOs, with zeros outside the selected states.
3. They were combined into `india_rto_2014-2026.csv`: for each RTO, the row from the group that selected its state. Columns: `rto` (as on the portal, e.g. `PUNE - MH12`), `state_code` (the code letters), `evs` = `electric_bov` + `pure_ev` (the `ELECTRIC(BOV)` and `PURE EV` columns), `all_fuels` (row total).

Odisha RTOs still carry `OR<n>` codes on the portal; step 06 reads them as `OD<n>` to match the crosswalk.

A single-state file works too. Layout: one row per RTO, a header row, two columns used (others are ignored, header case does not matter):

| Column | Meaning |
|---|---|
| `rto` | RTO as shown on the dashboard, with or without its code: `PUNE - MH12`, `MH12`, `Kalyan`. The `MH<n>` code is used when present, otherwise the name is matched to the RTO names in `data.csv` |
| `evs` | Cumulative EVs, BOV + pure EV (add the two columns first if the dashboard shows them separately). Thousands separators are fine |

RTOs map to districts through `processed/rto_district_crosswalk.csv`. RTOs it cannot place are listed as unmatched in `validation.json`.

## Fleet mix export (vehicle category)

Step 03 measures each district's EV fleet mix (2W / 3W / 4W) from three files exported by hand on 16 Dec 2026 from the same portal, Vahan Public Report (https://analytics.parivahan.gov.in/analytics/vahanpublicreport):

1. Y axis **RTO** (two files) or **State** (one file); X axis **Vehicle Category Group**; fuel **ELECTRIC(BOV)** and **PURE EV** only; calendar years 2014 to 2026.
2. RTO level for six states, in two groups, each downloaded as CSV:
   - `parivahan_rto_vehcat_ev_2014-2026_g1_UP_KA.csv`
   - `parivahan_rto_vehcat_ev_2014-2026_g2_DL_GJ_RJ_TN.csv`

   Each lists all ~1,428 RTOs with zeros outside the selected states (RTO names as in the fuel export, `ALIGARH RTO - UP81`), so step 03 keeps only the rows whose code letters are the group's states.
3. State level for the other 30 states: `parivahan_state_vehcat_ev_2014-2026_remaining30.csv` (state names as on the portal, `Andaman & Nicobar Island`, `UT of DNH and DD`; `common.canon_state` maps them). RTO-level queries for these states timed out; RTO level for them is a roadmap step.

Layout: the first line is a quoted title ending in a literal `\n\n` (backslash-n, twice, not line breaks), then the header row; the last row is `Total` (dropped). Columns: `Ambulance/Hearses`, `Bus`, `Construction Equipment Vehicle`, `Four Wheeler`, `Goods Vehicle`, `Public Service Vehicle`, `Special Category Vehicles`, `Three Wheeler`, `Tractor`, `Trailer`, `Two Wheeler`, `Total`.

**Do not use `Total`.** It counts a bus twice: a bus is also a Public Service Vehicle, so Maharashtra's Total exceeds its fuel-export EV count by exactly its Bus count. All EVs = the sum of the category columns minus `Bus`; per state this is within 0.9% of the fuel export for every state with 1,000 or more EVs (Lakshadweep: 131 against 176). Step 07 checks it.

Mix: 2W = Two Wheeler, 3W = Three Wheeler, 4W = Four Wheeler + Goods Vehicle. Bus, Public Service Vehicle, Ambulance, Construction, Special, Tractor and Trailer are left out of the public-charging mix (0.23% of EVs). RTOs map to districts through `processed/rto_district_crosswalk.csv` plus office towns, as in step 06. Output: `processed/fleetmix.json` and the `fleetMix*` columns of `processed/districts_forecast.csv`.

## RTO placement

Step 02 puts each RTO in a district: by district name, else by its office town, else by hand.

- `raw/rto/rto_office_locations.csv` (in git): for each of 1,413 RTOs, the town in its name, the GeoNames place it matched inside its state, the point, and the 2021 district polygon holding it. `method` is `full` (whole name is a town of 5,000+ people or a seat of government), `part` (part of the name is such a town), `spelling` (a close spelling of such a town), `small-unique` (a smaller place whose name is unique in the state), `small-shared` (not used) or `none`. Built by `scripts/build_rto_offices.py` from `raw/geonames/IN.zip` (https://download.geonames.org/export/dump/IN.zip, CC BY 4.0, git-ignored, 15 MB).
- `raw/rto/rto_manual_placements.csv` (in git): RTOs placed by hand, one reason per row: larger offices the gazetteer cannot place (a locality, an initialism, a spelling too far off) and a few the name match got wrong. Step 02 stops if a row names a district that does not exist in that state.

```sh
uv run --no-project --with pandas --with geopandas --with shapely python scripts/build_rto_offices.py
```

## Checking for newer official totals

`scripts/check_official_updates.py` (Python standard library only) reads the dates of the official figures in `client/public/data/national.json` (official station total, oil-company stations, PM E-DRIVE, MHI charger count), fetches the PIB press-release RSS feed (https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3), and prints every release with "charging" in its title published after the oldest of those dates. It never changes data: a hit means someone reads the release and, if it has a newer state-wise or national total, updates `raw/chargers/official_statewise_counts.csv` or the constants in steps 05 and 07 and re-runs the pipeline. Exit code 0 = nothing newer, 1 = newer releases found, 2 = the feed could not be read. The feed holds only the latest ~20 releases, and Parliament replies (sansad.in) still need a manual look.

```sh
python scripts/check_official_updates.py
```

## Additional sources (16 Dec 2026)

Downloaded 16 Dec 2026 into new folders under `raw/`. Nothing here is wired into `build_data_csv.py` or the pipeline yet. None of these paths are git-ignored. The PDFs over 5 MB and `grid_lines/`, `urban/` and `logistics/gatishakti_dedicated_freight_corridors.parquet` should be git-ignored (re-download from the URL) before anyone runs `git add data/raw`. CSVs marked *extracted* were parsed from the PDF next to them by pdfplumber or typed by hand; each row carries its page.

| File | Publisher | URL | As of | Licence | Rows / schema | Can improve |
|---|---|---|---|---|---|---|
| `chargers_bee_2026/bee_ev_pcs_data_29277.pdf` | BEE (Ministry of Power) | https://beeindia.gov.in/WriteReadData/RTF1984/EV_PCS_Data_29277.pdf (linked from https://beeindia.gov.in/show_content.php?lang=1&level=2&ls_id=345&lid=67 as "EV Public Charging Stations Data till 26th October 2025") | 26 Oct 2025 (PDF built 17 Feb 2026) | Govt document, public, no licence stated | 1,159 pages | Source for the CSV below |
| `chargers_bee_2026/bee_ev_pcs_data_29277.csv` (*extracted*) | BEE | as above | 26 Oct 2025 | as above | 39,641 charger rows, about 29,370 unique stations (29,117 unique lat/lon), 44,066 connectors. Columns: `page, CPO Name, Govt/Private, State, District, City/Village, Location, Latitude, Longitude, Types of Chargers Installed/ Connector, Charger Rating, Connector Rating, No. of Connector`. Top CPOs: IOCL 8,364, UJOY 7,644, BPCL 6,617, Reliance BP 3,635, Tata Power 3,240, HPCL 2,316. 116 rows fall outside India's bounding box; state names need case and spelling clean-up (`KERALA`, `Uttrakhand`). 138 `Location` values hold a 10-digit number (possibly a phone): strip it as for the 2024 BEE file | Newer official station-level listing than the Dec 2024 BEE snapshot. It also covers the oil-company stations (IOCL, BPCL, HPCL) and kW per connector. A new charger source for `01_integrate.py`; fast/slow split from `Charger Rating` |
| `policy/mop_evci_guidelines_2024-09-17.pdf` | Ministry of Power | https://powermin.gov.in/sites/default/files/Guidelines_and_Standards_for_EVCI_dated_17_09_2024.pdf | 17 Sep 2024 | Govt document | 36 pages | Supersedes the 2022/2023 guidelines in `raw/docs/`. Clause 11 (p. 7): one station per **1 km x 1 km** urban grid by FY2030, every **20 km** on both sides of highways, fast chargers every 100 km for heavy vehicles. Also service-charge ceilings (p. 7). The platform uses 3 km and 25 km |
| `policy/mop_evci_guidelines_2024_amendment_2025-01-10.pdf` | Ministry of Power (via BEE) | https://beeindia.gov.in/WriteReadData/RTF1984/RTF-PDF-23e12b2b594fba80_1783667912.pdf | 10 Jan 2025 | Govt document | 2 pages | Amendment to the 2024 guidelines |
| `policy/mop_battery_swapping_guidelines_2025-01-10.pdf` | Ministry of Power (via BEE) | https://beeindia.gov.in/WriteReadData/RTF1984/RTF-PDF-20fcf201713eea7c_1783667799.pdf | 10 Jan 2025 | Govt document | 3 pages | Battery swapping and charging station norms (method text) |
| `policy/bee_state_ev_tariff_annexure_a.pdf` | BEE | https://beeindia.gov.in/WriteReadData/RTF1984/annexure-A.pdf | Undated (on the BEE page in Dec 2026; same values as India EV Digest 2023, Annexure D) | Govt document | 1 page | Source for the CSV below |
| `policy/bee_state_ev_tariff.csv` (*typed by hand*) | BEE | as above, page 1 | as above | as above | 36 rows: `state, fixed_charge_rs_per_kw_month, ev_tariff_rs_per_unit, ev_tariff_lt_rs_per_unit, source_url, page`. `ev_tariff_lt_rs_per_unit` is the LT (or only) rate; Jharkhand uses the urban rate; blank where the tariff is not defined or time-of-day (Tamil Nadu) | State EV tariff on the state page, and an energy-cost input for site economics |
| `policy/bee_state_nodal_agencies.xlsx` | BEE (Annexure B) | https://beeindia.gov.in/WriteReadData/RTF1984/State%20Nodal%20Agency%20for%20EV.xlsx | Undated | Govt document | 27 states/UTs, columns `S. No., States, State Nodal Agency` (header on row 3) | Name the agency to contact on the state brief |
| `policy/state_ev_policies/*.pdf` + `index.csv` | State governments, hosted by BEE | `bee_url` and `original_url` columns in `index.csv` | Policies 2019 to 2023 | Govt documents | 28 PDFs (53 MB); `index.csv`: `state, file, bee_url, original_url`. Karnataka has no BEE copy | Source for a state charger-target and subsidy table (targets not yet extracted) |
| `policy/bee_india_ev_digest_2023.pdf` | BEE (via PIB) | https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/mar/doc2025318521801.pdf | Mar 2025 | Govt document | 17.7 MB | State e-mobility index (ch. 6), state tariff with average cost of supply and DISCOM names (Annexure D, p. 179) |
| `policy/pm_edrive_ev_pcs_operational_guidelines.pdf` | Ministry of Heavy Industries | https://pmedrive.heavyindustries.gov.in/docs/policy_document/EV%20PCS%20operational%20guidelines_F.pdf | 2025 | Govt document | 27 pages | PM E-DRIVE charger subsidy rules (upstream infrastructure, eligible sites) for the method page |
| `policy/mhi_rajya_sabha_uq3910_2026-03-27.pdf` | MHI, Rajya Sabha | https://heavyindustries.gov.in/sites/default/files/2026-03/rsauq3910.pdf | 1 Mar 2026 | Govt document | 4 pages | Primary source for the oil-company columns already in `chargers/official_statewise_counts.csv` (that file cites PIB 2246042); adds FAME-II funds sanctioned, released and utilised |
| `highway_wsa/lok_sabha_au1956_nhai_wayside_amenities_2026_annex.pdf` | MoRTH, Lok Sabha USQ 1956 | https://sansad.in/getFile/lsapps/loksabhaquestions/annex/188/AU1956_NQ8q4A.pdf?source=lsapps | 30 Jul 2026 | Govt document | 3 pages | National figures: 1,00,23,396 EVs (VAHAN, 26 Jul 2026), 52,718 stations (BHEL portal, 31 Mar 2026); NHAI wayside amenities every 40-60 km |
| `ebus/lok_sabha_au1512_pm_ebus_sewa_2026-07-28_annex.pdf` | MHI, Lok Sabha USQ 1512 | https://sansad.in/getFile/lsapps/loksabhaquestions/annex/188/AU1512_PjxWd6.pdf?source=lsapps | Buses allocated as on 22 Jul 2026 | Govt document | 3 pages | Source for the CSV below |
| `ebus/ebus_allocation_by_state_2026-07-22.csv` (*typed by hand*) | MHI | as above, page 3 | 22 Jul 2026 | as above | 27 rows: `state, pm_edrive_mhi, pm_ebus_sewa_mohua, other, total, source_url, page`. Totals 13,800 + 10,000 + 3,555 = 27,355, as in the annexure | Heavy-vehicle (depot) charging demand by state; e-bus layer in the 2030 type split |
| `tourism/india_tourism_statistics_2026.pdf` | Ministry of Tourism | https://www.tourism.gov.in/static/uploads/2026/09/a1ff37713ad3922f69778dca13aa65ab.pdf | Calendar 2025 (published 24 Sep 2026) | Govt document | 216 pages | Source for the CSV below |
| `tourism/state_tourist_visits_2024_2025.csv` (*extracted*) | Ministry of Tourism | as above, Table 4.1.2 (PDF pages 94-95) | 2024 and 2025 | as above | 37 rows (36 states/UTs + Total): `state, dtv_2024, ftv_2024, dtv_2025, ftv_2025, pdf_page`. Total 2025 DTV 4,285,530,210 matches Table 4.1.1. UP 2025 includes the Kumbh Mela | State tourism demand driver (destination charging, corridor priority) next to the OSM tourism points |
| `projections/ncp_population_projections_2011-2036.pdf` | National Commission on Population, MoHFW | https://www.mohfw-dohfw.gov.in/static/uploads/2025/10/1c3c2048814bd3747f44e661f8547055.pdf | Projections for 1 March of each year, 2011-2036 (report of July 2020) | Govt document | 270 pages | Source for the CSV below |
| `projections/state_population_projections_2011-2036.csv` (*extracted*) | NCP, MoHFW | as above, Table 8 (PDF pages 50-62) | as above | as above | 988 rows = 38 areas (India + 37 states/UTs) x 26 years: `state, year, persons, male, female, pdf_page` (persons, not thousands). States sum to India in 2011, 2026, 2030 and 2036 | Official 2030 population per state for the forecast (scale WorldPop 2025 district shares) |
| `discoms/pfc_14th_integrated_rating_discoms_2026.pdf` | PFC for Ministry of Power (copy hosted by JMK Research, not the official host) | https://jmkresearch.com/wp-content/uploads/2026/03/14th_Annual_Integrated-Rating-and-Ranking-of-Power-Distribution_Utilities.pdf | FY25 (released Mar 2026) | Govt report | 20 pages (excerpt: front matter and executive summary only) | DISCOM health (AT&C loss, ratings) as grid-readiness context. The full report is on https://www.pfcindia.co.in |
| `grid_lines/osm-india-power-grid-2026-11-27-v2.csv.zip` (+ `-provenance.json`) | OpenStreetMap contributors via India Geodata catalogue (Geofabrik extract) | https://github.com/yashveeeeeeer/india-geodata/releases/download/power-grid-2026-11-27-v2/osm-india-power-grid-2026-11-27-v2.csv.zip | 27 Nov 2026 | ODbL 1.0 | 65,118 features in `power_grid.csv`: 46,297 power lines, 1,684 minor distribution lines, 16,876 substation polygons, 261 substation points; `voltage` tagged on 53,734; WKT in `geometry_wkt` | Adds transmission lines (the repo has substations only) for distance-to-line or voltage at sites; newer than `grid/osm_substations.json` |
| `mobility/gatishakti_railway_stations.parquet` | PM GatiShakti / Indian Railways via India Geodata | https://github.com/yashveeeeeeer/india-geodata/releases/download/infra/railways/GatiShakti_Railway_stations.parquet | Edited Jun 2022 | CC0 (catalogue) | 13,134 stations, 34 columns incl. `sttncode, sttnname, sttntype, state, district, xcoord, ycoord` | Railway stations as candidate sites and demand points (brief: transport hubs) |
| `logistics/gatishakti_railway_goods_sheds.parquet` | PM GatiShakti via India Geodata | https://github.com/yashveeeeeeer/india-geodata/releases/download/infra/railways/GatiShakti_Railway_Goods_Sheds.parquet | 2022 | CC0 (catalogue) | 2,281 goods sheds: `state_name, dist_name, zone, division, goods_shed, name, latitude, longitude` | Freight / e-truck charging context |
| `logistics/gatishakti_morth_mmlp_polygons.parquet`, `..._mmlp_lines.parquet` | MoRTH via PM GatiShakti / India Geodata | https://github.com/yashveeeeeeer/india-geodata/releases/download/infra/national-highways/GatiShakti_MORTH_MMLP_polygons.parquet (and `_lines`) | Sites as of 16 Feb 2022 | CC0 (catalogue) | 774 polygon and 302 line features named by park (e.g. `MMLP Coimbatore`, `MMLP Indore_Line`) | Multimodal logistics parks as truck-charging hubs |
| `logistics/gatishakti_dedicated_freight_corridors.parquet` | PM GatiShakti via India Geodata | https://github.com/yashveeeeeeer/india-geodata/releases/download/infra/railways/GatiShakti_Dedicated_Freight_Corridors.parquet | 2022 | CC0 (catalogue) | 2 lines (Western and Eastern DFC) | Map context for freight corridors |
| `urban/sbm_ulbs.parquet` | Swachh Bharat Mission ULB boundaries via India Geodata | https://github.com/yashveeeeeeer/india-geodata/releases/download/urban/boundaries/SBM_ULBs.parquet | Undated (SBM GIS) | CC BY 4.0 (catalogue folder licence) | 3,368 urban local bodies: `stnm, stcode, distnm, distcode, ulbnm, ulbcode, remark` + geometry | Urban areas "as notified" for the 2024 1 km grid norm; ULB-level coverage |
| `economy/overture_places_counts_2026-11-18.csv` | Overture Maps Foundation via India Geodata | https://github.com/yashveeeeeeer/india-geodata/releases/download/overture-places-india-2026-11-18/places-counts.csv | Overture release 2026-11-18 | CDLA-Permissive 2.0 / CC0 / Apache 2.0 by source | 7,721 rows: `region, state, kind, records, higher_confidence, archive` (place counts by state and category) | Economic-activity proxy by state (malls, hotels, offices) |
