import { southProfile,southGround } from './moto-south.js?v=2026-12-29-31';
import { locateChurch,buildChurch } from './veniamin.js?v=2026-12-29-31';
import { createTraffic } from './traffic.js?v=2026-12-29-31';
import { FacadeDetails } from '../graphics/facade-details.js?v=2026-12-29-31';
import { spatializeStatic } from '../graphics/spatial-batches.js?v=2026-12-29-31';
/** Сборка мира: небо, свет, рельеф, вода, дороги, здания, памятники, горожане. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';

function schoolEntrance(y,terrain,colliders) {
  const school=new THREE.Group();
  school.name='school-3';
  school.position.set(-804,y,793);
  const parts=[];
  const box=(x,h,z,w,t,d,color,shear=0)=>parts.push([x,h,z,w,t,d,color,shear]);
  function barrier(x,z,w,d,height) {
    const l=x-804-w/2,r=l+w,a=z+793-d/2,b=a+d;
    const polygon=[[l,a],[l,b],[r,b],[r,a]];
    colliders.push({polygon,bounds:{minX:l,maxX:r,minZ:a,maxZ:b},padY:y,floors:1,topY:y+height});
  }
  for(const s of [-1,1]){
    const x=s*21.65;
    box(x,10.48,6.35,11.27,3.04,24.5,0xd1b384);
    box(x,12.07,6.35,11.49,.16,24.72,0x64574e);
    for(let i=0;i<8;i++){
      const z=17-i*2.9;
      box(s*16,10.38,z,.14,1.96,2.7,0x604739);
      box(s*15.93,10.38,z,.04,1.79,2.54,0x3e5969);
      for(const dz of [-.65,0,.65]) box(s*15.89,10.38,z+dz,.055,1.84,.045,0x806f60);
      box(s*15.89,10.78,z,.055,.06,2.57,0x806f60);
    }
    for(let i=-1;i<=1;i++){
      box(x+i*3.1,10.4,18.64,2.8,1.98,.14,0x675349);
      box(x+i*3.1,10.4,18.72,2.65,1.8,.04,0x405e71);
      box(x+i*3.1,10.4,18.76,.055,1.8,.04,0xe2dbcd);
    }
    box(s*3.65,1.69,2.57,.18,2.8,.18,0x394252);
    barrier(s*3.65,2.57,.18,.18,3.1);
    barrier(s*9.95,2.92,11.8,.42,1.04);
    box(s*9.95,.49,2.92,11.8,.98,.32,0xdad9d0);
    box(s*9.95,1,2.92,11.9,.08,.42,0x5d6368);
  }
  box(0,1.59,.12,8.1,3.17,.23,0x543b32);
  for(let i=-2;i<=2;i++){
    box(i*1.38,1.67,.26,1.32,2.43,.09,0x25343c);
    box(i*1.38,1.94,.32,1.18,1.61,.045,0x455b67);
    box(i*1.38+.51,1.46,.38,.04,.32,.045,0xddd5bb);
  }
  box(0,3.12,1.48,8.25,.25,3,0x323d52);
  const surface=(width,depth,top)=>{
    const l=-804-width/2,r=-804+width/2;
    terrain.walkIndex.add([[l,793],[r,793],[r,793+depth],[l,793+depth]],0,y+top);
  };
  for(let i=0;i<4;i++){
    box(0,.075+i*.15,2.3-i*.2,7.36,.15,4.6-i*.4,0xa59c90);
    surface(7.36,4.6-i*.4,.15+i*.15);
  }
  for(let i=0;i<16;i++) for(let j=0;j<10;j++)
    box(-15+i*2,-.057,1+j*2,1.993,.18,1.993,(i+3*j)%5===0?0x9a958e:0xa39e96);
  surface(32,20,.033);
  // Join the surveyed footpath without a raised lip across the entrance.
  for(let i=0;i<18;i++){
    const x=-.1*(i+.5), z=20.5+i;
    const level=terrain.meshHeightAt(x-804,z+793)+.055+i*.005;
    box(x,level-y-.08,z,3.8,.16,1,i%3===0?0x999994:0xa39e96,-.1);
    const left=x-804-1.9,right=left+3.8;
    terrain.walkIndex.add([[left+.05,z+792.5],[right+.05,z+792.5],
      [right-.05,z+793.5],[left-.05,z+793.5]],0,level);
  }
  const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial(),parts.length);
  parts.forEach(([x,h,z,w,t,d,color,shear],i)=>{
    const matrix=new THREE.Matrix4().makeScale(w,t,d).setPosition(x,h,z);
    matrix.elements[8]=shear;
    mesh.setMatrixAt(i,matrix);
    mesh.setColorAt(i,new THREE.Color(color));
  });
  mesh.castShadow=mesh.receiveShadow=true;
  school.add(mesh);
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=96;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#e6e5db';ctx.fillRect(0,0,1024,96);
  ctx.fillStyle='#153678';ctx.font='bold 68px Arial';ctx.textAlign='center';
  ctx.fillText('СРЕДНЯЯ ШКОЛА № 3',512,73);
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  const sign=new THREE.Mesh(new THREE.PlaneGeometry(8.25,.76),new THREE.MeshStandardMaterial({map}));
  sign.position.set(0,3.34,3.01);
  school.add(sign);
  return school;
}
import { Terrain, computeWaterLevel, buildWater, buildRoads, buildTrees } from './ground.js?v=2026-12-29-31';
import { buildCityBuildings, buildBuildingPads, ColliderGrid } from './buildings.js?v=2026-12-29-31';
import { buildMonument, addBouquetAt } from './monuments.js?v=2026-12-29-31';
import { spawnNPCs, NPC } from './npc.js?v=2026-12-29-31';
import { buildSidewalks, buildStreetProps, buildCars, buildParkLamps } from './streetprops.js?v=2026-12-29-31';
import { makeVictoryLayout } from './avenue-layout.js?v=2026-12-29-31';
import { buildVictoryAvenue } from './victory-avenue.js?v=2026-12-29-31';
import { buildPowerNetwork } from './power-network.js?v=2026-12-29-31';
import { buildInfoStands } from './infostands.js?v=2026-12-29-31';
import { buildShopSigns } from './shopsigns.js?v=2026-12-29-31';
import { buildRoadDetails } from './roaddetails.js?v=2026-12-29-31';
import { buildStreetscape } from './streetscape.js?v=2026-12-29-31';
import { buildMotorostroiteley } from './motorostroiteley.js?v=2026-12-29-31';
import { findMoto81 } from './moto81-layout.js?v=2026-12-29-31';
import { buildMoto81Exterior } from './moto81-exterior.js?v=2026-12-29-31';
import { makeStreetChain } from './street-arc.js?v=2026-12-29-31';
import { roadsWithPromenade, streetSectionBounds, withinStreetBounds } from './promenade-roads.js?v=2026-12-29-31';
import { buildMemorialEnvironments } from './memorials.js?v=2026-12-29-31';
import { buildStreetDetail } from './street-detail.js?v=2026-12-29-31';
import { buildCommunity } from './community.js?v=2026-12-29-31';
import { buildFences } from './fences.js?v=2026-12-29-31';
import { buildCourtyards, buildCourtyardTrees, isDetailedCourtyard, isCourtyardStructure } from './courtyards.js?v=2026-12-29-31';
import { createNameLabel } from './characters.js?v=2026-12-29-31';
import { WORLD } from '../core/config.js?v=2026-12-29-31';
import { clamp, clamp01, lerp, closestPointOnSegment, dist2, mulberry32, polygonCentroid, polygonArea, pointInPolygon } from '../core/utils.js?v=2026-12-29-31';

/** Название стартовой точки по умолчанию (мини-вокзал). */
const DEFAULT_SPAWN_NAME = 'проспект 50-летия Победы, 10';

function sitePoint(site, x, z) {
  const c = Math.cos(site.rotation), s = Math.sin(site.rotation);
  return [site.x + c * x + s * z, site.z - s * x + c * z];
}

function cathedralSitePad(site) {
  const polygon = [[-21.45, -22.3], [21.45, -22.3], [21.45, 18.3], [-21.45, 18.3]]
    .map(([x, z]) => sitePoint(site, x, z));
  const bounds = {
    minX: Math.min(...polygon.map(p => p[0])), maxX: Math.max(...polygon.map(p => p[0])),
    minZ: Math.min(...polygon.map(p => p[1])), maxZ: Math.max(...polygon.map(p => p[1])),
  };
  return { polygon, bounds, padY: site.y };
}

function addCathedralTerrace(group, site, terrain) {
  let bottom = Infinity;
  for (const x of [-21.45, 0, 21.45]) for (const z of [-22.3, -2, 18.3]) {
    bottom = Math.min(bottom, terrain.rawHeight(...sitePoint(site, x, z)) - site.y - 1.5);
  }
  const stone = new THREE.TextureLoader().load('assets/textures/photo_stone.jpg');
  stone.colorSpace = THREE.SRGBColorSpace;
  stone.wrapS = stone.wrapT = THREE.RepeatWrapping;
  stone.repeat.set(7, 7);
  const foundation = new THREE.Mesh(
    new THREE.BoxGeometry(42.9, .02 - bottom, 40.6),
    new THREE.MeshStandardMaterial({ color: 0xbcb19c, map: stone, roughness: .97 }),
  );
  foundation.position.set(0, (bottom + .02) / 2, -2);
  foundation.receiveShadow = foundation.castShadow = true;
  group.add(foundation);
  const paving = new THREE.TextureLoader().load('assets/textures/sidewalk.jpg');
  paving.colorSpace = THREE.SRGBColorSpace;
  paving.wrapS = paving.wrapT = THREE.RepeatWrapping;
  paving.repeat.set(8, 8);
  const surface = new THREE.Mesh(
    new THREE.BoxGeometry(42.9, .10, 40.6),
    new THREE.MeshStandardMaterial({ color: 0xcac0a8, map: paving, roughness: .94 }),
  );
  surface.userData.seasonRole='paving';
  surface.position.set(0, .07, -2);
  surface.receiveShadow = true;
  group.add(surface);
}

