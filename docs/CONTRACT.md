# Build contract

Shared by everyone working on the build. `client/src/types.ts` defines every JSON shape; this file says who produces what.

## Flow

```
data/raw + data/data.csv + data/india_districts.geojson
  -> scripts/pipeline/01_integrate.py  -> data/processed/districts_base.csv, chargers_clean.csv
  -> scripts/pipeline/02_gap.py        -> data/processed/districts_gap.csv, states.csv
  -> scripts/pipeline/03_forecast.py   -> data/processed/districts_forecast.csv (forecast, fleetMix, fleetMixSource, fleetMixEvs),
                                          scenarios.json, fleetmix.json (measured fleet mix per state and India)
  -> scripts/pipeline/04_corridors.py  -> data/processed/corridors.json, sites.json
  -> scripts/pipeline/05_context.py    -> data/processed/districts_context.csv, states_context.csv, sites_context.json,
                                          context_points.json, powerplants.json, cities.json, context_national.json,
                                          assumptions_context.json (adds fields and files only)
  -> scripts/pipeline/06_validation.py -> data/processed/validation.json (backtest, VAHAN RTO check, spot-checks, crosswalk note)
  -> scripts/pipeline/07_export.py     -> client/public/data/*.json
```

Run everything: `PYTHONUTF8=1 uv run --no-project --with pandas --with pyarrow --with openpyxl --with geopandas --with shapely --with scipy --with rasterio python scripts/pipeline/run_all.py` (`run_all.py` runs every `[0-9][0-9]_*.py` in order). Step 05 needs the WorldPop and GHSL downloads listed in `data/README.md`; set `RAW_DIR` to read them from another checkout.

Step 05 never changes existing fields. Step 07's validation list compares every existing district, state and site field with the committed `client/public/data/` files (a site `reason` may only gain appended context words, and the corridor sentence step 04 adds to urban sites within 5 km of a corridor) and fails the export on any difference.

`data/processed/` is committed, small, and regenerable. Keep `client/public/data/` under 12 MB in total.

## Files in `client/public/data/`

| File | Type |
|---|---|
| `districts.geojson` | FeatureCollection, `properties.id` is `DistrictId`, simplified to under 2 MB |
| `districts.json` | `District[]` |
| `states.json` | `State[]` |
| `national.json` | `National` |
| `chargers.json` | `Chargers`. `ChargerRow[3]` (name) is `null` unless the station's source is a company map (Tata Power, Statiq, Operators); phone numbers and 7+ digit runs are stripped |
| `substations.json` | `SubstationRow[]` |
| `corridors.json` | `Corridor[]` |
| `sites.json` | `Site[]` |
| `scenarios.json` | `Scenarios` |
| `meta.json` | `Meta` (`integration` holds charger listings, merged stations and snapshot dates per source, for the Data page) |
| `context.json` | `ContextPoints`, lazy-loaded: tourism sites, industrial areas, airports |
| `powerplants.json` | `PowerPlants`, lazy-loaded |
| `cities.json` | `City[]`: one clip per GHSL urban centre in India of 10 lakh or more (77; Pune and Mumbai district sets fixed by hand), cut to its districts, with aggregates; `id` = slug of the UCDB name; sorted by `ucdbPopulation2025` |
| `validation.json` | `Validation`, lazy-loaded by the Method page (`useValidation()`). `vahan.status` is `pending` until the RTO export is in `data/raw/vahan_rto/`. `spotCheckStates` holds the highest- and lowest-gap district of every state with stations |

Context fields (step 05, all additive): `District.population2025`, `chargersPerLakh`, `chargersPer1000Evs`, `urbanExtentShare`, `context`; `State.population2025`, `chargersPerLakh`, `chargersPer1000Evs`, `uptime`; `Site.gridReadiness`; `National.pmEdrive`, `National.omcStations`.

