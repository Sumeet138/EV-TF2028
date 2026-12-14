"""Step 6: validation record -> data/processed/validation.json (copied to the client by the export step).

Four checks, none of which changes a modelled figure:
- backtest: the 03_forecast.py logistic (same flow fit, same K, same start values and bounds) re-fitted on national
  EV registrations 2014-2023, predicting 2024 and 2025; Maharashtra's share through the same state-momentum rule.
- VAHAN RTO check: Maharashtra RTO EV counts exported by hand from the Parivahan analytics dashboard, mapped to districts
  with rto_district_crosswalk.csv, against modelled district EVs. Status "pending" while the file is absent.
- spot-check: merged stations for Pune, Nagpur and Amravati by source, against the official Maharashtra total.
- crosswalk note: match share of RTOs and RTO EVs, by method, and the matches worth a second look.
- state spot-checks (spotCheckStates): for every state with stations, its highest- and lowest-gap district against the
  official state count and the raw Tata Power and Statiq map rows.

Run: uv run --no-project --with pandas --with pyarrow --with openpyxl --with geopandas --with shapely --with scipy python scripts/pipeline/06_validation.py
"""
import importlib.util
import json
import math
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.optimize import least_squares

sys.path.insert(0, str(Path(__file__).parent))
from common import DATA_CSV, OUT, RAW, ROOT, canon_state, norm

# reuse the forecast's constants (K per scenario, rounding); 03 only defines things at import, main() is guarded
_spec = importlib.util.spec_from_file_location("forecast03", Path(__file__).parent / "03_forecast.py")
fc03 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(fc03)
KS, r_ = fc03.KS, fc03.r_

FIT_TO, TEST = 2023, [2024, 2025]
STATE = "Maharashtra"
SPOT = ["maharashtra-pune", "maharashtra-nagpur", "maharashtra-amravati"]
EV_METRICS = ["registrations_ELECTRIC(BOV)", "registrations_PURE EV"]
pct = lambda p, a: round((p - a) / a * 100, 1) if a else None


# ---------- backtest ----------
def fit_flow(yrs, flow_m, K):
    """Exactly the 03_forecast.py fit: logistic annual flow K*r*z/(1+z)^2 against registrations (millions), K fixed."""
    def f(p):
        z = np.exp(-p[0] * (yrs - p[1]))
        return K / 1e6 * p[0] * z / (1 + z) ** 2 - flow_m
    return least_squares(f, [0.3, 2035], bounds=([0.05, 2020], [2.0, 2080])).x


def flow_at(p, K, t):
    z = math.exp(-p[0] * (t - p[1]))
    return K * p[0] * z / (1 + z) ** 2


