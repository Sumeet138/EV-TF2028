"""Place every RTO by the town its office is named after.

An RTO is named for its office town ("VASAI RTO - MH48", "SDM DERA BABA NANAK - PB58"). This script finds that town
in the GeoNames gazetteer (https://download.geonames.org/export/dump/IN.zip, CC BY 4.0), inside the RTO's own state,
and writes the point and the 2021 district polygon holding it to data/raw/rto/rto_office_locations.csv.
02_gap.py uses the file for RTOs whose name is not a district name.

Inputs: data/data.csv (RTO codes and names, India Data Portal), data/raw/vahan_rto/india_rto*.csv (Parivahan names,
optional), data/raw/geonames/IN.zip (git-ignored, 15 MB), data/india_districts.geojson, data/processed/districts_base.csv.

Run: uv run --no-project --with pandas --with geopandas --with shapely python scripts/build_rto_offices.py
"""
import difflib
import io
import re
import sys
import zipfile
from pathlib import Path

import geopandas as gpd
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent / "pipeline"))
from common import DATA_CSV, GEOJSON, OUT, RAW, STATES, canon_state, norm  # noqa: E402

GEONAMES = RAW / "geonames" / "IN.zip"
DEST = RAW / "rto" / "rto_office_locations.csv"
# Office-type words, and the zone words a city RTO adds to its town ("COIMBATORE (NORTH", "HYDERABAD EAST ZONE")
OFFICE = re.compile(r"\b(RTO|ARTO|ADDL|DTO|SRTO|RTA|RLA|SDM|SDO|UO|UNIT|OFFICE|MVI|JTO|BTO|TRANSPORT|DY|ZONE|AUTHORITY|REGISTERING|LICENSING|REGIONAL|SUB|DISTRICT|OFFICER)\b", re.I)
TOWN_POP = 5000
# Checked by hand: the nearest spelling is a different place (Chintoor is not Chittoor, Singrauli not Singoli, SBS Nagar not SAS Nagar)
SPELLING_WRONG = {"CHINTOOR", "SINGROLI", "SBSNAGAR"}
FUZZY = 0.86  # spelling variants only (Gudiwada / Gudivada, Proddutur / Proddatur), against towns
ZONE = re.compile(r"\b(NORTH|SOUTH|EAST|WEST|CENTRAL|RURAL|URBAN|CITY|TOWN|NEW|OLD)\b", re.I)
# Seats of government first, then by population: the RTO town is the well-known place of that name in the state
RANK = {"PPLC": 0, "PPLA": 1, "PPLA2": 2, "PPLA3": 3, "PPLA4": 4, "PPLA5": 4}
CODE_STATE = {v[0]: k for k, v in STATES.items()} | {"TG": "Telangana", "OR": "Odisha", "DD": "Dadra and Nagar Haveli and Daman and Diu",
                                                    "UA": "Uttarakhand", "CT": "Chhattisgarh"}


def town(name):
    """'COIMBATORE (NORTH RTO' -> 'COIMBATORE NORTH'; 'SDM DERA BABA NANAK' -> 'DERA BABA NANAK'."""
    s = re.sub(r"[()\[\].,]", " ", str(name).upper())
    return re.sub(r"\s+", " ", OFFICE.sub(" ", s)).strip()


def variants(t):
    """Shorter names to try when the full town is unknown: without zone words, then every run of its words."""
    z = re.sub(r"\s+", " ", ZONE.sub(" ", t)).strip()
    w = z.split()
    out = [z] + [" ".join(w[i:i + k]) for k in range(len(w) - 1, 0, -1) for i in range(len(w) - k + 1)]
    return [v for i, v in enumerate(out) if len(norm(v)) >= 4 and v != t and v not in out[:i]]


def is_town(r):
    """A seat of government, or 5,000+ people: big enough to hold a transport office. Shuts out same-named hamlets."""
    return r.rank < 5 or r.pop >= TOWN_POP


