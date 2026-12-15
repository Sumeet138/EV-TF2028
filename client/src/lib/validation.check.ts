import assert from 'node:assert/strict';
import { formatErrorPct } from './format';
import { backtestReading, backtestRows, sourceCells, vahanHeadline, vahanNationalHeadline } from './validation';

assert.equal(formatErrorPct(16.7), '+16.7%');
assert.equal(formatErrorPct(-1), '−1.0%');
assert.equal(formatErrorPct(0), '0.0%');
assert.equal(formatErrorPct(null), '–');

const rows = backtestRows([
  { year: 2024, measure: 'flow', predicted: 2957994, actual: 2026411, errorPct: 46 },
  { year: 2024, measure: 'stock', predicted: 6514429, actual: 5582846, errorPct: 16.7 },
  { year: 2024, measure: 'share', predicted: 0.1108, actual: 0.1119, errorPct: -1 },
]);
assert.deepEqual(rows[0], { key: 'flow-2024', label: 'EVs registered in 2024', predicted: '29.6 lakh', actual: '20.3 lakh', error: '+46.0%', over: true });
assert.deepEqual(rows[1], { key: 'stock-2024', label: 'EV stock, end of 2024', predicted: '65.1 lakh', actual: '55.8 lakh', error: '+16.7%', over: true });
assert.deepEqual(rows[2], { key: 'share-2024', label: 'Share of national EV stock, 2024', predicted: '11.1%', actual: '11.2%', error: '−1.0%', over: false });

// sources in the integration order, zeros shown as a dash, unknown sources ignored
assert.deepEqual(sourceCells({ BEE: 27, Statiq: 7, 'Tata Power': 2, Operators: 1 }, ['Tata Power', 'Statiq', 'BEE', 'OCM', 'Operators', 'OSM']),
  ['2', '7', '27', '–', '1', '–']);

const pending = { status: 'pending', file: null, expected: 'x', note: 'y' } as const;
assert.equal(vahanHeadline(pending), 'Pending: the RTO export from the Parivahan dashboard is not in yet.');

// National check: RTO counts for every state, compared with modelled EVs
assert.equal(vahanNationalHeadline({
  rtos: 1412, rtosMatched: 668, evShareMatched: 0.761, actual: 11322158, modelled: 10835574, errorPct: -4.3,
  districtsCompared: 410, wapePct: 31.2, medianAbsErrorPct: 24.5, byState: [],
}, '2014-2026'), 'All India: 1,412 RTOs, 1.13 crore EVs registered 2014-2026 against 1.08 crore modelled (−4.3%). '
  + '76% of RTO EVs could be placed in a district; across those 410 districts the modelled count is off by 31.2% (weighted).');
assert.equal(vahanHeadline({
  ...pending, status: 'ok', file: 'maharashtra_rto.csv', rtos: 58, rtosMatched: 36, evShareMatched: 0.8,
  stateActual: 800000, stateModelled: 720000, stateErrorPct: -10, wapePct: 23.4, medianAbsErrorPct: 18,
  districts: [{ id: 'maharashtra-pune', name: 'Pune', modelled: 1, actual: 1, errorPct: 0 }], unmatched: [],
}), 'Maharashtra, across 1 district: modelled district EVs are off by 23.4% of the RTO count (weighted). The districts add up to the measured VAHAN state total of 7.2 lakh; the RTO export counts 8 lakh, so the two measured totals differ by −10.0%.');
const nat = [{ year: 2025, measure: 'stock', predicted: 1, actual: 1, errorPct: 47 }] as const;
const mh = [{ year: 2024, measure: 'share', predicted: 1, actual: 1, errorPct: -1 }, { year: 2025, measure: 'share', predicted: 1, actual: 1, errorPct: 1.5 }] as const;
assert.equal(backtestReading([...nat], [...mh]),
  'By 2025 the national curve is 47.0% above VAHAN, so read the forecast as an upper-leaning path; Maharashtra\'s share is within 1.5%, so the state split holds and the error comes from the national curve.');
assert.equal(backtestReading([{ ...nat[0], errorPct: -4 }], [{ ...mh[1], errorPct: 9 }]),
  'By 2025 the national curve is 4.0% below VAHAN; Maharashtra\'s share is off by up to 9.0%.');
console.log('validation ok');
