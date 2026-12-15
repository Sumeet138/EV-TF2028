import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { City, District } from '../types';
import { apportion, cityScope, effectiveChargers, fundFirst } from './planning';

// Effective chargers: found x state oil-company operational share, rounded.
const up = { share: 0.8203, installed: 27737, operational: 22753, asOf: '2026-03-01' };
assert.equal(effectiveChargers(1802, up), 1478);
assert.equal(effectiveChargers(0, up), 0);
assert.equal(effectiveChargers(1802, null), null);
assert.equal(effectiveChargers(1802, undefined), null);

// Fund-first: rank by 2030 chargers to add x gap band; cumulative share of the national 2030 shortfall.
type F = Parameters<typeof fundFirst>[0][number];
const mk = (id: string, toAdd: number, gapBand: 1 | 2 | 3 | 4 | 5, gapScore = 50, confidence = 'medium'): F =>
  ({ id, gapBand, gapScore, confidence, forecast: { '2030': { chargersToAdd: toAdd } } }) as F;
const ff = fundFirst([
  mk('a', 100, 5), mk('b', 300, 1), mk('c', 200, 3), mk('d', 0, 5),
  mk('e', 400, 1, 0, 'low'), // unscored: counts in the national total, never ranked
], 3);
assert.equal(ff.total, 1000);
assert.deepEqual(ff.rows.map((r) => r.id), ['c', 'a', 'b']);
assert.deepEqual(ff.rows.map((r) => r.score), [600, 500, 300]);
assert.deepEqual(ff.rows.map((r) => r.toAdd), [200, 100, 300]);
assert.deepEqual(ff.rows.map((r) => Number(r.cumShare.toFixed(4))), [0.2, 0.3, 0.6]);
// Default length is 15, and districts with nothing to add are not listed.
const many = fundFirst(Array.from({ length: 20 }, (_, i) => mk(`x${i}`, i, 2)));
assert.equal(many.rows.length, 15);
assert.equal(many.rows[0].id, 'x19');
assert.equal(fundFirst([mk('z', 0, 5)]).rows.length, 0);
assert.equal(fundFirst([mk('z', 0, 5)]).total, 0);

// City scope (figures follow the measured-fleet-mix forecast): district forecasts x the city's share of its districts' modelled EVs (cities.json, districts.json).
const here = dirname(fileURLToPath(import.meta.url));
const read = <T>(f: string) => JSON.parse(readFileSync(join(here, '../../public/data', f), 'utf8')) as T;
const cities = read<City[]>('cities.json');
const dists = read<District[]>('districts.json');
const members = (c: City) => dists.filter((d) => c.districtIds.includes(d.id)).map((d) => ({ d, f: d.forecast['2030'] }));

const pune = cities.find((c) => c.id === 'pune')!;
const p = cityScope(pune, members(pune));
assert.equal(p.share.toFixed(4), '0.3133'); // 89,896 of 2,86,888 district EVs
assert.equal(p.forecast.chargersToAdd, 1752);
assert.equal(p.forecast.chargersRequired, 3376);
assert.equal(p.forecast.evs, 275129);
assert.equal(p.forecast.byType.ac, 2594);
assert.equal(p.chargers, 1723);
assert.equal(p.evsNow, 89896);
assert.equal(p.population2025, 4715517);
assert.equal(p.evsPerCharger, 52.2);

const mumbai = cities.find((c) => c.id === 'mumbai')!;
const m = cityScope(mumbai, members(mumbai)); // two districts: Mumbai and Mumbai Suburban
assert.equal(m.share.toFixed(4), '0.9904');
assert.equal(m.forecast.chargersToAdd, 2267);
assert.equal(m.forecast.chargersRequired, 4143);
assert.equal(m.forecast.evs, 363282);
assert.equal(m.forecast.byType.ac, 3104);

// Apportion: whole chargers in proportion to need, summing exactly to the sanction.
assert.deepEqual(apportion(10, [1, 1, 1]), [4, 3, 3]);
assert.deepEqual(apportion(6562, [500, 0, -3, 1500]), [1641, 0, 0, 4921]);
assert.deepEqual(apportion(5, [0, 0]), [0, 0]);
assert.equal(apportion(6562, [3, 7, 11, 13, 17]).reduce((a, b) => a + b, 0), 6562);

console.log('planning ok');
