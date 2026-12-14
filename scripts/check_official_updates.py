"""Check for official EV charging figures newer than the ones the platform uses. Read-only: never modifies data.

Reads the snapshot dates of the official figures from client/public/data/national.json (official station total,
oil-company stations, PM E-DRIVE, MHI charger count), then fetches the PIB press-release RSS feed and prints every
release whose title mentions "charging" and that was published after the oldest of those dates, naming the figures it
postdates. A hit means a person should read the release and, if it carries a newer state-wise or national total,
update the raw files and re-run the pipeline (see data/README.md). The feed holds only the latest ~20 releases, so run
it regularly; Parliament replies (sansad.in) are not in this feed and still need a manual look.

Run (stdlib only): python scripts/check_official_updates.py [--feed URL]
Exit code: 0 nothing newer, 1 newer releases found, 2 the feed could not be fetched or parsed.
"""
import argparse
import json
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date, datetime
from email.utils import parsedate_to_datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FEED = "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3"
KEYWORD = "charging"


def snapshot_dates():
    """Official-figure dates used in the published data, {label: date}."""
    n = json.loads((ROOT / "client" / "public" / "data" / "national.json").read_text(encoding="utf-8"))
    out = {"Official public station total (Lok Sabha)": n.get("chargersOfficialAsOf")}
    for key, label in [("omcStations", "Oil-company stations (PIB)"), ("pmEdrive", "PM E-DRIVE (Lok Sabha)"), ("chargersMhi", "MHI charger count")]:
        if isinstance(n.get(key), dict):
            out[label] = n[key].get("asOf")
    return {k: date.fromisoformat(v[:10]) for k, v in out.items() if v}


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "ev-infra-map-update-check/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def items(xml_bytes):
    root = ET.fromstring(xml_bytes)
    for it in root.iter("item"):
        title = (it.findtext("title") or "").strip()
        link = (it.findtext("link") or "").strip()
        raw = (it.findtext("pubDate") or "").strip()
        try:
            pub = parsedate_to_datetime(raw).date() if raw else None
        except (TypeError, ValueError):
            pub = None
        yield title, link, pub, raw


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--feed", default=FEED)
    args = ap.parse_args()

    snaps = snapshot_dates()
    oldest = min(snaps.values())
    print("Official figures in use:")
    for k, v in snaps.items():
        print(f"  {v.isoformat()}  {k}")
    print(f"Looking for PIB releases with '{KEYWORD}' in the title published after {oldest.isoformat()}")
    print(f"Feed: {args.feed}")
    try:
        body = fetch(args.feed)
        rows = list(items(body))
    except Exception as e:  # network down, feed moved, not XML
        print(f"Could not read the feed: {type(e).__name__}: {e}")
        return 2
    hits = [r for r in rows if KEYWORD in r[0].lower()]
    newer = [r for r in hits if r[2] is None or r[2] > oldest]
    print(f"{len(rows)} items in the feed, {len(hits)} mention '{KEYWORD}', {len(newer)} newer than {oldest.isoformat()} (or undated).")
    for title, link, pub, raw in newer:
        after = [k for k, v in snaps.items() if pub is None or pub > v]
        print(f"  {pub.isoformat() if pub else raw or 'no date'}  {title}\n      {link}\n      newer than: {'; '.join(after)}")
    if not newer:
        print("Nothing newer: the official figures are current as far as this feed shows.")
    return 1 if newer else 0


if __name__ == "__main__":
    sys.exit(main())
