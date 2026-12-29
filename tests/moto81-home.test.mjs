import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {moto81Layout,findMoto81} from '../js/world/moto81-layout.js';
import {buildMoto81Exterior} from '../js/world/moto81-exterior.js';
import {makeMoto81Flat,ENTRY} from '../js/world/moto81-flat.js';
import {freeAt} from '../js/world/olya-home.js';

const city=JSON.parse(readFileSync(new URL('../data/city.json',import.meta.url)));
const b=city.buildings.find(b=>b.hn==='81'&&/моторостроител/i.test(b.st||''));
const pad={building:b,padY:5},layout=moto81Layout(b.p);
assert.equal(findMoto81([pad]),pad);
assert.equal(layout.entries.length,4);
assert.ok(Math.abs(Math.hypot(layout.nx,layout.nz)-1)<1e-8);
assert.ok(Math.abs(layout.nx*layout.ux+layout.nz*layout.uz)<1e-8);
for(let i=1;i<4;i++)assert.ok(Math.hypot(layout.entries[i].x-layout.entries[i-1].x,
  layout.entries[i].z-layout.entries[i-1].z)>10);
const context=new Proxy({}, {get:()=>()=>{}});
globalThis.document={createElement:()=>({getContext:()=>context})};
const {scene,obstacles}=makeMoto81Flat(),outside=buildMoto81Exterior(pad);
delete globalThis.document;
for(const root of [scene,outside])root.traverse(m=>{
  if(m.isMesh)assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));
});
// Walk the furnished plan from the entrance through every room and onto the loggia.
const queue=[[650,790]],seen=new Set(),key=(x,z)=>x+','+z;
seen.add(key(...queue[0]));
for(let j=0;j<queue.length;j++){
  const [x,z]=queue[j];
  assert.ok(x>=-25&&x<=1680&&z>=-235&&z<=879,'escaped the outline');
  for(const [u,v] of [[x-8,z],[x+8,z],[x,z-8],[x,z+8]]){
    const k=key(u,v);
    if(seen.has(k)||!freeAt(obstacles,u,v,25))continue;
    seen.add(k);queue.push([u,v]);
  }
}
for(const [x,z] of [[650,814],[338,534],[426,-106],[266,-162],[226,750],
  [962,542],[962,398],[1306,326],[1194,438],[1330,662],[1610,694]]){
  assert.ok(seen.has(key(x,z)),x+','+z+' unreachable');
}
assert.ok(!freeAt(obstacles,167,0,25),'window must block walking');
assert.ok(!freeAt(obstacles,260,-210,25),'loggia glazing must block walking');
assert.ok(!freeAt(obstacles,650,ENTRY.z,25),'entrance door must block walking');
console.log('Motorostroiteley 81 entrances, loggia and furnished floor plan passed');
