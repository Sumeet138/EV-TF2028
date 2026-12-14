"""Step 5: context layers. Adds fields and files, never rewrites an existing output.

Writes to data/processed/: districts_context.csv, states_context.csv, sites_context.json, context_points.json,
powerplants.json, cities.json, context_national.json, assumptions_context.json. Step 07 (export) merges them.

Inputs: data/data.csv (OSM tourism and industrial points), data/raw/context/ (airports, power plants),
data/raw/chargers/official_statewise_counts.csv (oil-company columns), and two git-ignored downloads listed in
data/README.md: data/raw/worldpop/ (WorldPop 2025, 1 km) and data/raw/ghsl/ (GHS-SMOD 2025, GHS-UCDB R2024A).
RAW_DIR overrides data/raw, e.g. to read the downloads from the main checkout when running in a worktree.
Run: PYTHONUTF8=1 uv run --no-project --with pandas --with pyarrow --with geopandas --with shapely --with scipy --with rasterio python scripts/pipeline/05_context.py
"""
import json
import os
import zipfile
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
import rasterio
from rasterio.features import rasterize
from rasterio.windows import from_bounds
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from shapely.geometry import mapping

from common import AREA_CRS, DATA_CSV, GEOJSON, OUT, RAW, canon_state, slug, to_m

RAW_DIR = Path(os.environ.get("RAW_DIR") or RAW)
WORLDPOP = RAW_DIR / "worldpop" / "ind_pop_2025_CN_1km_R2025A_UA_v1.tif"
SMOD_ZIP = RAW_DIR / "ghsl" / "GHS_SMOD_E2025_GLOBE_R2023A_54009_1000_V2_0.zip"
UCDB_ZIP = RAW_DIR / "ghsl" / "GHS_UCDB_REGION_CENTRAL_AND_SOUTHERN_ASIA_R2024A_V1_2.zip"
for f in (WORLDPOP, SMOD_ZIP, UCDB_ZIP):
    if not f.exists():
        raise FileNotFoundError(f"missing {f}; download it per data/README.md or set RAW_DIR")

URBAN_SMOD = 21  # GHS-SMOD classes 21-23 (urban cluster) and 30 (urban centre) count as urban extent
NEAR_KM, MEDIUM_KM = 2.0, 10.0  # gridReadiness: nearest OSM substation within 2 km near, within 10 km medium, else far
CONTEXT_KM = 5.0  # radius for the context words on a site's reason
AIRPORT_CLUSTER_KM = 3.0
OMC_INSTALLED, OMC_OPERATIONAL, OMC_AS_OF = 27737, 22753, "2026-03-01"  # PIB release 2246042, national totals
PM_EDRIVE = {"sanctioned": 6562, "installed": 0, "asOf": "2026-08-04",
             "source": "Lok Sabha written reply, Ministry of Heavy Industries, reported by Business Standard, 4 Aug 2026",
             "url": "https://www.business-standard.com/industry/auto/pm-ev-drive-scheme-charges-stations-approved-infra-lok-sabha-sales-126080401097_1.html"}
CITY_MIN_POP = 1_000_000  # every GHSL urban centre in India with a 2025 population of 10 lakh or more gets a city clip
CITY_DISTRICT_MIN = 0.01  # a district joins a clip when it holds at least 1% of the urban centre's area
CITIES = {  # hand-set overrides: city -> (UCDB urban-centre name, districts the clip is limited to)
    "Pune": ("Pune", ["maharashtra-pune"]),
    "Mumbai": ("Mumbai", ["maharashtra-mumbai", "maharashtra-mumbai-suburban"]),  # Thane and Navi Mumbai left out
}

