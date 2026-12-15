# Scalability roadmap

How EV Infra Map India grows from a prototype into a nationwide planning platform. Each step says what it is, why it matters, the data it needs, and a foreign tool that already does something similar.

Figures are from `client/public/data/meta.json` and `validation.json`. The method behind today's build is in [methodology.md](methodology.md).

## Where we start

- All 735 districts and 36 states and union territories are on the map.
- 45,361 charging stations found, 86.0% of the official 52,718 (seven sources, including the EV Charge India open dataset).
- District EVs are modelled: state VAHAN totals split by registrations at each district's RTOs. 99.8% of RTO EVs are placed in a district, by district name or by the RTO's office town (GeoNames).
- The all-India Parivahan RTO export (1,412 RTOs, 2014-2026) checks the result: modelled district EVs are within -4.3% of the RTO total, WAPE 5.6% over 712 districts. The check shares the RTO placement with the model, so it tests the split, not the placement.
- Deep dives started in Maharashtra (Pune, Mumbai, Nagpur, Amravati) and are now national (below).

## Now national

Ticket 9 of the finale build lifted the Maharashtra checks to all of India. Counts are in `national.json` `nationalCoverage`.

| Now national | Still roadmap |
|---|---|
| RTO check for every state: 36 states and UTs with RTO data, all 36 validated (at least 50% of RTO EVs placed in districts; the lowest is Lakshadweep at 85%) | Official RTO jurisdictions in place of office towns; EV counts by the owner's PIN code (step 1 below) |
| Station spot-checks in every state: highest- and lowest-gap district, 70 districts in 36 states, against the official state count and the Tata Power and Statiq maps | Confirmation by eye for each spot-checked district (pending); district-level official counts (step 9) |
| City clips and city scope for all 77 GHSL urban centres of 10 lakh or more | City boundaries from municipal data instead of GHSL; Thane and Navi Mumbai as their own cities |
| Low-coverage flag: no state under 40% since the EV Charge India merge (lowest: Ladakh 48%, Lakshadweep 52%) | Better source coverage in the lowest states |
| Measured EV fleet mix (2W / 3W / 4W) from the Parivahan vehicle-category export: by RTO in 6 states (218 districts use their own RTOs), by state in the other 30 | RTO-level mix for the remaining 30 states (their RTO queries timed out; next step, in smaller state groups); the mix of new sales by year instead of the stock since 2014 |
| A check for newer official totals (`scripts/check_official_updates.py`, PIB feed) | Automatic monthly refresh (step 2); Parliament replies are still read by hand |

## Summary

| # | Step | Main gain | Precedent |
|---|---|---|---|
| 1 | VAHAN by owner PIN code, and official RTO jurisdictions | District EVs counted where owners live, not where they register | — |
| 2 | Monthly refresh from Parivahan analytics | Figures stay current | — |
| 3 | Site-submission layer | Land offers from owners and states | Germany, FlächenTOOL |
| 4 | DISCOM substation-load view | Sites checked against real grid headroom | US, EVGrid Assist |
| 5 | Bhuvan or Google Maps Platform | Official basemap, better place data | — |
| 6 | Monthly public district charger statistic | One trusted number per district | UK, Zapmap and DfT release |
| 7 | Corridor compliance screening | Highways checked against the 25 km norm | EU AFIR gap tool |
| 8 | Overture places as candidate sites | More and better candidate locations | — |
| 9 | BHEL portal district export | Ground truth for charger counts | — |
| 10 | Planner at national scale: road distances, grid limits, traffic flows | Sites that hold up on the ground, for every district and highway | US, EVI-X toolbox; flow-refuelling model |

## 1. VAHAN by owner PIN code, and official RTO jurisdictions

**What.** Count district EVs from VAHAN by the owner's address PIN code, and until then replace office-town placement with official RTO jurisdictions. Today RTO registrations already drive the district split (99.8% of RTO EVs placed), but an RTO is placed by its office town.

**Why.** District EVs are the largest input to the gap score. A vehicle counts at its RTO, often a dealer or fleet city, not where its owner lives or charges. One RTO can serve parts of two districts (Vashi is placed in Mumbai Suburban but serves Navi Mumbai), and 30 districts have no RTO office and take a proxy share. Whole-name office matches agree with known districts 98.9% of the time, part-name matches 85%.

**Data needed.**
- The Parivahan analytics "RTO Wise and Fuel" report, all states (we already hold an export, 1,412 RTOs, 2014-2026).
- An official list of RTO jurisdictions from MoRTH or state transport departments, to replace office towns, and a VAHAN export by owner PIN code from MoRTH or NIC (the field exists in VAHAN but is on no public dashboard), requested through MHI or ICAT.

**Note.** Gap scores and forecasts would change, so this needs a decision to re-run steps 02 and 03.

## 2. Monthly refresh from the Parivahan analytics dashboard

**What.** Pull state and RTO EV registrations each month and re-run the pipeline.

**Why.** EV sales move fast: registrations were 23,56,971 in 2025 (`national.json`). A yearly snapshot is out of date within months.

**Data needed.** Parivahan analytics exports by month. Today they sit behind a CAPTCHA and the all-India query times out, so the export is manual, in six state groups. The vehicle-category export behind the fleet mix is RTO level for only six states (UP, KA, DL, GJ, RJ, TN); the next export is the same report by RTO for the other 30, a few states per query, which gives 499 more districts their own mix. A data-sharing route (API or bulk file) from MoRTH would make this automatic.

## 3. Site-submission layer

**What.** A form and map layer where landowners, municipalities, oil companies and states offer land for chargers. Offers show next to recommended sites and gaps.

