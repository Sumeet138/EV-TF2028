"""Step 7: join data/processed/ into the client's static JSON files (client/public/data/), see docs/CONTRACT.md.

Fails loudly when an input is missing or an output has the wrong shape. Context fields (step 05) are added on top of the
existing ones; a validation check compares the existing fields with the committed client/public/data files.
Run: uv run --no-project --with pandas --with pyarrow --with openpyxl --with geopandas --with shapely --with scipy python scripts/pipeline/07_export.py
"""
import json
import math
import os
import re
import subprocess
from datetime import datetime, timezone

import geopandas as gpd
import numpy as np
import pandas as pd

from common import DATA_CSV, GEOJSON, OUT, RAW, ROOT, STATES
from shapely.geometry import LineString, Point, shape

DEST = ROOT / "client" / "public" / "data"
DEST.mkdir(parents=True, exist_ok=True)
STAGE = OUT / "export_stage"  # built here, moved into DEST only after the final asserts
STAGE.mkdir(parents=True, exist_ok=True)
OFFICIAL, OFFICIAL_AS_OF = 52718, "2026-07-21"  # Lok Sabha Q.453, BHEL portal count; earlier totals used a different source
MAX_TOTAL, MAX_GEO = 12 * 2**20, 2 * 2**20
need = lambda f: (OUT / f) if (OUT / f).exists() else (_ for _ in ()).throw(FileNotFoundError(f"missing required input data/processed/{f}"))


def clean(o):
    """JSON-safe: NaN/inf -> None, numpy -> python."""
    if isinstance(o, dict):
        return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [clean(v) for v in o]
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, (float, np.floating)):
        return None if not math.isfinite(o) else float(o)
    return o


def write(name, obj, **kw):
    s = json.dumps(clean(obj), separators=(",", ":"), ensure_ascii=False, **kw)
    (STAGE / name).write_text(s, encoding="utf-8")
    return len(s.encode())


def jcol(df, c):
    return df[c].map(lambda v: json.loads(v) if isinstance(v, str) else v)


def records(df, ints=(), nullable_ints=()):
    out = []
    for r in df.to_dict("records"):
        for k in ints:
            r[k] = int(r[k])
        for k in nullable_ints:
            r[k] = None if pd.isna(r[k]) else int(r[k])
        out.append(r)
    return out


# ---------- inputs ----------
base = pd.read_csv(need("districts_base.csv"))
gap = pd.read_csv(need("districts_gap.csv"))
fc = pd.read_csv(need("districts_forecast.csv"))
st = pd.read_csv(need("states.csv"))
chg = pd.read_csv(need("chargers_clean.csv"))
scen = json.loads(need("scenarios.json").read_text())
fmix = json.loads(need("fleetmix.json").read_text())  # measured fleet mix, written by 03_forecast.py
corr = json.loads(need("corridors.json").read_text())
sites = json.loads(need("sites.json").read_text())
valid = json.loads(need("validation.json").read_text(encoding="utf-8"))  # written by 06_validation.py
assump = []
for a in ["gap", "forecast", "corridors"]:
    j = json.loads(need(f"assumptions_{a}.json").read_text())
    assump += j["assumptions"] if isinstance(j, dict) else j
    if isinstance(j, dict) and "norms" in j:
        gap_norms = j["norms"]
for x in assump:  # step 03 (frozen) labels its fit "least-squares on log stock"; it fits annual flow (03_forecast.py)
    if x["id"] == "fc_logistic":
        x["value"] = "Logistic S=K/(1+exp(-r(t-t0))); r, t0 least-squares on annual registrations (the curve's yearly flow), K fixed per scenario, stock anchored to 2025"
ctx_assump = json.loads(need("assumptions_context.json").read_text())
assump += ctx_assump["assumptions"]
ctx_d = pd.read_csv(need("districts_context.csv")).set_index("id")
ctx_s = pd.read_csv(need("states_context.csv")).set_index("name")
ctx_sites = json.loads(need("sites_context.json").read_text())
ctx_nat = json.loads(need("context_national.json").read_text())
ctx_pts = json.loads(need("context_points.json").read_text())
plants = json.loads(need("powerplants.json").read_text())
cities = json.loads(need("cities.json").read_text())
subs_raw = json.loads((RAW / "grid" / "osm_substations.json").read_text())["elements"]
data = pd.read_csv(DATA_CSV, low_memory=False)

# ---------- districts.json ----------
assert base.id.is_unique and gap.id.is_unique and fc.id.is_unique
d = base.merge(gap, on="id", how="left", validate="1:1").merge(fc, on="id", how="left", validate="1:1", suffixes=("", "_fc"))
unscored = d.gapScore.isna()  # no Census match: shown with score 0 / band 1 and confidence low, driver text says why
assert unscored.sum() <= 5 and d.gapDrivers[unscored].str.contains("no gap score").all(), "unexpected unscored districts"
d.loc[unscored, ["gapScore", "gapBand", "population", "urbanShare", "nightlights"]] = [0, 1, 0, 0, 0]
d[["population", "urbanShare", "nightlights"]] = d[["population", "urbanShare", "nightlights"]].fillna(0)
for c in ["evsByYear", "gapDrivers", "fleetMix"]:
    d[c] = jcol(d, c)

FY = ["2027", "2030", "2035"]
if "forecast" in d.columns:
    d["forecast"] = jcol(d, "forecast")
else:  # flat columns: f<year>_<field> or <field>_<year>
    def find(y, f):
        for pat in (f"{f}{y}", f"{f}_{y}", f"{y}_{f}", f"f{y}_{f}", f"{f}.{y}"):
            if pat in d.columns:
                return pat
        raise KeyError(f"districts_forecast.csv: no column for {f} {y}")
    fields = ["evs", "chargersRequired", "chargersToAdd", "demandMWhPerDay"]
    types = ["ac", "dc30", "dc60", "dc120"]
    fcs = []
    for _, r in d.iterrows():
        fcs.append({y: {**{f: float(r[find(y, f)]) if f == "demandMWhPerDay" else int(r[find(y, f)]) for f in fields},
                        "byType": {t: int(r[find(y, t)]) for t in types}} for y in FY})
    d["forecast"] = fcs
