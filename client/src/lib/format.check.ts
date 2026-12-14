import assert from 'node:assert/strict';
import { formatCoord, formatDay, formatCompactIN, formatErrorPct, formatIN, formatKm, formatPct, gapBandLabel } from './format';

assert.equal(formatIN(10800000), '1,08,00,000');
assert.equal(formatIN(1234), '1,234');
assert.equal(formatIN(null), '–');
assert.equal(formatCompactIN(10800000), '1.08 crore');
assert.equal(formatCompactIN(1240000), '12.4 lakh');
assert.equal(formatCompactIN(9500), '9,500');
assert.equal(formatPct(0.434), '43%');
assert.equal(formatKm(12.34), '12.3 km');
assert.equal(formatKm(1240.6), '1,241 km');
assert.equal(gapBandLabel(5), 'Critical');
assert.equal(formatDay('2026-03-01'), '1 Mar 2026');
assert.equal(formatDay('2026-08-04'), '4 Aug 2026');
assert.equal(formatErrorPct(16.7), '+16.7%');
assert.equal(formatErrorPct(-1), '−1.0%');
assert.equal(formatCoord(18.52043, 73.85674), '18.5204, 73.8567');
console.log('format ok');
