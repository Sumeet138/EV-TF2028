"""National logistic fit -> district EV stock -> energy -> chargers. Same formula as client/src/lib/estimator.ts.
The fleet mix (2W / 3W / 4W share of EVs) is measured per district from the Parivahan vehicle-category exports, see fleet_mix()."""
import json
import math
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.optimize import least_squares

sys.path.insert(0, str(Path(__file__).parent))
from common import DATA_CSV, OUT, RAW, canon_state, read_parivahan, rto_code, rto_district_map

YEARS = list(range(2025, 2036))
FY = ["2027", "2030", "2035"]
T = ["2W", "3W", "4W"]
# ---- constants shared with estimator.ts (keep in sync; estimator.check.ts proves it) ----
HOURS = 16  # operating hours per day
POWER = {"ac": 7.4, "dc30": 30, "dc60": 60, "dc120": 120}
RURAL_MIX = {"ac": 0.45, "dc30": 0.40, "dc60": 0.12, "dc120": 0.03}  # share of public energy
URBAN_DENSITY = 5000  # people per km2 of built-up area
CPS = 2.1  # connectors per station
SPACING_KM = 3.0
DEFAULTS = {
    "kwhPer100km": {"2W": 3.5, "3W": 8.0, "4W": 15.0},
    "fleetMix": None,  # measured: per district from fleet_mix(); main() sets the national measured mix here (scenarios.json defaults)
    "kmPerDay": {"2W": 30, "3W": 80, "4W": 40},
    "publicShare": 0.15,  # midpoint of 10-20% (Kazam/AEEE: home is 80-90% of energy)
    "utilisation": 0.15,  # energy-based, share of 16h at rated power, REACHED IN 2035; earlier years ramp, see ramp()
    "typeMix": {"ac": 0.35, "dc30": 0.35, "dc60": 0.20, "dc120": 0.10},
}
KS = {"low": 50e6, "base": 100e6, "high": 200e6}  # assumed saturation EV stock

# ---- fleet mix: Parivahan "Vehicle Category Group" x ELECTRIC(BOV) + PURE EV, calendar years 2014-2026 ----
VEHCAT = RAW / "vahan_rto"
RTO_FILES = {"parivahan_rto_vehcat_ev_2014-2026_g1_UP_KA.csv": ["UP", "KA"],
             "parivahan_rto_vehcat_ev_2014-2026_g2_DL_GJ_RJ_TN.csv": ["DL", "GJ", "RJ", "TN"]}
STATE_FILE = "parivahan_state_vehcat_ev_2014-2026_remaining30.csv"  # the other 30 states: RTO-level queries timed out
MIX_CATS = {"2W": ["Two Wheeler"], "3W": ["Three Wheeler"], "4W": ["Four Wheeler", "Goods Vehicle"]}  # goods: assumed light e-LCV, 4W-class
# Left out of the public-charging mix (buses charge at depots). "Public Service Vehicle" holds the buses again: the portal's
# Total counts a bus twice, so it is not used; all EVs = sum of the columns minus Bus.
EXCLUDED = ["Bus", "Public Service Vehicle", "Ambulance/Hearses", "Construction Equipment Vehicle", "Special Category Vehicles", "Tractor", "Trailer"]
MIX_MIN_EVS = 200  # a district (or state) with fewer 2W + 3W + 4W EVs takes the next level up


def _mix(c):
    """Category counts (Series) -> ({2W, 3W, 4W} shares rounded to 4 places, summing to 1 exactly, counted EVs)."""
    n = {t: float(sum(c[k] for k in ks)) for t, ks in MIX_CATS.items()}
    tot = sum(n.values())
    if tot <= 0:
        return None, 0
    a, b = round(n["2W"] / tot, 4), round(n["3W"] / tot, 4)
    return {"2W": a, "3W": b, "4W": round(1 - a - b, 4)}, int(tot)


