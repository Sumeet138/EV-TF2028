"""Fetch the EV Charge India merged charger dataset and keep a privacy-safe copy.

Source: https://github.com/reclaimchennai/india-ev-charging-dataset (ev.reclaim.city), ODbL 1.0.
Writes data/raw/chargers/ev_charge_india_<compiled>.csv with phone, url and address dropped,
phone-like digit runs removed from names, and private sites left out.

Run: python scripts/fetch_ev_charge_india.py   (standard library only)
"""
import csv
import io
import re
import urllib.request
from pathlib import Path

URL = "https://raw.githubusercontent.com/reclaimchennai/india-ev-charging-dataset/main/data/charging_stations.csv"
COMPILED = "2026-12-01"  # "Compiled 1 December 2026" in the repository README
OUT = Path(__file__).resolve().parent.parent / "data" / "raw" / "chargers" / f"ev_charge_india_{COMPILED}.csv"
KEEP = ["name", "operator", "state", "district", "lat", "lng", "connectors", "max_power_kw",
        "ac_points", "dc_points", "n_points", "access", "sources", "n_sources", "last_updated"]
DIGITS = re.compile(r"\+?\d(?:[\s\-/().]*\d){6,}")  # 7+ digits in one run: phone numbers, consumer ids


def access(v):
    """The source joins single characters with '|' for some rows ('P|u|b|l|i|c'); undo that."""
    parts = v.split("|")
    return "".join(parts) if parts and all(len(p) == 1 for p in parts) else v


def main():
    raw = urllib.request.urlopen(URL, timeout=60).read().decode("utf-8")
    rows = list(csv.DictReader(io.StringIO(raw)))
    kept, private = [], 0
    for r in rows:
        r["access"] = access(r["access"])
        if r["access"].lower().startswith("private"):
            private += 1
            continue
        r["name"] = re.sub(r"\s+", " ", DIGITS.sub(" ", r["name"])).strip()
        kept.append({k: r[k] for k in KEEP})
    with open(OUT, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=KEEP)
        w.writeheader()
        w.writerows(kept)
    print(f"{OUT}: {len(kept):,} stations kept of {len(rows):,} ({private} private dropped)")


if __name__ == "__main__":
    main()
