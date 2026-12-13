import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { City, District } from '../types';
import { cityScope, effectiveChargers, fundFirst } from './planning';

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

// City scope: district forecasts x the city's share of its districts' modelled EVs (cities.json, districts.json).
const here = dirname(fileURLToPath(import.meta.url));
const read = <T>(f: string) => JSON.parse(readFileSync(join(here, '../../public/data', f), 'utf8')) as T;
const cities = read<City[]>('cities.json');
const dists = read<District[]>('districts.json');
const members = (c: City) => dists.filter((d) => c.districtIds.includes(d.id)).map((d) => ({ d, f: d.forecast['2030'] }));

const pune = cities.find((c) => c.id === 'pune')!;
const p = cityScope(pune, members(pune));
assert.equal(p.share.toFixed(4), '0.3134'); // 95,533 of 3,04,876 district EVs
assert.equal(p.forecast.chargersToAdd, 4283);
assert.equal(p.forecast.chargersRequired, 5978);
assert.equal(p.forecast.evs, 290548);
assert.equal(p.forecast.byType.ac, 4592);
assert.equal(p.chargers, 1388);
assert.equal(p.evsNow, 95533);
assert.equal(p.population2025, 4715517);
assert.equal(p.evsPerCharger, 68.8);

const mumbai = cities.find((c) => c.id === 'mumbai')!;
const m = cityScope(mumbai, members(mumbai)); // two districts: Mumbai and Mumbai Suburban
assert.equal(m.share.toFixed(4), '0.9907');
assert.equal(m.forecast.chargersToAdd, 5317);
assert.equal(m.forecast.chargersRequired, 7419);
assert.equal(m.forecast.evs, 388009);
assert.equal(m.forecast.byType.ac, 5559);

console.log('planning ok');
