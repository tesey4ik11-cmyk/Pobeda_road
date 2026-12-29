import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {RoadGraph,Navigator,routeDistance} from '../js/systems/navigation.js';
import {MapView} from '../js/ui/map-view.js';
import {GameState} from '../js/core/state.js';

const p=(x,z)=>({x,z}),road=(coords,extra={})=>({p:coords,k:'footway',l:'Path',...extra});
const graph=new RoadGraph([road([[0,0],[20,0]]),road([[10,-10],[10,10]])]);
const a=graph.nearest(p(2,0))[0],b=graph.nearest(p(10,9))[0];
const legs=graph.between(a,b);
assert.ok(legs.some(l=>routeDistance(l.a,l.b)>0));
assert.ok(Math.abs(legs.reduce((s,l)=>s+routeDistance(l.a,l.b),0)-17)<.01,'crossing must be connected');
assert.equal(graph.route(p(1,1),p(4,2)).snapped,false);
const islands=new RoadGraph([road([[-20,0],[0,0]]),road([[100,0],[120,0]])],[p(0,0),p(100,0)]);
const ferry=islands.route(p(-10,0),p(110,0),(x,z)=>x<=0||x>=100);
assert.ok(ferry.legs.some(l=>l.type==='ferry'));
const landings=new RoadGraph([road([[-20,0],[-5,0]]),road([[105,0],[120,0]])],[p(0,0),p(100,0)]);
assert.ok(landings.route(p(0,0),p(110,0),x=>x<=-5||x>=105)?.legs.some(l=>l.type==='ferry'),
  'routing from a pier must work');
assert.equal(new RoadGraph([road([[-20,0],[0,0]]),road([[100,0],[120,0]])])
  .route(p(-10,0),p(110,0),(x,z)=>x<=0||x>=100),null);
const oneWay=new RoadGraph([road([[0,0],[100,0]],{oneway:true})],[],{vehicle:true});
assert.ok(oneWay.route(p(20,0),p(80,0),()=>true,{vehicle:true}));
assert.equal(oneWay.route(p(80,0),p(20,0),()=>true,{vehicle:true}),null,'one-way direction');

const view=new MapView({minX:0,maxX:800,minZ:0,maxZ:600});
view.resize(1000,700);
const anchor=view.world(520,360);
view.zoomAt(3,520,360);
assert.ok(routeDistance(anchor,view.world(520,360))<1e-6);
view.pan(100,-60);
const q=p(350,270),s=view.screen(q);
assert.ok(routeDistance(q,view.world(s.x,s.z))<1e-6);
view.fit();assert.equal(view.zoom,1);
view.focus(q);assert.ok(routeDistance(view.center,q)<1e-6);

const city=JSON.parse(readFileSync(new URL('../data/city.json',import.meta.url)));
const poi=JSON.parse(readFileSync(new URL('../data/poi.json',import.meta.url)));
const [u,v]=poi.bridge.crossing,dx=v[0]-u[0],dz=v[1]-u[1],l=Math.hypot(dx,dz);
const piers=[p(u[0]+7*dx/l,u[1]+7*dz/l),p(v[0]-7*dx/l,v[1]-7*dz/l)];
const nav=new Navigator({city,ferryPiers:piers,isWalkable:()=>true});
nav.setDestination(p(poi.voskresensky.x,poi.voskresensky.z),poi.spawn);
assert.ok(nav.route&&nav.route.length>0,'city route from spawn to cathedral');
assert.ok(nav.guidance(poi.spawn).point);
nav.clear();assert.equal(nav.route,null);
const state=new GameState(null),restored=new GameState(null);
state.route={x:12,z:34,name:'Моторостроителей, 81'};
restored.applyJSON(state.toJSON());assert.deepEqual(restored.route,state.route);
restored.applyJSON({route:{x:Infinity,z:34}});assert.equal(restored.route,null);
console.log('Navigation, ferry, one-way roads and map transforms passed');