def backtest(data):
    e = data[(data.layer == "ev_registrations") & data.metric.isin(EV_METRICS)].copy()
    e["y"] = pd.to_numeric(e.year, errors="coerce")
    e = e[(e.y >= 2014) & (e.y <= 2025)]
    e["st"] = e.state.map(canon_state)
    assert e.st.notna().all()
    by = e.groupby(["st", "y"]).value.sum().unstack().fillna(0)  # state x year registrations
    ann = by.sum()
    stock = ann.cumsum()
    train = ann[ann.index <= FIT_TO]
    yrs = train.index.values.astype(float)

    fits, national, scen = {}, [], {}
    for s, K in KS.items():
        p = fit_flow(yrs, train.values / 1e6, K)
        fits[s] = p
        acc, rows = float(stock.loc[FIT_TO]), []
        for t in TEST:
            fl = flow_at(p, K, t)
            acc += fl
            rows += [dict(year=t, measure="flow", predicted=r_(fl), actual=int(ann.loc[t]), errorPct=pct(fl, ann.loc[t])),
                     dict(year=t, measure="stock", predicted=r_(acc), actual=int(stock.loc[t]), errorPct=pct(acc, stock.loc[t]))]
        scen[s] = rows
    national = scen["base"]
    pred_stock = {r["year"]: r["predicted"] for r in national if r["measure"] == "stock"}

    # Maharashtra share: 03's rule with the anchor moved from 2025 to 2023. share0 = cumulative share at the anchor,
    # momentum = share of the anchor year's registrations / share0, clipped 0.5-2, faded in over 5 years, renormalised.
    cum = by.loc[:, by.columns <= FIT_TO].sum(axis=1)
    share0 = cum / cum.sum()
    last = by[FIT_TO] / by[FIT_TO].sum()
    mom = (last / share0).clip(0.5, 2).fillna(1)
    st_stock = by.cumsum(axis=1)
    mh = []
    for t in TEST:
        w = min(1, (t - FIT_TO) / 5)
        sh = share0 * mom ** w
        sh = sh / sh.sum()
        act_sh = st_stock.loc[STATE, t] / st_stock[t].sum()
        mh.append(dict(year=t, measure="share", predicted=round(float(sh[STATE]), 4), actual=round(float(act_sh), 4),
                       errorPct=pct(sh[STATE], act_sh)))
        p_ev = pred_stock[t] * sh[STATE]
        mh.append(dict(year=t, measure="stock", predicted=r_(p_ev), actual=int(st_stock.loc[STATE, t]),
                       errorPct=pct(p_ev, st_stock.loc[STATE, t])))
    return {
        "fitYears": [2014, FIT_TO], "testYears": TEST, "scenario": "base", "K": KS["base"],
        "params": {s: {"r": round(float(p[0]), 3), "t0": round(float(p[1]), 1)} for s, p in fits.items()},
        "national": national, "maharashtra": mh,
        "byScenario": {s: [r for r in rows if r["measure"] == "stock"] for s, rows in scen.items()},
        "method": ("The 03_forecast.py logistic (annual flow fitted to VAHAN BOV + pure EV registrations, K fixed per scenario) "
                   f"re-fitted on 2014-{FIT_TO} only. 2024 and 2025 are predicted and compared with VAHAN. Stock = measured "
                   f"end-{FIT_TO} stock plus predicted flow. Maharashtra uses the forecast's state rule (cumulative share times "
                   f"momentum of the latest year, clipped 0.5-2, faded in over 5 years) anchored on {FIT_TO}."),
    }


# ---------- crosswalk ----------
def rto_evs(data):
    rt = data[(data.layer == "ev_registrations_rto") & data.metric.isin(EV_METRICS)]
    return rt.groupby(["detail", "name"]).value.sum().reset_index().rename(columns={"detail": "rto", "name": "rtoName", "value": "evs"})


def failure_modes(mh, unmatched):
    """Plain-language failure modes; each Maharashtra example is stated only while the crosswalk still shows it."""
    row = mh.set_index("rto")
    top = ", ".join(f"{r.rtoName} ({r.rto})" for r in unmatched[unmatched.rto != "MH16"].head(5).itertuples())  # MH16: own line below
    out = ([f"RTOs named after a town or a city zone, not a district, and absent from the gazetteer stay unplaced. Largest unplaced in {STATE}: {top}."]
           if top else [f"Every {STATE} RTO is placed. An RTO named for a town is placed by its office town (GeoNames) or by hand, and an office town is "
                        "not a jurisdiction: Vashi (MH43) and Borivali (MH47) fall in Mumbai Suburban, though Vashi serves Navi Mumbai in Thane."])
    if "MH16" in row.index and pd.isna(row.loc["MH16", "districtId"]):
        out.append("A renamed town needs an alias whose spelling matches the 2021 boundary file: MH16 'Ahilyanagar' is aliased to "
                   "'Ahmednagar', but the boundary file spells 'Ahmadnagar', so its EVs go unmatched.")
    if "MH41" in row.index and row.loc["MH41", "districtId"] == "maharashtra-jalgaon":
        out.append(f"Fuzzy name similarity can pick the wrong district: MH41 Malegaon (Nashik district) is matched to Jalgaon at "
                   f"similarity {row.loc['MH41', 'score']:.2f}.")
    out += ["One RTO can serve parts of two districts, and districts carved out after 2011 share the parent's RTO, so a match is never a boundary.",
            "A district with no RTO office takes its household, power and night-light proxy share, because its vehicles are registered at an RTO elsewhere.",
            "The RTO check uses this same placement as the model, so it tests the split and the two VAHAN sources against each other, not the "
            "placement. The placement is checked on RTOs that carry a district's name: a whole-name office-town match agrees with the district "
            "98.9% of the time, a part-name match 85%."]
    return out