def main():
    base = pd.read_csv(OUT / "districts_base.csv")
    g = gpd.read_file(GEOJSON)[["geometry"]]
    assert len(g) == len(base), "geojson order must match districts_base"
    g["districtId"], g["state"] = base.id.values, base.state.values

    # ---------- gazetteer: populated places, each put in its district polygon ----------
    cols = ["id", "name", "ascii", "alt", "lat", "lon", "fclass", "fcode", "cc", "cc2", "a1", "a2", "a3", "a4", "pop", "elev", "dem", "tz", "mod"]
    with zipfile.ZipFile(GEONAMES) as z:
        gn = pd.read_csv(io.TextIOWrapper(z.open("IN.txt"), encoding="utf-8"), sep="\t", names=cols, dtype=str, keep_default_na=False, quoting=3)
    gn = gn[gn.fclass == "P"].copy()
    gn["lat"], gn["lon"], gn["pop"] = gn.lat.astype(float), gn.lon.astype(float), pd.to_numeric(gn["pop"], errors="coerce").fillna(0)
    j = gpd.sjoin(gpd.GeoDataFrame(gn[["id"]], geometry=gpd.points_from_xy(gn.lon, gn.lat), crs=4326), g, predicate="within")
    j = j[~j.index.duplicated()]
    gn = gn.join(j[["districtId", "state"]], how="inner")
    gn["rank"] = gn.fcode.map(RANK).fillna(5)
    gn = gn.sort_values(["rank", "pop"], ascending=[True, False])
    lookup, count = {}, {}  # (state, norm name) -> gazetteer row, the first (best ranked) wins; and how many places share the name
    for r in gn.itertuples():
        names = [r.name, r.ascii] + [a for a in r.alt.split(",") if a and a.isascii()]
        for n in {norm(x) for x in names}:
            if len(n) >= 4:
                lookup.setdefault((r.state, n), r)
                count[(r.state, n)] = count.get((r.state, n), 0) + 1
    print(f"gazetteer: {len(gn):,} places in {gn.state.nunique()} states, {len(lookup):,} names")

    # ---------- RTOs: India Data Portal names, plus Parivahan-only codes ----------
    d = pd.read_csv(DATA_CSV, low_memory=False)
    d = d[d.layer == "ev_registrations_rto"]
    rtos = {r.detail: (r.name, canon_state(r.state)) for r in d.drop_duplicates("detail").itertuples()}
    for f in sorted((RAW / "vahan_rto").glob("india_rto*.csv")):
        for full in pd.read_csv(f).rto.astype(str):
            m = re.match(r"^(.*?)\s*-\s*([A-Z]{2})\s*0*(\d{1,3})\s*$", full.upper())
            if m:
                code = m.group(2).replace("OR", "OD") + m.group(3)
                rtos.setdefault(code, (m.group(1), CODE_STATE.get(m.group(2))))

    known = {}  # state -> names of towns, for the spelling step
    for (st_, n), r in lookup.items():
        if is_town(r):
            known.setdefault(st_, []).append(n)

    def row(code, name, st, t, r, matched, method):
        return {"rto": code, "rtoName": name, "state": st, "town": t, "matchedAs": matched, "method": method, "place": r.name,
                "geonameId": r.id, "featureCode": r.fcode, "population": int(r.pop), "lat": round(r.lat, 5), "lon": round(r.lon, 5),
                "districtId": r.districtId}

    rows = []
    for code, (name, st) in sorted(rtos.items()):
        t = town(name)
        r = lookup.get((st, norm(t)))
        if r is not None:  # the whole town name is a place in the state
            rows.append(row(code, name, st, t, r, t, "full" if is_town(r) else "small-unique" if count[(st, norm(t))] == 1 else "small-shared"))
            continue
        # part of the name is a town: take the best-ranked town among every run of words
        parts = [(lookup[(st, norm(v))], v) for v in variants(t) if (st, norm(v)) in lookup and is_town(lookup[(st, norm(v))])]
        if parts:
            r, v = min(parts, key=lambda x: (x[0].rank, -x[0].pop))
            rows.append(row(code, name, st, t, r, v, "part"))
            continue
        n = norm(re.sub(r"\s+", " ", ZONE.sub(" ", t)))
        close = [c for c in difflib.get_close_matches(n, known.get(st, []), n=3, cutoff=FUZZY) if c[0] == n[0]] if len(n) >= 6 else []
        if close and n not in SPELLING_WRONG:
            rows.append(row(code, name, st, t, lookup[(st, close[0])], close[0], "spelling"))
        else:
            rows.append({"rto": code, "rtoName": name, "state": st, "town": t, "method": "none"})
    out = pd.DataFrame(rows)
    DEST.parent.mkdir(parents=True, exist_ok=True)
    out.to_csv(DEST, index=False)
    print(f"{DEST}: {len(out)} RTOs; {dict(out.method.value_counts())}")
    print("not found:", out[out.method == "none"].rtoName.head(40).tolist())


if __name__ == "__main__":
    main()