for r in d.forecast:
    assert set(r) == set(FY) and all({"evs", "chargersRequired", "chargersToAdd", "byType", "demandMWhPerDay"} <= set(v) for v in r.values())

D_COLS = ["id", "name", "state", "code", "lat", "lon", "areaKm2", "population", "urbanShare", "nightlights", "evs", "evsByYear",
          "chargers", "chargersAdjusted", "connectors", "evsPerCharger", "coverageKm", "within3kmShare", "substations",
          "tollPlazas", "evsSource", "gapScore", "gapBand", "gapDrivers", "confidence", "forecast", "fleetMix", "fleetMixSource", "fleetMixEvs"]
dist = d[D_COLS].copy()
dist = dist.astype(object).where(dist.notna(), None)
districts = records(dist, ints=["population", "evs", "chargers", "substations", "tollPlazas", "gapBand", "fleetMixEvs"], nullable_ints=["connectors"])
assert len(districts) == len(base) > 700
id_index = {x["id"]: i for i, x in enumerate(districts)}

# ---------- states.json ----------
st["evsByYear"] = jcol(st, "evsByYear")
if "chargersToAdd2030" not in st.columns:
    st["chargersToAdd2030"] = st.name.map(d.assign(a=d.forecast.map(lambda f: f["2030"]["chargersToAdd"])).groupby("state").a.sum())
S_COLS = ["name", "evs", "evsByYear", "evShare2025", "chargers", "chargersAdjusted", "evsPerCharger", "coverageFactor",
          "gapScore", "gapBand", "districts", "chargersToAdd2030"]
sdf = st[S_COLS].astype(object)
sdf = sdf.where(sdf.notna(), None)
states = records(sdf, ints=["evs", "chargers", "gapBand", "districts", "chargersToAdd2030"])
for x in states:  # measured fleet mix (03_forecast.py): the state's own, or the national one under 200 EVs
    m = fmix["states"][x["name"]]
    x.update({"fleetMix": m["fleetMix"], "fleetMixSource": m["fleetMixSource"], "fleetMixLevel": m["level"]})
assert {s["name"] for s in states} == set(STATES)

# ---------- national.json ----------
vah = data[data.layer == "ev_registrations"]
tot25 = vah[(vah.metric == "registrations_TOTAL") & (vah.year.astype(str) == "2025")].value.sum()
ev_year = {}
for s in states:
    for y, v in s["evsByYear"].items():
        ev_year[int(y)] = ev_year.get(int(y), 0) + v
off = data[(data.layer == "charger") & (data.level == "national")].sort_values("year")
series = [{"date": str(r.year), "stations": int(r.value)} for r in off.itertuples()]
series.append({"date": OFFICIAL_AS_OF, "stations": OFFICIAL})
found = len(chg)
national = {
    "evsCumulative": int(sum(s["evs"] for s in states)), "evs2025": int(ev_year[2025]), "vehicles2025": int(tot25),
    "chargersFound": found, "chargersOfficial": OFFICIAL, "chargersOfficialAsOf": OFFICIAL_AS_OF,
    "coverageShare": found / OFFICIAL, "officialSeries": series,
    "evSeries": [{"year": y, "evs": int(v)} for y, v in sorted(ev_year.items())],
    "chargersToAdd": {y: int(sum(x["forecast"][y]["chargersToAdd"] for x in districts)) for y in FY},
    "chargersToAddRange": json.loads((OUT / "scenarios.json").read_text()).get("sensitivity"),
    "fleetMix": {**fmix["national"]["fleetMix"]},
    "fleetMixEvs": fmix["national"]["evs"],
    "fleetMixExcludedShare": fmix["national"]["excludedShare"],
}

# ---------- context fields (step 05): added on top, existing fields untouched ----------
num = lambda v: None if v is None or (isinstance(v, float) and not math.isfinite(v)) or pd.isna(v) else float(v)
for x in districts:
    c = ctx_d.loc[x["id"]]
    x.update({"population2025": int(c.population2025), "chargersPerLakh": num(c.chargersPerLakh),
              "chargersPer1000Evs": num(c.chargersPer1000Evs), "urbanExtentShare": float(c.urbanExtentShare),
              "context": {"tourism": int(c.tourism), "industrial": int(c.industrial), "airports": int(c.airports),
                          "powerPlants": int(c.powerPlants)}})
for x in states:
    c = ctx_s.loc[x["name"]]
    x.update({"population2025": int(c.population2025), "chargersPerLakh": num(c.chargersPerLakh),
              "chargersPer1000Evs": num(c.chargersPer1000Evs),
              "uptime": None if pd.isna(c.uptimeInstalled) else {
                  "share": float(c.uptimeOperational / c.uptimeInstalled), "installed": int(c.uptimeInstalled),
                  "operational": int(c.uptimeOperational), "asOf": ctx_nat["omcStations"]["asOf"]}})
for x in sites:
    c = ctx_sites[x["id"]]
    x["gridReadiness"] = c["gridReadiness"]
    if c["contextWords"]:
        x["reason"] = x["reason"] + " " + c["contextWords"]
national["pmEdrive"] = ctx_nat["pmEdrive"]
national["omcStations"] = ctx_nat["omcStations"]
# MHI count of chargers (charge points, not stations), footnote only: not comparable with the station total
national["chargersMhi"] = {"chargers": 67657, "swapping": 1139, "asOf": "2026-08-07",
                           "source": "Ministry of Heavy Industries release, reported by ANI, 12 Aug 2026",
                           "url": "https://www.aninews.in/news/business/indias-ev-charging-network-expands-to-67657-1672-lakh-evs-sold-under-fame-ii20260812142901/"}

