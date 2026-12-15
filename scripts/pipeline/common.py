"""Shared helpers for the pipeline: paths, canonical state table, name normalisation, metre projection, RTO codes."""
import io
import re
from pathlib import Path

import numpy as np
import pandas as pd
from pyproj import Transformer

ROOT = Path(__file__).resolve().parent.parent.parent
RAW = ROOT / "data" / "raw"
OUT = ROOT / "data" / "processed"
DATA_CSV = ROOT / "data" / "data.csv"
GEOJSON = ROOT / "data" / "india_districts.geojson"
AREA_CRS = "EPSG:6933"  # WGS 84 / NSIDC EASE-Grid 2.0, equal-area
_TO_M = Transformer.from_crs(4326, 7755, always_xy=True)

# canonical Title Case name -> (RTO letters, aliases as they appear in the sources)
STATES = {
    "Andaman and Nicobar Islands": ("AN", ["Andaman & Nicobar Island", "Andaman & Nicobar Islands"]),
    "Andhra Pradesh": ("AP", []),
    "Arunachal Pradesh": ("AR", ["Arunanchal Pradesh"]),
    "Assam": ("AS", []),
    "Bihar": ("BR", []),
    "Chandigarh": ("CH", []),
    "Chhattisgarh": ("CG", ["Chhatisgarh"]),
    "Dadra and Nagar Haveli and Daman and Diu": ("DN", [
        "Dadra and Nagar Haveli", "Daman and Diu", "Dadara & Nagar Havelli", "UT of DNH and DD", "DNH and DD"]),
    "Delhi": ("DL", ["NCT of Delhi"]),
    "Goa": ("GA", []),
    "Gujarat": ("GJ", []),
    "Haryana": ("HR", []),
    "Himachal Pradesh": ("HP", []),
    "Jammu and Kashmir": ("JK", []),
    "Jharkhand": ("JH", []),
    "Karnataka": ("KA", []),
    "Kerala": ("KL", []),
    "Ladakh": ("LA", []),
    "Lakshadweep": ("LD", []),
    "Madhya Pradesh": ("MP", []),
    "Maharashtra": ("MH", []),
    "Manipur": ("MN", []),
    "Meghalaya": ("ML", []),
    "Mizoram": ("MZ", []),
    "Nagaland": ("NL", []),
    "Odisha": ("OD", ["Orissa"]),
    "Puducherry": ("PY", ["Pondicherry"]),
    "Punjab": ("PB", []),
    "Rajasthan": ("RJ", []),
    "Sikkim": ("SK", []),
    "Tamil Nadu": ("TN", []),
    "Telangana": ("TS", []),
    "Tripura": ("TR", []),
    "Uttar Pradesh": ("UP", []),
    "Uttarakhand": ("UK", ["Uttaranchal"]),
    "West Bengal": ("WB", []),
}


def norm(s):
    """Upper-case alphanumerics only, '&' -> AND, bracketed text dropped: 'Leh(Ladakh)' -> 'LEH'."""
    s = re.sub(r"[\(\[].*?[\)\]]", "", str(s)).upper().replace("&", "AND")
    return re.sub(r"[^A-Z0-9]", "", s)


_ALIAS = {norm(k): k for k in STATES} | {norm(a): k for k, (_, al) in STATES.items() for a in al}


def canon_state(s):
    """Canonical Title Case state/UT name, or None (also None for combos like 'Andhra Pradesh-Telangana')."""
    return _ALIAS.get(norm(s)) if isinstance(s, str) else None


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", str(s).lower().replace("&", "and")).strip("-")


def to_m(lat, lon):
    """Metres on India's national Lambert conformal conic grid (EPSG:7755): distances good to about 2% anywhere in India.
    (The earlier local formula, lon x cos(lat), sheared north-south offsets by up to 60%, so 100 m due north read as 118 m.)"""
    x, y = _TO_M.transform(np.asarray(lon, float), np.asarray(lat, float))
    return np.c_[x, y]


def rto_code(names):
    """Parivahan RTO labels -> (code, letters): 'PUNE - MH12' -> 'MH12', 'MH'. Parivahan still labels Odisha RTOs OR1..OR901;
    the crosswalk uses the same numbers under OD (OR1 = OD1, Baleshwar)."""
    m = pd.Series(names).astype(str).str.upper().str.extract(r"-\s*([A-Z]{2})\s*0*(\d{1,3})\s*$")
    m[0] = m[0].replace("OR", "OD")
    return (m[0] + m[1].astype("Int64").astype(str)).where(m[0].notna()), m[0]


def rto_district_map(xw):
    """{RTO code: districtId} from rto_district_crosswalk.csv (02_gap.py), plus the RTOs only the Parivahan export lists
    (opened after the India Data Portal file), placed by office town from the same file 02_gap.py uses."""
    cw = {r: d for r, d in zip(xw.rto, xw.districtId) if isinstance(d, str)}
    off = RAW / "rto" / "rto_office_locations.csv"
    if off.exists():
        o = pd.read_csv(off).dropna(subset=["districtId"])
        o = o[o.method.isin(["full", "spelling", "part", "small-unique"]) & ~o.rto.isin(set(xw.rto))]
        cw.update(zip(o.rto, o.districtId))
    return cw


def read_parivahan(path):
    """A Parivahan analytics CSV download: a quoted title line ending in a literal backslash-n pair, then the table.
    The closing 'Total' row is dropped."""
    t = Path(path).read_text(encoding="utf-8")
    i = t.find(r"\n\n")
    df = pd.read_csv(io.StringIO(t[i + 4:] if i >= 0 else t))
    return df[df.iloc[:, 0].astype(str).str.strip() != "Total"].reset_index(drop=True)
