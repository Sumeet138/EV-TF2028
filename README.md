# Chetak

EV charging map and planner for India. Team CtrlAltWin, Techfest IIT Bombay 2026-27, Challenge 1 (EV Infra Map India).

React 19 + Vite 8 (client) and Express 5 (server), TypeScript, npm workspaces.

## Setup
```sh
npm install
cp .env.example .env
npm run dev   # client :5173, server :5050 (Vite proxies /api)
```

## Scripts
- `npm run dev` – run both with hot reload
- `npm run build` – build client then server
- `npm start` – run built server (`NODE_ENV=production` serves `client/dist`)
- `npm run typecheck`

## Layout
```
client/   React + Vite
server/   Express API (src/index.ts)
```

## Data sources

Everything lives in `data/` (`data.csv` = unified table, 1,07,620 rows; `raw/` = original files; see `data/README.md`). Pulled 2026-10-29 and 2026-10-30; RTO export, WorldPop and GHSL added 2026-12-15. No synthetic data.

### Used

| Layer | Source | What we got | Licence |
|---|---|---|---|
| EV population | VAHAN4 dashboard (MoRTH), Y=State × X=Fuel, Excel export | Registrations by state × fuel, each year 2014–2026 + cumulative | Govt open data |
| EV population | India Data Portal, VAHAN by RTO (`raw/vahan_rto/`) | 1,377 RTOs, 2022–2026 (HR207 is an all-India dealer total and is excluded) | ODC-BY |
| EV population (validation) | Parivahan analytics, Vahan Public Report "RTO Wise and Fuel Data", manual CSV export in six state groups (`raw/vahan_rto/india_rto_2014-2026.csv`) | 1,412 RTOs, 2014–2026, BOV + pure EV. Checks modelled district EVs (WAPE 5.6% all India) | Govt open data |
| EV fleet mix (2W / 3W / 4W) | Parivahan analytics, Vahan Public Report, Vehicle Category Group x ELECTRIC(BOV) + PURE EV, manual CSV export 16 Dec 2026: by RTO for UP, KA, DL, GJ, RJ, TN, by state for the other 30 (`raw/vahan_rto/parivahan_*_vehcat_ev_2014-2026_*.csv`) | 2014–2026. Sets energy per EV in the forecast, per district; see `data/README.md` | Govt open data |
| EV population (RTO placement) | GeoNames gazetteer, India (`IN.zip`), via `scripts/build_rto_offices.py` | The office town of each RTO, to place it in a district: `raw/rto/rto_office_locations.csv` (1,413 RTOs). 63 more placed by hand in `raw/rto/rto_manual_placements.csv` | CC BY 4.0 |
| Chargers | Tata Power EZ Charge public map | 2,572 stations with lat/lon, state, status, connectors | Scraped from public map |
| Chargers | Statiq public map | 8,164 stations | Scraped from public map |
| Chargers | BEE EV Yatra snapshot, Dec 2024 (public GitHub copy) | 25,202 stations. May include closed stations | Unclear: no licence on the copy |
| Chargers | Open Charge Map | 1,872 stations | CC BY 4.0 (contributor data) |
| Chargers | OpenStreetMap via Overpass (`amenity=charging_station`) | 611 stations | ODbL |
| Chargers | Ola, ChargeMOD (partial), Relux locators | 141 / 194 / 68 stations | Scraped from public sites |
| Chargers | EV Charge India merged dataset, 1 Dec 2026 ([reclaimchennai/india-ev-charging-dataset](https://github.com/reclaimchennai/india-ev-charging-dataset), ev.reclaim.city), via `scripts/fetch_ev_charge_india.py` | 30,568 stations from 12 sources (ChargeZone, Ather Grid, Bolt.Earth, Jio-bp, MG eHUB, Kia/Numocity, KSEB via chargeMOD, HPCL, BPCL and more). Phone, URL and address dropped; 33 private sites left out | ODbL 1.0 (EV Charge India dataset, ev.reclaim.city) |
| Chargers (official) | Lok Sabha Q.453 (21 Jul 2026, BHEL portal); Rajya Sabha Q3929; Parliament replies and PIB | National total 52,718; state counts (268 rows) | GODL-India / Govt document |
| Boundaries | geoBoundaries gbOpen IND ADM2 (LGD-based, 2021) | District polygons | ODbL |
| Roads | MoRTH via PM GatiShakti, National Highways (`raw/roads/`, June 2022) | 10,317 segments with node IDs | Govt open data |
| Roads | MoRTH via PM GatiShakti, toll plazas | 677 toll plazas with NH number | CC0 |
| Demographics | Census 2011 district table | 640 districts: population, households, vehicle ownership, income bands | Govt open data |
| Demographics | india-geodata `census/historical` | District splits/renames 1951–2024 | Open |
| Demographics | WorldPop 2025, India, constrained, 1 km (R2025A) (`raw/worldpop/`) | District population 2025 (zonal sum); city clip population | CC BY 4.0 |
| Urbanisation | GHSL GHS-SMOD 2025, 1 km (European Commission, JRC) (`raw/ghsl/`) | Urban extent share per district | CC BY 4.0 |
| Urbanisation | GHSL Urban Centre Database R2024A, Central and Southern Asia (`raw/ghsl/`) | Urban centre outlines; city clips for every centre of 10 lakh+ | CC BY 4.0 |
| Economic activity | VIIRS night lights by district 2024 | Radiance sum/mean per district | Open |
| Grid | OpenStreetMap (`power=substation`) | 16,960 substations | ODbL |
| Context layers | OSM fuel stations, industrial areas, tourism sites; airports; power plants (`raw/context/`) | 18,527 / 5,706 / 2,394 / 2,710 / 534 rows. Only fuel stations feed a result (corridor sites) | ODbL / open |
| Norms | Ministry of Power guidelines for public charging infrastructure, 2022, amended 2023 | 3 km grid / 25 km highway spacing. A 2024 update may be stricter (secondary source, unread) | Govt document |

### Git-ignored raw files

Some raw inputs are not in git and must be fetched into `data/raw/` before the build and pipeline run. Full list, download links and which step needs each: `data/README.md`, "Git-ignored raw files". In short:

- `data/raw/chargers/bee_evyatra_snapshot_2024-12.csv`: holds contact names and phone numbers, and its reuse rights are unclear. Do not publish it.
- `data/raw/vahan_rto/`: large RTO tables (India Data Portal), the Parivahan RTO export (step 06, optional) and the Parivahan vehicle-category exports (step 03, required for the fleet mix).
- `data/raw/roads/morth_national_highways.parquet`: large (PM GatiShakti, indiadataportal.com).
- `data/raw/worldpop/` and `data/raw/ghsl/`: large rasters and zips (step 05).
- `data/raw/geonames/IN.zip`: GeoNames India gazetteer (15 MB), needed only to rebuild `raw/rto/rto_office_locations.csv`, which is in git.

### Dug into, not used

| Source | Finding |
|---|---|
| Live BEE EV Yatra site | Hangs; the Dec 2024 snapshot is used instead |
| Dataful.in | Full MoP charger list (39,641 rows) and RTO-level data, but paid (₹299–₹499 per dataset) |
| Vahan Public Report (analytics.parivahan.gov.in), for allocation | CAPTCHA per query and all-India queries time out, so the India Data Portal file drives allocation. The portal export is used only for validation (see Used) |
| data.gov.in state-wise PCS tables | Full download behind a form + CAPTCHA; only first 10 rows kept in `raw/` |
| OSM bus and rail stations | Overpass servers at capacity |
| Other operators' own maps (Kazam, most state portals) | No public web map API, or not tried. ChargeZone, Jio-bp, Ather Grid and Bolt.Earth now come in through the EV Charge India dataset |
| Geofabrik India OSM extract | 1.7 GB, skipped; targeted Overpass queries used instead |

## Run it

```sh
# pipeline: raw data -> data/processed -> client/public/data
uv run --no-project --with pandas --with pyarrow --with openpyxl --with geopandas --with shapely --with scipy --with rasterio python scripts/pipeline/run_all.py
# app
npm install && npm run dev   # client :5173, server :5050
```

## Project status

- Done: data collection (seven charger sources plus official counts, RTO-level VAHAN, National Highway geometry), integration (45,361 deduplicated stations on 735 districts, 86.0% of the official 52,718), EV allocation (RTO-based for 705 districts, proxy for 30; 99.8% of RTO EVs placed in a district), per-state coverage, gap score, forecast with a low to high sensitivity range, corridors on real geometry, 2,140 candidate sites chosen by an exact covering model (MCLP, HiGHS solver) on the WorldPop grid and scaled to each district's 2030 need, web app and read-only API.
- Demo script: `docs/demo-script.md`.
- Limits: district EVs are modelled (RTOs are placed by district name or office town, which is not a jurisdiction, and a vehicle counts where it is registered); BEE data is from Dec 2024 and may include closed stations; corridor geometry is from June 2022 with holes; the forecast depends on assumed utilisation and public charging share, so it is shown as a range.
- Still open: operator feeds, the live EV Yatra or licensed Dataful list, official RTO jurisdictions and VAHAN by owner PIN code, licences for BEE and scraped sources.

## Decisions (AI) and disclosure

The Map, Insights and Corridors screens have a Decisions bar: ask a question in plain words and get a short answer, a chart and the map moved to the place. The model (Qwen 3.8 27B on Cerebras, through OpenRouter) only phrases the answer; every figure comes from deterministic tools over this repo's data and is checked against them. Set `OPENROUTER_API_KEY` in the root `.env` to enable it; spend is capped at $1. Details: [docs/ai-features.md](docs/ai-features.md).

Checks: `npm run check` (types and build) before a commit or demo. The data ships as a committed SQLite file (`server/db/ev.db`); `npm run seed` rebuilds it from `client/public/data`, and `dev` and `start` do so automatically when it is missing or stale. See `docs/sqlite.md`.
