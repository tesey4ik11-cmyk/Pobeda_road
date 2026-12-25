import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const city = read('../data/city.json');
const heightmap = read('../data/heightmap.json');

assert.equal(city.coverage.mode, 'godot-full');
const b = city.bounds;
assert.ok(b.maxX - b.minX > 6000 && b.maxZ - b.minZ > 7800, 'full city extent');
assert.ok(city.buildings.length >= 3400 && city.roads.length >= 1200, 'full city features');
for (const layer of ['buildings', 'roads']) {
  for (const feature of city[layer]) {
    assert.ok(feature.p.length >= (layer === 'roads' ? 2 : 3), layer + ' geometry');
    for (const [x, z] of feature.p) {
      assert.ok(Number.isFinite(x) && Number.isFinite(z), layer + ' finite coordinates');
      assert.ok(x >= b.minX - .1 && x <= b.maxX + .1 && z >= b.minZ - .1 && z <= b.maxZ + .1,
        layer + ' must be within the full map');
    }
  }
}
for (const feature of [...city.water, ...city.greenery]) {
  for (const [x, z] of feature.p) {
    assert.ok(x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ, 'landscape inside map');
  }
}
assert.ok(city.buildings.some(({ p }) => p.some(([, z]) => z > 2500)), 'restored southern buildings');
assert.ok(city.roads.some(({ p }) => p.some(([x, z]) => x > 2500 || z < -2500)), 'restored roads');
assert.ok(city.roads.some((road) => road.oneway), 'one-way road data');
assert.deepEqual(heightmap.samplingOffset, { x: -20, z: -35 });
assert.equal(heightmap.heights.length, heightmap.width * heightmap.height);
console.log('Full city coverage tests passed');
