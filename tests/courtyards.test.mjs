import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCourtyards, buildCourtyardTrees, isDetailedCourtyard, isCourtyardStructure } from '../js/world/courtyards.js';
import { pointInPolygon } from '../js/core/utils.js';
import { segmentDistanceSquared } from '../js/world/road-surfaces.js';

const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const config=read('../data/courtyard-details.json'), city=read('../data/city.json');
assert.equal(config.regions.length,6);
assert.equal(config.campuses.length,3);
assert.equal(new Set(config.campuses.map(c=>c.id)).size,3);
assert(config.shelters.length>=15 && config.playAreas.length>=12);
assert(config.surfaces.some(s=>s.kind==='sport'));
const length=p=>p.slice(1).reduce((sum,q,i)=>sum+Math.hypot(q[0]-p[i][0],q[1]-p[i][1]),0);
for(const c of config.campuses) {
  const runs=config.fences.filter(f=>f.site===c.id);
  assert(runs.length>0,c.name);
  const perimeter=length([...c.p,c.p[0]]);
  const fenced=runs.reduce((n,f)=>n+length(f.p),0);
  assert(fenced<perimeter-3 && fenced>perimeter*.8,'Keep an opening at '+c.name);
}
for(const f of config.fences) {
  assert(f.p.length>=2 && f.p.flat().every(Number.isFinite));
  assert(['fence','wall','hedge'].includes(f.kind),f.kind);
  assert(['osm','site-boundary-estimate'].includes(f.basis));
}
for(const s of config.shelters) {
  assert(isDetailedCourtyard(s.x,s.z,config));
  assert(isCourtyardStructure(s.x,s.z,config));
  const c=config.campuses.find(c=>c.id===s.site);
  if(c) assert(pointInPolygon(s.x,s.z,c.p) || c.p.some((a,i)=>{
    const b=c.p[(i+1)%c.p.length];
    return segmentDistanceSquared(s.x,s.z,...a,...b)<4;
  }),c.name);
}
for(const p of config.playAreas) {
  assert(isCourtyardStructure(p.x,p.z,config));
  const c=config.campuses.find(c=>c.id===p.site);
  if(c) assert(pointInPolygon(p.x,p.z,c.p),c.name);
  for(const b of city.buildings) {
    if(pointInPolygon(p.x,p.z,b.p)) assert.fail('Play area inside a building');
    for(let i=0;i<b.p.length;i++) {
      const a=b.p[i],q=b.p[(i+1)%b.p.length];
      assert(segmentDistanceSquared(p.x,p.z,...a,...q)>1,'Play area touches a building');
    }
  }
  for(const s of config.surfaces.filter(s=>s.kind==='path')) {
    assert(!pointInPolygon(p.x,p.z,s.p),'Play area on a path');
    for(let i=0;i<s.p.length;i++) {
      const a=s.p[i],b=s.p[(i+1)%s.p.length];
      assert(segmentDistanceSquared(p.x,p.z,...a,...b)>3.8**2,'Play area overlaps a path');
    }
  }
}
for(const [index,p] of Object.entries(config.buildings)) {
  assert(city.buildings[Number(index)],'Unknown building '+index);
  assert.equal(p.detail,true);
}
assert.equal(isDetailedCourtyard(NaN,0,config),false);
assert.equal(isCourtyardStructure(0,0,null),false);

// Texture loading needs a document in Three.js. This stub leaves images pending.
const context={beginPath(){},moveTo(){},quadraticCurveTo(){},stroke(){},ellipse(){},fill(){}};
globalThis.document={
  createElementNS:()=>({addEventListener(){},removeEventListener(){}}),
  createElement:()=>({getContext:()=>context}),
};
const group=buildCourtyards({config,terrain:{meshHeightAt:(x,z)=>Math.sin(x/30)*.3}});
assert(group.userData.barriers.length>100);
let instances=0, surfaces=0;
group.traverse(o=>{
  if(o.isInstancedMesh) {
    instances+=o.count;
    assert(o.instanceMatrix.array.every(Number.isFinite),o.name);
  }
  if(o.isMesh && o.name.startsWith('courtyard-') && !o.isInstancedMesh) {
    surfaces++;
    assert(o.geometry.getAttribute('position').array.every(Number.isFinite),o.name);
  }
});
assert(instances>1000 && surfaces>=3);
const trees=buildCourtyardTrees(config.trees,{meshHeightAt:()=>0});
let treeInstances=0;
trees.traverse(o=>{
  if(o.isInstancedMesh) {
    treeInstances+=o.count;
    assert(o.instanceMatrix.array.every(Number.isFinite),o.name);
  }
});
assert(config.trees.length>=30 && treeInstances>config.trees.length*5);
console.log('Mapped courtyard and playground tests passed');
