// Run: npx tsx client/src/lib/mapFocus.check.ts
import assert from 'node:assert/strict';
import { cameraPadding, chargerGroup, inPolygon, mapHeadline, outlineOf } from './mapFocus';
import { countAt } from './motion';

// Two unit squares sharing the edge x=1: the shared edge cancels, six outer edges remain.
const sq = (x: number) => ({ type: 'Polygon', coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] });
const out = outlineOf([sq(0), sq(1)]);
assert.equal(out.length, 6);
assert.ok(!out.some(([a, b]) => a[0] === 1 && b[0] === 1), 'shared border is not part of the outline');
// A seam where two neighbours were simplified differently (extra vertex on one side) is still dropped.
const left = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 0.5], [1, 1], [0, 1], [0, 0]]] };
const seamed = outlineOf([left, sq(1)]);
assert.equal(seamed.length, 6);
assert.ok(!seamed.some(([a, b]) => a[0] === 1 && b[0] === 1), 'mismatched shared border is not part of the outline');
// MultiPolygon parts count too; a lone square keeps all four edges.
assert.equal(outlineOf([{ type: 'MultiPolygon', coordinates: [sq(5).coordinates] }]).length, 4);

assert.ok(inPolygon(0.5, 0.5, sq(0).coordinates as number[][][]));
assert.ok(!inPolygon(1.5, 0.5, sq(0).coordinates as number[][][]));

// Headline: severe or critical (band 4-5) among scored districts, for India or one state.
const input = {
  districts: [
    { state: 'A', gapBand: 5, gapScore: 80, confidence: 'high' },
    { state: 'A', gapBand: 4, gapScore: 70, confidence: 'high' },
    { state: 'A', gapBand: 1, gapScore: 0, confidence: 'low' }, // unscored, never counted
    { state: 'B', gapBand: 2, gapScore: 30, confidence: 'high' },
  ],
  national: { coverageShare: 0.587 },
  states: [{ name: 'A', chargers: 10, coverageFactor: 0.36, coverageLow: true }, { name: 'B', chargers: 4, coverageFactor: 0.7 }],
};
assert.deepEqual(mapHeadline(input), { lead: '2 of 4 districts are severe or critical', coverage: '59% of official stations mapped', low: false });
assert.deepEqual(mapHeadline(input, 'A'), { lead: 'A: 2 of 3 districts are severe or critical', coverage: '36% of official stations mapped', low: true });

// Charger sources fold into three groups.
assert.equal(chargerGroup('Tata Power'), 0);
assert.equal(chargerGroup('Statiq'), 0);
assert.equal(chargerGroup('BEE'), 1);
assert.equal(chargerGroup('OSM'), 2);
assert.equal(chargerGroup('Something new'), 2);

// Camera padding clears the sheet on the right and the controls on the left.
const p = cameraPadding({ width: 1440, sheet: true, sheetW: 380, controls: true, controlsW: 280 });
assert.ok(p.right > 380 && p.left > 280);
assert.equal(cameraPadding({ width: 1440, sheet: false, sheetW: 380, controls: false, controlsW: 280 }).right, 64);

// Count-up: holds at 0 through the delay, eases out, lands exactly.
assert.equal(countAt(100, 50, 100, 600), 0);
assert.equal(countAt(100, 700, 100, 600), 100);
assert.ok(countAt(100, 400, 100, 600) > 50, 'ease-out passes halfway before half time');
console.log('mapFocus ok');
