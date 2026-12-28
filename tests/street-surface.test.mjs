import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeStreetChain } from '../js/world/street-arc.js';
import { streetCrossings, subtractCrossings } from '../js/world/street-intersections.js';
import { RoadSurfaceIndex, WalkSurfaceIndex, roadStyle, roadOffset } from '../js/world/road-surfaces.js';
import { dominantFacadeEdge, isBlankFacadeEdge, facadeBayCount } from '../js/world/facade-layout.js';
import { roadsWithPromenade, streetSectionBounds, withinStreetBounds } from '../js/world/promenade-roads.js';
import { schools, fenceRuns } from '../js/world/school-boundaries.js';
import { segmentDistanceSquared } from '../js/world/road-surfaces.js';

for (const [id,area] of [[4,11060.5],[6,28077.7]]) {
  const school=schools[id], p=school.outline;
  const actual=Math.abs(p.reduce((sum,[x,z],i)=>{
    const [u,v]=p[(i+1)%p.length];
    return sum+x*v-z*u;
  },0))/2;
  assert.ok(Math.abs(actual-area)<20, 'OSM school site '+id);
  const runs=fenceRuns(school);
  for(const [x,z,width] of Object.values(school.gates)){
    const gap=Math.min(...runs.map(([a,b])=>Math.sqrt(segmentDistanceSquared(x,z,...a,...b))));
    assert.ok(Math.abs(gap-width/2)<.02);
  }
}

const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const chain = makeStreetChain([
  { l: 'street', p: [[10,0],[20,0],[30,0]] },
  { l: 'street', p: [[40,0],[30,0]] },
  { l: 'street', p: [[10,0],[0,0]] },
], /street/, .1);
assert.equal(chain.total, 40);
assert.deepEqual(chain.points, [[0,0],[10,0],[20,0],[30,0],[40,0]]);
const gaps = streetCrossings(chain, [{ l: 'avenue', w: 6, p: [[20,-10],[20,10]] }], r => r.l === 'avenue', 1);
assert.deepEqual(gaps, [{ from: 16, to: 24 }]);
assert.deepEqual(subtractCrossings(0,40,gaps), [[0,16],[24,40]]);
const motor = { l:'улица Моторостроителей', p:[[0,0],[40,0]] };
const avenue = { l:'проспект 50-летия Победы', p:[[20,-10],[20,10]] };
const clipped = roadsWithPromenade([motor,avenue],chain,[{kind:'promenade',from:10,to:30}]);
assert.equal(clipped.at(-1), avenue);
assert.equal(clipped.length, 3);
assert.ok(clipped[0].p.at(-1)[0] <= 11 && clipped[1].p[0][0] >= 29);
// Unnamed access and foot paths must not cross the modeled pedestrian strip.
const service={k:'service',w:5,p:[[15,-12],[15,12]]};
const footpath={k:'footway',w:2,p:[[5,9],[35,9]]};
const pedestrian=roadsWithPromenade([service,footpath,avenue],chain,[{kind:'promenade',from:10,to:30,halfWidth:7,lawn:4}]);
const footAndAccess=new RoadSurfaceIndex(pedestrian,r=>r.w||6);
assert.equal(footAndAccess.hit(15,0),null);
assert.equal(footAndAccess.hit(25,9),null);
assert.ok(footAndAccess.hit(15,11.8));
assert.ok(footAndAccess.hit(20,0,{matches:r=>r===avenue}));
assert.ok(withinStreetBounds(20,3,streetSectionBounds(chain,10,30,4)));
const longAccess={k:'service',w:4,p:[[20,-200],[20,200]]};
const longClipped=new RoadSurfaceIndex(roadsWithPromenade([longAccess],chain,[{kind:'promenade',from:10,to:30,halfWidth:7,lawn:4}]),r=>r.w);
assert.equal(longClipped.hit(20,0),null);
assert.ok(longClipped.hit(20,30));

const road = { k:'residential', w:6, p:[[0,0],[20,0]] };
const foot = { k:'footway', w:2, p:[[0,10],[20,10]] };
const roads = new RoadSurfaceIndex([road,foot], r => r.w, 8);
assert.equal(roads.hit(10,2).road, road);
assert.equal(roads.hit(10,5), null);
assert.equal(roads.hit(10,5,{margin:2}).road, road);
assert.equal(roads.hit(10,10,{drivable:true}), null);
assert.equal(roads.hit(10,2,{ignore:road}), null);
assert.equal(roadOffset(roadStyle(foot,2)), .15);
const walks = new WalkSurfaceIndex(8);
walks.add([[0,4],[20,4],[20,7],[0,7]], .13);
assert.equal(walks.offsetAt(10,5), .13);
assert.equal(walks.offsetAt(10,8), 0);

// The actual long panel building contains short projecting facade sections.
const city = read('../data/city.json');
const building = city.buildings.find(b => b.hn === '63' && b.f === 9 && /моторостроител/i.test(b.st || ''));
assert.ok(building);
const edges = building.p.map((a,i) => {
  const b = building.p[(i+1)%building.p.length];
  return {a,b,length:Math.hypot(b[0]-a[0],b[1]-a[1])};
});
const dominant = dominantFacadeEdge(edges);
assert.ok(edges.filter(e => e.length > 6 && e.length < dominant.length*.44 && !isBlankFacadeEdge(e,dominant,true)).length >= 4);
assert.ok(edges.some(e => e.length > 6 && isBlankFacadeEdge(e,dominant,true)));
assert.equal(facadeBayCount(6), 2);

const config = read('../data/motorostroiteley.json');
const axis=makeStreetChain(city.roads,/моторостроител/i);
const network=new RoadSurfaceIndex(roadsWithPromenade(city.roads,axis,config.sections),r=>r.w||4);
const onMotor=s=>network.hit(...axis.at(s),{drivable:true,matches:r=>/моторостроител/i.test(r.l)});
for(const s of [645,810,956,982]) assert.equal(onMotor(s),null);
for(const s of [550,1020,1160]) assert.ok(onMotor(s));
// Two separate carriageways with a median between them.
for(const s of [591,602]) assert.ok(network.hit(...axis.at(s),{drivable:true,matches:r=>/50-летия победы/i.test(r.l)}));
assert.deepEqual(config.shops.filter(s=>s.addr==='46').map(s=>s.name), ['Светлана']);
assert.ok(config.shops.some(s=>s.addr==='53б' && s.name==='ЗОДИАК'));
assert.ok(!config.kiosks.some(k => ['ЗАПЧАСТИ','1000 МЕЛОЧЕЙ'].includes(k.name)));
assert.ok(config.shops.some(s => s.name === '1000 МЕЛОЧЕЙ' && s.addr === '74в'));
assert.equal(read('../data/poi.json').voskresensky.rot, Math.PI/2);
console.log('Street surfaces, facade layout and orientation tests passed');