def crosswalk_note(data, xw):
    ev = rto_evs(data)
    x = xw.merge(ev, on="rto", how="left", validate="1:1")
    x["evs"] = x.evs.fillna(0)
    x["hit"] = x.districtId.notna()
    tot = x.evs.sum()
    by_method = [{"method": m, "rtos": int(len(g)), "evShare": round(float(g.evs.sum() / tot), 4)}
                 for m, g in x.groupby("method")]
    mh = x[x.state == STATE]
    weak = mh[mh.hit & ((mh.method == "fuzzy") | mh.method.isin(["office-part", "office-small"]) | ((mh.method == "contains") & (mh.score < 0.9)))]
    unmatched = mh[~mh.hit].sort_values("evs", ascending=False)
    return {
        "rtos": int(len(x)), "matched": int(x.hit.sum()),
        "rtoShareMatched": round(float(x.hit.mean()), 4), "evShareMatched": round(float(x.evs[x.hit].sum() / tot), 4),
        "byMethod": by_method,
        "maharashtra": {"rtos": int(len(mh)), "matched": int(mh.hit.sum()),
                        "evShareMatched": round(float(mh.evs[mh.hit].sum() / mh.evs.sum()), 4)},
        "review": [{"rto": r.rto, "name": r.rtoName, "districtId": r.districtId, "method": r.method, "score": float(r.score),
                    "evs": int(r.evs)} for r in weak.itertuples()],
        "unmatchedTop": [{"rto": r.rto, "name": r.rtoName, "evs": int(r.evs)} for r in unmatched.head(8).itertuples()],
        "failureModes": failure_modes(mh, unmatched),
        "source": "data/processed/rto_district_crosswalk.csv (02_gap.py), RTO EVs = India Data Portal VAHAN 2022-2026, BOV + pure EV, HR207 excluded.",
    }


# ---------- VAHAN RTO check ----------
CODE = re.compile(r"\b([A-Z]{2})\s*-?\s*0*(\d{1,3})\b")
EXPECTED = ("CSV or XLSX named india_rto*.csv (all states, preferred) or maharashtra_rto*.csv / .xlsx in data/raw/vahan_rto/, one row per RTO, "
            "column 'rto' (the RTO name as shown on the dashboard, with or without its code, e.g. 'PUNE - MH12' or 'MH12') "
            "and column 'evs' (cumulative 2014-2026 registrations, ELECTRIC(BOV) + PURE EV). Extra columns are ignored.")


def find_vahan_file():
    dirs = [RAW / "vahan_rto"] + [p / "data" / "raw" / "vahan_rto" for p in ROOT.parents]  # worktrees: also the main checkout
    for prefix in ("india_rto", "maharashtra_rto"):  # the all-India export wins when both exist
        files = [f for d in dirs if d.is_dir() for f in d.iterdir()
                 if f.name.lower().startswith(prefix) and f.suffix.lower() in (".csv", ".xlsx")]
        if files:
            return max(files, key=lambda f: f.stat().st_mtime)
    return None


