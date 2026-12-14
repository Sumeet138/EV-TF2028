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
