# Demo script: five objectives on Maharashtra

Deck: [claude.ai slide artifact](https://claude.ai/artifact/1zhXe9VTo2PvNTaJz6iUdW) (private until shared; exports to PPTX or PDF).

Geography: Maharashtra, with Pune (best-served large district) against Amravati (worst-ranked district in India), and NH 53 (through Jalgaon, Akola and Amravati) for corridors. The deck walks the same flow, one slide per step; its speaker notes match this script. Figures are from `client/public/data/`. If a number on screen differs after a data refresh, say the on-screen number.

Say "modelled" every time you read an EV count, a gap score or a forecast. Say "measured" for stations, VAHAN state totals, RTO counts and Census counts.

Before you start: run the production build (`npm run build`, then `npm start`) and open `/map` with the Streets basemap. If the venue network fails, switch Background to None; everything else works offline. The backup video covers a full failure.

## 0:00 to 0:30, the question

Screen: `/map`, Amravati selected (`?d=maharashtra-amravati`).

"574 modelled EVs share each charger in Amravati, against a district median of 156. Chargers in India are not where the EVs are, and nobody could see that in one place. We walk the brief's five objectives on one state, Maharashtra: Pune, the best-served large district, against Amravati, the worst-ranked of all 735."

## 0:30 to 1:00, O1: integrated chargers

Screen: `/data`.

"Seven public sources, 69,392 listings, 69,380 inside India, merged into 45,361 stations: within 30 metres, or 100 metres with similar names. The newest source, the EV Charge India open dataset, brings ChargeZone, Ather Grid, Bolt.Earth, Jio-bp and Kerala's KSEB. The official count is 52,718 (Lok Sabha, 21 July 2026), so we see 86.0%. That share stays on screen everywhere, because a gap can be missing data, not a missing charger."

Click the CSV download, then `/api/chargers`. "Same rows in both. No station names, phone numbers or contacts: the BEE snapshot holds them, so we drop them. Zeon is listed as pending, not counted."

## 1:00 to 1:40, O2: EVs against chargers

Screen: `/map`, colour by "EVs and chargers". Hover Pune, then Amravati.

"VAHAN gives EVs per state. Maharashtra has 12,18,821, measured; the district split adds back up to exactly that total. We split that across districts using registrations at each district's RTOs: we place 99.8% of RTO EVs, by district name or by the RTO's office town. District EVs are still modelled, and labelled that way. The map sets EVs against chargers per 1,000 EVs. Pune: 2,86,888 modelled EVs, 2,299 stations, 116 per charger. Amravati: 32,029 modelled EVs, 52 stations, 574 per charger, Under-served."

Screen: `/method`, validation section.

"Round 1 promised a check against real RTO counts. We now place 99.8% of RTO EVs in a district, up from 79%, by finding each RTO's office town. Across 36 Maharashtra districts the weighted error is 4.7%, and the state total is −4.7%. All India: 712 districts, 5.6%. The model uses the same RTO placement, so this shows the split is consistent; the placement itself agrees with known districts 98.9% of the time."

## 1:40 to 2:20, O3: gaps

Screen: `/map`, colour by "Gap score", Amravati panel.

"Gap score 89.8 out of 100, the worst in India. On average 13.6 km to the nearest charger; 5% of the district is within 3 km, the urban norm in the Ministry of Power guidelines (2022, amended 2023). Pune scores 52.3, band 3." Read the drivers, then the confidence label: high, because the census match is exact and the EV count rests on matched RTOs.

Click "Open in Google Maps" or "Street View" on the panel to show the ground. Toggle Satellite, then back to Streets: roads and highways are drawn above the district colours.

Screen: `/corridors`, pick NH 53.

"Highways are measured against the 25 km spacing norm on MoRTH and GatiShakti geometry from June 2022; lengths are lower bounds. NH 53 is Maharashtra's east-west spine through Jalgaon, Akola and Amravati into Chhattisgarh and Odisha: 1,722 km, 8 more stations needed, and its longest stretch without a charger is 75 km. Across all 18 corridors India needs 166 more. NH 27, east-west across the north, and NH 2 in the Northeast need the most, 19 each; NH 2 has the longest single gap, 202 km."

Back to `/map`, turn on Candidate sites. "2,140 candidate sites in 447 districts: 1,504 urban, 636 on corridors at 60 or 120 kW, each within 5 km of its highway. Urban sites are not hand-picked: for every Stretched, Severe and Critical district we solve a covering problem to proven optimality, choosing the sites that put the most unserved EVs within 1.5 km, with EVs spread over the WorldPop population grid. The number of sites scales with the 2030 need: Pune gets 12, Nagpur 8, Amravati 4. All 439 districts solve in 6 seconds, so it scales to every district. Amravati's second site sits by NH 53, next to a substation. Every site carries a grid tag: near, medium or far."

## 2:20 to 2:50, O4: the 2030 need

Screen: `/planner`, district Amravati, year 2030.

"Amravati needs 1,390 chargers added by 2030, modelled, with a range of 1,072 to 1,606. Pune needs 5,590, range 3,319 to 7,143." Never quote the base without the range.

Point at the fleet-mix bar above the sliders. "The fleet mix is now measured, not assumed: VAHAN's vehicle categories put Maharashtra's EVs, and so Amravati's, at 84% two-wheelers, 5% three-wheelers and 11% four-wheelers, against the 60, 30 and 10 we assumed in Round 1. Two-wheelers need the least energy, so Amravati's need fell from 2,409 to 1,390. In Uttar Pradesh, 73% three-wheelers, it went up."

Move one slider (public charging share) and point at the update. "Utilisation of 15% is a 2035 target, ramping from 4.5%. The backtest on the Method page fits the curve to 2023: it ran 16.7% high on 2024 national stock and 47.0% on 2025, while Maharashtra's share held within 1.5%. So we read the forecast as an upper-leaning path."

## 2:50 to 3:30, O5: planning output

Screen: `/planner`, "Fund these first".

"Ranked by chargers to add times gap band, the top 15 districts hold 15% of the national 2030 shortfall of 7,77,030, modelled. Lucknow is first, and 10 of the 15 are in Uttar Pradesh: e-rickshaw fleets need the most energy. In Maharashtra, Nagpur is 26th, Pune 39th, Kolhapur 57th. Amravati ranks 140th: worst gap, smaller absolute need."

Screen: `/insights`, India figures; then pick a state in the scope bar.

"Installed is not working: on 1 March 2026, 82% of oil-company stations were operational, 79.6% in Maharashtra. At that share Amravati's 52 stations are 41 effective chargers, oil-company stations only, never used in the planner maths. PM E-DRIVE: 6,562 public chargers sanctioned, 0 installed, as reported in August 2026."

Screen: `/planner`, pick "Pune city (urban area)" in the state selector. "Inside Pune's GHSL urban centre: 1,723 stations, 52 modelled EVs per charger, against 116 for the district."

Click "Print district brief" for Amravati. "One A4 page: numbers, drivers, 2030 range and type split, top sites with map links, every assumption we changed, and sources."

## 3:30 to 4:00, close

Screen: deck, "What we do not claim", then "From one state to a national planning platform".

"All seven data layers are in the app, and every Round 1 promise now has a screen: crosswalk check, spot-check, backtest, corridor sites, methodology and roadmap. Next we would replace the weakest input, district EVs, with real RTO data in the model, add a monthly refresh, and open a site-submission layer. The method stays the same; only the inputs get better."

## Do not say

- "There are no chargers in Amravati." We listed 52; the official list may hold more.
- "2025 guidelines." The norms are the 2022 guidelines, amended in 2023.
- Any EV, gap or forecast number without the word modelled.
- A 2030 base figure without its range.
- "Effective chargers" as a count of working chargers: it applies the oil-company share to all found stations.
- Mumbai per-capita figures as fact: WorldPop puts Mumbai near 40 lakh, far below Census 2011.
- "Confirmed by eye" for the station spot-check: that step is still pending.