def national_check(df, xw, modelled_all, dstate):
    """All-India: RTO codes ('PUNE - MH12' -> 'MH12') to districts with the crosswalk, against modelled district EVs."""
    df = df.copy()
    m = df.rto.astype(str).str.upper().str.extract(r"-\s*([A-Z]{2})\s*0*(\d{1,3})\s*$")
    # Parivahan still labels Odisha RTOs OR1..OR901; the crosswalk uses the same numbers under OD (OR1 = OD1, Baleshwar)
    m[0] = m[0].replace("OR", "OD")
    df["code"] = (m[0] + m[1].astype("Int64").astype(str)).where(m[0].notna())
    df["prefix"] = m[0]
    cw = {r: d for r, d in zip(xw.rto, xw.districtId) if isinstance(d, str)}
    # RTOs only the Parivahan export lists (opened after the India Data Portal file): placed by office town, same file 02_gap.py uses
    off = RAW / "rto" / "rto_office_locations.csv"
    if off.exists():
        o = pd.read_csv(off).dropna(subset=["districtId"])
        o = o[o.method.isin(["full", "spelling", "part", "small-unique"]) & ~o.rto.isin(set(xw.rto))]
        cw.update(zip(o.rto, o.districtId))
    pref_state = xw.assign(p=xw.rto.str[:2]).groupby("p").state.agg(lambda s: s.mode().iat[0]).to_dict()
    df["districtId"] = df.code.map(cw)
    df["state"] = df.prefix.map(pref_state)
    total = float(df.evs.sum())
    hit = df[df.districtId.notna()]
    act = hit.groupby("districtId").evs.sum()
    rows = [(float(modelled_all.get(i, 0)), float(a)) for i, a in act.items()]
    by_state = []
    for st, g in df[df.state.notna()].groupby("state"):
        a = float(g.evs.sum())
        mod = float(sum(v for i, v in modelled_all.items() if dstate.get(i) == st))
        by_state.append({"state": st, "actual": int(a), "modelled": int(mod), "errorPct": pct(mod, a),
                         "evShareMatched": round(float(g[g.districtId.notna()].evs.sum() / a), 4) if a else 0})
    modelled_total = float(sum(modelled_all.values()))
    return {
        "rtos": int(len(df)), "rtosMatched": int(len(hit)), "evShareMatched": round(float(hit.evs.sum() / total), 4) if total else 0,
        "actual": int(total), "modelled": int(modelled_total), "errorPct": pct(modelled_total, total),
        "districtsCompared": int(len(act)),
        "wapePct": round(sum(abs(m_ - a_) for m_, a_ in rows) / act.sum() * 100, 1) if act.sum() else None,
        "medianAbsErrorPct": round(float(np.median([abs(pct(m_, a_)) for m_, a_ in rows if a_ > 0])), 1) if rows else None,
        "byState": sorted(by_state, key=lambda r: -r["actual"]),
        "unplacedPrefixes": sorted(set(df.prefix[df.state.isna()].dropna())),
    }


def read_rto_file(path):
    df = pd.read_excel(path) if path.suffix.lower() == ".xlsx" else pd.read_csv(path)
    df.columns = [str(c).strip().lower() for c in df.columns]
    assert {"rto", "evs"} <= set(df.columns), f"{path.name}: needs columns 'rto' and 'evs', has {list(df.columns)}"
    df = df[["rto", "evs"]].dropna(subset=["rto"])
    df["evs"] = pd.to_numeric(df.evs.astype(str).str.replace(",", ""), errors="coerce")
    return df[df.evs.notna()]


