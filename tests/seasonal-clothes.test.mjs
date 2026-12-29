import assert from 'node:assert/strict';
import {createHumanoid} from '../js/world/characters.js';

for(const gender of ['m','f']){
  const h=createHumanoid({gender,coat:0x435877,hat:'cap'});
  const coat=h.group.getObjectByName('winter-clothing'),hat=h.group.getObjectByName('winter-hat');
  assert.equal(h.season,'summer');assert.equal(coat.visible,false);
  h.setSeason('winter');assert.equal(h.season,'winter');assert.ok(coat.visible&&hat.visible);
  h.setSeason('autumn');assert.equal(coat.visible,false);assert.equal(hat.visible,false);
  h.setSeason('spring');h.setSeason('summer');assert.equal(h.season,'summer');
  h.update(.1,.5);
}
console.log('Seasonal clothing tests passed');