const SKY_VERTEX = /* glsl */ `
  varying vec3 direction;
  void main() {
    direction = position;
    vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    gl_Position = clip.xyww;
  }
`;
const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 topColor;
  uniform vec3 horizonColor;
  uniform vec3 sunDirection;
  uniform float skyTime;
  uniform float nightFactor;
  varying vec3 direction;
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
      mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
  }
  float clouds(vec2 p) {
    float a = 0.53, v = 0.0;
    mat2 turn = mat2(0.8,-0.6,0.6,0.8);
    for(int i=0;i<4;i++) {
      v += a*noise(p);
      p = turn*p*2.03+vec2(7.1,4.3);
      a *= 0.48;
    }
    return v;
  }
  void main() {
    vec3 d = normalize(direction);
    float h = max(0.0,d.y);
    float sun = max(dot(d,normalize(sunDirection)),0.0);
    vec3 col = mix(horizonColor,topColor,pow(h,0.42));
    col += vec3(1.0,0.77,0.47) * (pow(sun,420.0)*2.5 + pow(sun,16.0)*0.12);
    float moon = max(dot(d,normalize(-sunDirection)),0.0);
    col += nightFactor * vec3(0.69,0.79,1.0) * (smoothstep(0.9994,0.9998,moon)*1.6 + pow(moon,80.0)*0.12);
    if(d.y>0.08 && nightFactor>0.01){
      vec2 cell = d.xz / (d.y+0.35) * 260.0;
      float star = step(0.996,hash(floor(cell))) * (1.0-smoothstep(0.02,0.23,length(fract(cell)-0.5)));
      col += vec3(0.8,0.87,1.0)*star*nightFactor;
    }
    if(h>0.015) {
      vec2 uv = d.xz / (h+0.16) * 2.2 + vec2(skyTime*0.0015,0.0);
      float cloud = smoothstep(0.57,0.79,clouds(uv));
      cloud *= smoothstep(0.015,0.19,h);
      vec3 lit = mix(vec3(0.75,0.80,0.83),vec3(1.02,0.98,0.90),pow(sun,5.0));
      lit *= mix(1.0,0.14,nightFactor);
      col = mix(col,lit,cloud*0.65);
    }
    gl_FragColor = vec4(col,1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Текстура деревянного настила (доски). */
function makePlankTexture(repeat = 10) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#7a6144';
  ctx.fillRect(0, 0, 256, 256);
  const random = mulberry32(1717);
  for (let i = 0; i < 8; i += 1) {
    const y = i * 32;
    ctx.fillStyle = i % 2 === 0 ? '#836a4b' : '#6f573c';
    ctx.fillRect(0, y, 256, 30);
    ctx.fillStyle = 'rgba(60,45,28,0.55)';
    ctx.fillRect(0, y + 30, 256, 2);
    for (let k = 0; k < 26; k += 1) {
      ctx.fillStyle = `rgba(${70 + random() * 40}, ${55 + random() * 30}, ${36 + random() * 20}, 0.25)`;
      ctx.fillRect(random() * 256, y + random() * 28, 10 + random() * 40, 1.2);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.repeat.set(1, Math.max(1, repeat / 6));
  return texture;
}

/** Табличка с текстом (для причалов). */
function plaqueTextureForText(lines) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1c2a33';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#c9a86a';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = '#efe7d6';
  ctx.font = '600 46px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, index) => {
    ctx.fillText(line, 256, 80 + (index - (lines.length - 1) / 2) * 50);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class World {
  constructor({ scene, city, heightmap, poi, monuments, npcs, photos = {}, renderer }) {
    this.scene = scene;
    // Keep terrain pads, collision and the minimap on the same courtyard outline.
    const school3 = city.buildings?.find(b=>b.st==='проспект 50-летия Победы' && b.hn==='32');
    this.school3 = school3;
    if (school3) {
      school3.f=3;
      school3.h=9;
      school3.p=[[-831.4,811.6],[-820,811.6],[-820,793],[-788,793],[-788,811.9],
        [-776.7,811.9],[-776.1,751.1],[-785,751.1],[-784.8,743.6],[-822.1,743.6],[-822,750.7],[-831.2,750.8]];
    }
    // The pharmacy on Motorostroiteley is a single-storey pavilion.
    for(const b of city.buildings||[])if(/моторостроител/i.test(b.st||'')&&b.hn==='54А'){
      b.f=1;b.h=3;
    }
    this.church=locateChurch(city);
    this.city = city;
    this.heightmap = heightmap;
    this.poi = poi || {};
    this.monumentDefs = monuments || [];
    this.npcDefs = npcs || [];
    this.photos = photos;
    this.renderer = renderer;
    this.monuments = [];
    this.npcs = [];
    this.waterPolygons = [];
    this.marker = null;
    this.targetId = null;
    this.time = 0;
    this.labels = [];
  }

  async build(onProgress = () => {}) {
    const { scene, city, heightmap, poi } = this;

    onProgress(0.1, 'Небо и свет');
    this.buildSkyAndLights();

    onProgress(0.2, 'Рельеф');
    this.terrain = new Terrain(heightmap, city.origin, { samplingOffset: WORLD.terrainSamplingOffset });
    this.terrain.scaleVertical(WORLD.terrainReliefScale);
    this.waterPolygons = Array.isArray(city.water)
      ? city.water.map((item) => (Array.isArray(item) ? item : item?.p)).filter((polygon) => Array.isArray(polygon) && polygon.length > 3)
      : [];
    this.greenPolygons = Array.isArray(city.greenery)
      ? city.greenery
          .map((item) => (Array.isArray(item) ? { p: item, t: 'grass' } : { p: item?.p, t: item?.t || 'grass' }))
          .filter((item) => Array.isArray(item.p) && item.p.length > 3)
      : [];
    this.bounds = {
      minX: Number.isFinite(city.bounds?.minX) ? city.bounds.minX : -1200,
      maxX: Number.isFinite(city.bounds?.maxX) ? city.bounds.maxX : 1200,
      minZ: Number.isFinite(city.bounds?.minZ) ? city.bounds.minZ : -1200,
      maxZ: Number.isFinite(city.bounds?.maxZ) ? city.bounds.maxZ : 1200,
    };
    this.waterLevel = computeWaterLevel(this.terrain, this.waterPolygons);
    this.allowWater = true;

    // площадки под домами считаем ДО меша рельефа: рельеф вырезает под ними ровные
    // террасы, а дома ставятся ровно на их высоту (одна формула на всех)
    const cathedralPoints = [];
    for (const def of this.monumentDefs) {
      if (def.model === 'cathedral') {
        const point = poi[def.id];
        if (point) cathedralPoints.push({ x: point.x, z: point.z, r: 34 });
      }
    }
    this.buildingPads = buildBuildingPads({ data: city, terrain: this.terrain, excludePoints: cathedralPoints });
      const cathedral = poi.voskresensky;
      if (cathedral && cathedral.inBounds !== false && this.monumentDefs.some(d => d.id === 'voskresensky')) {
        this.cathedralGround = {
          x: cathedral.x, z: cathedral.z, rotation: cathedral.rot || 0,
          y: this.terrain.rawHeight(cathedral.x, cathedral.z) + .02,
        };
        this.buildingPads.push(cathedralSitePad(this.cathedralGround));
      }
    for (const road of city.roads || []) {
      road.spawnHint = /50-летия победы/i.test(road.l || '') && road.k !== 'footway';
      // Separate one-way OSM ways already represent individual carriageways.
      if (road.oneway) road.carriageway = road.w;
    }
    let motoConfig = null;
    try {
      const response = await fetch(`data/motorostroiteley.json?t=${Date.now()}`, { cache: 'no-store' });
      if (response.ok) motoConfig = await response.json();
    } catch { /* use the original road network when the street config is unavailable */ }
    const motoAxis=makeStreetChain(city.roads || [], /моторостроител/i);
    const motoWalks=(motoConfig?.sections||[]).filter(s=>s.kind==='promenade'||s.kind==='plaza');
    const motoBounds=motoAxis?motoWalks.map(s=>streetSectionBounds(motoAxis,s.from-3,s.to+3,33)):[];
    // Keep procedural trees out of the surveyed boulevard and its planted strips.
    const inMotoLandscape=(x,z)=>{
      if(!motoAxis||!motoBounds.some(b=>withinStreetBounds(x,z,b)))return false;
      const p=motoAxis.project(x,z);
      return motoWalks.some(s=>p.s>=s.from-3&&p.s<=s.to+3&&p.distance<32);
    };
    this.terrain.inMotoLandscape=inMotoLandscape;
    const surfaceRoads = roadsWithPromenade(city.roads || [],motoAxis,motoConfig?.sections);
    const terrainMesh = this.terrain.createMesh(this.waterLevel, {
      bounds: this.bounds,
      roads: surfaceRoads,
      waterPolygons: this.waterPolygons,
      pads: this.buildingPads,
    });
    scene.add(terrainMesh);

    onProgress(0.3, 'Волга');
    const water = buildWater(this.waterPolygons, this.waterLevel, 'assets/textures/water_normal.jpg', { bounds: this.terrain.meshBounds });
    this.water = water.material;
    this.waterMesh = water.mesh || null;
    this.waterStats = water.stats;
    scene.add(water.group);
    this.waterGroup = water.group;
    this.buildFerry();

    onProgress(0.35, 'Парки');
    this.buildGreenery();

    onProgress(0.4, 'Дороги');
    const roads = await buildRoads(surfaceRoads, this.terrain, 'assets/textures');
    scene.add(roads.mesh);
    this.roadDistance = roads.distanceTotal;

    let facades = null;
    let shops = [];
    try {
      const facadesResponse = await fetch(`data/facades.json?t=${Date.now()}`, { cache: 'no-store' });
      if (facadesResponse.ok) facades = await facadesResponse.json();
    } catch { /* нет файла — работаем на палитрах по зонам */ }
    try {
      const shopsResponse = await fetch(`data/shops.json?t=${Date.now()}`, { cache: 'no-store' });
      if (shopsResponse.ok) shops = await shopsResponse.json();
    } catch { /* без магазинов — общие вывески */ }
    let amenities = [];
    try {
      const amenitiesResponse = await fetch(`data/amenities.json?t=${Date.now()}`, { cache: 'no-store' });
      if (amenitiesResponse.ok) amenities = await amenitiesResponse.json();
    } catch { /* без школ и площадок */ }
    let streetConfig = null;
    try {
      const streetResponse = await fetch(`data/street-detail.json?t=${Date.now()}`, { cache: 'no-store' });
      if (streetResponse.ok) streetConfig = await streetResponse.json();
    } catch { /* без детализации улиц */ }
    let courtyardDetails = null;
    try {
      const response = await fetch(`data/courtyard-details.json?t=${Date.now()}`, { cache: 'no-store' });
      if (response.ok) courtyardDetails = await response.json();
    } catch { /* без уточнённых дворов сохраняется базовый мир */ }
    if (courtyardDetails) {
      facades = {...(facades || {}), courtyardBuildings:courtyardDetails.buildings};
    }
    const church=this.church;
    const detailedArea=(x,z)=>!!(church && x>-1146 && x<-1093 && z>699 && z<735)||isDetailedCourtyard(x,z,courtyardDetails);
    let avenueInfrastructure = null;
    try {
      const response = await fetch(`data/avenue-infrastructure.json?t=${Date.now()}`, { cache: 'no-store' });
      if (response.ok) avenueInfrastructure = await response.json();
    } catch { /* Остальная часть мира доступна без слоя инфраструктуры. */ }
    this.facades = facades;
    this.shops = shops;
    this.amenities = amenities;
    this.motoConfig = motoConfig;
    this.streetConfig = streetConfig;

    onProgress(0.55, 'Здания');
    const buildings = buildCityBuildings({
      data: city,
      terrain: this.terrain,
      excludePoints: cathedralPoints,
      facade: this.facadeMaterials,
      waterPolygons: this.waterPolygons,
      spawn: this.poi.spawn,
      pads: this.buildingPads,
      shopCenters: [this.poi.yubileynaya, this.poi['park-pobedy'], this.poi.voskresensky, this.poi.krestovozdvizhensky].filter(Boolean),
      facades,
    });
    scene.add(buildings.group);
    const moto81Pad=findMoto81(this.buildingPads);
    if(moto81Pad)scene.add(buildMoto81Exterior(moto81Pad,this.terrain));
    const schoolPad=this.buildingPads.find(p=>p.building===this.school3);
    if(this.school3 && schoolPad) scene.add(schoolEntrance(schoolPad.padY,this.terrain,buildings.colliders));
    this.buildingGroup = buildings.group;
    if(church) scene.add(buildChurch(this.terrain,buildings.colliders,this.buildingPads.find(p=>p.building===church)?.padY ?? this.terrain.meshHeightAt(-1123,715)));
    this.colliders = buildings.colliders;
    this.colliderGrid = new ColliderGrid(buildings.colliders);
    this.facadeDetails = new FacadeDetails(buildings.facadeEdges);
    scene.add(this.facadeDetails.group);
    this.stats = { ...buildings.stats, roads: Math.round(roads.distanceTotal) };
    this.stats.pads = this.buildingPads.length;
    this.stats.terrainPads = this.terrain.padStats || null;

    onProgress(0.66, 'Тротуары и улица');
    const avenueLayout=makeVictoryLayout(surfaceRoads);
    this.terrain.victoryLayout=avenueLayout;
    const sidewalks = await buildSidewalks(surfaceRoads, this.terrain, 'assets/textures', (x, z) => this.isPointBlocked(x, z, 0.4), avenueLayout);
    scene.add(sidewalks.mesh);
    this.sidewalkPoints = sidewalks.points;
    const genericSidewalks=sidewalks.points.filter(p=>!p.avenue && !avenueLayout.isMedian(p.x,p.z,2));
    this.streetProps = buildStreetProps(genericSidewalks, this.terrain, this.colliders, (x, z) => this.isOnRoad(x, z), (x,z)=>this.isPointBlocked(x,z));
    scene.add(this.streetProps);
    this.cars = buildCars(genericSidewalks, this.terrain, this.colliders, (x, z) => this.isOnRoad(x, z), (x,z)=>this.isPointBlocked(x,z));
    this.cars.updateVisibility(this.poi.spawn);
    this.roadDetails = buildRoadDetails({ roads: surfaceRoads, terrain: this.terrain, isOnRoad: (x, z) => this.isOnRoad(x, z) });
    scene.add(spatializeStatic(this.roadDetails));
    const genericBuildings=(city.buildings||[]).filter((b,i)=>!b.veniamin && !southProfile(i,b)?.commercial);
    this.streetscape = buildStreetscape({ roads: city.roads || [], buildings: genericBuildings, sidewalkPoints: this.sidewalkPoints || [], terrain: this.terrain, isOnRoad: (x, z) => this.isOnRoad(x, z) });
    scene.add(this.streetscape);
    this.motorostroiteley = buildMotorostroiteley({
      roads: city.roads || [],
      buildings: genericBuildings,
      terrain: this.terrain,
      pads: this.buildingPads,
      shops: this.shops,
      config: this.motoConfig,
    });
    scene.add(this.motorostroiteley);

    // детализация остальных улиц по панорамам: тротуары, фонари, деревья, скамейки
    this.streetDetail = buildStreetDetail({
      roads: city.roads || [],
      terrain: this.terrain,
      config: this.streetConfig,
      isBlocked: (x, z, r) => this.isPointBlocked(x, z, r),
      isOnRoad: (x, z) => this.isOnRoad(x, z),
    });
    scene.add(spatializeStatic(this.streetDetail));
    spatializeStatic(this.streetscape);
    spatializeStatic(this.motorostroiteley);
    scene.add(this.cars);
    this.traffic = createTraffic(surfaceRoads, this.terrain, 6, (x, z) => this.sampleHeight(x, z),
      (x,z,yaw)=>this.vehicleClear(x,z,yaw), (x,z,dx,dz)=>this.trafficLights?.stopDistance(x,z,dx,dz,this.time)??Infinity);
    scene.add(this.traffic.group);
    this.parkLamps = buildParkLamps(this.greenPolygons, this.terrain,
      (x,z)=>this.isOnRoad(x,z)||avenueLayout.isMedian(x,z,1.6));
    scene.add(spatializeStatic(this.parkLamps));
    this.trafficLights = buildVictoryAvenue(avenueLayout, this.terrain, (x,z,r)=>this.isPointBlocked(x,z,r),
      {buildings:city.buildings,pads:this.buildingPads,shops:this.shops,roads:city.roads,
        infrastructure:avenueInfrastructure,colliders:this.colliders});
    scene.add(this.trafficLights);
    this.powerNetwork=buildPowerNetwork(avenueInfrastructure,this.terrain,this.colliders);
    scene.add(this.powerNetwork);

    // вывески магазинов: на улице Моторостроителей свои вывески по панорамам,
    // поэтому общие вывески для тех же магазинов не дублируем
    const customSigns = Array.isArray(this.motoConfig?.shops) ? this.motoConfig.shops : [];
    const shopNameKey = (value) => String(value || '').toLowerCase().replaceAll('ё', 'е').trim();
    const shopsForSigns = (this.shops || []).filter((shop) => {
      const name = shopNameKey(shop.name);
      if(Math.hypot(shop.x+1016,shop.z-490)<10||Math.hypot(shop.x+956,shop.z-512)<23)return false;
      if(name==='додо пицца' && Math.hypot(shop.x+860.4,shop.z-376.7)<1)return false;
      const addr = shopNameKey(shop.addr);
      return !customSigns.some((custom) => {
        const customName = shopNameKey(custom.name);
        const customAddr = shopNameKey(custom.addr);
        if (customAddr) {
          if (!addr.includes(customAddr)) return false;
          return name === customName || name.includes(customName) || customName.includes(name);
        }
        return name === customName;
      });
    });
    this.shopSigns = buildShopSigns({
      buildings: genericBuildings,
      roads: city.roads || [],
      terrain: this.terrain,
      centers: [this.poi.yubileynaya, this.poi['park-pobedy'], this.poi.voskresensky, this.poi.krestovozdvizhensky].filter(Boolean),
      maxSigns: 120,
      shops: shopsForSigns,
    });
    scene.add(this.shopSigns);
    this.community = buildCommunity({
      amenities,
      buildings: (city.buildings || []).filter(b=>b!==church),
      terrain: this.terrain,
      greenery: city.greenery || [],
      detailedArea,
    });
    scene.add(spatializeStatic(this.community));
    this.courtyards = buildCourtyards({config:courtyardDetails,terrain:this.terrain});
    scene.add(spatializeStatic(this.courtyards));

    onProgress(0.7, 'Деревья');
    let treeData = Array.isArray(city.trees) ? city.trees : [];
    if (treeData.length < 100) treeData = this.generateProceduralTrees(1100);
    const powerSupports=avenueInfrastructure?.supports || [];
    treeData=treeData.filter(([x,z])=>!powerSupports.some(s=>Math.hypot(x-s.p[0],z-s.p[1])<6)
      && !isCourtyardStructure(x,z,courtyardDetails,1.3));
    const trees = buildTrees(treeData, this.terrain, (x, z) => this.isPointBlocked(x, z, 0.6), (x, z) => this.isOnRoad(x, z));
    scene.add(trees);
    const south=this.church?southGround(this.terrain):null;
    if(south)scene.add(spatializeStatic(south.group));
    const streetTrees=(south?.trees||[]).filter(t=>!this.isOnRoad(t.x,t.z)&&!this.isPointBlocked(t.x,t.z,1.3));
    const courtyardTrees=[...(courtyardDetails?.trees || []),...streetTrees].filter(t=>
      !powerSupports.some(s=>Math.hypot(t.x-s.p[0],t.z-s.p[1])<6));
    scene.add(spatializeStatic(buildCourtyardTrees(courtyardTrees,this.terrain)));
    this.stats.trees = treeData.length + courtyardTrees.length;

    onProgress(0.8, 'Памятники');
    this.buildMonuments();
    onProgress(0.83, 'Мемориальные площадки');
    this.memorialEnvironments = buildMemorialEnvironments({
      monuments: this.monuments,
      terrain: this.terrain,
      roads: city.roads || [],
    });
    scene.add(spatializeStatic(this.memorialEnvironments));
    onProgress(0.86, 'Заборы');
    this.fences = buildFences({
      colliders: this.colliders,
      terrain: this.terrain,
      monuments: this.monuments,
      poi: this.poi,
      city: this.city,
      excludeArea: detailedArea,
    });
    scene.add(this.fences);
    this.colliders.push(...this.community.userData.barriers);
    this.colliders.push(...this.courtyards.userData.barriers);
    this.colliderGrid=new ColliderGrid(this.colliders);

    onProgress(0.88, 'Информационные стенды');
    const stands = await buildInfoStands(this.monuments, this.photos, {
      pierA: this.ferryPiers?.[0],
      pierB: this.ferryPiers?.[1],
    }, {
      sampleHeight: (x, z) => this.sampleHeight(x, z),
      isPointBlocked: (x, z, r) => this.isPointBlocked(x, z, r),
      bounds: this.bounds,
      waterLevel: this.waterLevel,
    });
    scene.add(stands);
    this.infoStands = stands;

    onProgress(0.9, 'Горожане');
    this.buildNPCs();
    this.buildSpawnArea();

    onProgress(1, 'Готово');
    return this;
  }


  buildSkyAndLights() {
    const { scene } = this;
    scene.fog = new THREE.Fog(0xd6dbd2, WORLD.fogNear, WORLD.fogFar);
    const skyGeometry = new THREE.SphereGeometry(1000, 32, 16);
    const skyMaterial = new THREE.ShaderMaterial({
      uniforms: {
        topColor: { value: new THREE.Color(0x4c86bd) },
        horizonColor: { value: new THREE.Color(0xd5e1e4) },
        skyTime: { value: 0 },
        sunDirection: { value: new THREE.Vector3(...WORLD.sunDirection).normalize() },
        nightFactor: { value: 0 },
      },
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const sky = new THREE.Mesh(skyGeometry, skyMaterial);
    sky.name = 'sky';
    sky.frustumCulled = false;
    sky.renderOrder = -1000;
    scene.add(sky);
    this.sky = sky;

    this.hemi=new THREE.HemisphereLight(0xc5ddff, 0x846d51, 1.05);scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xffe4c4, 2.65);
    sun.position.set(...WORLD.sunDirection).multiplyScalar(120);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 420;
    sun.shadow.camera.left = -72;
    sun.shadow.camera.right = 72;
    sun.shadow.camera.top = 72;
    sun.shadow.camera.bottom = -72;
    sun.shadow.bias = -0.00018;
    sun.shadow.normalBias = 0.025;
    scene.add(sun);
    scene.add(sun.target);
    this.sun = sun;
    this.lightDirection=new THREE.Vector3(...WORLD.sunDirection).normalize();

  }

  setFacadeMaterials(facadeMaterials) {
    this.facadeMaterials = facadeMaterials;
  }

  /** Переправа через Волгу: два причала и паром, который ходит между берегами. */
  buildFerry() {
    this.ferryPiers = [];
    this.ferry = null;
    const crossing = this.poi.bridge?.crossing;
    if (!Array.isArray(crossing) || crossing.length !== 2) return;
    const a = { x: crossing[0][0], z: crossing[0][1] };
    const b = { x: crossing[1][0], z: crossing[1][1] };
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (length < 60) return;
    const dirX = dx / length;
    const dirZ = dz / length;
    const angle = Math.atan2(dirX, dirZ);
    const deckY = this.waterLevel + 0.05; // палуба парома над водой: корпус в воде, настил ~1 м над уровнем
    const pierDeckY = this.waterLevel + 1.2;
    const shoreA = this.terrain.sampleHeight(a.x, a.z);
    const shoreB = this.terrain.sampleHeight(b.x, b.z);
    const pierA = { x: a.x + dirX * 7, z: a.z + dirZ * 7, y: pierDeckY };
    const pierB = { x: b.x - dirX * 7, z: b.z - dirZ * 7, y: pierDeckY };
    const woodMaterial = new THREE.MeshStandardMaterial({ map: makePlankTexture(10), roughness: 0.9 });
    const darkWood = new THREE.MeshStandardMaterial({ color: 0x4f4230, roughness: 0.95 });
    const metalMaterial = new THREE.MeshStandardMaterial({ color: 0x3c4148, roughness: 0.55, metalness: 0.5 });
    const whiteMaterial = new THREE.MeshStandardMaterial({ color: 0xd8d2c2, roughness: 0.8 });
    const glassMaterial = new THREE.MeshStandardMaterial({ color: 0x25333a, roughness: 0.25, metalness: 0.3 });

    // причалы
    const buildPier = (pier, bank, facing) => {
      const group = new THREE.Group();
      group.position.set(pier.x, pierDeckY, pier.z);
      const platform = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.28, 9), woodMaterial);
      platform.castShadow = true;
      platform.receiveShadow = true;
      const postMaterial = darkWood;
      for (const side of [-1, 1]) {
        for (const t of [-3.4, 0, 3.4]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.6, 6), postMaterial);
          post.position.set(side * 1.9, -1.3, t);
          group.add(post);
        }
      }
      // сходни к берегу
      const bankHeight = bank.y;
      const rampLength = Math.max(3, Math.min(16, Math.abs(pierDeckY - bankHeight) + 4));
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.2, rampLength), woodMaterial);
      const slope = Math.atan2(pierDeckY - bankHeight, rampLength);
      ramp.rotation.x = -slope * Math.cos(facing);
      ramp.position.set(0, (bankHeight - pierDeckY) / 2, 4.5 + rampLength / 2);
      group.add(platform, ramp);
      // столб с табличкой
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 3, 6), metalMaterial);
      pole.position.set(2.1, 1.5, 3.6);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.75, 0.08), whiteMaterial);
      sign.position.set(2.1, 2.7, 3.6);
      const signText = plaqueTextureForText(['ПЕРЕПРАВА']);
      const textMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 0.65), new THREE.MeshBasicMaterial({ map: signText, transparent: true }));
      textMesh.position.set(2.1, 2.7, 3.66);
      group.add(pole, sign, textMesh);
      this.scene.add(group);
      return group;
    };
    buildPier(pierA, { y: shoreA }, angle);
    buildPier(pierB, { y: shoreB }, angle);

    // паром
    const ferryGroup = new THREE.Group();
    ferryGroup.name = 'ferry';
    const hull = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.9, 13), darkWood);
    hull.position.y = -0.1;
    hull.castShadow = true;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(5, 0.2, 12.6), woodMaterial);
    deck.position.y = 0.45;
    deck.receiveShadow = true;
    deck.castShadow = true;
    ferryGroup.add(hull, deck);
    // борта
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.05, 12.6), metalMaterial);
      rail.position.set(side * 2.45, 1.05, 0);
      ferryGroup.add(rail);
    }
    // рубка
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.9, 3.2), whiteMaterial);
    cabin.position.set(0, 1.5, -4.2);
    cabin.castShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3, 0.15, 3.6), whiteMaterial);
    roof.position.set(0, 2.5, -4.2);
    const cabinWindow = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.7, 0.08), glassMaterial);
    cabinWindow.position.set(0, 1.7, -2.58);
    ferryGroup.add(cabin, roof, cabinWindow);
    // носовые сходни
    for (const side of [-1, 1]) {
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.16, 1.6), metalMaterial);
      ramp.position.set(0, 0.55, side * 6.6);
      ramp.rotation.x = side * 0.18;
      ferryGroup.add(ramp);
    }
    // ходовые огни
    for (const side of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffdca0, emissive: 0xffb84d, emissiveIntensity: 1.8 }));
      lamp.position.set(side * 2.3, 1.8, 3.6);
      ferryGroup.add(lamp);
    }
    ferryGroup.position.set(pierA.x, deckY + 0.4, pierA.z);
    ferryGroup.rotation.y = angle;
    this.scene.add(ferryGroup);

    const crossingDuration = clamp(length / 18, 12, 40);
    this.ferry = {
      group: ferryGroup,
      a, b, dirX, dirZ, length, angle,
      deckY: deckY + 0.4,
      start: { x: pierA.x, z: pierA.z },
      end: { x: pierB.x, z: pierB.z },
      side: 'a',
      moving: false,
      target: null,
      progress: 0,
      speed: length / crossingDuration,
      bob: 0,
    };
    const distanceTo = (pier, target) => (target ? Math.hypot(pier.x - target.x, pier.z - target.z) : Infinity);
    const rightRef = this.poi.voskresensky;
    const leftRef = this.poi.krestovozdvizhensky;
    const pierAIsRight = distanceTo(pierA, rightRef) <= distanceTo(pierB, rightRef);
    const rightPier = pierAIsRight ? pierA : pierB;
    const leftPier = pierAIsRight ? pierB : pierA;
    this.ferryPiers = [
      { side: pierAIsRight ? 'a' : 'b', x: rightPier.x, z: rightPier.z, y: pierDeckY, angle, anchorId: 'pereprava-right', bank: 'right' },
      { side: pierAIsRight ? 'b' : 'a', x: leftPier.x, z: leftPier.z, y: pierDeckY, angle, anchorId: 'pereprava-left', bank: 'left' },
    ];
    this.pierAnchors = {
      'pereprava-right': { x: rightPier.x, z: rightPier.z },
      'pereprava-left': { x: leftPier.x, z: leftPier.z },
    };
  }

  /** Отправляет паром к другому берегу. */
  sendFerry(targetSide) {
    const ferry = this.ferry;
    if (!ferry || ferry.moving) return false;
    if (ferry.side === targetSide) return false;
    ferry.moving = true;
    ferry.target = targetSide;
    return true;
  }

  /** Позиция палубы парома (куда встаёт игрок). */
  ferryDeckPosition() {
    const ferry = this.ferry;
    if (!ferry) return null;
    return {
      x: ferry.group.position.x,
      y: ferry.group.position.y + 0.35,
      z: ferry.group.position.z,
    };
  }

  updateFerry(dt) {
    const ferry = this.ferry;
    if (!ferry) return;
    if (ferry.moving && ferry.target) {
      ferry.progress += (ferry.speed * dt) / ferry.length;
      if (ferry.progress >= 1) {
        ferry.progress = 1;
        ferry.moving = false;
        ferry.side = ferry.target;
        ferry.target = null;
        ferry.progress = 0;
      }
    }
    const from = ferry.side === 'a' ? ferry.start : ferry.end;
    const to = ferry.side === 'a' ? ferry.end : ferry.start;
    const t = ferry.moving ? ferry.progress : 0;
    ferry.bob += dt;
    const x = from.x + (to.x - from.x) * t;
    const z = from.z + (to.z - from.z) * t;
    ferry.group.position.set(x, ferry.deckY + Math.sin(ferry.bob * 1.4) * 0.07, z);
  }

  /** Зелёные зоны: тёмные пятна травы поверх рельефа. */
  buildGreenery() {
    if (!this.greenPolygons.length) return;
    const positions = [];
    for (const item of this.greenPolygons) {
      if (item.t === 'grass') continue;
      const polygon = item.p;
      if (!Array.isArray(polygon) || polygon.length < 3) continue;
      const levels = polygon.map(([x, z]) => this.terrain.sampleHeight(x, z));
      const average = levels.reduce((sum, value) => sum + value, 0) / levels.length;
      const center = polygonCentroid(polygon);
      const base = positions.length / 3;
      positions.push(center[0], average + 0.08, center[1]);
      for (const [x, z] of polygon) positions.push(x, this.terrain.sampleHeight(x, z) + 0.08, z);
      for (let i = 0; i < polygon.length; i += 1) {
        const a = base + 1 + i;
        const b = base + 1 + ((i + 1) % polygon.length);
        positions.push(0, 0, 0);
        // индексы добавляем отдельно ниже
        void a;
        void b;
      }
    }
    // собираем отдельно, чтобы не путать позиции и индексы
    const geometryPositions = [];
    const indices = [];
    for (const item of this.greenPolygons) {
      if (item.t === 'grass') continue;
      const polygon = item.p;
      if (!Array.isArray(polygon) || polygon.length < 3) continue;
      const center = polygonCentroid(polygon);
      const centerY = this.terrain.sampleHeight(center[0], center[1]) + 0.09;
      const base = geometryPositions.length / 3;
      geometryPositions.push(center[0], centerY, center[1]);
      for (const [x, z] of polygon) {
        geometryPositions.push(x, this.terrain.sampleHeight(x, z) + 0.09, z);
      }
      for (let i = 0; i < polygon.length; i += 1) {
        indices.push(base, base + 1 + i, base + 1 + ((i + 1) % polygon.length));
      }
    }
    void positions;
    if (geometryPositions.length === 0) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(geometryPositions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({ color: 0x36502c, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.name = 'greenery';
    this.scene.add(mesh);
  }

  buildMonuments() {
    for (const def of this.monumentDefs) {
      const point = this.poi[def.id];
      if (!point) continue;
      // объект за пределами игровой площадки: пропускаем, чтобы не висел в пустоте
      if (point.inBounds === false) continue;
      if (point.x < this.bounds.minX || point.x > this.bounds.maxX || point.z < this.bounds.minZ || point.z > this.bounds.maxZ) continue;
      // основание — по ВЫСШЕЙ точке рельефа под пятном объекта, а не по центру:
      // иначе собор на склоне уходит в землю одной стороной и висит другой
      const footprint = def.model === 'cathedral' ? 21 : def.model === 'complex' ? 7 : 5;
      let minGround = Infinity;
      let maxGround = -Infinity;
      for (const radius of [0, footprint * 0.5, footprint]) {
        const steps = radius === 0 ? 1 : 8;
        for (let step = 0; step < steps; step += 1) {
          const angle = (step / steps) * Math.PI * 2;
          const sx = point.x + Math.cos(angle) * radius;
          const sz = point.z + Math.sin(angle) * radius;
          const height = this.terrain.sampleHeight(sx, sz);
          if (height < minGround) minGround = height;
          if (height > maxGround) maxGround = height;
        }
      }
      if (!Number.isFinite(maxGround)) maxGround = this.terrain.sampleHeight(point.x, point.z);
      const groundY = def.id === 'voskresensky' && this.cathedralGround ? this.cathedralGround.y : maxGround;
      let wall = null;
      if (def.model === 'plaque') {
        // The POI is the school centroid. Project from the street side,
        // otherwise the plaque ends up on the wall of an inner courtyard.
        wall = this.findNearestWall(def.id==='shitov' ? {x:-374.2,z:-445.3} : point);
      }
      const rotation = Number.isFinite(point.rot) ? point.rot : 0;
      const { group, model } = buildMonument(def, { x: point.x, z: point.z }, { groundY, wall, rotation });
      if (def.id==='voskresensky') {
        addCathedralTerrace(group, this.cathedralGround, this.terrain);
        for(const rect of model.userData.enclosure) {
          const polygon = [[-1,-1],[-1,1],[1,1],[1,-1]].map(([u,v]) =>
            sitePoint(this.cathedralGround, rect.x+u*rect.w/2, rect.z+v*rect.d/2));
          const minX=Math.min(...polygon.map(p=>p[0])),maxX=Math.max(...polygon.map(p=>p[0]));
          const minZ=Math.min(...polygon.map(p=>p[1])),maxZ=Math.max(...polygon.map(p=>p[1]));
          this.colliders.push({polygon,bounds:{minX,maxX,minZ,maxZ},padY:groundY,floors:1});
        }
        this.colliderGrid=new ColliderGrid(this.colliders);
      }
      if (def.model === 'cathedral' && def.id !== 'voskresensky') {
        // холм под собором + каменная площадка: собор не висит и не утопает
        const hillBottom = Math.max(minGround - 1.2, groundY - 6);
        const hillHeight = groundY - hillBottom;
        const hill = new THREE.Mesh(
          new THREE.CylinderGeometry(11.5, 16, hillHeight, 32),
          new THREE.MeshStandardMaterial({ color: 0x68764f, roughness: 1 }),
        );
        hill.position.set(point.x, hillBottom + hillHeight / 2, point.z);
        hill.receiveShadow = true;
        hill.castShadow = true;
        this.scene.add(hill);
        const pad = new THREE.Mesh(
          new THREE.BoxGeometry(27, 0.5, 17),
          new THREE.MeshStandardMaterial({ color: 0xafa895, roughness: 0.95 }),
        );
        pad.position.set(point.x, groundY - 0.2, point.z);
        pad.rotation.y = rotation;
        pad.receiveShadow = true;
        this.scene.add(pad);
        // фундаментная терраса: собор и звонница не висят над склоном
        const plinth = new THREE.Mesh(
          new THREE.BoxGeometry(def.id==='voskresensky'?42:38, 2.2, def.id==='voskresensky'?39:30),
          new THREE.MeshStandardMaterial({ color: 0xa39a88, roughness: 0.97 }),
        );
        plinth.position.set(point.x, groundY - 1.0, point.z-(def.id==='voskresensky'?1.5:0));
        plinth.rotation.y = rotation;
        plinth.receiveShadow = true;
        plinth.castShadow = true;
        this.scene.add(plinth);
      }
      // если доска на стене — ставим её по стене, а не в точке POI
      if (def.model === 'plaque' && wall) {
        group.position.set(wall.x, wall.y, wall.z);
      }
      this.scene.add(group);
      const label = createNameLabel(def.name);
      label.position.set(group.position.x, group.position.y + this.labelHeight(def), group.position.z);
      this.scene.add(label);
      this.labels.push({ sprite: label, position: label.position.clone(), id: def.id });
      const monument = {
        id: def.id,
        def,
        group,
        position: { x: group.position.x, y: group.position.y, z: group.position.z },
        radius: def.id === 'voskresensky' ? 19 : def.model === 'cathedral' ? 9 : 4.4,
        label,
        bouquets: 0,
      };
      this.monuments.push(monument);
    }
  }

  labelHeight(def) {
    switch (def.model) {
      case 'cathedral':
        return def.id === 'voskresensky' ? 35 : 26;
      case 'statue':
        return 11.5;
      case 'stele':
        return 9.5;
      case 'afghan':
        return 8.5;
      case 'obelisk':
      case 'complex':
        return 12.5;
      case 'sign-wall':
        return 5.2;
      case 'eternal-flame':
        return 4.2;
      case 'bust':
        return 4.6;
      case 'plaque':
        return 4.4;
      default:
        return 4.6;
    }
  }

  findNearestWall(point) {
    let best = null;
    let bestDistSq = 60 * 60;
    for (const collider of this.colliders) {
      if (!collider.polygon || collider.polygon.length < 3) continue;
      const { minX, maxX, minZ, maxZ } = collider.bounds;
      if (point.x < minX - 60 || point.x > maxX + 60 || point.z < minZ - 60 || point.z > maxZ + 60) continue;
      const [cx, cz] = polygonCentroid(collider.polygon);
      for (let i = 0; i < collider.polygon.length; i += 1) {
        const a = collider.polygon[i];
        const b = collider.polygon[(i + 1) % collider.polygon.length];
        const [px, pz] = closestPointOnSegment(point.x, point.z, a[0], a[1], b[0], b[1]);
        const d = dist2(point.x, point.z, px, pz);
        if (d < bestDistSq) {
          bestDistSq = d;
          let nx = px - cx;
          let nz = pz - cz;
          const length = Math.hypot(nx, nz) || 1;
          nx /= length;
          nz /= length;
          const groundY = this.terrain.sampleHeight(px, pz);
          best = {
            x: px + nx * 0.18,
            y: groundY + 2.5,
            z: pz + nz * 0.18,
            angle: Math.atan2(nx, nz),
          };
        }
      }
    }
    return best;
  }

  buildNPCs() {
    const anchors = {};
    for (const [id, point] of Object.entries(this.poi)) {
      if (id === 'bridge') continue;
      if (point?.inBounds === false) continue;
      anchors[id] = point;
    }
    for (const monument of this.monuments) {
      anchors[monument.id] = monument.position;
    }
    Object.assign(anchors, this.pierAnchors || {});
    if (!anchors.spawn) {
      const first = this.monuments[0];
      anchors.spawn = first ? first.position : { x: 0, z: 0 };
    }
    this.npcs = spawnNPCs(this.npcDefs, { world: this, anchors });
    // прохожие-наполнение: без имён и квестов
    const walkers = [];
    // прохожие гуляют по тротуарам, а не по проезжей части
    const roadPoints = [];
    for (const point of this.sidewalkPoints || []) {
      // отступаем от бордюра к внешнему краю тротуара
      const px = point.x + (point.nx || 0) * 1.6;
      const pz = point.z + (point.nz || 0) * 1.6;
      if (this.isOnRoad(px, pz)) continue;
      roadPoints.push([px, pz]);
    }
    if (roadPoints.length === 0) {
      for (const road of this.city.roads || []) {
        for (const point of road.p || []) roadPoints.push(point);
      }
    }
    const random = mulberry32(9911);
    const nearRoadPoints = roadPoints.filter((point) => {
      const spawn = this.poi.spawn;
      return !spawn || Math.hypot(point[0] - spawn.x, point[1] - spawn.z) < 420;
    });
    const ambientCount = 29;
    for (let i = 0; i < ambientCount && roadPoints.length > 0; i += 1) {
      const pool = i < 18 && nearRoadPoints.length > 0 ? nearRoadPoints : roadPoints;
      const point = pool[Math.floor(random() * pool.length)];
      const x = point[0] + (random() - 0.5) * 3;
      const z = point[1] + (random() - 0.5) * 3;
      if (!this.isWalkable(x, z)) continue;
      if (this.isOnRoad(x, z)) continue;
      const def = {
        id: 'walker-' + i,
        name: '',
        role: '',
        anchor: 'spawn',
        ambient: true,
        look: {
          gender: random() < 0.5 ? 'f' : 'm',
          coat: [0x4a5568, 0x6b3f45, 0x3f5a48, 0x8a7a5a, 0x2f3a45, 0x7a4a4a][Math.floor(random() * 6)],
          hair: [0x2b2119, 0x4a3524, 0x1d1a17, 0x6a6a6a][Math.floor(random() * 4)],
          hat: ['none', 'cap', 'scarf'][Math.floor(random() * 3)],
        },
        idle: [],
        dialogue: [],
      };
      const npc = new NPC(def, { world: this, position: { x, z }, index: 100 + i });
      walkers.push(npc);
    }
    this.ambientRoadPoints = roadPoints;
    this.ambientCells = new Map();
    for (const point of roadPoints) {
      const key = `${Math.floor(point[0] / 100)}:${Math.floor(point[1] / 100)}`;
      if (!this.ambientCells.has(key)) this.ambientCells.set(key, []);
      this.ambientCells.get(key).push(point);
    }
    for (const walker of walkers) {
      walker.stream = { fade: 1 };
      walker.baseScale = 1;
    }
    this.ambientWalkers = walkers;
    this.npcs = this.npcs.concat(walkers);
    for (const npc of this.npcs) this.scene.add(npc.group);
  }

  /** Мини-вокзал у стартовой точки: вывеска, скамейка и стенд с маршрутом. */
  buildSpawnArea() {
    const spawn = this.poi.spawn;
    if (!this.isUsableSpawnPoint(spawn)) return;
    const groundY = this.sampleHeight(spawn.x, spawn.z);
    const group = new THREE.Group();
    group.name = 'spawn-area';
    group.position.set(spawn.x, groundY, spawn.z);

    const canvasTexture = (lines, width, height, bg = '#1b2118') => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = '#c9a86a';
      ctx.lineWidth = 8;
      ctx.strokeRect(6, 6, width - 12, height - 12);
      ctx.fillStyle = '#efe7d6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const step = height / (lines.length + 0.6);
      lines.forEach((line, index) => {
        const isTitle = index === 0;
        ctx.font = `${isTitle ? 700 : 500} ${isTitle ? Math.round(step * 0.62) : Math.round(step * 0.42)}px Georgia, serif`;
        ctx.fillStyle = isTitle ? '#e8c985' : '#e6dfcf';
        ctx.fillText(line, width / 2, step * 0.8 + index * step);
      });
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      return texture;
    };

    const woodMaterial = new THREE.MeshStandardMaterial({ color: 0x6b543a, roughness: 0.9 });
    const metalMaterial = new THREE.MeshStandardMaterial({ color: 0x3b4145, roughness: 0.6, metalness: 0.5 });

    // вывеска «Автовокзал»
    const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.6, 6), metalMaterial);
    signPost.position.set(3.4, 1.3, 2.6);
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 1.15, 0.1),
      new THREE.MeshStandardMaterial({ map: canvasTexture(['АВТОВОКЗАЛ', 'проспект 50-летия Победы, 10'], 768, 320), roughness: 0.7 }),
    );
    sign.position.set(3.4, 2.15, 2.6);
    sign.rotation.y = -0.5;

    // стенд с маршрутом
    const nearest = [...this.monuments]
      .sort((a, b) => Math.hypot(a.position.x - spawn.x, a.position.z - spawn.z) - Math.hypot(b.position.x - spawn.x, b.position.z - spawn.z))
      .slice(0, 4);
    const routeLines = ['МАРШРУТ ПРОГУЛКИ', ...nearest.map((monument, index) => `${index + 1}. ${monument.def.name}`)];
    const boardPostLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.9, 6), metalMaterial);
    boardPostLeft.position.set(-3.2, 0.95, 2.2);
    const boardPostRight = boardPostLeft.clone();
    boardPostRight.position.x = -1.2;
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(2.5, 1.5, 0.1),
      new THREE.MeshStandardMaterial({ map: canvasTexture(routeLines, 768, 480), roughness: 0.75 }),
    );
    board.position.set(-2.2, 1.9, 2.2);
    board.rotation.y = 0.55;

    // скамейка
    const bench = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2, 0.1, 0.55), woodMaterial);
    seat.position.y = 0.5;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2, 0.55, 0.08), woodMaterial);
    back.position.set(0, 0.82, -0.26);
    bench.add(seat, back);
    for (const side of [-0.85, 0.85]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.5), woodMaterial);
      leg.position.set(side, 0.25, 0);
      bench.add(leg);
    }
    bench.position.set(0.2, 0, -3.2);
    bench.rotation.y = Math.PI;

    group.add(signPost, sign, boardPostLeft, boardPostRight, board, bench);
    group.traverse((child) => {
      if (child.isMesh) child.castShadow = true;
    });
    this.scene.add(group);
    this.spawnArea = group;
  }

  /** Стартовая позиция игрока: точка у мини-вокзала из poi.json, иначе старая логика. */
  spawnPoint() {
    const spawn = this.poi.spawn;
    if (this.isUsableSpawnPoint(spawn)) {
      const [x, z] = this.resolveCollision(spawn.x, spawn.z, 0.6);
      const name = this.poi.spawnName || spawn.spawnName || DEFAULT_SPAWN_NAME;
      return { x, z, yaw: Number.isFinite(spawn.rot) ? spawn.rot : 0, name };
    }
    const name = this.poi.spawnName || DEFAULT_SPAWN_NAME;
    for (const monument of this.monuments) {
      const [x, z] = this.resolveCollision(monument.position.x + 8, monument.position.z + 8, 0.6);
      return { x, z, yaw: 0, name };
    }
    return { x: 0, z: 0, yaw: 0, name };
  }

  /** Годна ли точка спавна из poi.json: конечные координаты, в границах карты, не помечена как вне bounds. */
  isUsableSpawnPoint(spawn) {
    if (!spawn || typeof spawn !== 'object') return false;
    if (spawn.inBounds === false) return false;
    if (!Number.isFinite(spawn.x) || !Number.isFinite(spawn.z)) return false;
    const bounds = this.bounds;
    if (!bounds) return true;
    return spawn.x >= bounds.minX && spawn.x <= bounds.maxX && spawn.z >= bounds.minZ && spawn.z <= bounds.maxZ;
  }

  /** Посадка деревьев, если в данных их мало: вдоль дорог и в парках. */
  generateProceduralTrees(maxTrees) {
    const trees = [];
    const random = mulberry32(20260509);
    const tryAdd = (x, z, scale) => {
      if (trees.length >= maxTrees) return;
      if (!this.isWalkable(x, z)) return;
      if (this.terrain.sampleHeight(x, z) < this.waterLevel + 0.2) return;
      trees.push([Math.round(x * 10) / 10, Math.round(z * 10) / 10, Math.round(scale * 100) / 100]);
    };
    for (const road of this.city.roads || []) {
      const points = road.p;
      if (!Array.isArray(points) || points.length < 2) continue;
      for (let i = 0; i < points.length - 1; i += 1) {
        const [ax, az] = points[i];
        const [bx, bz] = points[i + 1];
        const length = Math.hypot(bx - ax, bz - az);
        if (length < 8) continue;
        const nx = (bz - az) / length;
        const nz = -(bx - ax) / length;
        for (let t = 4; t < length; t += 15) {
          const x = ax + ((bx - ax) * t) / length;
          const z = az + ((bz - az) * t) / length;
          for (const side of [-1, 1]) {
            const offset = (road.w || 5) / 2 + 3.4 + random() * 1.6;
            if (random() < 0.42) continue;
            tryAdd(x + nx * offset * side, z + nz * offset * side, 0.85 + random() * 0.4);
          }
        }
      }
    }
    for (const item of this.greenPolygons) {
      if (item.t === 'grass') continue;
      const polygon = item.p;
      const bounds = polygon.reduce((acc, [x, z]) => ({
        minX: Math.min(acc.minX, x), maxX: Math.max(acc.maxX, x),
        minZ: Math.min(acc.minZ, z), maxZ: Math.max(acc.maxZ, z),
      }), { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity });
      const area = Math.abs((bounds.maxX - bounds.minX) * (bounds.maxZ - bounds.minZ));
      const count = Math.min(90, Math.floor(area / 260));
      for (let i = 0; i < count && trees.length < maxTrees; i += 1) {
        const x = bounds.minX + random() * (bounds.maxX - bounds.minX);
        const z = bounds.minZ + random() * (bounds.maxZ - bounds.minZ);
        tryAdd(x, z, 0.9 + random() * 0.5);
      }
    }
    return trees;
  }

  /** Высота земли под ногами: площадка дома (если точка на ней), иначе рельеф/дорога. */
  sampleHeight(x, z) {
    if (!this.terrain) return 0;
    const site=this.cathedralGround;
    if (site) {
      const c=Math.cos(site.rotation), s=Math.sin(site.rotation);
      const lx=c*(x-site.x)-s*(z-site.z), lz=s*(x-site.x)+c*(z-site.z);
      if ((Math.abs(lx)<=21.45 && lz>=-22.3 && lz<=18.3)
        || (Math.abs(lx)<=2.33 && lz>=-26.6 && lz< -22.3)) return site.y+.14;
    }
    // Physics and the visible terrain share the same triangulated surface.
    const base = this.terrain.meshHeightAt(x, z);
    const road = this.terrain.roadSurfaceAt?.(x, z);
    const walk = this.terrain.walkIndex?.offsetAt(x, z, base) || 0;
    return Math.max(base + walk, Number.isFinite(road) ? road : base);
  }

  /** Находится ли точка на проезжей части (по дорожной маске рельефа). */
  isOnRoad(x, z) {
    if (this.terrain?.roadExactAt) return this.terrain.roadExactAt(x, z);
    return Number.isFinite(this.terrain?.roadSurfaceAt?.(x, z));
  }

  /** Потоковое население: прохожие исчезают за спиной и появляются впереди. */
  updateStreaming(dt, playerPosition, camYaw = 0) {
    try {
      this.updateStreamingUnsafe(dt, playerPosition, camYaw);
    } catch (error) {
      if (!this._streamErrorLogged) {
        this._streamErrorLogged = true;
        console.error('Потоковый слой: ошибка (игровой цикл продолжает работать)', error);
        setTimeout(() => { this._streamErrorLogged = false; }, 3000);
      }
    }
  }

  updateStreamingUnsafe(dt, playerPosition, camYaw = 0) {
    const fx = -Math.sin(camYaw);
    const fz = -Math.cos(camYaw);
    const cx = Math.floor(playerPosition.x / 100), cz = Math.floor(playerPosition.z / 100);
    const cellKey = `${cx}:${cz}`;
    if (this.ambientCellKey !== cellKey) {
      this.ambientCellKey = cellKey;
      this.ambientLocal = [];
      for (let x = cx - 2; x <= cx + 2; x++) for (let z = cz - 2; z <= cz + 2; z++)
        this.ambientLocal.push(...(this.ambientCells?.get(`${x}:${z}`) || []));
    }
    const points = this.ambientLocal || this.ambientRoadPoints || [];
    for (const walker of this.ambientWalkers || []) {
      const state = walker.stream;
      if (!state) continue;
      const dx = walker.position.x - playerPosition.x;
      const dz = walker.position.z - playerPosition.z;
      const dist = Math.hypot(dx, dz);
      const dot = (dx / (dist || 1)) * fx + (dz / (dist || 1)) * fz;
      const shouldLeave = dist > 150 || (dist > 100 && dot < -0.15);
      if (shouldLeave && state.fade > 0) {
        state.fade = Math.max(0, state.fade - dt / 0.7);
      } else if (!shouldLeave && state.fade < 1) {
        state.fade = Math.min(1, state.fade + dt / 1.1);
      }
      if (state.fade <= 0.001) {
        // переставить впереди по ходу движения, вне поля зрения
        let placed = false;
        for (let attempt = 0; attempt < 30 && !placed; attempt += 1) {
          const point = points[Math.floor(Math.random() * points.length)];
          if (!point) break;
          const px = point[0] + (Math.random() - 0.5) * 10;
          const pz = point[1] + (Math.random() - 0.5) * 10;
          const ddx = px - playerPosition.x;
          const ddz = pz - playerPosition.z;
          const d = Math.hypot(ddx, ddz);
          const dp = (ddx / (d || 1)) * fx + (ddz / (d || 1)) * fz;
          if (d > 45 && d < 150 && dp > 0.05 && this.isWalkable(px, pz)) {
            walker.anchor = { x: px, z: pz };
            walker.target = { x: px, z: pz };
            walker.state = 'idle';
            walker.timer = 0.5;
            walker.position.set(px, this.sampleHeight(px, pz), pz);
            state.fade = 0.02;
            placed = true;
          }
        }
        if (!placed) {
          // запасной вариант: любая точка дороги рядом, чтобы город не пустел
          for (let attempt = 0; attempt < 20 && !placed; attempt += 1) {
            const point = points[Math.floor(Math.random() * points.length)];
            if (!point) break;
            const px = point[0] + (Math.random() - 0.5) * 12;
            const pz = point[1] + (Math.random() - 0.5) * 12;
            const d = Math.hypot(px - playerPosition.x, pz - playerPosition.z);
            if (d > 25 && d < 160 && this.isWalkable(px, pz)) {
              walker.anchor = { x: px, z: pz };
              walker.target = { x: px, z: pz };
              walker.state = 'idle';
              walker.timer = 0.5;
              walker.position.set(px, this.sampleHeight(px, pz), pz);
              state.fade = 0.02;
              placed = true;
            }
          }
        }
        if (!placed) state.fade = 1;
      }
      walker.group.scale.setScalar(Math.max(0.01, state.fade));
      // дальних прохожих не рисуем вообще — город остаётся живым рядом с игроком
      walker.group.visible = state.fade > 0.05 && dist < 140;
      this.setNpcShadow(walker, dist < 42);
    }
    if (this.traffic) this.traffic.update(dt, playerPosition, camYaw, this.vehiclePhysics);
  }

  setNpcShadow(npc, enabled) {
    if (npc.shadowEnabled === enabled) return;
    npc.shadowEnabled = enabled;
    npc.group.traverse(child => { if (child.isMesh) child.castShadow = enabled; });
  }

  /** Находится ли точка в воде (Волга и другие водоёмы). */
  isWaterAt(x, z) {
    for (const polygon of this.waterPolygons || []) {
      if (!Array.isArray(polygon) || polygon.length < 3) continue;
      let inside = false;
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
        const [xi, zi] = polygon[i];
        const [xj, zj] = polygon[j];
        if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
      }
      if (inside) return true;
    }
    return false;
  }

  /** Стоит ли точка внутри здания. */
  vehicleClear(x,z,yaw) {
    for(const offset of [-1.22,0,1.22]) {
      const a=x+offset*Math.sin(yaw), b=z+offset*Math.cos(yaw);
      const [rx,rz]=this.resolveCollision(a,b,.92);
      if(Math.hypot(rx-a,rz-b)>.01 || this.isWaterAt(a,b) || this.isPointBlocked(a,b)) return false;
    }
    return true;
  }

  isPointBlocked(x, z, radius = 0.6) {
    const colliders = this.colliderGrid ? this.colliderGrid.query(x, z, radius + 2) : [];
    for (const collider of colliders) {
      if (pointInPolygon(x, z, collider.polygon)) return true;
    }
    return false;
  }

  /** Ближайшая свободная точка рядом (если персонаж застрял). */
  findFreePoint(x, z, radius = 0.6) {
    if (!this.isPointBlocked(x, z, radius)) return [x, z];
    for (let ring = 1; ring <= 12; ring += 1) {
      const distance = ring * 2.5;
      for (let step = 0; step < 16; step += 1) {
        const angle = (step / 16) * Math.PI * 2;
        const px = x + Math.cos(angle) * distance;
        const pz = z + Math.sin(angle) * distance;
        if (!this.isPointBlocked(px, pz, radius) && !this.isWaterAt(px, pz)) return [px, pz];
      }
    }
    return [x, z];
  }

  /** Выталкивает круг из зданий, воды и границ карты. */
  resolveCollision(x, z, radius) {
    let rx = x;
    let rz = z;
    const colliders = this.colliderGrid ? this.colliderGrid.query(rx, rz, radius + 2) : [];
    for (let iteration = 0; iteration < 3; iteration += 1) {
      let pushed = false;
      for (const collider of colliders) {
        const result = this.pushOut(rx, rz, radius, collider);
        if (result) {
          rx = result[0];
          rz = result[1];
          pushed = true;
        }
      }
      if (!pushed) break;
    }
    {
      for (const polygon of this.allowWater ? [] : this.waterPolygons) {
        if (pointInPolygon(rx, rz, polygon)) {
          // выталкиваем к берегу: ищем ближайшую точку контура
          let bestDist = Infinity;
          let bestPoint = null;
          for (let i = 0; i < polygon.length; i += 1) {
            const a = polygon[i];
            const b = polygon[(i + 1) % polygon.length];
            const [px, pz] = closestPointOnSegment(rx, rz, a[0], a[1], b[0], b[1]);
            const d = dist2(rx, rz, px, pz);
            if (d < bestDist) {
              bestDist = d;
              bestPoint = [px, pz];
            }
          }
          if (bestPoint) {
            const dx = rx - bestPoint[0];
            const dz = rz - bestPoint[1];
            const length = Math.hypot(dx, dz) || 1;
            rx = bestPoint[0] + (dx / length) * (radius + 0.4);
            rz = bestPoint[1] + (dz / length) * (radius + 0.4);
          }
          break;
        }
      }
    }
    rx = clamp(rx, this.bounds.minX + 12, this.bounds.maxX - 12);
    rz = clamp(rz, this.bounds.minZ + 12, this.bounds.maxZ - 12);
    return [rx, rz];
  }

  pushOut(x, z, radius, collider) {
    const polygon = collider.polygon;
    let closestX = 0;
    let closestZ = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < polygon.length; i += 1) {
      const a = polygon[i];
      const b = polygon[(i + 1) % polygon.length];
      const [px, pz] = closestPointOnSegment(x, z, a[0], a[1], b[0], b[1]);
      const d = dist2(x, z, px, pz);
      if (d < bestDistSq) {
        bestDistSq = d;
        closestX = px;
        closestZ = pz;
      }
    }
    const inside = pointInPolygon(x, z, polygon);
    if (!inside && bestDistSq >= radius * radius) return null;
    let nx = x - closestX;
    let nz = z - closestZ;
    const length = Math.hypot(nx, nz);
    if (length < 1e-4) {
      nx = 1;
      nz = 0;
    } else {
      nx /= length;
      nz /= length;
    }
    const clearance=inside ? -(radius+.06) : radius;
    return [closestX + nx * clearance, closestZ + nz * clearance];
  }

  isWalkable(x, z) {
    const colliders = this.colliderGrid ? this.colliderGrid.query(x, z, 0.5) : [];
    for (const collider of colliders) {
      const { minX, maxX, minZ, maxZ } = collider.bounds;
      if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
      if (pointInPolygon(x, z, collider.polygon)) return false;
    }
    for (const polygon of this.waterPolygons) {
      if (pointInPolygon(x, z, polygon)) return false;
    }
    return true;
  }

  getMonument(id) {
    return this.monuments.find((monument) => monument.id === id) || null;
  }

  /** Маркер цели: столб света и кольцо на земле. */
  setTarget(id) {
    this.targetId = id;
    const monument = this.getMonument(id);
    if (this.marker) {
      this.scene.remove(this.marker);
      this.marker = null;
    }
    if (!monument) return;
    const marker = new THREE.Group();
    marker.position.set(monument.position.x, monument.position.y, monument.position.z);
    const beamMaterial = new THREE.MeshBasicMaterial({
      color: 0xffd9a0,
      transparent: true,
      opacity: 0.06,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.85, 60, 10, 1, true), beamMaterial);
    beam.position.y = 30;
    const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xe8c985, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(monument.radius - 0.4, monument.radius, 40), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.12;
    marker.add(beam, ring);
    marker.userData = { beam, ring, beamMaterial, ringMaterial };
    this.scene.add(marker);
    this.marker = marker;
  }

  addFlowers(monumentId) {
    const monument = this.getMonument(monumentId);
    if (!monument) return;
    monument.bouquets += 1;
    addBouquetAt(monument.group, monument.bouquets - 1, monument.def.model === 'eternal-flame' ? 2.7 : 1.7);
  }

  /** Ближайший памятник к точке (для подсказок). */
  nearestMonument(position, maxDistance = 12) {
    let best = null;
    let bestDistSq = maxDistance * maxDistance;
    for (const monument of this.monuments) {
      const d = dist2(position.x, position.z, monument.position.x, monument.position.z);
      if (d < bestDistSq) {
        bestDistSq = d;
        best = monument;
      }
    }
    return best ? { monument: best, distance: Math.sqrt(bestDistSq) } : null;
  }

  update(dt, playerPosition, camYaw = 0) {
    if (playerPosition) this.facadeDetails?.update(playerPosition.x, playerPosition.z);
    this.cars?.updateVisibility(playerPosition);
    if (playerPosition) for (const npc of this.npcs) {
      if (npc.stream) continue;
      const distance = Math.hypot(npc.position.x - playerPosition.x, npc.position.z - playerPosition.z);
      npc.group.visible = distance < 140 || npc.talking;
      if (npc.label) npc.label.visible = distance < 28;
      this.setNpcShadow(npc, distance < 42);
    }
    this.vehiclePhysics?.stepParked(dt);
    this.updateStreaming(dt, playerPosition, camYaw);
    this.time += dt;
    this.trafficLights?.updateSignals(this.time);
    this.updateFerry(dt);
    if (this.water?.normalMap) {
      this.water.normalMap.offset.x += dt * 0.012;
      this.water.normalMap.offset.y += dt * 0.006;
    }
    // пламя
    for (const monument of this.monuments) {
      const flames = monument.group.userData.flames;
      if (!flames) continue;
      for (const flame of flames) {
        const flicker = 1 + Math.sin(this.time * 9 + flame.base) * 0.12 + Math.sin(this.time * 17.3) * 0.06;
        flame.flame.scale.set(1, flicker, 1);
        flame.flame.rotation.z = .1*Math.sin(this.time*5.7);
        flame.inner.scale.y = .62 + Math.sin(this.time * 13.7) * 0.12;
        if (flame.light) flame.light.intensity = 1.2 + Math.sin(this.time * 11) * 0.35;
      }
    }
    // маркер
    if (this.marker) {
      const { ring, ringMaterial, beamMaterial } = this.marker.userData;
      ring.rotation.z = this.time * 0.4;
      ringMaterial.opacity = 0.3 + Math.sin(this.time * 2.2) * 0.12;
      beamMaterial.opacity = 0.03 + Math.sin(this.time * 1.8) * 0.02;
    }
    // солнце следует за игроком (тени рядом)
    if (this.sun && playerPosition) {
      const grid = 144 / 2048;
      const x = Math.round(playerPosition.x / grid) * grid;
      const z = Math.round(playerPosition.z / grid) * grid;
      this.sun.target.position.set(x, playerPosition.y, z);
      this.sun.position.copy(this.lightDirection).multiplyScalar(155).add(this.sun.target.position);
      this.sun.target.updateMatrixWorld();
    }
    // небо/купол следуют за камерой, чтобы не было видно край сферы
    if (this.sky) this.sky.material.uniforms.skyTime.value = this.time;
    // подписи: показываем ближние
    for (const label of this.labels) {
      const distance = label.position.distanceTo(playerPosition);
      label.sprite.visible = distance < 140 && label.id!=='voskresensky';
      const scale = clamp(distance / 40, 0.5, 1.6);
      label.sprite.scale.set(2.4 * scale, 0.6 * scale, 1);
    }
  }
}
