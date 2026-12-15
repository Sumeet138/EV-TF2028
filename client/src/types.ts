// Shape of every file in client/public/data/. Python writes them, the client reads them.
// Change this file and docs/CONTRACT.md together.

/** Stable id: slug of "<state>-<district>", e.g. "maharashtra-pune". */
export type DistrictId = string;

export type GapBand = 1 | 2 | 3 | 4 | 5; // 1 well served, 5 critical
/** Share of EVs by class, 0-1, summing to 1. 4W includes goods vehicles; buses and other classes are left out. */
export type FleetMix = Record<'2W' | '3W' | '4W', number>;
/** Where a fleet mix comes from: the district's own placed RTOs, its state, or the national mix (state under 200 EVs). */
export type FleetMixSource = 'rto' | 'state' | 'national-fallback';
export type Confidence = 'high' | 'medium' | 'low';

export interface District {
  id: DistrictId;
  name: string;
  state: string; // Title Case, canonical (matches State.name)
  code: string; // Milestone cap, e.g. "MH 12"
  lat: number;
  lon: number;
  areaKm2: number;
  population: number; // Census 2011, split districts apportioned by area
  urbanShare: number; // 0-1
  nightlights: number; // VIIRS 2024 sum
  evs: number; // MODELLED: state VAHAN cumulative allocated to district
  evsSource: 'rto' | 'proxy'; // Allocation weight: matched RTO registrations, or the demographic proxy
  evsByYear: Record<string, number>; // MODELLED: year -> annual registrations
  chargers: number; // Deduplicated stations found in the district
  chargersAdjusted: number; // chargers / state coverage factor, see Meta
  connectors: number | null;
  evsPerCharger: number | null; // evs / chargersAdjusted, null when no chargers
  coverageKm: number; // Share-free metric: mean km from a populated grid cell to the nearest charger
  within3kmShare: number; // 0-1, area share within the MoP urban spacing norm
  substations: number;
  tollPlazas: number;
  gapScore: number; // 0-100, higher is worse
  gapBand: GapBand;
  gapDrivers: string[]; // Up to 3 plain-language reasons
  confidence: Confidence;
  forecast: Record<'2027' | '2030' | '2035', Forecast>; // uses fleetMix
  fleetMix: FleetMix; // MEASURED: Parivahan vehicle-category export, BOV + pure EV, 2014-2026
  fleetMixSource: FleetMixSource;
  fleetMixEvs: number; // 2W + 3W + 4W EVs the mix is measured on (the district's RTOs, its state, or India)
  // Context (step 05). Optional so older files still type-check.
  population2025?: number; // MODELLED: WorldPop 2025, 1 km, district zonal sum
  chargersPerLakh?: number; // chargers / population2025 x 100,000
  chargersPer1000Evs?: number | null; // chargers / evs x 1,000, null when no modelled EVs
  urbanExtentShare?: number; // 0-1, share of GHS-SMOD 2025 cells that are urban cluster or urban centre
  context?: DistrictContext;
}

/** Counts of context points inside the district. */
export interface DistrictContext {
  tourism: number; // OSM tourism sites
  industrial: number; // OSM industrial areas
  airports: number; // HOT OSM airports and airfields
  powerPlants: number; // CEA power plants
}

/** Oil-company stations, operational / installed, as of 1 Mar 2026 (PIB 2246042). */
export interface Uptime {
  share: number; // 0-1
  installed: number;
  operational: number;
  asOf: string;
}

export interface Forecast {
  evs: number;
  chargersRequired: number;
  chargersToAdd: number;
  byType: { ac: number; dc30: number; dc60: number; dc120: number };
  demandMWhPerDay: number;
}

export interface State {
  name: string;
  evs: number; // Measured, VAHAN cumulative
  evsByYear: Record<string, number>; // Measured
  evShare2025: number; // 0-1, EV share of 2025 registrations
  chargers: number;
  chargersAdjusted: number;
  evsPerCharger: number | null;
  coverageFactor: number; // 0-1, share of the state's likely chargers we can see
  gapScore: number;
  gapBand: GapBand;
  districts: number;
  chargersToAdd2030: number;
  fleetMix: FleetMix; // MEASURED: the state's own mix, or the national one under 200 EVs
  fleetMixSource: Exclude<FleetMixSource, 'rto'>;
  fleetMixLevel: 'rto' | 'state'; // Granularity of the export for this state: by RTO (UP, KA, DL, GJ, RJ, TN) or state total
  // Context (step 05)
  population2025?: number;
  chargersPerLakh?: number;
  chargersPer1000Evs?: number | null;
  uptime?: Uptime | null; // null when the state has no oil-company figure
  coverageLow?: boolean; // coverageFactor under 0.4: found stations are under 40% of the official count
}