# ---------- national coverage (ticket 9): low-coverage flag per state and the counts for the Data page ----------
COVERAGE_LOW = 0.40  # a state is flagged when its found stations are under 40% of the official count (coverageFactor)
VALIDATED_MIN = 0.5  # a state counts as RTO-validated when the crosswalk places at least half its RTO EVs in districts
for x in states:
    x["coverageLow"] = bool(x["coverageFactor"] < COVERAGE_LOW)
low_states = sorted((s for s in states if s["coverageLow"]), key=lambda s: s["coverageFactor"])
rto_states = (valid["vahan"].get("national") or {}).get("byState", [])
sc_states = valid["spotCheckStates"]["states"]
national["nationalCoverage"] = {
    "statesWithRtoData": sum(1 for r in rto_states if r["actual"] > 0),
    "statesValidated": sum(1 for r in rto_states if r["actual"] > 0 and r["evShareMatched"] >= VALIDATED_MIN),
    "validatedMinEvShare": VALIDATED_MIN,
    "citiesCovered": len(cities),
    "cityMinPopulation": ctx_nat["cityMinPopulation"],
    "spotCheckedDistricts": sum(len(s["districts"]) for s in sc_states),
    "spotCheckedStates": len(sc_states),
    "lowCoverageStates": len(low_states),
    "lowCoverageStateNames": [s["name"] for s in low_states],
    "lowCoverageThreshold": COVERAGE_LOW,
}

# ---------- chargers.json, substations.json ----------
SRC = ["Tata Power", "Statiq", "BEE", "OCM", "Operators", "EV Charge India", "OSM"]
PHONE = re.compile(r"[\s,.(-]*(?:ph\.?|call|mob\.?|phone|tel\.?|contact)?[\s:.-]*(?:\+?91[- ]?)?(?<!\d)[6-9]\d{9}(?!\d)\)?", re.I)  # some listings carry a phone number in the name
DIGITS = re.compile(r"\+?\d(?:[\s\-/().]*\d){6,}")  # 7+ digits in one run, separators allowed: landlines like 11023-93482, consumer or meter ids
NAMED_SRC = {"Tata Power", "Statiq", "Operators"}  # names published only from company maps; BEE, OCM, EV Charge India and OSM listings can name a person


def scrub(name):
    """Station name with phone numbers and long digit runs removed; None when nothing is left."""
    if not isinstance(name, str):
        return None
    s = DIGITS.sub(" ", PHONE.sub(" ", name))
    s = re.sub(r"\(\s*[-/.,]*\s*\)", " ", s)
    s = re.sub(r"\s+", " ", s).strip(" ,.-:;/(")
    return s[:60].strip() or None


chg["si"] = chg.sources.str.split("|").str[0].map(SRC.index)
chargers = {"sources": SRC, "rows": [[round(r.lat, 5), round(r.lon, 5), int(r.si), scrub(r.name) if SRC[r.si] in NAMED_SRC else None,
                                      id_index[r.districtId]] for r in chg.itertuples()]}


# ---------- integration summary (Data page): listings per source, merged stations, snapshot dates ----------
# Snapshot dates: "fetched" stamps inside the raw files (Ola, ChargeMOD, Relux, Zeon), the Overpass timestamp (OSM),
# the commit that added the Tata Power, Statiq and OCM exports (2026-10-29), and the BEE file name (Dec 2024).
INTEG = [  # label in chargers.json, data.csv source prefixes, snapshot, url
    ("Tata Power", ["Tata Power EZ Charge map"], "2026-10-29", "https://ezcharge.tatapower.com/evselfcare"),
    ("Statiq", ["Statiq map"], "2026-10-29", "https://www.statiq.in/ev-charging-station"),
    ("BEE", ["BEE EV Yatra snapshot Dec 2024"], "2024-12", "https://evyatra.beeindia.gov.in"),
    ("OCM", ["Open Charge Map"], "2026-10-29", "https://openchargemap.org"),
    ("Operators", ["Ola locator", "ChargeMOD locator", "Relux locator"], "2026-10-30", ""),
    ("EV Charge India", ["EV Charge India merged dataset Dec 2026"], "2026-12-01", "https://github.com/reclaimchennai/india-ev-charging-dataset"),
    ("OSM", ["OpenStreetMap"], "2026-10-29", "https://www.openstreetmap.org"),
]
assert [x[0] for x in INTEG] == SRC
pts = data[(data.layer == "charger") & (data.level == "point")]
touched = chg.sources.str.split("|").explode().value_counts()
primary = chg.si.value_counts()
integration = {
    "listingsRaw": int(len(pts)),
    "listingsInIndia": int(chg.listings.sum()),
    "stations": found,
    "rule": "Two listings are the same station when they are within 30 m, or within 100 m and their names match "
            "(one name's words contain the other's, or name similarity of 0.6 or more). A pair with an EV Charge India station "
            "uses that dataset's own rule: within 75 m, or within 150 m with matching names; two EV Charge India stations never merge, "
            "because its makers already deduplicated them. Linked listings merge into one station; "
            "its name and position come from the first source in the order Tata Power, Statiq, BEE, OCM, operator locators, "
            "EV Charge India, OSM. Names are published only when that source is a company map (Tata Power, Statiq, operator locators), "
            "with phone numbers and long digit runs removed; BEE, OCM, EV Charge India and OSM stations carry no name.",
    "sources": [{"name": n, "listings": int(pts.source.isin(src).sum()), "stations": int(touched.get(n, 0)),
                 "primary": int(primary.get(i, 0)), "snapshot": snap, "url": url}
                for i, (n, src, snap, url) in enumerate(INTEG)],
    "pending": [{"name": "Zeon locator", "rows": int(((data.layer == "charger_pending") & (data.source == "Zeon locator")).sum()),
                 "snapshot": "2026-10-30",
                 "reason": "Collected after the Round 1 figures were fixed. Held back until it is merged, so the published counts stay stable."}],
}
assert sum(s["primary"] for s in integration["sources"]) == found
assert integration["listingsInIndia"] <= integration["listingsRaw"]