def vahan_check(path, xw, names, modelled, dname, modelled_all=None, dstate=None):
    """path: RTO export; xw: crosswalk; names: {norm RTO name: code} for the state; modelled/dname: {districtId: ...}."""
    if path is None:
        return {"status": "pending", "file": None, "expected": EXPECTED,
                "note": "Waiting for the Maharashtra RTO export from the Parivahan analytics dashboard (CAPTCHA, manual). Nothing is shown until it exists."}
    df = read_rto_file(path)
    national = national_check(df, xw, modelled_all, dstate) if modelled_all is not None and path.name.lower().startswith("india_rto") else None
    if national is not None:  # the Maharashtra detail below uses only Maharashtra's RTOs
        df = df[df.rto.astype(str).str.upper().str.contains(r"-\s*MH\s*\d", regex=True)]
    cw = dict(zip(xw[xw.state == STATE].rto, xw[xw.state == STATE].districtId))

    def code(s):
        m = CODE.search(str(s).upper())
        if m and m.group(1) == "MH":
            return f"MH{int(m.group(2))}"
        return names.get(norm(re.sub(r"\b(RTO|ARTO|SRTO|DYRTO|OFFICE)\b", " ", str(s).upper())))
    df["code"] = df.rto.map(code)
    df["districtId"] = df.code.map(lambda c: cw.get(c) if isinstance(c, str) and isinstance(cw.get(c), str) else None)
    total = float(df.evs.sum())
    hit = df[df.districtId.notna()]
    act = hit.groupby("districtId").evs.sum()
    rows = []
    for i, a in act.sort_values(ascending=False).items():
        m = float(modelled.get(i, 0))
        rows.append({"id": i, "name": dname.get(i, i), "modelled": int(m), "actual": int(a), "errorPct": pct(m, a)})
    err = sum(abs(r["modelled"] - r["actual"]) for r in rows)
    state_modelled = float(sum(modelled.values()))
    out = {
        "status": "ok", "file": path.name, "expected": EXPECTED,
        "rtos": int(len(df)), "rtosMatched": int(len(hit)), "evShareMatched": round(float(hit.evs.sum() / total), 4) if total else 0,
        "stateActual": int(total), "stateModelled": int(state_modelled), "stateErrorPct": pct(state_modelled, total),
        "wapePct": round(err / act.sum() * 100, 1) if act.sum() else None,
        "medianAbsErrorPct": round(float(np.median([abs(r["errorPct"]) for r in rows if r["errorPct"] is not None])), 1) if rows else None,
        "districts": rows,
        "unmatched": [{"rto": str(r.rto), "evs": int(r.evs)} for r in df[df.districtId.isna()].sort_values("evs", ascending=False).itertuples()],
        "note": ("District actual = sum of the export's RTOs mapped with the RTO-to-district crosswalk; RTOs the crosswalk cannot place are "
                 "listed as unmatched, so district actuals undercount by that share. Error = (modelled - actual) / actual. "
                 "WAPE = sum of absolute errors / sum of actuals over matched districts. RTO counts are Parivahan analytics "
                 "'RTO Wise and Fuel', calendar years 2014-2026, ELECTRIC(BOV) + PURE EV, all active and archived registrations."),
    }
    if national is not None:
        out["national"] = national
    return out


# ---------- spot-check ----------
def spot_check(data, base, gap):
    ch = pd.read_csv(OUT / "chargers_clean.csv")
    o = data[(data.layer == "charger_official") & (data.state.map(canon_state) == STATE)].set_index("metric").value
    official, as_of = int(o["bhel_2026_07_29"]), "2026-07-29"
    st_n = int((ch.state == STATE).sum())
    adj = gap.set_index("id").chargersAdjusted
    names = base.set_index("id").name
    rows = []
    for i in SPOT:
        c = ch[ch.districtId == i]
        src = c.sources.str.split("|").explode().value_counts()
        rows.append({"id": i, "name": names[i], "stations": int(len(c)), "listings": int(c.listings.sum()),
                     "bySource": {k: int(v) for k, v in src.items()}, "multiSource": int((c.sources.str.contains(r"\|")).sum()),
                     "shareOfState": round(len(c) / st_n, 4), "adjusted": round(float(adj[i]), 1),
                     "confirmedByEye": "pending"})
    return {"state": STATE, "official": official, "officialAsOf": as_of, "officialSource": "BHEL portal count, Lok Sabha annexure 29 Jul 2026 (data/data.csv charger_official)",
            "stateStations": st_n, "stateCoverage": round(st_n / official, 4), "districts": rows,
            "note": ("Stations = merged stations in our inventory; by source = merged stations each scraped operator map or open source "
                     "appears in (a station counts once per source). The official figure exists only per state, so districts are compared "
                     "through the state coverage share; 'adjusted' is our modelled district estimate (stations / state coverage factor). "
                     "'Confirmed by eye' is set by a team member after comparing one district with the operator maps.")}