**Why.** Our sites come from substations, toll plazas and fuel stations. Real projects stall on land. Matching gaps with offered land shortens the path to a build.

**Data needed.** Submitted parcels with location, size, owner type, grid connection and access hours. Moderation and a privacy policy for owner details.

**Precedent.** Germany's **FlächenTOOL** (Nationale Leitstelle Ladeinfrastruktur) lets owners offer sites, and planners match them with the gaps shown in **StandortTOOL**.

## 4. DISCOM substation-load view

**What.** Show spare capacity at each substation, so a site is tagged by real headroom, not only distance.

**Why.** Today grid readiness is the distance to the nearest OpenStreetMap substation (near within 2 km, medium within 10 km, far beyond). It says nothing about load. A DC120 site near a full substation is not ready.

**Data needed.** Substation location, voltage, rated capacity and peak load from DISCOMs or state transmission utilities. No such public dataset exists today.

**Precedent.** The US **EVGrid Assist** programme (Department of Energy, with utilities) helps utilities plan grid capacity for EV charging and publish hosting-capacity data.

## 5. Bhuvan or Google Maps Platform integration

**What.** Offer ISRO's Bhuvan as an official basemap and use Google Maps Platform for places and Street View inside the app.

**Why.** Today the app uses CARTO and Esri basemaps and links out to Google Maps and Street View. An official Indian basemap suits government use. In-app place search and imagery speed up site checks.

**Data needed.** Bhuvan WMS access; a Google Maps Platform key and budget.

## 6. Monthly public district charger statistic

**What.** Publish a monthly table of public chargers per district, by speed, per lakh people and per 1,000 EVs.

**Why.** There is no official district-level count today. The official figure exists only by state. A regular release becomes the number every planner quotes and lets progress be tracked.

**Data needed.** Operator feeds or the BHEL portal (step 9), our dedupe rule (30 m, or 100 m with matching names), WorldPop population and RTO EVs.

**Precedent.** The UK Department for Transport publishes quarterly **electric vehicle public charging infrastructure statistics** by local authority, built from **Zapmap** data.

## 7. Corridor compliance screening

**What.** Check every national highway against the 25 km norm and list the non-compliant stretches, with the stations needed.

**Why.** Today 18 corridors (28,346 km) are screened and need 166 stations to meet the norm. Extending this to all national highways gives a national compliance list for MoRTH and NHAI.

**Data needed.** The full national highway network (newer than the June 2022 layer we use), charger locations on both carriageways, and charger power, so a check can also cover fast chargers.

**Precedent.** The EU's **AFIR** regulation sets charging every 60 km on the TEN-T network, and the EU monitors gaps against it with a corridor gap tool.

## 8. Overture places as candidate sites

**What.** Add Overture Maps places (malls, fuel stations, hotels, parking, offices) as site candidates.

**Why.** Urban site candidates today are substations, toll plazas, fuel stations and industrial areas from OpenStreetMap. Places where people already stop (malls, hotels, parking, offices) make better charging sites, and Overture lists far more of them.

**Data needed.** Overture Maps Foundation places theme for India (CDLA-Permissive-2.0), filtered by category.

## 9. BHEL portal district export as ground truth

**What.** Use a district-level export of the BHEL national charger portal as the reference count.

**Why.** The official 52,718 (Lok Sabha, 21 Jul 2026) comes from the BHEL portal but is published only nationally and by state. Our found stations are 86.0% of it. A district export would replace the state coverage factor with a direct check, and close the spot-check (Maharashtra: 6,505 found of 6,985, 93.1%).

**Data needed.** A district export of the BHEL portal with location and status, shared by MHI or BHEL.

## 10. Planner at national scale

**What.** Grow the site optimiser from a first-sites tool into the national siting engine, in four moves:

1. **Every district, full need.** Today the covering model (MCLP, solved exactly) picks 4 to 12 first sites in each of 439 districts with the worst gaps. Next: all 735 districts, and enough sites to meet a coverage target instead of a fixed cap.
2. **Road distance.** Replace the 1.5 km straight line with drive distance or time on the road network (OpenStreetMap roads with an open routing engine such as OSRM).
3. **Grid limits.** Add a capacity limit per site from DISCOM substation headroom (step 4), so the model cannot place more chargers than the grid can feed.
4. **Traffic flows on highways.** Site corridor chargers by the traffic they serve, not only by spacing, with the flow-refuelling location model (Kuby and Lim, 2005), which places stations to serve the most origin-to-destination trips within vehicle range.

**Why.** The method already scales: each district is its own small problem, so 439 problems solve in 6 seconds on one laptop core (largest: 2,159 variables) and the work splits cleanly across machines. A finer grid, all districts and ten times the candidates stay within minutes. What limits the answer today is the inputs, not the solver: straight-line distance, no grid limit, and demand placed where people live. The first sites reach about 7% of unserved EVs, which shows how much of the need lies beyond a first phase.

**Data needed.** OpenStreetMap road network (open), DISCOM substation load (step 4), origin-destination traffic or toll-plaza counts from NHAI, and Overture places as candidates (step 8).

**Precedent.** The US national laboratory's **EVI-X** toolbox pairs a daily-charging-need model (EVI-Pro) with a long-distance travel model (EVI-RoadTrip) for state and national planning. The flow-refuelling location model is the standard research method for corridor siting.

## Order

1. Steps 1, 2 and 9 first: they fix the two inputs (EVs and chargers) and need only data-sharing agreements.
2. Steps 6 and 7 next: they turn the platform into regular public outputs.
3. Steps 3, 4, 5 and 8 last: they need partners (landowners, DISCOMs, map providers) or budget.
4. Step 10 runs alongside: road distance needs no partner and can start now; grid limits follow step 4, traffic flows need NHAI data.
