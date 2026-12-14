# Demo script: five objectives on Maharashtra

Deck: [claude.ai slide artifact](https://claude.ai/artifact/1zhXe9VTo2PvNTaJz6iUdW) (private until shared; exports to PPTX or PDF).

Geography: Maharashtra, with Pune (best-served large district) against Amravati (worst-ranked district in India), and NH 27 for corridors. The deck walks the same flow, one slide per step; its speaker notes match this script. Figures are from `client/public/data/`. If a number on screen differs after a data refresh, say the on-screen number.

Say "modelled" every time you read an EV count, a gap score or a forecast. Say "measured" for stations, VAHAN state totals, RTO counts and Census counts.

Before you start: run the production build (`npm run build`, then `npm start`) and open `#/map` with the Streets basemap. If the venue network fails, switch Background to None; everything else works offline. The backup video covers a full failure.

## 0:00 to 0:30, the question

Screen: `#/map`, Amravati selected (`?d=maharashtra-amravati`).

"755 modelled EVs share each charger in Amravati, against a district median of 174. Chargers in India are not where the EVs are, and nobody could see that in one place. We walk the brief's five objectives on one state, Maharashtra: Pune, the best-served large district, against Amravati, the worst-ranked of all 735."

## 0:30 to 1:00, O1: integrated chargers

Screen: `#/data`.

"Six public sources, 38,824 listings, 38,812 inside India, merged into 31,259 stations: within 30 metres, or 100 metres with similar names. The official count is 52,718 (Lok Sabha, 21 July 2026), so we see 59.3%. That share stays on screen everywhere, because a gap can be missing data, not a missing charger."

Click the CSV download, then `/api/chargers`. "Same rows in both. No station names, phone numbers or contacts: the BEE snapshot holds them, so we drop them. Zeon is listed as pending, not counted."

## 1:00 to 1:40, O2: EVs against chargers

Screen: `#/map`, colour by "EVs and chargers". Hover Pune, then Amravati.

"VAHAN gives EVs per state. Maharashtra has 12,18,821, measured. We split that across districts using RTO registrations where an RTO matches a district, so district EVs are modelled, and labelled that way. The map sets EVs against chargers per 1,000 EVs. Pune: 3,04,876 modelled EVs, 1,802 stations, 118 per charger. Amravati: 37,744 modelled EVs, 35 stations, 755 per charger, Under-served."

Screen: `#/method`, validation section.

"Round 1 promised a check against real RTO counts. Across 30 Maharashtra districts the weighted error is 15.5%, and the state total is −4.7%. All India: 610 districts, 19.4%. Pune comes out +7.8% and Amravati +14.7%, so read both as upper estimates."

## 1:40 to 2:20, O3: gaps

Screen: `#/map`, colour by "Gap score", Amravati panel.

"Gap score 89.4 out of 100, the worst in India. On average 15.4 km to the nearest charger; 3% of the district is within 3 km, the urban norm in the Ministry of Power guidelines (2022, amended 2023). Pune scores 50.6, band 3." Read the drivers, then the confidence label: high, because the census match is exact and the EV count rests on matched RTOs.

Click "Open in Google Maps" or "Street View" on the panel to show the ground. Toggle Satellite, then back to Streets: roads and highways are drawn above the district colours.

Screen: `#/corridors`, pick NH 27.

"Highways are measured against the 25 km spacing norm on MoRTH and GatiShakti geometry from June 2022; lengths are lower bounds. NH 27 needs 30 more stations, the most of 18 corridors, which need 219 in total. Its longest stretch without a charger is 170 km."

Back to `#/map`, turn on Candidate sites. "256 candidate sites: 161 urban, 95 on corridors at 60 or 120 kW, each within 5 km of its highway. Amravati's corridor site sits on NH 53, next to a substation. Every site carries a grid tag: near, medium or far."

## 2:20 to 2:50, O4: the 2030 need

Screen: `#/planner`, district Amravati, year 2030.

"Amravati needs 2,759 chargers added by 2030, modelled, with a range of 2,156 to 3,173. Pune needs 13,669, range 9,646 to 16,419." Never quote the base without the range.

Move one slider (public charging share) and point at the update. "Utilisation of 15% is a 2035 target, ramping from 4.5%. The backtest on the Method page fits the curve to 2023: it ran 16.7% high on 2024 national stock and 47.0% on 2025, while Maharashtra's share held within 1.5%. So we read the forecast as an upper-leaning path."

## 2:50 to 3:30, O5: planning output

Screen: `#/planner`, "Fund these first".

"Ranked by chargers to add times gap band, the top 15 districts hold 17% of the national 2030 shortfall of 7,31,524. Pune is third, Nagpur sixth, Kolhapur fifteenth. Amravati ranks 36th: worst gap, smaller absolute need."

Screen: `#/scorecard`, headline.

"Installed is not working: on 1 March 2026, 82% of oil-company stations were operational, 79.6% in Maharashtra. At that share Amravati's 35 stations are 28 effective chargers, oil-company stations only, never used in the planner maths. PM E-DRIVE: 6,562 public chargers sanctioned, 0 installed, as reported in August 2026."

Screen: `#/planner`, pick "Pune city (urban area)" in the state selector. "Inside Pune's GHSL urban centre: 1,388 stations, 69 modelled EVs per charger, against 118 for the district."

Click "Print district brief" for Amravati. "One A4 page: numbers, drivers, 2030 range and type split, top sites with map links, every assumption we changed, and sources."

## 3:30 to 4:00, close

Screen: deck, "What we do not claim", then "From one state to a national planning platform".

"All seven data layers are in the app, and every Round 1 promise now has a screen: crosswalk check, spot-check, backtest, corridor sites, methodology and roadmap. Next we would replace the weakest input, district EVs, with real RTO data in the model, add a monthly refresh, and open a site-submission layer. The method stays the same; only the inputs get better."

## Do not say

- "There are no chargers in Amravati." We listed 35; the official list may hold more.
- "2025 guidelines." The norms are the 2022 guidelines, amended in 2023.
- Any EV, gap or forecast number without the word modelled.
- A 2030 base figure without its range.
- "Effective chargers" as a count of working chargers: it applies the oil-company share to all found stations.
- Mumbai per-capita figures as fact: WorldPop puts Mumbai near 40 lakh, far below Census 2011.
- "Confirmed by eye" for the station spot-check: that step is still pending.