# ---------- inputs ----------
base = pd.read_csv(OUT / "districts_base.csv")
gap = pd.read_csv(OUT / "districts_gap.csv").set_index("id")
states = pd.read_csv(OUT / "states.csv")
chg = pd.read_csv(OUT / "chargers_clean.csv")
sites = json.loads((OUT / "sites.json").read_text(encoding="utf-8"))
data = pd.read_csv(DATA_CSV, low_memory=False)
g = gpd.read_file(GEOJSON).to_crs(4326)
assert len(g) == len(base) and (g.shapeName.values == base.name.values).all(), "polygon order differs from districts_base.csv"
g["id"] = base.id.values
n = len(g)
idx = {d: i for i, d in enumerate(g.id)}


def zonal_sum(src, geoms, values, window=None):
    """Sum raster values per polygon, each pixel going to the polygon holding its centre. Returns (sums, pixel counts)."""
    arr = src.read(1, window=window).astype("float64")
    arr[(arr == src.nodata) | ~np.isfinite(arr)] = 0
    tr = src.window_transform(window) if window is not None else src.transform
    lab = rasterize(((geom, i + 1) for i, geom in enumerate(geoms)), out_shape=arr.shape, transform=tr, fill=0, dtype="int32")
    return np.bincount(lab.ravel(), weights=arr.ravel(), minlength=len(geoms) + 1)[1:], \
        np.bincount(lab.ravel(), minlength=len(geoms) + 1)[1:], arr, lab, tr


def sample(arr, tr, x, y):
    r, c = rasterio.transform.rowcol(tr, x, y)
    return float(arr[r, c]) if 0 <= r < arr.shape[0] and 0 <= c < arr.shape[1] else 0.0


# ---------- WorldPop 2025: district zonal sum ----------
with rasterio.open(WORLDPOP) as wp:
    pop, npx, wp_arr, wp_lab, wp_tr = zonal_sum(wp, g.geometry, None)
    px_deg = wp.res[0]
area_km2 = g.to_crs(AREA_CRS).area.values / 1e6
for i in np.where(npx == 0)[0]:  # district smaller than a pixel: density at its centre times its area
    p = g.geometry.iloc[i].representative_point()
    px_km2 = (px_deg * 111.32 * np.cos(np.radians(p.y))) * (px_deg * 110.57)
    pop[i] = sample(wp_arr, wp_tr, p.x, p.y) * area_km2[i] / px_km2
small_pop = [g.id.iloc[i] for i in np.where(npx == 0)[0]]

# ---------- GHS-SMOD 2025: urban extent share ----------
gm = g.to_crs("ESRI:54009")
with rasterio.open(f"zip://{SMOD_ZIP.as_posix()}!/{next(x for x in zipfile.ZipFile(SMOD_ZIP).namelist() if x.endswith('.tif'))}") as sm:
    win = from_bounds(*gm.total_bounds, transform=sm.transform).round_offsets().round_lengths()
    smod = sm.read(1, window=win)
    sm_tr = sm.window_transform(win)
    lab = rasterize(((geom, i + 1) for i, geom in enumerate(gm.geometry)), out_shape=smod.shape, transform=sm_tr, fill=0, dtype="int32")
    valid = smod > 0  # SMOD nodata is -200
    tot = np.bincount(lab[valid], minlength=n + 1)[1:]
    urb = np.bincount(lab[valid & (smod >= URBAN_SMOD)], minlength=n + 1)[1:]
urban_share = np.where(tot > 0, urb / np.maximum(tot, 1), np.nan)
for i in np.where(tot == 0)[0]:
    p = gm.geometry.iloc[i].representative_point()
    r, c = rasterio.transform.rowcol(sm_tr, p.x, p.y)
    urban_share[i] = float(smod[r, c] >= URBAN_SMOD)


# ---------- context points: district by polygon ----------
def in_district(df):
    pts = gpd.GeoDataFrame(df.reset_index(drop=True), geometry=gpd.points_from_xy(df.lon, df.lat), crs=4326)
    j = gpd.sjoin(pts, g[["id", "geometry"]], how="left", predicate="within")
    j = j[~j.index.duplicated()]
    return j[j.id.notna()].assign(di=lambda x: x.id.map(idx)).drop(columns=["geometry", "index_right"])