/** Ticket 9: how much of India the checks cover. Definitions in Meta assumption "national-coverage". */
export interface NationalCoverage {
  statesWithRtoData: number; // States and UTs with RTO counts in the Parivahan export
  statesValidated: number; // Of those, states where the crosswalk places >= validatedMinEvShare of RTO EVs in districts
  validatedMinEvShare: number; // 0.5
  citiesCovered: number; // City clips in cities.json
  cityMinPopulation: number; // 1,000,000: GHSL urban centres at or above this get a clip
  spotCheckedDistricts: number; // Districts in validation.spotCheckStates
  spotCheckedStates: number;
  lowCoverageStates: number; // States with coverageLow
  lowCoverageStateNames: string[]; // Lowest coverage first
  lowCoverageThreshold: number; // 0.4
}

export interface National {
  evsCumulative: number;
  evs2025: number;
  vehicles2025: number;
  chargersFound: number;
  chargersOfficial: number; // Latest official public charging station total
  chargersOfficialAsOf: string;
  coverageShare: number; // chargersFound / chargersOfficial
  officialSeries: { date: string; stations: number }[];
  evSeries: { year: number; evs: number }[];
  chargersToAdd: Record<'2027' | '2030' | '2035', number>;
  chargersToAddRange?: Record<'low' | 'base' | 'high', Record<'2027' | '2030' | '2035', number>> | null;
  fleetMix: FleetMix; // MEASURED: all of India
  fleetMixEvs: number;
  fleetMixExcludedShare: number; // 0-1, buses and other classes left out of the mix
  /** PM E-DRIVE public chargers, national (Lok Sabha reply, 4 Aug 2026). */
  pmEdrive?: { sanctioned: number; installed: number; asOf: string; source: string; url: string };
  /** Oil-company stations nationally, the uptime proxy. */
  omcStations?: Uptime & { source: string; url: string };
  /** MHI count of installed chargers (charge points, not stations). Footnote only. */
  chargersMhi?: { chargers: number; swapping: number; asOf: string; source: string; url: string };
  /** Counts for the Data page: states and cities covered by the checks. */
  nationalCoverage?: NationalCoverage;
}

/**
 * Compact: [lat, lon, sourceIndex, name, districtIndex]. districtIndex is into districts.json.
 * name is null unless the source is a company map (Tata Power, Statiq, Operators); phone numbers and 7+ digit runs are removed.
 */
export type ChargerRow = [number, number, number, string | null, number];
export interface Chargers {
  sources: string[];
  rows: ChargerRow[];
}

/** [lat, lon, voltageKv | null]. */
export type SubstationRow = [number, number, number | null];

export interface Corridor {
  id: string; // e.g. "nh-48"
  name: string; // e.g. "NH 48"
  path: [number, number][]; // [lon, lat], ordered
  lengthKm: number;
  states: string[];
  chargersNear: number; // Stations within the corridor buffer
  maxGapKm: number; // Longest stretch with no charger in the buffer
  meanSpacingKm: number;
  stationsRequired: number; // To meet the highway spacing norm
  stationsToAdd: number;
  gapSegments: { from: [number, number]; to: [number, number]; km: number }[];
}

export interface Site {
  id: string;
  districtId: DistrictId;
  lat: number;
  lon: number;
  rank: number; // Within district
  chargerType: 'ac' | 'dc30' | 'dc60' | 'dc120';
  connectors: number;
  evsCovered: number;
  nearestSubstationKm: number;
  corridor: string | null;
  reason: string; // Context words (places within 5 km) are appended by step 05
  gridReadiness?: GridReadiness;
}

/** From nearestSubstationKm: near <= 2 km, medium <= 10 km, far beyond. See Meta assumption "grid-readiness". */
export type GridReadiness = 'near' | 'medium' | 'far';