def kv(tags):
    v = [float(x) for x in re.split(r"[;,]", tags.get("voltage", "")) if re.fullmatch(r"\s*\d+(\.\d+)?\s*", x)]
    return round(max(v) / 1000, 1) if v else None


subs = []
for e in subs_raw:
    p = e if "lat" in e else e.get("center")
    if p:
        subs.append([round(p["lat"], 4), round(p["lon"], 4), kv(e.get("tags", {}))])

# ---------- districts.geojson ----------
g = gpd.read_file(GEOJSON).to_crs(4326)
assert len(g) == len(base) and (g.shapeName.values == base.name.values).all(), "polygon order differs from districts_base.csv"
g["id"] = base.id.values
tol = 0.004
while True:
    geo = g[["id", "geometry"]].copy()
    geo["geometry"] = geo.geometry.simplify(tol, preserve_topology=True)
    txt = geo.to_json(drop_id=True, na="null", show_bbox=False)
    txt = re.sub(r"(\d+\.\d{3})\d+", r"\1", txt)  # ~100 m
    if len(txt.encode()) < MAX_GEO * 0.95 or tol > 0.1:
        break
    tol *= 1.3
(STAGE / "districts.geojson").write_text(txt, encoding="utf-8")
assert not any(f["geometry"] is None for f in json.loads(txt)["features"]), "simplification emptied a polygon"

# ---------- meta.json ----------
cnt = lambda **q: int(len(data.query(" and ".join(f"{k} == {v!r}" for k, v in q.items()))))
sources = [
    {"name": "VAHAN4 dashboard (MoRTH)", "layer": "EV registrations by state", "rows": cnt(layer="ev_registrations"), "licence": "Govt open data", "url": "https://vahan.parivahan.gov.in/vahan4dashboard"},
    {"name": "Tata Power EZ Charge map", "layer": "Chargers", "rows": cnt(source="Tata Power EZ Charge map"), "licence": "Scraped from public map", "url": "https://ezcharge.tatapower.com/evselfcare"},
    {"name": "Statiq map", "layer": "Chargers", "rows": cnt(source="Statiq map"), "licence": "Scraped from public map", "url": "https://www.statiq.in/ev-charging-station"},
    {"name": "OpenStreetMap (amenity=charging_station)", "layer": "Chargers", "rows": cnt(source="OpenStreetMap", layer="charger"), "licence": "ODbL", "url": "https://www.openstreetmap.org"},
    {"name": "BEE EV Yatra snapshot, Dec 2024", "layer": "Chargers", "rows": cnt(source="BEE EV Yatra snapshot Dec 2024"), "licence": "Unclear: public GitHub copy, no licence", "url": "https://evyatra.beeindia.gov.in"},
    {"name": "Open Charge Map", "layer": "Chargers", "rows": cnt(source="Open Charge Map"), "licence": "CC BY 4.0 (contributor data)", "url": "https://openchargemap.org"},
    {"name": "Ola, ChargeMOD and Relux locators", "layer": "Chargers", "rows": cnt(layer="charger", source="Ola locator") + cnt(layer="charger", source="ChargeMOD locator") + cnt(layer="charger", source="Relux locator"), "licence": "Scraped from public sites", "url": ""},
    {"name": "Zeon locator (pending, not in the counts)", "layer": "Chargers", "rows": cnt(layer="charger_pending", source="Zeon locator"), "licence": "Scraped from public site", "url": ""},
    {"name": "Parliament replies and PIB", "layer": "Official state charger counts", "rows": cnt(layer="charger_official"), "licence": "Govt document", "url": "https://sansad.in"},
    {"name": "India Data Portal VAHAN", "layer": "EV registrations by RTO, 2022-2026", "rows": cnt(layer="ev_registrations_rto"), "licence": "ODC-BY", "url": "https://indiadataportal.com"},
    {"name": "PM GatiShakti MoRTH National Highways", "layer": "Road geometry (June 2022)", "rows": 10317, "licence": "Govt open data", "url": "https://indiadataportal.com"},
    {"name": "Rajya Sabha Q3929 via data.gov.in", "layer": "Official national charger totals", "rows": cnt(source="Rajya Sabha Q3929 via data.gov.in"), "licence": "GODL-India", "url": "https://data.gov.in"},
    {"name": "geoBoundaries gbOpen IND ADM2", "layer": "District polygons (2021)", "rows": len(g), "licence": "ODbL", "url": "https://www.geoboundaries.org"},
    {"name": "MoRTH toll plazas via PM GatiShakti", "layer": "Roads", "rows": cnt(layer="roads"), "licence": "CC0", "url": "https://github.com/yashveeeeeer/india-geodata"},
    {"name": "Census 2011 district table", "layer": "Population, households, vehicles", "rows": cnt(layer="demographics"), "licence": "Govt open data", "url": "https://github.com/nishusharma1608/India-Census-2011-Analysis"},
    {"name": "VIIRS night lights 2024", "layer": "Economic activity", "rows": cnt(layer="economy"), "licence": "Open", "url": "https://github.com/yashveeeeeer/india-geodata"},
    {"name": "OpenStreetMap (power=substation)", "layer": "Grid", "rows": len(subs), "licence": "ODbL", "url": "https://www.openstreetmap.org"},
    {"name": "MoP EV charging guidelines (2022, amended 2023)", "layer": "Spacing norms", "rows": 0, "licence": "Govt document", "url": "https://powermin.gov.in"},
] + ctx_assump["sources"]
norms = gap_norms  # quoted clause from the MoP guidelines, written by 02_gap.py
assert {"urbanSpacingKm", "highwaySpacingKm", "source"} <= set(norms)