ctx = data[data.layer == "context"]
tour = in_district(ctx[ctx.metric == "tourism_site"][["lat", "lon", "name"]].assign(kind=0))
ind = in_district(ctx[ctx.metric == "industrial_area"][["lat", "lon", "name"]].assign(kind=1))

# airports: HOT export points are mostly apron features (gates, stands, towers), so cluster them into one airport each
air_raw = json.loads((RAW / "context" / "airports_points.geojson").read_text(encoding="utf-8"))["features"]
AIR_TAGS = {"aerodrome", "airstrip", "terminal", "gate", "parking_position", "holding_position", "tower", "threshold"}
a = pd.DataFrame([{"lon": f["geometry"]["coordinates"][0], "lat": f["geometry"]["coordinates"][1], "aeroway": f["properties"]["aeroway"],
                   "name": f["properties"].get("name:en") or f["properties"].get("name")}
                  for f in air_raw if f["properties"].get("aeroway") in AIR_TAGS and f["geometry"]["type"] == "Point"])
am = to_m(a.lat, a.lon)
pairs = cKDTree(am).query_pairs(AIRPORT_CLUSTER_KM * 1000, output_type="ndarray")
_, lbl = connected_components(csr_matrix((np.ones(len(pairs)), (pairs[:, 0], pairs[:, 1])), shape=(len(a), len(a))), directed=False)
a["cl"] = lbl
airports = []
for _, c in a.groupby("cl"):
    core = c[c.aeroway.isin(["aerodrome", "airstrip", "terminal"])]
    if core.empty and len(c) < 3:  # a lone tower or stand is not an airport
        continue
    named = pd.concat([c[c.aeroway == "aerodrome"], c]).name.dropna()
    airports.append({"lat": c.lat.mean(), "lon": c.lon.mean(), "name": named.iloc[0] if len(named) else "Airfield", "kind": 2})
air = in_district(pd.DataFrame(airports))

pp_raw = json.loads((RAW / "context" / "power_plants.geojson").read_text(encoding="utf-8"))["features"]
PP_TYPES = sorted({f["properties"]["type"].replace("_power_plant", "") for f in pp_raw})
pp = in_district(pd.DataFrame([{
    "lon": f["geometry"]["coordinates"][0], "lat": f["geometry"]["coordinates"][1], "name": f["properties"].get("plant_name") or f["properties"].get("proj_name") or "",
    "type": PP_TYPES.index(f["properties"]["type"].replace("_power_plant", "")),
    "mw": pd.to_numeric(f["properties"].get("inst_cap"), errors="coerce")} for f in pp_raw]))

count = lambda df: np.bincount(df.di.astype(int), minlength=n)
dc = pd.DataFrame({"id": g.id, "population2025": np.round(pop).astype(int), "urbanExtentShare": np.round(urban_share, 4),
                   "tourism": count(tour), "industrial": count(ind), "airports": count(air), "powerPlants": count(pp)})
dc["chargers"] = base.chargers.values
dc["evs"] = dc.id.map(gap.evs).values
dc["chargersPerLakh"] = (dc.chargers / dc.population2025 * 1e5).round(3)
dc["chargersPer1000Evs"] = np.where(dc.evs > 0, (dc.chargers / dc.evs.where(dc.evs > 0) * 1000).round(3), np.nan)
assert (dc.population2025 > 0).all(), dc[dc.population2025 <= 0].id.tolist()