Fleet mix fields (measured, 16 Dec 2026): `District.fleetMix` (`FleetMix`, 2W / 3W / 4W shares summing to 1; 4W includes goods vehicles), `District.fleetMixSource` (`rto` | `state` | `national-fallback`), `District.fleetMixEvs` (EVs the mix is measured on); `State.fleetMix`, `State.fleetMixSource` (`state` | `national-fallback`), `State.fleetMixLevel` (`rto` | `state`, the export's granularity); `National.fleetMix`, `National.fleetMixEvs`, `National.fleetMixExcludedShare` (buses and other classes left out). `Scenarios.defaults.fleetMix` is the national measured mix, a fallback only: `District.forecast` uses the district's own mix, and so does the planner unless its sliders override it. Source and rules: `Meta.assumptions` `fc_mix`, `fc_mix_classes`, `fc_typemix_mix`.

National coverage fields (ticket 9, all additive): `State.coverageLow` (coverage factor under 0.4); `National.nationalCoverage` (`NationalCoverage`: statesWithRtoData, statesValidated, citiesCovered, spotCheckedDistricts, lowCoverageStates and their definitions); `City.ucdbPopulation2025`; `Validation.spotCheckStates`. Every figure, threshold and source behind them is in `Meta.assumptions` and `Meta.sources` (ticket 9: `coverage-low`, `national-coverage`, `validation-spot-check-states`, `charger-names`, `city-clip`).

## API

`server/src/index.ts` serves read-only JSON under `/api`: `health`, `national`, `states`, `states/:name`, `districts` (`?state=`, `?band=`), `districts/:id`, `chargers` (`?state=`, `?districtId=`), `corridors`, `sites` (`?districtId=`), `meta`.

`POST /api/decisions` is the one write-free POST route: it answers a question with the AI tools in `server/src/ai` and streams server-sent events. It needs `OPENROUTER_API_KEY` in the root `.env`; without it the route returns 503 and the rest of the app is unaffected. See [ai-features.md](ai-features.md).

Every route reads through the `Store` interface in `server/src/store.ts`. The server uses `sqliteStore` over the committed `server/db/ev.db` (see `docs/sqlite.md`); `jsonStore` over the JSON files is the reference the seed proves it against. `/api/datasets/:name` serves any whole dataset by the names in `client/src/lib/source.ts` (station names removed from `chargers`), and the client reads from the API by default; build with `VITE_DATA_SOURCE=static` to read the static files instead. If the API is on another origin, also set `VITE_API_BASE` for the client and `CORS_ORIGIN` for the server. In development Vite proxies `/api` to port 5050, or to `API_PROXY` when set.

`/api/chargers` and the Data page CSV serve the same `ChargerRecord` rows (built in `client/src/lib/chargerRecords.ts` and mirrored in the server). They never carry station names, phone numbers or contacts.

`scripts/check_official_updates.py` (stdlib) prints PIB releases about charging newer than the official dates in `national.json`. It reads only; it never changes data.

## Honesty rules

- Never fabricate data. If a figure is modelled or assumed, it goes in `Meta.assumptions` with its `kind`.
- Norm values must come from `data/raw/docs/mop_ev_charging_guidelines_2022_amended_2023.pdf`. Quote the clause in the assumption's `source`.
- Modelled values never appear unlabelled in the UI.
- The inventory is partial. Report coverage, do not hide it.

## App

- React 19, Vite 8, TypeScript. `maplibre-gl` for the map. `lucide-react` for icons. Charts are plain SVG in React, no chart library.
- Routes are real paths (History API, `client/src/lib/route.ts`): `/map`, `/insights` (old `/scorecard` links redirect), `/planner`, `/corridors`, `/data`, `/method`; the server answers every non-API path with `index.html`. A `?d=<DistrictId>` or `?s=<State>` param carries the selection between views.
- Data loads through `useData()` in `client/src/lib/data.tsx`. Views never fetch directly.
- All formatting goes through `client/src/lib/format.ts`.
- Styling is plain CSS with the tokens in `client/src/styles/tokens.css`. Each view owns one CSS file beside it. See `DESIGN.md`.

## Ground rules

- Stay inside your owned paths. Need something elsewhere? Note it in your final report.
- Do not run `git commit`, `git push`, or anything that changes history.
- Do not add dependencies. If one is truly needed, say why in your final report.
- Shared working tree: other agents are writing at the same time. Do not run formatters across the repo.