/** Compact: [lat, lon, kindIndex, name, districtIndex]. kindIndex is into ContextPoints.kinds. */
export type ContextRow = [number, number, number, string, number];
export interface ContextPoints {
  kinds: ('tourism' | 'industrial' | 'airport')[];
  rows: ContextRow[];
}

/** Compact: [lat, lon, typeIndex, name, capacityMW | null, districtIndex]. */
export type PowerPlantRow = [number, number, number, string, number | null, number];
export interface PowerPlants {
  types: string[]; // e.g. "coal", "hydro"
  rows: PowerPlantRow[];
}

/**
 * City clip: GHSL urban centre cut to the city's districts. One per Indian urban centre of 10 lakh or more
 * (77), sorted by ucdbPopulation2025, largest first. Some are dense rural belts (see Meta assumption "city-clip").
 */
export interface City {
  id: string; // slug of the UCDB name: "pune", "mumbai", "new-delhi"
  name: string;
  districtIds: DistrictId[];
  outline: { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown }; // GeoJSON geometry, [lon, lat]
  areaKm2: number;
  population2025: number; // MODELLED: WorldPop inside the clip
  chargers: number; // Stations found inside the clip
  evsModelled: number; // MODELLED: district EVs x clip share of district population
  chargersPerLakh: number;
  evsPerCharger: number | null;
  ucdbName: string;
  ucdbPopulation2025?: number; // GHSL's own 2025 population for the whole urban centre (before the district cut)
}

/** RTO counts for every state (Parivahan analytics export) against modelled district EVs. */
export interface VahanNational {
  rtos: number;
  rtosMatched: number; // RTOs the crosswalk places in a district
  evShareMatched: number; // 0-1, share of RTO EVs placed in a district
  actual: number; // All RTO EVs, 2014-2026
  modelled: number; // Sum of modelled district EVs
  errorPct: number | null; // (modelled - actual) / actual
  districtsCompared: number;
  wapePct: number | null; // Over matched districts
  medianAbsErrorPct: number | null;
  byState: { state: string; actual: number; modelled: number; errorPct: number | null; evShareMatched: number }[];
}

export interface Assumption {
  id: string;
  label: string;
  value: string;
  source: string;
  kind: 'measured' | 'norm' | 'modelled' | 'assumed';
}

export interface Meta {
  generatedAt: string;
  sources: { name: string; layer: string; rows: number; licence: string; url: string }[];
  assumptions: Assumption[];
  norms: { urbanSpacingKm: number; highwaySpacingKm: number; source: string };
  validation: { check: string; result: string; pass: boolean }[];
  /** Policy moments marked on the time charts: an ISO date, a short label and a long one. */
  events?: { date: string; short: string; long: string }[];
  /** How raw charger listings became the published stations. Shown on the Data page. */
  integration?: Integration;
}

export interface Integration {
  listingsRaw: number; // Point listings across all charger sources
  listingsInIndia: number; // After dropping points outside India
  stations: number; // After dedupe; equals chargers.json rows
  rule: string;
  sources: {
    name: string; // Label used in chargers.json sources
    listings: number; // Raw listings from this source
    stations: number; // Merged stations this source appears in
    primary: number; // Stations whose name and position come from this source
    snapshot: string; // YYYY-MM or YYYY-MM-DD
    url: string;
  }[];
  pending: { name: string; rows: number; snapshot: string; reason: string }[];
}

/** validation.json, written by scripts/pipeline/06_validation.py. Lazy-loaded on the Method page. */
export interface BacktestRow {
  year: number;
  measure: 'flow' | 'stock' | 'share'; // flow = annual registrations, stock = cumulative EVs, share = state share of national stock
  predicted: number;
  actual: number; // VAHAN
  errorPct: number | null; // (predicted - actual) / actual * 100
}

export interface VahanDistrictRow {
  id: DistrictId;
  name: string;
  modelled: number; // Modelled district EVs (districts.json evs)
  actual: number; // Sum of the RTOs mapped to the district
  errorPct: number | null;
}

