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
| `raw/vahan_rto/maharashtra_rto*.csv` or `.xlsx` | Manual export from the Parivahan analytics dashboard (CAPTCHA). Optional: without it the VAHAN RTO check stays `pending` | pipeline step 06 |
| `raw/roads/morth_national_highways.parquet` | Large (PM GatiShakti, June 2022) | pipeline step 04 |
| `raw/worldpop/ind_pop_2025_CN_1km_R2025A_UA_v1.tif` | Large raster (16 MB). WorldPop 2025 India, constrained, 1 km, R2025A. CC BY 4.0. Downloaded 2026-12-15 from https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/2025/IND/v1/1km_ua/constrained/ind_pop_2025_CN_1km_R2025A_UA_v1.tif | pipeline step 05 |
| `raw/ghsl/GHS_SMOD_E2025_GLOBE_R2023A_54009_1000_V2_0.zip` | Large (28 MB). GHSL settlement model (degree of urbanisation), 2025, 1 km, Mollweide. CC BY 4.0 (European Commission, JRC). Downloaded 2026-12-15 from https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_SMOD_GLOBE_R2023A/GHS_SMOD_E2025_GLOBE_R2023A_54009_1000/V2-0/GHS_SMOD_E2025_GLOBE_R2023A_54009_1000_V2_0.zip | pipeline step 05 |
| `raw/ghsl/GHS_UCDB_REGION_CENTRAL_AND_SOUTHERN_ASIA_R2024A_V1_2.zip` | Large (71 MB). GHSL Urban Centre Database R2024A, Central and Southern Asia. CC BY 4.0 (European Commission, JRC). Downloaded 2026-12-15 from https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_UCDB_GLOBE_R2024A/GHS_UCDB_REGION_R2024A/GHS_UCDB_REGION_CENTRAL_AND_SOUTHERN_ASIA_R2024A/V1-2/GHS_UCDB_REGION_CENTRAL_AND_SOUTHERN_ASIA_R2024A_V1_2.zip | pipeline step 05 |

Without them the build stops at those inputs. Step 05 reads the WorldPop and GHSL files from `data/raw/`, or from the folder in the `RAW_DIR` environment variable (useful in a git worktree: point it at the main checkout's `data/raw`). The zips are read as they are, no unzipping needed.

`charger_pending` holds Zeon stations collected after the Round 1 figures were fixed. The pipeline skips this layer until it is promoted to `charger`.

## Maharashtra RTO export (validation)

Step 06 compares modelled district EVs with real RTO registrations. A team member exports them by hand from the Parivahan analytics portal, Vahan Public Report (https://analytics.parivahan.gov.in/analytics/vahanpublicreport, CAPTCHA): state Maharashtra, one row per RTO, fuel ELECTRIC(BOV) plus PURE EV, cumulative 2014 to 2026. Save it as `data/raw/vahan_rto/maharashtra_rto_<YYYY-MM-DD>.csv` (or `.xlsx`); the newest matching file is used.

Layout: one row per RTO, a header row, two columns (others are ignored, header case does not matter):

| Column | Meaning |
|---|---|
| `rto` | RTO as shown on the dashboard, with or without its code: `PUNE - MH12`, `MH12`, `Kalyan`. The `MH<n>` code is used when present, otherwise the name is matched to the RTO names in `data.csv` |
| `evs` | Cumulative EVs, BOV + pure EV (add the two columns first if the dashboard shows them separately). Thousands separators are fine |

RTOs map to districts through `processed/rto_district_crosswalk.csv`. RTOs it cannot place are listed as unmatched in `validation.json`.