pop_c = pd.read_csv(RAW / "demographics/census2011_districts.csv").Population.sum()


def committed(name):
    """The file as committed at HEAD, for the unchanged-fields check."""
    r = subprocess.run(["git", "show", f"HEAD:client/public/data/{name}"], cwd=ROOT, capture_output=True, check=True)
    return json.loads(r.stdout.decode("utf-8"))


def same_as_committed():
    """Every field in the committed districts, states and sites keeps its value; a site reason may only grow (context words)."""
    bad = []
    for name, rows, key in [("districts.json", districts, "id"), ("states.json", states, "name"), ("sites.json", sites, "id")]:
        new = {r[key]: r for r in clean(rows)}
        old = committed(name)
        if {r[key] for r in old} != set(new):
            bad.append(f"{name}: row set differs")
            continue
        for o in old:
            n = new[o[key]]
            for k, v in o.items():
                if k in ("reason", "gridReadiness") or k in CONTEXT_KEYS:
                    continue
                if n.get(k) != v:
                    bad.append(f"{name} {o[key]}.{k}")
            if "reason" in o and not CORR_WORDS.sub("", n["reason"]).startswith(CORR_WORDS.sub("", o["reason"])):  # the committed reason may already carry the corridor sentence
                bad.append(f"{name} {o[key]}.reason")
    return bad


# 04_corridors.py: an urban site within 5 km of a corridor names it (added after the committed snapshot)
CORR_WORDS = re.compile(r" It also sits within 5 km of (NH \S+), where the longest stretch without a listed charger is [\d.]+ km \(norm: one every [\d.]+ km\)\.")


CONTEXT_KEYS = {"population2025", "chargersPerLakh", "chargersPer1000Evs", "urbanExtentShare", "context", "uptime"}
changed = same_as_committed()
# A deliberate input change (a new source) moves the figures on purpose: EXPORT_REBASELINE=<reason> accepts it for one run.
# Commit the result, then rerun without it so the check compares against the new committed files again.
REBASELINE = os.environ.get("EXPORT_REBASELINE", "").strip()
fin = lambda v: v is None or math.isfinite(v)
geom_by_id = dict(zip(g.id, g.geometry))
city_in = [(c["name"], shape(c["outline"]).intersection(gpd.GeoSeries([geom_by_id[i] for i in c["districtIds"]]).union_all()).area
            / shape(c["outline"]).area) for c in cities]
upt = [s["uptime"]["share"] for s in states if s["uptime"]]
site_ids = {s["districtId"] for s in sites}
# corridor sites: distance to their own corridor line, in km (EPSG:7755, India-wide metric projection)
corr_line = gpd.GeoSeries({c["id"]: LineString(c["path"]) for c in corr}, crs=4326).to_crs(7755)
corr_sites = [s for s in sites if s.get("corridor")]
corr_pts = gpd.GeoSeries([Point(s["lon"], s["lat"]) for s in corr_sites], crs=4326).to_crs(7755)
corr_km = [corr_line[s["corridor"]].distance(p) / 1000 if s["corridor"] in corr_line.index else math.inf
           for s, p in zip(corr_sites, corr_pts)]
corr_name = {c["id"]: c["name"] for c in corr}
urban_corr = [s for s in sites if s.get("corridor") and s["reason"].startswith("Covers about")]
op_tot = valid["spotCheckStates"]["operatorRowsTotal"]
sc_d = [(s, d) for s in sc_states for d in s["districts"]]
spot_ok = ({s["state"] for s in sc_states} == {s["name"] for s in states if s["chargers"] > 0}
           and all(1 <= len(s["districts"]) <= 2 and [d["role"] for d in s["districts"]] == ["high-gap", "low-gap"][:len(s["districts"])]
                   and s["districts"][0]["gapScore"] >= s["districts"][-1]["gapScore"] for s in sc_states)
           and all(districts[id_index[d["id"]]]["state"] == s["state"] and d["confirmedByEye"] == "pending" for s, d in sc_d)
           and all(sum(d["operatorMap"][k] for _, d in sc_d) <= op_tot[k] for k in op_tot))
# fleet mix: shares, sources, and the category export against the fuel export (data/raw/vahan_rto/india_rto_2014-2026.csv)
MIX_SRC = {"rto", "state", "national-fallback"}
mix_bad = [x["id"] for x in districts if set(x["fleetMix"]) != {"2W", "3W", "4W"} or abs(sum(x["fleetMix"].values()) - 1) > 1e-9
           or min(x["fleetMix"].values()) < 0]