# ---------- states: per-capita and oil-company uptime ----------
off = pd.read_csv(RAW / "chargers" / "official_statewise_counts.csv")
tot_row = off[off.state == "Total"].iloc[0]
assert (int(tot_row.omc_installed_2026_03_01), int(tot_row.omc_operational_2026_03_01)) == (OMC_INSTALLED, OMC_OPERATIONAL)
off = off[off.state != "Total"].copy()
off["name"] = off.state.map(lambda s: canon_state(s) or canon_state(s + " Islands"))
assert off.name.notna().all() and off.name.is_unique, off[off.name.isna()].state.tolist()
assert off.omc_installed_2026_03_01.sum() == OMC_INSTALLED and off.omc_operational_2026_03_01.sum() == OMC_OPERATIONAL
dstate = base.set_index("id").state
sc = dc.assign(state=dc.id.map(dstate)).groupby("state")[["population2025", "chargers", "evs"]].sum()
sc = states.set_index("name")[["evs", "chargers"]].join(sc.population2025)
sc["chargersPerLakh"] = (sc.chargers / sc.population2025 * 1e5).round(3)
sc["chargersPer1000Evs"] = np.where(sc.evs > 0, (sc.chargers / sc.evs.where(sc.evs > 0) * 1000).round(3), np.nan)
up = off.set_index("name")[["omc_installed_2026_03_01", "omc_operational_2026_03_01"]]
up.columns = ["uptimeInstalled", "uptimeOperational"]
sc = sc.join(up)
sc["uptimeShare"] = (sc.uptimeOperational / sc.uptimeInstalled).round(4)
assert sc.uptimeShare.dropna().between(0, 1).all()

# ---------- sites: grid readiness and context words ----------
grid_class = lambda km: "near" if km <= NEAR_KM else "medium" if km <= MEDIUM_KM else "far"
trees = {k: (cKDTree(to_m(df.lat, df.lon)) if len(df) else None) for k, df in
         [("tourism", tour), ("industrial", ind), ("airport", air), ("powerPlant", pp)]}
WORD = {"tourism": ("tourism site", "tourism sites"), "industrial": ("industrial area", "industrial areas"),
        "airport": ("airport or airfield", "airports or airfields"), "powerPlant": ("power plant", "power plants")}
site_ctx = {}
for s in sites:
    p = to_m([s["lat"]], [s["lon"]])[0]
    got = [(k, len(t.query_ball_point(p, CONTEXT_KM * 1000))) for k, t in trees.items()]
    parts = [f"{c} {WORD[k][c > 1]}" for k, c in got if c]
    site_ctx[s["id"]] = {"gridReadiness": grid_class(s["nearestSubstationKm"]),
                         "contextWords": f"Within {CONTEXT_KM:g} km: {', '.join(parts)} (OSM, CEA)." if parts else ""}

# ---------- city clips: GHSL urban centre limited to the city's districts ----------
uz = zipfile.ZipFile(UCDB_ZIP)
gpkg = next(x for x in uz.namelist() if x.endswith(".gpkg"))
uc = gpd.read_file(f"zip://{UCDB_ZIP.as_posix()}!{gpkg}", layer=gpd.list_layers(f"zip://{UCDB_ZIP.as_posix()}!{gpkg}").name.iloc[0])
name_col = next(c for c in uc.columns if c.upper() in ("GC_UCN_MAI_2025", "UC_NM_MN", "NAME_MAIN"))
pop_col, cnt_col = "GC_POP_TOT_2025", "GC_CNT_GAD_2025"
uc = uc.to_crs(4326)
chg_pts = gpd.GeoSeries(gpd.points_from_xy(chg.lon, chg.lat), crs=4326)
g_eq = g.to_crs(AREA_CRS)


def wp_sum(geom):
    """WorldPop sum inside one geometry: zonal_sum on the full raster, without re-reading it."""
    lab1 = rasterize([(geom, 1)], out_shape=wp_arr.shape, transform=wp_tr, fill=0, dtype="int32")
    return np.bincount(lab1.ravel(), weights=wp_arr.ravel(), minlength=2)[1]


def rnd(c):
    return [rnd(x) for x in c] if isinstance(c[0], (list, tuple)) else [round(c[0], 4), round(c[1], 4)]