export interface Validation {
  generatedAt: string;
  backtest: {
    fitYears: [number, number];
    testYears: number[];
    scenario: 'base';
    K: number;
    params: Record<'low' | 'base' | 'high', { r: number; t0: number }>;
    national: BacktestRow[];
    maharashtra: BacktestRow[];
    byScenario: Record<'low' | 'base' | 'high', BacktestRow[]>;
    method: string;
  };
  vahan:
    | { status: 'pending'; file: null; expected: string; note: string }
    | {
        status: 'ok'; file: string; expected: string; note: string;
        rtos: number; rtosMatched: number; evShareMatched: number;
        stateActual: number; stateModelled: number; stateErrorPct: number | null;
        wapePct: number | null; medianAbsErrorPct: number | null;
        districts: VahanDistrictRow[];
        unmatched: { rto: string; evs: number }[];
        /** All-India comparison, present when the national RTO export is used. */
        national?: VahanNational;
      };
  spotCheck: {
    state: string;
    official: number; // Official state station count
    officialAsOf: string;
    officialSource: string;
    stateStations: number; // Our merged stations in the state
    stateCoverage: number; // 0-1
    districts: {
      id: DistrictId;
      name: string;
      stations: number;
      listings: number;
      bySource: Record<string, number>; // Merged stations each source appears in
      multiSource: number;
      shareOfState: number;
      adjusted: number; // Modelled: stations / state coverage factor
      confirmedByEye: string; // 'pending' until a team member checks it against the operator maps
    }[];
    note: string;
  };
  crosswalk: {
    rtos: number;
    matched: number;
    rtoShareMatched: number;
    evShareMatched: number;
    byMethod: { method: 'exact' | 'alias' | 'manual' | 'office-full' | 'office-spelling' | 'contains' | 'office-part' | 'office-small' | 'fuzzy' | 'none'; rtos: number; evShare: number }[];
    maharashtra: { rtos: number; matched: number; evShareMatched: number };
    review: { rto: string; name: string; districtId: DistrictId; method: string; score: number; evs: number }[];
    unmatchedTop: { rto: string; name: string; evs: number }[];
    failureModes: string[];
    source: string;
  };
  /** Ticket 9: the highest- and lowest-gap district of every state with stations. */
  spotCheckStates?: {
    states: {
      state: string;
      official: number; // Official state station count
      officialMetric: 'bhel_2026_07_29' | 'total_2025_12_16';
      officialAsOf: string;
      stateStations: number;
      stateCoverage: number; // stateStations / official (unscaled)
      coverageFactor: number; // The model's scaled factor (states.json)
      districts: SpotCheckStateDistrict[]; // [high-gap, low-gap]; one row when the state has one scored district
    }[];
    operatorRowsTotal: { tataPower: number; statiq: number }; // Raw rows in the scraped files
    note: string;
  };
}

export interface SpotCheckStateDistrict {
  id: DistrictId;
  name: string;
  role: 'high-gap' | 'low-gap';
  gapScore: number;
  gapBand: GapBand;
  stations: number;
  listings: number;
  bySource: Record<string, number>;
  multiSource: number;
  shareOfState: number; // District stations / state stations found
  shareOfOfficial: number; // District stations / official state count
  adjusted: number; // Modelled: stations / state coverage factor
  operatorMap: { tataPower: number; statiq: number }; // Raw operator-map rows inside the district polygon
  confirmedByEye: string; // 'pending'
}

/** One charger as served by GET /api/chargers and the Data page download. No names or contacts. */
export interface ChargerRecord {
  id: string; // "ch00001", matches data/processed/chargers_clean.csv
  lat: number;
  lon: number;
  source: string; // Source that supplied the position
  operator: string; // Network operator when the source is the operator's own map, else ""
  districtId: DistrictId;
  district: string;
  state: string;
}

export type ScenarioKey = 'low' | 'base' | 'high';
export interface Scenarios {
  /** National EV stock by year per scenario. The Planner scales district forecasts with this. */
  series: Record<ScenarioKey, { year: number; evs: number }[]>;
  defaults: {
    kwhPer100km: Record<'2W' | '3W' | '4W', number>;
    fleetMix: FleetMix; // The national measured mix; a fallback only, each district carries its own
    kmPerDay: Record<'2W' | '3W' | '4W', number>;
    publicShare: number;
    utilisation: number;
    typeMix: Forecast['byType'];
  };
  /** National chargers to add, base EVs, by demand-input sensitivity. */
  sensitivity?: Record<ScenarioKey, Record<'2027' | '2030' | '2035', number>>;
}
