import assert from 'node:assert/strict';
import { bandCounts, decimalYear, districtSpot, dotDomain, niceTicks, evsPerStation, median, ordinal, rankByGap, stateSpot, tallyByState } from './spotlight';

assert.equal(median([3, 1, 2]), 2);
assert.equal(median([4, 1, 3, 2]), 2.5);
assert.equal(median([]), null);
assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 103, 111].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '103rd', '111th']);

const d = (id: string, state: string, gapScore: number, evsPerCharger: number | null, confidence = 'high') =>
  ({ id, name: id, state, gapScore, gapBand: 3, confidence, evsPerCharger });
const districts = [
  d('a', 'X', 90, 800), d('b', 'X', 70, 200), d('c', 'Y', 80, 400), d('d', 'Y', 60, null),
  d('e', 'X', 0, null, 'low'), // unscored: never ranked
];
assert.deepEqual(rankByGap(districts).map((r) => r.id), ['a', 'c', 'b', 'd']);

const spot = districtSpot(districts, 'b')!;
assert.equal(spot.rankIndia, 3);
assert.equal(spot.scoredIndia, 4);
assert.equal(spot.rankState, 2);
assert.equal(spot.scoredState, 2);
assert.equal(spot.medianState, 500); // X: 800, 200
assert.equal(spot.medianIndia, 400); // 800, 400, 200; null skipped
assert.equal(districtSpot(districts, 'e')!.rankIndia, null);
assert.equal(districtSpot(districts, 'nope'), null);

const states = [{ name: 'X', evsPerCharger: 100 }, { name: 'Y', evsPerCharger: 300 }, { name: 'Z', evsPerCharger: null }];
const ss = stateSpot(states, 'X')!;
assert.equal(ss.rank, 2);
assert.equal(ss.ranked, 2);
assert.equal(ss.medianStates, 200);
assert.equal(stateSpot(states, 'Z')!.rank, null);

assert.deepEqual(dotDomain([81.2, 89.4]), [75, 90]);
assert.deepEqual(dotDomain([2, 99]), [0, 100]);
assert.deepEqual(dotDomain([]), [0, 100]);

assert.deepEqual(tallyByState([{ state: 'B' }, { state: 'A' }, { state: 'B' }]), [{ state: 'B', n: 2 }, { state: 'A', n: 1 }]);

const ratio = evsPerStation(
  [{ year: 2022, evs: 100 }, { year: 2023, evs: 100 }, { year: 2024, evs: 200 }],
  [{ date: '2022-12-31', stations: 10 }, { date: '2023-06-30', stations: 15 }, { date: '2023-12-31', stations: 20 }, { date: '2024-07-21', stations: 40 }],
);
// mid-2023 is skipped (no cumulative count on that date); mid-2024 pairs with the partial last year.
assert.deepEqual(ratio.map((p) => [p.date, p.ratio, p.partial]), [['2022-12-31', 10, false], ['2023-12-31', 10, false], ['2024-07-21', 10, true]]);

const bands = bandCounts([{ gapScore: 50, gapBand: 4, confidence: 'high' }, { gapScore: 0, gapBand: 1, confidence: 'low' }]);
assert.deepEqual(bands.map((b) => b.n), [0, 0, 0, 1, 0, 1]);
assert.deepEqual(niceTicks(2842004), [0, 1000000, 2000000, 3000000]);
assert.deepEqual(niceTicks(52718), [0, 20000, 40000, 60000]);
assert.deepEqual(niceTicks(383), [0, 100, 200, 300, 400]);
assert.equal(decimalYear('2024-01-01'), 2024);
assert.ok(Math.abs(decimalYear('2024-10-01') - 2024.749) < 0.002);
console.log('spotlight ok');