fuel_file = RAW / "vahan_rto" / "india_rto_2014-2026.csv"
fuel = pd.read_csv(fuel_file)
code_state = {v[0]: k for k, v in STATES.items()} | {"OR": "Odisha", "TG": "Telangana", "DD": "Dadra and Nagar Haveli and Daman and Diu"}
fuel_st = fuel.groupby(fuel.state_code.map(code_state)).evs.sum()
MIX_TOL, MIX_TOL_MIN = 0.02, 1000  # within 2% for every state with 1,000 EVs or more; smaller ones listed
mix_diff = {s: v["allEvs"] / fuel_st[s] - 1 for s, v in fmix["states"].items()}
mix_off = [s for s, e in mix_diff.items() if abs(e) > MIX_TOL]
mix_off_big = [s for s in mix_off if fuel_st[s] >= MIX_TOL_MIN]
checks = [
    ("Every district has a polygon and a data row", len(districts) == len(g) == geo.id.nunique(), f"{len(districts)} districts, {len(g)} polygons"),
    ("District population within 5% of Census 2011 total", abs(sum(x["population"] for x in districts) / pop_c - 1) < 0.05,
     f"{sum(x['population'] for x in districts):,} vs {int(pop_c):,}"),
    ("District chargers sum to the deduplicated stations", sum(x["chargers"] for x in districts) == found, f"{sum(x['chargers'] for x in districts):,} vs {found:,}"),
    ("State EV totals equal district EV totals (1%)", abs(sum(x["evs"] for x in districts) / national["evsCumulative"] - 1) < 0.01,
     f"{sum(x['evs'] for x in districts):,} vs {national['evsCumulative']:,}"),
    ("Charger coverage vs official total", 0.3 < national["coverageShare"] < 1.0, f"{found:,} of {OFFICIAL:,} = {national['coverageShare']:.1%}"),
    ("Every charger row maps to a district", all(0 <= r[4] < len(districts) for r in chargers["rows"]), f"{len(chargers['rows']):,} rows"),
    ("Every site belongs to a known district", site_ids <= set(id_index), f"{len(sites):,} sites in {len(site_ids)} districts"),
    # 04 tags a site within 5 km of the full path sampled every 0.5 km (good to ~0.25 km); this check measures the drawn path,
    # simplified to ~200 m, in another projection: allow those 0.5 km
    ("Corridor sites exist and lie within 5 km of their corridor (0.5 km path tolerance)", len(corr_sites) > 0 and max(corr_km) <= 5.5,
     f"{len(corr_sites)} corridor sites, furthest {max(corr_km, default=0):.2f} km"),
    # Counts are rounded per charger type, so a district needing 1 or 2 chargers can differ by one between years (the spacing floor
    # splits half a charger each to AC and DC30 and both round up)
    ("Forecast chargers required never falls 2027 to 2035 (beyond one charger of rounding)",
     all(x["forecast"]["2027"]["chargersRequired"] <= x["forecast"]["2035"]["chargersRequired"] + 1 for x in districts),
     f"all districts; {sum(x['forecast']['2027']['chargersRequired'] > x['forecast']['2035']['chargersRequired'] for x in districts)} differ by one"),
    ("Gap band is 1-5 and consistent with score order", all(1 <= x["gapBand"] <= 5 for x in districts)
     and max(x["gapScore"] for x in districts if x["gapBand"] == 1) <= min(x["gapScore"] for x in districts if x["gapBand"] == 5), "bands 1-5"),
    ("Charger listings merge into the published stations", integration["stations"] == len(chargers["rows"]) < integration["listingsInIndia"],
     f"{integration['listingsInIndia']:,} listings in India -> {integration['stations']:,} stations"),
    ("Gap scores, bands, forecasts and site fields equal the committed files", not changed or bool(REBASELINE),
     "all existing fields unchanged" if not changed else f"{len(changed)} differ, e.g. {changed[:3]}"
     + (f"; accepted on purpose: {REBASELINE}" if REBASELINE else "")),
    ("State uptime (oil-company operational / installed) is between 0 and 1", len(upt) >= 30 and all(0 <= u <= 1 for u in upt),
     f"{len(upt)} states, {min(upt):.0%} to {max(upt):.0%}"),
    ("WorldPop 2025 population is positive in every district", all(x["population2025"] > 0 for x in districts),
     f"{sum(x['population2025'] for x in districts):,} people in {len(districts)} districts"),
    ("Chargers per lakh and per 1,000 EVs are finite", all(fin(x[k]) for x in districts + states for k in ("chargersPerLakh", "chargersPer1000Evs"))
     and all(x["chargersPerLakh"] is not None for x in districts + states), "districts and states"),
    ("GHSL urban extent share is between 0 and 1", all(0 <= x["urbanExtentShare"] <= 1 for x in districts), "all districts"),
    ("City clips lie inside their districts", len(cities) >= 2 and all(r > 0.995 for _, r in city_in),
     f"{len(cities)} cities, lowest {min(r for _, r in city_in):.1%} ({min(city_in, key=lambda t: t[1])[0]})"),
    ("Every GHSL urban centre of 10 lakh or more has a city clip (Pune and Mumbai kept)",
     len(cities) == ctx_nat["citiesExpected"] and len({c["id"] for c in cities}) == len(cities) and {"pune", "mumbai"} <= {c["id"] for c in cities}
     and all(c["population2025"] > 0 and c["ucdbPopulation2025"] >= ctx_nat["cityMinPopulation"] and c["districtIds"] for c in cities),
     f"{len(cities)} of {ctx_nat['citiesExpected']} urban centres"),
    ("No charger name contains a phone-like or 7+ digit run", all(r[3] is None or not (PHONE.search(r[3]) or DIGITS.search(r[3])) for r in chargers["rows"]),
     f"{sum(r[3] is not None for r in chargers['rows']):,} named rows checked"),
    ("BEE, OCM, EV Charge India and OSM rows carry no name", all(r[3] is None for r in chargers["rows"] if SRC[r[2]] not in NAMED_SRC),
     f"{sum(SRC[r[2]] not in NAMED_SRC for r in chargers['rows']):,} rows without a name"),
    ("Urban sites within 5 km of a corridor name it in their reason",
     all((m := CORR_WORDS.search(s["reason"])) and m.group(1) == corr_name[s["corridor"]] for s in urban_corr),
     f"{len(urban_corr)} urban sites near a corridor"),
    ("Low-coverage flag equals coverage factor under 40%", all(s["coverageLow"] == (s["coverageFactor"] < COVERAGE_LOW) for s in states)
     and national["nationalCoverage"]["lowCoverageStates"] == len(low_states), ", ".join(f"{s['name']} {s['coverageFactor']:.0%}" for s in low_states)),
    ("State spot-checks: highest- and lowest-gap district for every state with stations", spot_ok,
     f"{len(sc_states)} states, {national['nationalCoverage']['spotCheckedDistricts']} districts, confirmed by eye pending"),
    ("Every site has a grid readiness class", all(s["gridReadiness"] in ("near", "medium", "far") for s in sites), f"{len(sites)} sites"),
    ("Every context point and power plant maps to a district", all(0 <= r[-1] < len(districts) for r in ctx_pts["rows"] + plants["rows"]),
     f"{len(ctx_pts['rows']):,} points, {len(plants['rows'])} power plants"),
    ("Validation record holds backtest errors (national and Maharashtra, 2024 and 2025)",
     all({r["year"] for r in valid["backtest"][k] if isinstance(r.get("errorPct"), (int, float)) and math.isfinite(r["errorPct"])} == {2024, 2025}
         for k in ("national", "maharashtra")),
     "national stock " + ", ".join(f"{r['year']} {r['errorPct']:+.1f}%" for r in valid["backtest"]["national"] if r["measure"] == "stock")
     + "; Maharashtra EVs " + ", ".join(f"{r['year']} {r['errorPct']:+.1f}%" for r in valid["backtest"]["maharashtra"] if r["measure"] == "stock")),
    ("Fleet mix shares (2W, 3W, 4W) are non-negative and sum to 1 in every district", not mix_bad, f"{len(districts)} districts" if not mix_bad else f"{len(mix_bad)} bad, e.g. {mix_bad[:3]}"),
    ("Every district names its fleet mix source", all(x["fleetMixSource"] in MIX_SRC for x in districts),
     ", ".join(f"{k} {sum(x['fleetMixSource'] == k for x in districts)}" for k in sorted(MIX_SRC))),
    ("Vehicle-category EVs per state within 2% of the fuel export (states with 1,000+ EVs)", not mix_off_big and set(mix_diff) == set(STATES),
     f"{len(mix_diff)} states, largest gap {max((abs(e) for s, e in mix_diff.items() if fuel_st[s] >= MIX_TOL_MIN), default=0):.2%}"
     + (f"; small states outside 2%: " + ", ".join(f"{s} {fmix['states'][s]['allEvs']:,} vs {int(fuel_st[s]):,}" for s in mix_off) if mix_off else "")),
    ("Polygon file under 2 MB", (STAGE / "districts.geojson").stat().st_size < MAX_GEO, f"{(STAGE / 'districts.geojson').stat().st_size / 2**20:.2f} MB, tolerance {tol:.3f} deg"),
]
assump.append({"id": "charger-snapshots", "label": "Charger source snapshot dates",
               "value": "; ".join(f"{x['name']} {x['snapshot']}" for x in integration["sources"]) + f"; Zeon {integration['pending'][0]['snapshot']}",
               "source": "Fetch stamps in the raw files (Ola, ChargeMOD, Relux, Zeon), the Overpass timestamp (OSM), the BEE file name (Dec 2024), the EV Charge India compile date (1 Dec 2026), "
                         "and the date of the commit that added the Tata Power, Statiq and OCM exports (no stamp in those files)",
               "kind": "assumed"})
