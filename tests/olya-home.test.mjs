import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeFlat,freeAt} from '../js/world/olya-home.js';
import {southProfile,commercialSide,southGround} from '../js/world/moto-south.js';

const city=JSON.parse(readFileSync(new URL('../data/city.json',import.meta.url)));
const profiles=city.buildings.map((b,i)=>southProfile(i,b));
assert.equal(profiles.filter(Boolean).length,37);
for(const [i,p] of profiles.entries()){
  if(!p?.commercial)continue;
  const {p:polygon}=city.buildings[i],relief=[],labels=[];
  for(const index of [...p.front,p.entry,...Object.keys(p.labels)])assert.ok(polygon[index],i+' invalid edge '+index);
  polygon.forEach((a,j)=>{
    const b=polygon[(j+1)%polygon.length];
    commercialSide(p,j,{a,b,length:Math.hypot(a[0]-b[0],a[1]-b[1])},1,2,relief,labels);
  });
  assert.equal(labels.length,Object.keys(p.labels).length+(i===421?5:0));
  assert.ok(relief.every(s=>s.matrix.elements.every(Number.isFinite)));
}
assert.equal(profiles[3221].f,1);
assert.equal(profiles[725],null);
const yard=southGround({meshHeightAt:()=>1,walkIndex:{add(){}}});
assert.ok(yard.trees.length>20);
const context=new Proxy({createRadialGradient:()=>({addColorStop(){}})},{get:(target,key)=>target[key]||(()=>{})});
globalThis.document={createElement:()=>({getContext:()=>context})};
const {obstacles,scene}=makeFlat();
delete globalThis.document;
for(const root of [scene,yard.group])root.traverse(m=>{
  if(m.isMesh)assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));
});
// Flood fill the actual collision layout from the entrance to every room.
const key=(x,z)=>1000*x+z,queue=[[740,512]],seen=new Set();
for(let i=0;i<queue.length;i++){
  const [x,z]=queue[i];
  assert.ok(x>140&&x<889&&z>205&&z<558);
  for(const [a,b] of [[x-4,z],[x+4,z],[x,z-4],[x,z+4]]){
    if(seen.has(key(a,b))||!freeAt(obstacles,a,b))continue;
    seen.add(key(a,b));queue.push([a,b]);
  }
}
for(const [x,z] of [[740,544],[448,480],[424,224],[164,232],[516,232],[288,360],
  [648,384],[780,340],[816,444],[832,516]])assert.ok(seen.has(key(x,z)),x+','+z+' unreachable');
assert.ok(!freeAt(obstacles,430,208));
assert.ok(!freeAt(obstacles,600,267));
assert.ok(!freeAt(obstacles,450,535));
console.log('Southern street geometry, apartment furniture, doorways, balcony and exit passed');
