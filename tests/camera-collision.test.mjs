import assert from 'node:assert/strict';
import { cameraClearFraction } from '../js/world/camera-collision.js';

const wall = {
  bounds: { minX: -2, maxX: 2, minZ: 2, maxZ: 4 },
  polygon: [[-2, 2], [2, 2], [2, 4], [-2, 4]],
  padY: 0,
  floors: 2,
};
const grid = { query: () => [wall] };
const from = { x: 0, y: 1.6, z: 0 };
const to = { x: 0, y: 1.6, z: 8 };
assert.equal(cameraClearFraction(null, from, to), 1);
assert.equal(cameraClearFraction({ query: () => [] }, from, to), 1);
const fraction = cameraClearFraction(grid, from, to);
assert.ok(fraction > .18 && fraction < .25, 'camera stops before the wall');
assert.equal(cameraClearFraction(grid, { ...from, y: 20 }, { ...to, y: 20 }), 1, 'above roof');
assert.equal(cameraClearFraction(grid, { ...from, x: 4 }, { ...to, x: 4 }), 1, 'beside wall');
assert.equal(cameraClearFraction(grid, { ...from, z: 3 }, to), 0, 'starting inside wall');
assert.equal(cameraClearFraction(grid, from, from), 1, 'zero-length sweep');
console.log('Camera collision tests passed');