def fleet_mix(x):
    """x: districts (id, state). Returns per-district (mix, source, counted EVs) and the state / national summary for fleetmix.json.
    The six RTO-level states (UP, KA, DL, GJ, RJ, TN): RTOs placed in districts with the 02_gap.py crosswalk (same path as the
    06_validation.py RTO check); a district with no placed RTO or under MIX_MIN_EVS counted EVs takes its state mix.
    The other 30 states: the state mix for every district; a state under MIX_MIN_EVS takes the national mix."""
    for f in [*RTO_FILES, STATE_FILE]:
        if not (VEHCAT / f).exists():
            raise FileNotFoundError(f"missing data/raw/vahan_rto/{f}; export it per data/README.md (Fleet mix)")
    cats = [c for ks in MIX_CATS.values() for c in ks] + EXCLUDED
    rows = []
    for f, letters in RTO_FILES.items():
        r = read_parivahan(VEHCAT / f)
        r["code"], r["prefix"] = rto_code(r.RTO)
        rows.append(r[r.prefix.isin(letters)])  # each file lists every RTO; only its own states are filled in
    rto = pd.concat(rows, ignore_index=True)
    letter_state = {"UP": "Uttar Pradesh", "KA": "Karnataka", "DL": "Delhi", "GJ": "Gujarat", "RJ": "Rajasthan", "TN": "Tamil Nadu"}
    rto["state"] = rto.prefix.map(letter_state)
    rto["districtId"] = rto.code.map(rto_district_map(pd.read_csv(OUT / "rto_district_crosswalk.csv")))
    st = read_parivahan(VEHCAT / STATE_FILE)
    st["state"] = st.State.map(canon_state)
    assert st.state.notna().all(), st.State[st.state.isna()].tolist()
    by_state = pd.concat([rto.groupby("state")[cats].sum(), st.groupby("state")[cats].sum()])
    assert by_state.index.is_unique and set(by_state.index) == set(x.state), set(x.state) ^ set(by_state.index)
    allv = lambda c: float(c[cats].sum() - c["Bus"])  # all EVs: every column once, a bus once (it is also a PSV)
    nat = by_state.sum()
    nat_mix, nat_n = _mix(nat)
    states = {}
    for s, c in by_state.iterrows():
        m, n = _mix(c)
        lvl = "rto" if s in letter_state.values() else "state"
        src = "state" if n >= MIX_MIN_EVS else "national-fallback"
        states[s] = {"fleetMix": m if src == "state" else nat_mix, "fleetMixSource": src, "level": lvl, "evs": n, "mixEvs": n if src == "state" else nat_n, "allEvs": int(allv(c)),
                     "excludedShare": round(1 - n / allv(c), 4) if allv(c) else 0.0, "measuredMix": m}
    placed = rto[rto.districtId.notna()].groupby("districtId")[cats].sum()
    out = {}
    for i, s in zip(x.id, x.state):
        if i in placed.index and states[s]["level"] == "rto":
            m, n = _mix(placed.loc[i])
            if n >= MIX_MIN_EVS:
                out[i] = (m, "rto", n)
                continue
        out[i] = (states[s]["fleetMix"], states[s]["fleetMixSource"], states[s]["mixEvs"])
    ex = {k: int(nat[k]) for k in EXCLUDED}
    summary = {
        "national": {"fleetMix": nat_mix, "evs": nat_n, "allEvs": int(allv(nat)), "excludedShare": round(1 - nat_n / allv(nat), 4), "excluded": ex},
        "states": states,
        "rto": {"rtos": int(len(rto)), "rtosPlaced": int(rto.districtId.notna().sum()),
                "evSharePlaced": round(float(rto[rto.districtId.notna()][cats].sum().sum() / rto[cats].sum().sum()), 4)},
        "categories": MIX_CATS, "excludedCategories": EXCLUDED, "minEvs": MIX_MIN_EVS,
        "source": "Parivahan analytics, Vahan Public Report: Y = RTO (UP, KA, DL, GJ, RJ, TN) or State (other 30), X = Vehicle Category Group, "
                  "fuel ELECTRIC(BOV) + PURE EV, calendar years 2014-2026, exported 16 Dec 2026",
    }
    return out, summary


