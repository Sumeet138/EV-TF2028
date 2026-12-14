# Scalability roadmap

How EV Infra Map India grows from a prototype into a nationwide planning platform. Each step says what it is, why it matters, the data it needs, and a foreign tool that already does something similar.

Figures are from `client/public/data/meta.json` and `validation.json`. The method behind today's build is in [methodology.md](methodology.md).

## Where we start

- All 735 districts and 36 states and union territories are on the map.
- 31,259 charging stations found, 59.3% of the official 52,718.
- District EVs are modelled from state VAHAN totals, RTO shares and proxies.
- All-India RTO-level VAHAN (1,412 RTOs) is already used, but **for validation only**: modelled district EVs are within -4.3% of the RTO total, WAPE 20.0% over 585 districts. It does not feed the model yet.
- Deep dives (city scope, spot-check) cover Maharashtra: Pune, Mumbai, Nagpur, Amravati.

## Summary

| # | Step | Main gain | Precedent |
|---|---|---|---|
| 1 | RTO-level VAHAN in the allocation | District EVs counted, not modelled | — |
| 2 | Monthly refresh from Parivahan analytics | Figures stay current | — |
| 3 | Site-submission layer | Land offers from owners and states | Germany, FlächenTOOL |
| 4 | DISCOM substation-load view | Sites checked against real grid headroom | US, EVGrid Assist |
| 5 | Bhuvan or Google Maps Platform | Official basemap, better place data | — |
| 6 | Monthly public district charger statistic | One trusted number per district | UK, Zapmap and DfT release |
| 7 | Corridor compliance screening | Highways checked against the 25 km norm | EU AFIR gap tool |
| 8 | Overture places as candidate sites | More and better candidate locations | — |
| 9 | BHEL portal district export | Ground truth for charger counts | — |

## 1. Real RTO-level VAHAN for all states, in the model

**What.** Replace the modelled district EVs with real RTO counts mapped to districts. Today the RTO export is used only to check the model.

**Why.** District EVs are the largest input to the gap score. The check shows a WAPE of 20.0% all India and 15.5% in Maharashtra, with single districts off by up to +103.8% (Gadchiroli). Real counts remove that error where RTOs match.

**Data needed.**
- The Parivahan analytics "RTO Wise and Fuel" report, all states (we already hold an export, 1,412 RTOs, 2014-2026).
- A better RTO-to-district crosswalk. Today only 51% of RTOs and 78.7% of RTO EVs match by name. Odisha matches 0%. An official list of RTO jurisdictions from MoRTH or state transport departments would fix this.

**Note.** Gap scores and forecasts would change, so this needs a decision to re-run steps 02 and 03.

## 2. Monthly refresh from the Parivahan analytics dashboard

**What.** Pull state and RTO EV registrations each month and re-run the pipeline.

**Why.** EV sales move fast: registrations were 23,56,971 in 2025 (`national.json`). A yearly snapshot is out of date within months.

**Data needed.** Parivahan analytics exports by month. Today they sit behind a CAPTCHA and the all-India query times out, so the export is manual, in six state groups. A data-sharing route (API or bulk file) from MoRTH would make this automatic.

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

**Why.** Today 18 corridors (28,205 km) are screened and need 219 stations to meet the norm. Extending this to all national highways gives a national compliance list for MoRTH and NHAI.

**Data needed.** The full national highway network (newer than the June 2022 layer we use), charger locations on both carriageways, and charger power, so a check can also cover fast chargers.

**Precedent.** The EU's **AFIR** regulation sets charging every 60 km on the TEN-T network, and the EU monitors gaps against it with a corridor gap tool.

## 8. Overture places as candidate sites

**What.** Add Overture Maps places (malls, fuel stations, hotels, parking, offices) as site candidates.

**Why.** Urban site candidates today are substations and toll plazas only. Places where people already stop make better charging sites and add context.

**Data needed.** Overture Maps Foundation places theme for India (CDLA-Permissive-2.0), filtered by category.

## 9. BHEL portal district export as ground truth

**What.** Use a district-level export of the BHEL national charger portal as the reference count.

**Why.** The official 52,718 (Lok Sabha, 21 Jul 2026) comes from the BHEL portal but is published only nationally and by state. Our found stations are 59.3% of it. A district export would replace the state coverage factor with a direct check, and close the spot-check (Maharashtra: 4,887 found of 6,985, 70.0%).

**Data needed.** A district export of the BHEL portal with location and status, shared by MHI or BHEL.

## Order

1. Steps 1, 2 and 9 first: they fix the two inputs (EVs and chargers) and need only data-sharing agreements.
2. Steps 6 and 7 next: they turn the platform into regular public outputs.
3. Steps 3, 4, 5 and 8 last: they need partners (landowners, DISCOMs, map providers) or budget.
