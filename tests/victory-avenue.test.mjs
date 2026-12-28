import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeVictoryLayout, sampleLane, isVictoryAvenue, victorySignalColor } from '../js/world/avenue-layout.js';
import { MODELS } from '../js/world/vehicles.js';
import { createVehicleParts, createDistantVehicleParts } from '../js/world/vehicle-mesh.js';

const city=JSON.parse(fs.readFileSync(new URL('../data/city.json',import.meta.url),'utf8'));
const layout=makeVictoryLayout(city.roads);
assert.equal(layout.avenues.length,7);
assert(isVictoryAvenue({l:'проспект 50-летия Победы (дублёр)'}));
assert(!isVictoryAvenue({l:'улица Моторостроителей'}));
for(let t=0;t<46;t+=.25)assert(!(victorySignalColor(t,0,0)===2 && victorySignalColor(t,0,1)===2));
assert.equal(victorySignalColor(0,0,0),2);
assert.equal(victorySignalColor(19,0,0),1);
assert.equal(victorySignalColor(25,0,1),2);
assert(layout.junctions.some(j=>/Моторостроителей/.test(j.name)));
let paired=0,unpaired=0;
for(const road of layout.avenues)for(const sample of sampleLane(road,4)) {
  const m=layout.medianAt(sample.point,sample.dir,road);
  if(!m){unpaired++;continue;}
  paired++;
  assert.notEqual(m.other.road,road);
  assert(m.other.distance>road.w/2+m.other.road.w/2);
  // Narrow, merging ends do not always contain a separate median.
  if(m.other.distance>7.5)assert(layout.isMedian(...m.point));
}
assert(paired>700 && unpaired>0);

for(let i=0;i<MODELS.length;i++) {
  const parts=createVehicleParts(MODELS[i],i);
  assert.equal(parts.axles.length,4);
  assert(parts.radius>.29 && parts.radius<.42);
  for(const key of ['paint','trim','glass','tail','wheel','parked','interior']) {
    const g=parts[key];
    assert(g.attributes.position.count>0,key);
    for(const attr of ['position','normal']) {
      assert(g.attributes[attr],key+' '+attr);
      assert(g.attributes[attr].array.every(Number.isFinite),key+' '+attr);
    }
  }
  assert(parts.trim.attributes.color && parts.parked.attributes.color && parts.interior.attributes.color);
  assert(parts.plate.attributes.uv);
  assert(!parts.paint.attributes.color);
  const distant=createDistantVehicleParts(MODELS[i],i);
  for(const key of ['paint','parked','glass','tail']) {
    assert(distant[key].attributes.position.array.every(Number.isFinite));
    assert(distant[key].index.count<=parts[key].index.count,key+' distant detail');
  }
}
console.log('Victory Avenue layout and vehicle geometry tests passed');
