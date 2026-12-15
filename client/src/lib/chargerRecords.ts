// Privacy-safe charger rows for the Data page download. The server builds the same rows for GET /api/chargers
// (server/src/store.ts, jsonStore and sqliteStore); keep the two in step. Station names are dropped: some carry phone numbers or
// a person's name, and the BEE snapshot behind many of them holds contact details.
import type { ChargerRecord, Chargers, District } from '../types';

/** Sources that are an operator's own map: the operator is known. BEE, OCM, EV Charge India and OSM list many operators. */
// Same set as the server's: keep in step with OPERATOR_SOURCES in server/src/store.ts (seed.ts imports it from there).
const OPERATOR_SOURCES = new Set(['Tata Power', 'Statiq']);

type DistrictRef = Pick<District, 'id' | 'name' | 'state'>;

export function chargerRecords(chargers: Chargers, districts: DistrictRef[]): ChargerRecord[] {
  return chargers.rows.map(([lat, lon, si, , di], i) => {
    const source = chargers.sources[si];
    const d = districts[di];
    return {
      id: `ch${String(i + 1).padStart(5, '0')}`, // row order = chargers_clean.csv order
      lat, lon, source,
      operator: OPERATOR_SOURCES.has(source) ? source : '',
      districtId: d.id, district: d.name, state: d.state,
    };
  });
}

const COLUMNS: [string, keyof ChargerRecord][] = [
  ['id', 'id'], ['lat', 'lat'], ['lon', 'lon'], ['source', 'source'], ['operator', 'operator'],
  ['district_id', 'districtId'], ['district', 'district'], ['state', 'state'],
];

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** RFC 4180 CSV with a header row and CRLF line ends. */
export function toCsv(records: ChargerRecord[]): string {
  const lines = [COLUMNS.map(([h]) => h).join(',')];
  for (const r of records) lines.push(COLUMNS.map(([, k]) => cell(r[k])).join(','));
  return lines.join('\r\n') + '\r\n';
}