# validation record (06_validation.py): its new figures, listed like every other modelled or external number
bt, vh, sc = valid["backtest"], valid["vahan"], valid["spotCheck"]
fmt_bt = lambda rows, m: ", ".join(f"{r['year']} {r['errorPct']:+.1f}%" for r in rows if r["measure"] == m)
assump += [
    {"id": "validation-backtest", "label": "Forecast backtest (fit 2014-2023, predict 2024-2025)",
     "value": f"National EV stock error {fmt_bt(bt['national'], 'stock')} (annual registrations {fmt_bt(bt['national'], 'flow')}); "
              f"Maharashtra EVs {fmt_bt(bt['maharashtra'], 'stock')}, Maharashtra share of national stock {fmt_bt(bt['maharashtra'], 'share')}",
     "source": bt["method"] + " Error = (predicted - VAHAN) / VAHAN.", "kind": "modelled"},
    {"id": "validation-vahan-rto", "label": "Modelled district EVs vs RTO counts (Parivahan analytics)",
     "value": ((f"All India: {vh['national']['rtos']:,} RTOs, {vh['national']['actual']:,} EVs vs {vh['national']['modelled']:,} modelled "
                f"({vh['national']['errorPct']:+.1f}%); {vh['national']['evShareMatched']:.0%} of RTO EVs placed in {vh['national']['districtsCompared']} districts, "
                f"WAPE {vh['national']['wapePct']}%, median district error {vh['national']['medianAbsErrorPct']}%. " if vh.get("national") else "")
               + f"Maharashtra: WAPE {vh['wapePct']}% over {len(vh['districts'])} districts; state total {vh['stateErrorPct']:+.1f}%") if vh["status"] == "ok"
              else "Pending: RTO export not yet in data/raw/vahan_rto/",
     "source": "Parivahan analytics 'RTO Wise and Fuel' report, calendar years 2014-2026, ELECTRIC(BOV) + PURE EV, exported by hand in six state groups "
               "(CAPTCHA; the all-India query times out); RTOs mapped with rto_district_crosswalk.csv. Used for validation only, not in the model.",
     "kind": "measured"},
    {"id": "validation-spot-check", "label": "Station spot-check, " + ", ".join(d["name"] for d in sc["districts"]),
     "value": "; ".join(f"{d['name']} {d['stations']:,} stations" for d in sc["districts"])
              + f"; {sc['state']} {sc['stateStations']:,} found of {sc['official']:,} official ({sc['stateCoverage']:.1%})",
     "source": sc["officialSource"] + ". Per-source counts from chargers_clean.csv. Confirmed by eye: "
               + ", ".join(f"{d['name']} {d['confirmedByEye']}" for d in sc["districts"]) + ".",
     "kind": "measured"},
]
ncov = national["nationalCoverage"]
assump += [
    {"id": "coverage-low", "label": "Low charger coverage flag (states)",
     "value": f"coverageLow when the state's coverage factor (stations found / official state count) is under {COVERAGE_LOW:.0%}: "
              + ", ".join(f"{s['name']} {s['coverageFactor']:.1%}" for s in low_states)
              + f" ({len(low_states)} states). Counts there are least complete; gap scores lean on the coverage adjustment.",
     "source": "State coverageFactor from 02_gap.py (official counts: Lok Sabha annexure 29 Jul 2026, else Dec 2025 state totals scaled to 52,718)",
     "kind": "assumed"},
    {"id": "national-coverage", "label": "National coverage of checks",
     "value": f"{ncov['statesWithRtoData']} states and UTs with RTO data; {ncov['statesValidated']} validated (the crosswalk places at least "
              f"{VALIDATED_MIN:.0%} of their RTO EVs in districts); {ncov['citiesCovered']} cities (GHSL urban centres of "
              f"{ncov['cityMinPopulation']:,} or more); {ncov['spotCheckedDistricts']} districts spot-checked in {ncov['spotCheckedStates']} states; "
              f"{ncov['lowCoverageStates']} low-coverage states.",
     "source": "validation.json (vahan.national.byState, spotCheckStates), cities.json, states.json", "kind": "measured"},
    {"id": "validation-spot-check-states", "label": "Station spot-check, every state",
     "value": f"{ncov['spotCheckedDistricts']} districts in {ncov['spotCheckedStates']} states (highest and lowest gap score per state). "
              f"Raw operator-map rows inside them: Tata Power {sum(d['operatorMap']['tataPower'] for _, d in sc_d):,} of {op_tot['tataPower']:,}, "
              f"Statiq {sum(d['operatorMap']['statiq'] for _, d in sc_d):,} of {op_tot['statiq']:,}. Confirmed by eye: pending for all.",
     "source": valid["spotCheckStates"]["note"] + " Raw rows: data/raw/chargers/cpo_tatapower.json, cpo_statiq.json.", "kind": "measured"},
    {"id": "charger-names", "label": "Station names in chargers.json",
     "value": f"Published only for stations whose position comes from a company map (Tata Power, Statiq, Ola, ChargeMOD, Relux): "
              f"{sum(r[3] is not None for r in chargers['rows']):,} of {len(chargers['rows']):,} rows. Phone numbers and any run of 7 or more "
              "digits are removed. BEE, OCM, EV Charge India and OSM names are dropped because they can hold a person's name or contact.",
     "source": "scripts/pipeline/07_export.py", "kind": "assumed"},
]
sources.append({"name": "Ministry of Heavy Industries via ANI (12 Aug 2026)", "layer": "Installed EV chargers, national (footnote only)",
                "rows": 1, "licence": "News report of a government release", "url": "https://www.aninews.in/news/business/indias-ev-charging-network-expands-to-67657-1672-lakh-evs-sold-under-fame-ii20260812142901/"})
