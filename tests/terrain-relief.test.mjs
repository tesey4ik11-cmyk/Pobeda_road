import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Terrain } from '../js/world/ground.js';
import { WORLD } from '../js/core/config.js';

const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const heightmap = read('../data/heightmap.json');
const { origin } = read('../data/city.json');
const original = new Terrain({ ...heightmap, samplingOffset: undefined }, origin);
const restored = new Terrain(heightmap, origin, { samplingOffset: WORLD.terrainSamplingOffset });
assert.equal(WORLD.terrainReliefScale, 0.15);
assert.deepEqual(WORLD.terrainSamplingOffset, { x: 0, z: 0 });
restored.scaleVertical(WORLD.terrainReliefScale);
for (const [x, z] of [[0, 0], [-955, 500], [-97, -674], [1025, -1142], [1800, 2600]]) {
  assert.ok(Math.abs(restored.rawHeight(x, z) - original.rawHeight(x, z) * .15) < 1e-8,
    'restored relief must match the former browser scale and coordinates');
}
console.log('Terrain relief tests passed');