def operator_rows(base):
    """Raw Tata Power and Statiq map rows (as scraped, before dedupe) per district, by polygon."""
    import geopandas as gpd
    from common import GEOJSON
    g = gpd.read_file(GEOJSON).to_crs(4326)
    assert len(g) == len(base) and (g.shapeName.values == base.name.values).all()
    g["id"] = base.id.values
    tp = json.loads((RAW / "chargers" / "cpo_tatapower.json").read_text(encoding="utf-8"))
    sq = json.loads((RAW / "chargers" / "cpo_statiq.json").read_text(encoding="utf-8"))
    pts = pd.DataFrame([{"op": "tataPower", "lat": r.get("coordinates", {}).get("latitude"), "lon": r.get("coordinates", {}).get("longitude")} for r in tp]
                       + [{"op": "statiq", "lat": r.get("latitude"), "lon": r.get("longitude")} for r in sq])
    pts["lat"], pts["lon"] = pd.to_numeric(pts.lat, errors="coerce"), pd.to_numeric(pts.lon, errors="coerce")
    pts = pts.dropna(subset=["lat", "lon"])
    j = gpd.sjoin(gpd.GeoDataFrame(pts, geometry=gpd.points_from_xy(pts.lon, pts.lat), crs=4326), g[["id", "geometry"]],
                  how="inner", predicate="within")
    j = j[~j.index.duplicated()]
    return j.groupby(["id", "op"]).size().unstack(fill_value=0), {"tataPower": len(tp), "statiq": len(sq)}


def spot_check_states(base, gap):
    """Every state with stations: its highest- and lowest-gap scored district, found stations against the official state
    count, and raw rows from the scraped Tata Power and Statiq maps. Same method as the Maharashtra check."""
    ch = pd.read_csv(OUT / "chargers_clean.csv")
    st = pd.read_csv(OUT / "states.csv").set_index("name")
    off = pd.read_csv(RAW / "chargers" / "official_statewise_counts.csv")
    off = off[off.state != "Total"].assign(name=lambda x: x.state.map(lambda s: canon_state(s) or canon_state(s + " Islands"))).set_index("name")
    ops, op_total = operator_rows(base)
    d = base[["id", "name", "state"]].merge(gap[["id", "gapScore", "gapBand", "chargersAdjusted"]], on="id")
    d = d[d.gapScore.notna()]
    out = []
    for s, grp in d.groupby("state"):
        n_st = int((ch.state == s).sum())
        o = off.loc[s]
        official, metric, as_of = ((int(o.bhel_2026_07_29), "bhel_2026_07_29", "2026-07-29") if pd.notna(o.bhel_2026_07_29)
                                   else (int(o.total_2025_12_16), "total_2025_12_16", "2025-12-16"))
        if n_st == 0 or official == 0:
            continue
        hi, lo = grp.loc[grp.gapScore.idxmax()], grp.loc[grp.gapScore.idxmin()]
        rows = []
        for role, r in [("high-gap", hi), ("low-gap", lo)]:
            if rows and rows[0]["id"] == r.id:  # one scored district: listed once
                continue
            c = ch[ch.districtId == r.id]
            src = c.sources.str.split("|").explode().value_counts()
            rows.append({"id": r.id, "name": r["name"], "role": role, "gapScore": float(r.gapScore), "gapBand": int(r.gapBand),
                         "stations": int(len(c)), "listings": int(c.listings.sum()),
                         "bySource": {k: int(v) for k, v in src.items()}, "multiSource": int(c.sources.str.contains(r"\|").sum()),
                         "shareOfState": round(len(c) / n_st, 4), "shareOfOfficial": round(len(c) / official, 4),
                         "adjusted": round(float(r.chargersAdjusted), 1),
                         "operatorMap": {k: int(ops.loc[r.id, k]) if r.id in ops.index and k in ops.columns else 0 for k in ("tataPower", "statiq")},
                         "confirmedByEye": "pending"})
        out.append({"state": s, "official": official, "officialMetric": metric, "officialAsOf": as_of, "stateStations": n_st,
                    "stateCoverage": round(n_st / official, 4), "coverageFactor": float(st.loc[s, "coverageFactor"]), "districts": rows})
    return {
        "states": out,
        "operatorRowsTotal": op_total,
        "note": ("For every state with found stations: the scored district with the highest and the lowest gap score. Stations = merged "
                 "stations in our inventory; shareOfOfficial = district stations / the official state count (the official figure exists "
                 "only per state); operatorMap = raw rows from the scraped Tata Power and Statiq maps (before dedupe) inside the district "
                 "polygon. Official count = the 29 Jul 2026 Lok Sabha annexure where it lists the state, else the 16 Dec 2025 state "
                 "total; coverageFactor is the model's scaled figure from 02_gap.py. 'Confirmed by eye' is pending for every row."),
    }