def ramp(year):  # fraction of the 2035 utilisation reached in `year`: 0.30 in 2025 (~4.5% on 16h = ~3% on 24h, mid of India's 1-5%), linear to 1.0 in 2035
    return 0.3 + 0.07 * (year - 2025)


def r_(x):  # round half up, identical in JS
    return int(math.floor(x + 0.5))


def estimate(evs, urban_share, pop, area, adj, year, mult=1.0, o=None, mix=None):
    d = {**DEFAULTS, **({"fleetMix": mix} if mix else {}), **(o or {})}  # the district's measured mix unless overridden
    evs = evs * mult
    kwh = sum(d["fleetMix"][t] * d["kmPerDay"][t] * d["kwhPer100km"][t] / 100 for t in T)
    energy = evs * kwh * d["publicShare"]  # kWh/day at public chargers
    u = urban_share
    cnt = {}
    for k in POWER:
        share = u * d["typeMix"][k] + (1 - u) * RURAL_MIX[k]
        cnt[k] = energy * share / (POWER[k] * HOURS * d["utilisation"] * ramp(year))
    urban_area = min(area, pop * u / URBAN_DENSITY)
    floor = urban_area / (2.6 * SPACING_KM ** 2)  # hex cover by circles of radius SPACING_KM
    gap = floor - sum(cnt.values())
    if gap > 0:
        cnt["ac"] += gap / 2
        cnt["dc30"] += gap / 2
    by = {k: r_(v) for k, v in cnt.items()}
    req = sum(by.values())
    return dict(evs=r_(evs), chargersRequired=req, chargersToAdd=max(0, r_(req - adj * CPS)),
                byType=by, demandMWhPerDay=r_(energy) / 1000)