# which urban centres: the overrides by name (as before), then every other Indian centre of 10 lakh or more
big = uc[uc[cnt_col].astype(str).str.fullmatch("India") & (uc[pop_col] >= CITY_MIN_POP)].sort_values(pop_col, ascending=False)
picks = []  # (city name, UCDB row, district ids)
for city, (uc_name, dids) in CITIES.items():
    hit = uc[uc[name_col].astype(str).str.fullmatch(uc_name, case=False)]
    hit = hit[hit.representative_point().within(g[g.id.isin(dids + ["maharashtra-thane"])].union_all())]
    assert len(hit) == 1, f"{city}: {len(hit)} urban centres named {uc_name}"
    picks.append((city, hit.iloc[0], dids))
taken = {p[1].name for p in picks}
for i, r in big.iterrows():
    if i in taken:
        continue
    r_eq = gpd.GeoSeries([r.geometry], crs=4326).to_crs(AREA_CRS).iloc[0]
    cand_i = g_eq.sindex.query(r_eq, predicate="intersects")
    share = {g.id.iloc[j]: g_eq.geometry.iloc[j].intersection(r_eq).area / r_eq.area for j in cand_i}
    dids = sorted((d for d, s in share.items() if s >= CITY_DISTRICT_MIN), key=lambda d: -share[d])
    assert dids, f"{r[name_col]}: no district holds {CITY_DISTRICT_MIN:.0%} of it"
    picks.append((str(r[name_col]), r, dids))

cities = []
for city, hit, dids in picks:
    dist_union = g[g.id.isin(dids)].union_all()
    clip = hit.geometry.intersection(dist_union).simplify(0.002, preserve_topology=True).intersection(dist_union)
    clip_eq = gpd.GeoSeries([clip], crs=4326).to_crs(AREA_CRS).iloc[0]
    per_d = {d: wp_sum(clip.intersection(g.geometry.iloc[idx[d]])) for d in dids}
    city_pop = sum(per_d.values())
    evs = sum(gap.evs[d] * per_d[d] / pop[idx[d]] for d in dids)
    inside = int(chg_pts.within(clip).sum())
    geo = json.loads(json.dumps(mapping(clip)))
    geo["coordinates"] = rnd(geo["coordinates"])
    cities.append({"id": slug(city), "name": city, "districtIds": dids, "outline": geo, "areaKm2": round(clip_eq.area / 1e6, 1),
                   "population2025": int(round(city_pop)), "chargers": inside, "evsModelled": int(round(evs)),
                   "chargersPerLakh": round(inside / city_pop * 1e5, 3), "evsPerCharger": round(evs / inside, 1) if inside else None,
                   "ucdbName": str(hit[name_col]), "ucdbPopulation2025": int(round(float(hit[pop_col])))})
cities.sort(key=lambda c: -c["ucdbPopulation2025"])
assert len({c["id"] for c in cities}) == len(cities), "duplicate city ids"

# ---------- write ----------
dc.drop(columns=["chargers", "evs"]).to_csv(OUT / "districts_context.csv", index=False)
sc.reset_index().rename(columns={"index": "name"})[["name", "population2025", "chargersPerLakh", "chargersPer1000Evs", "uptimeInstalled",
                                                    "uptimeOperational", "uptimeShare"]].to_csv(OUT / "states_context.csv", index=False)
