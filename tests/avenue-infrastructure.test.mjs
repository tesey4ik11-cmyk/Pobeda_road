import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildPowerNetwork, powerProfile, cableAttachments, cableHeight } from '../js/world/power-network.js';

const data=JSON.parse(fs.readFileSync(new URL('../data/avenue-infrastructure.json',import.meta.url),'utf8'));
assert(data.fences.length>0 && data.signals.length>=3);
const fence=data.fences[0].p;
assert(Math.hypot(fence[0][0]-fence[1][0],fence[0][1]-fence[1][1])>400);
const ids=new Set(data.supports.map(s=>s.id));
assert.equal(ids.size,data.supports.length);
for(const s of data.supports) {
  assert(s.p.every(Number.isFinite));
  assert(Math.hypot(...s.axis)>.95);
}
for(const s of data.spans) {
  assert(ids.has(s.a) && ids.has(s.b) && s.a!==s.b);
  assert([35000,110000].includes(s.voltage));
}
assert.equal(cableAttachments(110000).length,7);
assert.equal(cableAttachments(35000).length,3);
assert(powerProfile(110000).top>powerProfile(35000).top);
assert.equal(cableHeight(20,25,0,180,110000),20);
assert.equal(cableHeight(20,25,1,180,110000),25);
assert(cableHeight(20,25,.5,180,110000)<20);
const colliders=[];
const network=buildPowerNetwork(data,{meshHeightAt:()=>0},colliders);
assert.equal(network.userData.supportCount,data.supports.length);
assert.equal(colliders.length,data.supports.length);
network.traverse(o=>{
  if(o.isInstancedMesh)assert(o.instanceMatrix.array.every(Number.isFinite),o.name);
});
console.log('Mapped avenue infrastructure tests passed');