def main():
    d = pd.read_csv(DATA_CSV, low_memory=False)
    e = d[(d.layer == "ev_registrations") & d.metric.isin(["registrations_ELECTRIC(BOV)", "registrations_PURE EV"])]
    y = pd.to_numeric(e.year, errors="coerce")
    m = (y >= 2014) & (y <= 2025)
    ann = e[m].assign(y=y[m].astype(int)).groupby("y").value.sum()
    stock = ann.cumsum()  # pre-2014 EVs ignored (negligible)
    yrs = stock.index.values.astype(float)
    # ponytail: fit on log stock with K fixed per scenario, since K is unidentifiable from the pre-inflection data
    series, fits = {}, {}
    # ponytail: fit the logistic's annual flow (its derivative) to registrations, K fixed per scenario since K is
    # not identifiable before the inflection; stock = measured 2025 stock + cumulated modelled flow.
    flow = ann.values / 1e6
    for s, K in KS.items():
        def f(p):
            z = np.exp(-p[0] * (yrs - p[1]))
            return K / 1e6 * p[0] * z / (1 + z) ** 2 - flow
        p = least_squares(f, [0.3, 2035], bounds=([0.05, 2020], [2.0, 2080])).x
        fits[s] = p
        z = lambda t: math.exp(-p[0] * (t - p[1]))
        fl = lambda t: K * p[0] * z(t) / (1 + z(t)) ** 2
        acc, ser = stock.loc[2025], [{"year": 2025, "evs": r_(stock.loc[2025])}]
        for t in YEARS[1:]:
            acc += fl(t)
            ser.append({"year": t, "evs": r_(acc)})
        series[s] = ser
    nat = {s: {x["year"]: x["evs"] for x in series[s]} for s in series}

    g = pd.read_csv(OUT / "districts_gap.csv")
    b = pd.read_csv(OUT / "districts_base.csv")[["id", "state", "areaKm2", "population", "urbanShare"]]
    x = g.merge(b, on="id")
    x["y25"] = x.evsByYear.map(lambda s: json.loads(s).get("2025", 0))
    x["evs"] = x.evs.astype(float)
    x[["population", "urbanShare"]] = x[["population", "urbanShare"]].fillna(0)  # 3 districts lack census: no spacing floor, share from EVs
    st = x.groupby("state")[["evs", "y25"]].sum()
    mom = ((st.y25 / st.y25.sum()) / (st.evs / st.evs.sum())).clip(0.5, 2).fillna(1)
    stock25 = x.evs.sum()
    x["popshare"] = (x.population / x.groupby("state").population.transform("sum")).fillna(0)
    x["inshare"] = x.evs / x.groupby("state").evs.transform("sum").replace(0, np.nan)
    x["inshare"] = x.inshare.fillna(x.popshare)
    st_share0 = st.evs / stock25

    def dist_evs(yr, scen):
        w = min(1, (yr - 2025) / 5)  # state momentum fades in over 5y
        sh = st_share0 * mom ** w
        sh = sh / sh.sum()
        wd = min(1, (yr - 2025) / 10) * 0.5  # districts drift half-way to population share by 2035
        sin = (1 - wd) * x.inshare + wd * x.popshare
        return nat[scen][yr] * x.state.map(sh) * sin

    mix, mix_summary = fleet_mix(x)
    DEFAULTS["fleetMix"] = mix_summary["national"]["fleetMix"]  # planner fallback only; every district carries its own
    (OUT / "fleetmix.json").write_text(json.dumps(mix_summary, indent=1))
    srcs = pd.Series([mix[i][1] for i in x.id]).value_counts().to_dict()
    print("fleet mix: national", mix_summary["national"], "sources", srcs)
    out = []
    ev_tab = {y: dist_evs(int(y), "base").round().astype(int).values for y in FY}
    for i, row in enumerate(x.itertuples()):
        fc = {}
        m = mix[row.id][0]
        for y in FY:
            fc[y] = estimate(float(ev_tab[y][i]), row.urbanShare, row.population, row.areaKm2, row.chargersAdjusted, int(y), mix=m)
        out.append({"id": row.id, "forecast": json.dumps(fc, separators=(",", ":")),
                    "fleetMix": json.dumps(m, separators=(",", ":")), "fleetMixSource": mix[row.id][1], "fleetMixEvs": mix[row.id][2]})
    pd.DataFrame(out).to_csv(OUT / "districts_forecast.csv", index=False)

    # sensitivity: same districts and base EV path, demand inputs only (low = less public charging / busier chargers)
    CASES = {"low": {"publicShare": 0.10, "utilisation": 0.21}, "base": {}, "high": {"publicShare": 0.20, "utilisation": 0.075}}
    sens = {c: {y: sum(estimate(float(ev_tab[y][i]), r.urbanShare, r.population, r.areaKm2, r.chargersAdjusted, int(y), o=o, mix=mix[r.id][0])["chargersToAdd"]
                       for i, r in enumerate(x.itertuples())) for y in FY} for c, o in CASES.items()}
    assert all(sens["low"][y] <= sens["base"][y] <= sens["high"][y] for y in FY), sens
    print("sensitivity", sens)
    scen = {"series": series, "defaults": DEFAULTS, "sensitivity": sens}
    (OUT / "scenarios.json").write_text(json.dumps(scen, indent=1))
    # national roll-up (base)
    tot = {y: sum(json.loads(r["forecast"])[y]["chargersToAdd"] for r in out) for y in FY}
    req = {y: sum(json.loads(r["forecast"])[y]["chargersRequired"] for r in out) for y in FY}
    exist = x.chargersAdjusted.sum() * CPS
    ratio = {y: round(nat["base"][int(y)] / req[y], 1) for y in FY}
    print("chargersToAdd", tot, "required", req, "existing(conn)", round(exist), "EVs per charger", ratio)
    print("stock", stock.loc[2025], {s: series[s][-1]["evs"] for s in series}, {s: fits[s].round(3).tolist() for s in fits})

    A = lambda i, l, v, s, k: dict(id=i, label=l, value=v, source=s, kind=k)
    pc = lambda v: f"{v * 100:.0f}%"
    nmx, nm, rs = mix_summary["national"], mix_summary["national"]["fleetMix"], mix_summary["rto"]
    big = {s: v["measuredMix"]["2W"] for s, v in mix_summary["states"].items() if v["fleetMixSource"] == "state"}
    lo, hi = min(big.items(), key=lambda t: t[1]), max(big.items(), key=lambda t: t[1])
    fb = sorted(s for s, v in mix_summary["states"].items() if v["fleetMixSource"] == "national-fallback")
    asm = [
        A("fc_series", "EV stock history 2014-2025", f"{int(stock.loc[2025]):,} EVs end-2025 (BOV + pure EV)", "VAHAN4 dashboard, data/data.csv. 2026 excluded: partial year (data ends mid-2026). Pre-2014 stock ignored.", "measured"),
        A("fc_logistic", "National curve", "Logistic S=K/(1+exp(-r(t-t0))), r,t0 least-squares on log stock, anchored to 2025", f"scipy fit; r={fits['base'][0]:.2f}, t0={fits['base'][1]:.1f} (base)", "modelled"),
        A("fc_k", "Saturation stock K low/base/high", "50M / 100M / 200M EVs", "Not identifiable from data before the inflection. No public policy target is in our data, so none is used as an anchor.", "assumed"),
        A("fc_district", "District allocation", "State share drifts by 2025 momentum over 5y; districts drift half-way to state population share by 2035", "Assumed convergence so early-adopter districts do not compound forever.", "assumed"),
        A("fc_mix", "Fleet mix 2W/3W/4W", f"Measured per district. National {pc(nm['2W'])} / {pc(nm['3W'])} / {pc(nm['4W'])} of {nmx['evs']:,} EVs; states range from {lo[0]} ({pc(lo[1])} two-wheelers) to {hi[0]} ({pc(hi[1])}). {srcs.get('rto', 0)} districts from their own RTOs, {srcs.get('state', 0)} from their state, {srcs.get('national-fallback', 0)} from the national mix. Held constant to 2035 (was an assumed 60 / 30 / 10 nationally)",
          f"Parivahan analytics Vahan Public Report, vehicle category group x ELECTRIC(BOV) + PURE EV, 2014-2026, exported 16 Dec 2026. RTO level for UP, KA, DL, GJ, RJ, TN ({rs['rtosPlaced']:,} of {rs['rtos']:,} RTOs placed with the RTO-to-district crosswalk, {rs['evSharePlaced']:.1%} of their EVs); state level for the other 30 (RTO queries timed out). A district with no placed RTO or under {MIX_MIN_EVS} EVs takes its state mix; a state under {MIX_MIN_EVS} EVs ({', '.join(fb) or 'none'}) the national mix. Stock mix of all registrations since 2014, not the mix of new sales", "measured"),
        A("fc_mix_classes", "Vehicle categories in the mix", f"2W = Two Wheeler; 3W = Three Wheeler; 4W = Four Wheeler + Goods Vehicle. Left out (charge at depots or off the public network): Bus, Public Service Vehicle, Ambulance/Hearses, Construction Equipment, Special Category, Tractor, Trailer: {nmx['excludedShare']:.2%} of all EVs nationally ({nmx['excluded']['Bus']:,} buses)",
          "Goods Vehicle counted as 4W because electric goods vehicles are mostly light (e-LCV, 4W-class); assumed, not split by the portal. The portal's Total counts a bus twice (also a Public Service Vehicle), so all EVs = sum of the columns minus Bus", "assumed"),
        A("fc_typemix_mix", "Charger type split and fleet mix", "Unchanged by the mix: the AC / DC shares below are by urban and rural area, the same for a 3W-heavy and a 2W-heavy district",
          "No source in our data ties public charger type to vehicle class (e-rickshaws also swap batteries or charge at depots), so no rule is added. The mix moves energy per EV, so the count of chargers, not their split", "assumed"),
        A("fc_kwh", "kWh per 100 km 2W/3W/4W", "3.5 / 8 / 15", "Typical e-scooter, e-rickshaw/L5, small e-car consumption.", "assumed"),
        A("fc_km", "km per day 2W/3W/4W", "30 / 80 / 40", "Commuter 2W, commercial 3W, private 4W.", "assumed"),
        A("fc_public", "Public charging share of energy", "15% (range 10-20%)", "Kazam/AEEE (80,000+ home installs): home is 80-90% of EV energy, so 10-20% is everything else, incl. workplace, depot, swap. 15% = midpoint; 20% is a ceiling. CEA FY26 metered energy implies 4-15% (report back-test, ours), and ~45% of buyers lack home charging, so no lower. Not ramped: no evidence on its trend.", "assumed"),
        A("fc_util", "Utilisation (energy-based, % of 16h at rated power)", "15% in 2035, ramping linearly from 30% of that in 2025: 4.5% (2025), 6.6% (2027), 9.8% (2030), 15% (2035)", "15% is a mature-network target (= 10% on 24h; IEA projects 15% for Europe by 2035, time-based). India today is 1-5% on 24h (SBI 1-3%, S&P ~5%, FICCI <2%; relayed by EMobility+/Outlook Business, originals unread) = 1.5-7.5% on 16h; 4.5% = ~3% on 24h, mid-range. Linear ramp is assumed; no source gives the path.", "assumed"),
        A("fc_sens", "Sensitivity on chargers to add", "low: public 10%, utilisation 21% (2035 value) | high: public 20%, utilisation 7.5% | EV path and all else = base; ramp applied to each", "Bounds from sources: public 10-20% (Kazam/AEEE residual); utilisation 21% = ChargeZone 14% restated on 16h, 7.5% = 5% on 24h (S&P, today's ceiling held flat). Computed by re-running every district; the report's 4-46 lakh is a cross-check, not an input. EV scenarios (K) are separate, not mixed in.", "modelled"),
        A("fc_ev_recon", "Registered EVs: Lok Sabha vs VAHAN sum", "Lok Sabha 1,00,23,396 (26 Jul 2026) vs our 1.08 crore: not a conflict. Our end-2025 stock 79.4 lakh + Jan-Jul 2026 RTO registrations 18.8 lakh = ~98.2 lakh at 31 Jul (~97.4 lakh at 26 Jul), within 2-3% of official.", "data/data.csv VAHAN4 (BOV + pure EV; 2026 total 28.4 lakh runs to ~Oct 2026) and data/raw/vahan_rto/fuel.csv (HR207 excluded). The 1.08 crore is a later date, ~Aug-Oct 2026 adds ~9.6 lakh. Residual 2-3% unexplained (official may count other categories or differ in date); VAHAN not changed. Forecast is anchored on end-2025, so unaffected.", "measured"),
        A("fc_hours", "Operating hours per day", f"{HOURS}", "Most sites are not 24h.", "assumed"),
        A("fc_power", "Rated power AC / DC30 / DC60 / DC120", "7.4 / 30 / 60 / 120 kW", "Nominal ratings of common unit classes.", "assumed"),
        A("fc_typemix", "Energy share by type, urban", "AC 35 / DC30 35 / DC60 20 / DC120 10 %", "Dense urban favours fast DC for turnover.", "assumed"),
        A("fc_rural", "Energy share by type, rural", "AC 45 / DC30 40 / DC60 12 / DC120 3 %", "Lower-power units, lower grid demand.", "assumed"),
        A("fc_floor", "Spacing floor", f"One charger per 2.6 x {SPACING_KM:g}^2 km2 of built-up area; built-up = urban population / {URBAN_DENSITY}/km2", "Urban spacing norm (MoP 2025, see assumptions_gap.json); density assumed. Floor chargers split AC / DC30.", "assumed"),
        A("fc_cps", "Connectors per station", f"{CPS}", "Mean of 'connectors' where reported in data/data.csv (2,572 stations: 2.07). Converts existing stations to charge points.", "measured"),
    ]
    (OUT / "assumptions_forecast.json").write_text(json.dumps(asm, indent=1))


if __name__ == "__main__":
    main()