sources.append({"name": "Parivahan analytics dashboard (vehicle category export)", "layer": "EV fleet mix 2W / 3W / 4W: by RTO in 6 states, by state in 30",
                "rows": int(fmix["rto"]["rtos"] + len([s for s in fmix["states"].values() if s["level"] == "state"])),
                "licence": "Govt open data (manual export, git-ignored)", "url": "https://analytics.parivahan.gov.in/analytics/vahanpublicreport"})
sources.append({"name": "Parivahan analytics dashboard (RTO export, all states)", "layer": "Validation: EV registrations by RTO, 2014-2026",
                "rows": int(vh.get("rtos", 0)), "licence": "Govt open data (manual export, git-ignored)", "url": "https://analytics.parivahan.gov.in"})
# Policy moments marked on the Scorecard time charts. Dates from the scheme notifications.
EVENTS = [
    {"date": "2024-03-31", "short": "FAME-II ends", "long": "FAME-II ends, 31 Mar 2024"},
    {"date": "2024-10-01", "short": "PM E-DRIVE", "long": "PM E-DRIVE from 1 Oct 2024"},
]
meta = {"generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "sources": sources, "assumptions": assump, "norms": norms,
        "events": EVENTS, "integration": integration, "validation": [{"check": c, "result": r, "pass": bool(p)} for c, p, r in checks]}

# ---------- write + final asserts ----------
sizes = {n: write(n, o) for n, o in [("districts.json", districts), ("states.json", states), ("national.json", national),
                                      ("chargers.json", chargers), ("substations.json", subs), ("corridors.json", corr),
                                      ("sites.json", sites), ("scenarios.json", scen), ("meta.json", meta),
                                      ("context.json", ctx_pts), ("powerplants.json", plants), ("cities.json", cities), ("validation.json", valid)]}
sizes["districts.geojson"] = (STAGE / "districts.geojson").stat().st_size
total = sum(sizes.values())
for n, s in sizes.items():
    print(f"{n:20s} {s / 1024:9.1f} KB")
print(f"{'total':20s} {total / 2**20:9.2f} MB")
assert total < MAX_TOTAL, "client/public/data over 12 MB"
assert sizes["districts.geojson"] < MAX_GEO
assert len(subs) > 10000 and len(corr) > 0 and len(sites) > 0 and len(chargers["rows"]) == found
assert all(c["pass"] for c in meta["validation"]), [c for c in meta["validation"] if not c["pass"]]
assert {"series", "defaults"} <= set(scen) and set(scen["series"]) == {"low", "base", "high"}
for n in sizes:
    os.replace(STAGE / n, DEST / n)
print("export ok")