def main():
    data = pd.read_csv(DATA_CSV, low_memory=False)
    xw = pd.read_csv(OUT / "rto_district_crosswalk.csv")
    base = pd.read_csv(OUT / "districts_base.csv")
    gap = pd.read_csv(OUT / "districts_gap.csv")
    mh_ids = set(base.id[base.state == STATE])
    modelled = {i: v for i, v in zip(gap.id, gap.evs) if i in mh_ids}
    ev = rto_evs(data)
    mh_codes = set(xw.rto[xw.state == STATE])
    names = {norm(re.sub(r"\b(RTO|ARTO|SRTO|DYRTO|OFFICE)\b", " ", str(n).upper())): c for c, n in zip(ev.rto, ev.rtoName) if c in mh_codes}

    out = {
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "backtest": backtest(data),
        "vahan": vahan_check(find_vahan_file(), xw, names, modelled, dict(zip(base.id, base.name)),
                             dict(zip(gap.id, gap.evs)), dict(zip(base.id, base.state))),
        "spotCheck": spot_check(data, base, gap),
        "crosswalk": crosswalk_note(data, xw),
        "spotCheckStates": spot_check_states(base, gap),
    }
    (OUT / "validation.json").write_text(json.dumps(out, indent=1, ensure_ascii=False), encoding="utf-8")
    bt = out["backtest"]
    print("backtest national", [(r["year"], r["measure"], r["errorPct"]) for r in bt["national"]])
    print("backtest maharashtra", [(r["year"], r["measure"], r["errorPct"]) for r in bt["maharashtra"]])
    v = out["vahan"]
    print("vahan", v["status"], v.get("file"), "| MH WAPE", v.get("wapePct"), "state err", v.get("stateErrorPct"))
    if "national" in v:
        n = v["national"]
        print("national", {k: n[k] for k in ("rtos", "rtosMatched", "evShareMatched", "actual", "modelled", "errorPct", "districtsCompared", "wapePct", "medianAbsErrorPct", "unplacedPrefixes")})
    print("crosswalk EV share", out["crosswalk"]["evShareMatched"])
    print("spot", [(d["name"], d["stations"], d["bySource"]) for d in out["spotCheck"]["districts"]], out["spotCheck"]["stateStations"], "/", out["spotCheck"]["official"])
    ss = out["spotCheckStates"]["states"]
    print("spot states", len(ss), "districts", sum(len(s["districts"]) for s in ss),
          [(s["state"], [(d["name"], d["stations"], d["operatorMap"]) for d in s["districts"]]) for s in ss[:3]])


if __name__ == "__main__":
    main()