w = lambda f, o: (OUT / f).write_text(json.dumps(o, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
w("sites_context.json", site_ctx)
rows = pd.concat([tour, ind, air])
w("context_points.json", {"kinds": ["tourism", "industrial", "airport"],
                          "rows": [[round(r.lat, 4), round(r.lon, 4), int(r.kind), str(r.name)[:40] if isinstance(r.name, str) else "", int(r.di)]
                                   for r in rows.itertuples()]})
w("powerplants.json", {"types": PP_TYPES, "rows": [[round(r.lat, 4), round(r.lon, 4), int(r.type), str(r.name)[:50],
                                                     None if pd.isna(r.mw) else float(r.mw), int(r.di)] for r in pp.itertuples()]})
w("cities.json", cities)
w("context_national.json", {"citiesExpected": int(len(set(big.index) | taken)), "cityMinPopulation": CITY_MIN_POP,
                            "pmEdrive": PM_EDRIVE, "omcStations": {
    "installed": OMC_INSTALLED, "operational": OMC_OPERATIONAL, "asOf": OMC_AS_OF, "share": round(OMC_OPERATIONAL / OMC_INSTALLED, 4),
    "source": "PIB release 2246042", "url": "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2246042"}})

A = lambda i, label, value, source, kind: {"id": i, "label": label, "value": value, "source": source, "kind": kind}
assumptions = [
    A("population-2025", "District population 2025", "WorldPop 2025 constrained 1 km estimate (R2025A), summed per district: each pixel counts "
      f"for the district holding its centre. {len(small_pop)} districts smaller than one pixel use the density at their centre times their area "
      f"({', '.join(small_pop) or 'none'}). India total {int(pop.sum()):,}. Census 2011 population is kept for the gap score. "
      "WorldPop spreads people by a model, so some districts differ a lot from Census: Mumbai City and Mumbai Suburban together get "
      f"{int(pop[idx['maharashtra-mumbai']] + pop[idx['maharashtra-mumbai-suburban']]):,} against "
      f"{int(base.set_index('id').population[['maharashtra-mumbai', 'maharashtra-mumbai-suburban']].sum()):,} in Census 2011, "
      "so per-lakh figures there run high.",
      "data/raw/worldpop/ind_pop_2025_CN_1km_R2025A_UA_v1.tif", "modelled"),
    A("per-capita", "Chargers per lakh people and per 1,000 EVs", "Deduplicated stations found (not adjusted for coverage) divided by WorldPop 2025 "
      "population x 100,000, and by modelled cumulative EVs x 1,000. Null when a district has no modelled EVs. Found stations are about 86% of the "
      "official total, so these are lower bounds.", "scripts/pipeline/05_context.py", "assumed"),
    A("urban-extent", "Urban extent share", f"Share of the district's 1 km GHS-SMOD 2025 cells in an urban cluster or urban centre (class {URBAN_SMOD} "
      "or above: suburban, semi-dense, dense urban cluster, urban centre). Cells go to the district holding their centre.",
      "GHS-SMOD R2023A E2025, 1 km, Mollweide", "modelled"),
    A("omc-uptime", "Charger uptime (oil-company stations)", f"Operational divided by installed oil-company (IOCL, BPCL, HPCL) stations per state, "
      f"as of 1 Mar 2026. National: {OMC_OPERATIONAL:,} of {OMC_INSTALLED:,} ({OMC_OPERATIONAL / OMC_INSTALLED:.0%}). Covers oil-company stations only, "
      "used as the best public proxy for uptime of all public stations.", "PIB release 2246042; data/raw/chargers/official_statewise_counts.csv", "measured"),
    A("pm-edrive", "PM E-DRIVE public chargers", f"{PM_EDRIVE['sanctioned']:,} sanctioned, {PM_EDRIVE['installed']} installed, as of 4 Aug 2026.",
      PM_EDRIVE["source"], "measured"),
    A("grid-readiness", "Site grid readiness", f"From the distance to the nearest OSM substation: near within {NEAR_KM:g} km, medium within {MEDIUM_KM:g} km, "
      "far beyond. OSM substation location only; no data on spare capacity or voltage at the site.", "scripts/pipeline/05_context.py", "assumed"),
    A("context-words", "Places near a site", f"Tourism sites and industrial areas (OSM), airports (HOT OSM export) and power plants (CEA) within "
      f"{CONTEXT_KM:g} km of a site, appended to its reason. Context only; site choice and rank are unchanged.", "scripts/pipeline/05_context.py", "assumed"),
    A("airport-points", "Airports from the HOT export", f"The export is point features (gates, stands, towers, terminals). Points within "
      f"{AIRPORT_CLUSTER_KM:g} km of each other form one airport; a cluster needs an aerodrome, airstrip or terminal point, or 3 points. "
      f"{len(air)} airports and airfields found, including military fields; heliports are left out.", "data/raw/context/airports_points.geojson", "assumed"),
    A("city-clip", f"City clips ({len(cities)} urban centres of 10 lakh or more)",
      f"Every GHSL urban centre in India with a 2025 population of {CITY_MIN_POP:,} or more in GHS-UCDB R2024A ({len(cities)} centres), "
      f"named and ided by the UCDB main name, cut to its districts: each district holding at least {CITY_DISTRICT_MIN:.0%} of the centre's area. "
      "Two are set by hand: Pune district only for Pune; Mumbai City and Mumbai Suburban for Mumbai (Thane and Navi Mumbai are left out). "
      "A GHSL urban centre is any contiguous 1 km area of 1,500 or more people per km2, so some centres are dense rural belts named after "
      f"a town (for example {', '.join(c['name'] for c in cities if c['id'] in ('hajipur', 'maharajganj', 'bibhutpur', 'mehsi')) or 'none'} in Bihar) "
      "and the New Delhi centre spans the NCR districts of Haryana and Uttar Pradesh. Chargers are stations found inside the clip.",
      "GHS-UCDB R2024A", "assumed"),
    A("city-evs", "EVs inside a city clip", "Each district's modelled EVs times the clip's share of the district's WorldPop 2025 population.",
      "scripts/pipeline/05_context.py", "modelled"),
]
sources = [
    {"name": "WorldPop 2025 population, 1 km (R2025A)", "layer": "Population 2025", "rows": n, "licence": "CC BY 4.0",
     "url": "https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/2025/IND/v1/1km_ua/constrained/"},
    {"name": "GHSL GHS-SMOD 2025 (R2023A), 1 km", "layer": "Urban extent", "rows": n, "licence": "CC BY 4.0",
     "url": "https://human-settlement.emergency.copernicus.eu/download.php?ds=smod"},
    {"name": "GHSL Urban Centre Database R2024A", "layer": "City outlines (urban centres of 10 lakh or more)", "rows": len(cities), "licence": "CC BY 4.0",
     "url": "https://human-settlement.emergency.copernicus.eu/ghs_ucdb_2024.php"},
    {"name": "OpenStreetMap (tourism, landuse=industrial)", "layer": "Context points", "rows": len(tour) + len(ind), "licence": "ODbL",
     "url": "https://www.openstreetmap.org"},
    {"name": "HOT OSM export, India airports", "layer": "Airports", "rows": len(air), "licence": "ODbL", "url": "https://data.humdata.org/dataset/hotosm_ind_airports"},
    {"name": "CEA power plants via INDIAN-SHAPEFILES", "layer": "Power plants", "rows": len(pp), "licence": "Open (community GeoJSON of CEA data)",
     "url": "https://github.com/datta07/INDIAN-SHAPEFILES"},
    {"name": "PIB release 2246042", "layer": "Oil-company stations installed and operational", "rows": len(off), "licence": "Govt document",
     "url": "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2246042"},
    {"name": "Lok Sabha reply on PM E-DRIVE (Business Standard, 4 Aug 2026)", "layer": "PM E-DRIVE chargers", "rows": 1, "licence": "Press report",
     "url": PM_EDRIVE["url"]},
]
(OUT / "assumptions_context.json").write_text(json.dumps({"assumptions": assumptions, "sources": sources}, indent=1, ensure_ascii=False), encoding="utf-8")
print(f"population2025 {int(pop.sum()):,}; urban share median {np.nanmedian(urban_share):.2f}; points {len(rows):,}; plants {len(pp)}; airports {len(air)}")
print("uptime", sc.uptimeShare.min(), sc.uptimeShare.max(), "; grid", pd.Series([v["gridReadiness"] for v in site_ctx.values()]).value_counts().to_dict())
for c in cities:
    print(c["name"], {k: v for k, v in c.items() if k not in ("outline", "districtIds")})
print("context ok")
