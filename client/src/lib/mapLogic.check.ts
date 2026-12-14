// Run: npx tsx client/src/lib/mapLogic.check.ts
import assert from 'node:assert/strict';
import { bivariateBreaks, bivariateCells, bivariateClass, bivariateMeaning, bivariateName, chargersPer1000, describeDistrict } from './bivariate';
import { googleMapsUrl, streetViewUrl } from './mapLinks';

// Thirds by rank; ties fall into the lower third.
assert.deepEqual(bivariateBreaks([9, 1, 5, 3, 7, 2, 8, 4, 6]), [3, 6]);
const br = { evs: [3, 6] as [number, number], chargers: [10, 30] as [number, number] };
assert.deepEqual(bivariateClass(3, 10, br), { ev: 0, ch: 0 });
assert.deepEqual(bivariateClass(4, 31, br), { ev: 1, ch: 2 });
assert.deepEqual(bivariateClass(7, 0, br), { ev: 2, ch: 0 });

// Every one of the nine cells has a plain name, and the names are distinct.
assert.equal(bivariateName({ ev: 2, ch: 0 }), 'Under-served');
assert.equal(bivariateName({ ev: 0, ch: 2 }), 'Ahead of demand');
assert.equal(bivariateName({ ev: 2, ch: 2 }), 'Busy');
assert.equal(bivariateName({ ev: 0, ch: 0 }), 'Early');
assert.equal(bivariateName({ ev: 1, ch: 1 }), 'Middle');
assert.equal(bivariateName({ ev: 2, ch: 1 }), 'Strained');
assert.equal(bivariateName({ ev: 1, ch: 0 }), 'Falling behind');
assert.equal(bivariateCells().length, 9);
assert.equal(new Set(bivariateCells().map(bivariateName)).size, 9);
assert.deepEqual(bivariateCells()[0], { ev: 2, ch: 0 }); // legend starts with the most urgent cell

assert.equal(bivariateMeaning({ ev: 2, ch: 1 }), 'Strained: many EVs, some chargers for them.');
assert.equal(bivariateMeaning({ ev: 2, ch: 2 }), 'Busy: many EVs, and chargers keeping up.');

// Charger axis is chargers per 1,000 EVs (supply against demand), 0 when there are no EVs.
assert.equal(chargersPer1000({ evs: 37744, chargers: 35 }), 35000 / 37744);
assert.equal(chargersPer1000({ evs: 0, chargers: 3 }), 0);

// Tooltip sentence: names the district, labels EVs as modelled, says what the class means.
assert.equal(
  describeDistrict({ name: 'Amravati', state: 'Maharashtra', evs: 37744, chargers: 35, evsPerCharger: 1078 }, { ev: 2, ch: 0 }),
  'Amravati, Maharashtra has about 37,744 EVs (modelled) and 35 chargers found, 1,078 EVs per charger. Under-served: many EVs, few chargers for them.',
);
assert.equal(
  describeDistrict({ name: 'Leh', state: 'Ladakh', evs: 120, chargers: 0, evsPerCharger: null }, { ev: 0, ch: 0 }),
  'Leh, Ladakh has about 120 EVs (modelled) and no chargers found. Early: few EVs, few chargers for them.',
);
assert.equal(
  describeDistrict({ name: 'X', state: 'Y', evs: 5000, chargers: 20, evsPerCharger: 250 }, { ev: 1, ch: 1 }),
  'X, Y has about 5,000 EVs (modelled) and 20 chargers found, 250 EVs per charger. Middle: some EVs, some chargers for them.',
);

// Google Maps URLs (documented Maps URLs API, no key).
assert.equal(googleMapsUrl(18.51567, 73.94607), 'https://www.google.com/maps/search/?api=1&query=18.51567%2C73.94607');
assert.equal(streetViewUrl(18.51567, 73.94607), 'https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=18.51567%2C73.94607');
console.log('mapLogic ok');
