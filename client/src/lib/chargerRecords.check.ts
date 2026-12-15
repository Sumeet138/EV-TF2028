import assert from 'node:assert/strict';
import { chargerRecords, toCsv } from './chargerRecords';

const chargers = {
  sources: ['Tata Power', 'Statiq', 'BEE', 'OCM', 'Operators', 'OSM'],
  rows: [
    [18.51567, 73.94607, 0, 'Amanora Mall, call 9876543210', 1],
    [20.93, 77.75, 2, 'Some Person Charging', 0],
  ] as [number, number, number, string, number][],
};
const districts = [
  { id: 'maharashtra-amravati', name: 'Amravati', state: 'Maharashtra' },
  { id: 'maharashtra-pune', name: 'Pune, "City"', state: 'Maharashtra' },
];

const recs = chargerRecords(chargers, districts);
assert.deepEqual(recs[0], {
  id: 'ch00001', lat: 18.51567, lon: 73.94607, source: 'Tata Power', operator: 'Tata Power',
  districtId: 'maharashtra-pune', district: 'Pune, "City"', state: 'Maharashtra',
});
assert.equal(recs[1].id, 'ch00002');
assert.equal(recs[1].source, 'BEE');
assert.equal(recs[1].operator, ''); // BEE is a registry, not an operator

// No name, phone or contact anywhere in a record
for (const r of recs) {
  assert.ok(!('name' in r));
  assert.doesNotMatch(JSON.stringify(r), /9876543210|Amanora|Person/);
}

assert.equal(
  toCsv(recs.slice(0, 1)),
  'id,lat,lon,source,operator,district_id,district,state\r\n' +
    'ch00001,18.51567,73.94607,Tata Power,Tata Power,maharashtra-pune,"Pune, ""City""",Maharashtra\r\n',
);
console.log('chargerRecords ok');
