/** Детали городской среды: заборы школ и садов, детские площадки, кусты и клумбы. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { schools, fenceRuns } from './school-boundaries.js?v=2026-12-28-25';
import { mulberry32, polygonBounds, pointInPolygon } from '../core/utils.js?v=2026-12-28-25';

function mergeGeometries(geometries) {
  const list = geometries.filter(Boolean);
  if (list.length === 0) return null;
  const attributeNames = ['position', 'normal', 'uv'];
  let vertexCount = 0;
  let indexCount = 0;
  for (const geometry of list) {
    vertexCount += geometry.attributes.position.count;
    indexCount += geometry.index ? geometry.index.count : geometry.attributes.position.count;
  }
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = [];
  let vertexOffset = 0;
  for (const geometry of list) {
    const position = geometry.attributes.position;
    const normal = geometry.attributes.normal;
    const uv = geometry.attributes.uv;
    positions.set(position.array, vertexOffset * 3);
    if (normal) normals.set(normal.array, vertexOffset * 3);
    if (uv) uvs.set(uv.array, vertexOffset * 2);
    if (geometry.index) {
      for (let i = 0; i < geometry.index.count; i += 1) indices.push(geometry.index.getX(i) + vertexOffset);
    } else {
      for (let i = 0; i < position.count; i += 1) indices.push(i + vertexOffset);
    }
    vertexOffset += position.count;
  }
  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  result.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  result.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  result.setIndex(indices);
  return result;
}

function box(width, height, depth, x, y, z, rotationY = 0) {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotationY);
  matrix.compose(new THREE.Vector3(x, y, z), quaternion, new THREE.Vector3(1, 1, 1));
  geometry.applyMatrix4(matrix);
  return geometry;
}

function cylinder(radiusTop, radiusBottom, height, x, y, z, segments = 10) {
  const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments);
  geometry.translate(x, y, z);
  return geometry;
}

function buildingCenter(building) {
  const polygon = building.p;
  let cx = 0;
  let cz = 0;
  for (const [x, z] of polygon) {
    cx += x;
    cz += z;
  }
  return [cx / polygon.length, cz / polygon.length];
}

function nearestBuilding(buildings, x, z, maxDistance = 90) {
  let best = null;
  for (const building of buildings) {
    if (!Array.isArray(building.p) || building.p.length < 3) continue;
    const [cx, cz] = buildingCenter(building);
    const distance = Math.hypot(cx - x, cz - z);
    if (!best || distance < best.distance) best = { building, cx, cz, distance };
  }
  return best && best.distance <= maxDistance ? best : null;
}

/** Забор по периметру прямоугольника с проёмом для входа. */
function fenceAround(bounds, terrain, gapSide = 'south') {
  const parts = [];
  const expand = 6.5;
  const minX = bounds.minX - expand;
  const maxX = bounds.maxX + expand;
  const minZ = bounds.minZ - expand;
  const maxZ = bounds.maxZ + expand;
  const step = 2.6;
  const height = 1.55;

  const edges = [
    { from: [minX, minZ], to: [maxX, minZ], side: 'south' },
    { from: [maxX, minZ], to: [maxX, maxZ], side: 'east' },
    { from: [maxX, maxZ], to: [minX, maxZ], side: 'north' },
    { from: [minX, maxZ], to: [minX, minZ], side: 'west' },
  ];

  for (const edge of edges) {
    const dx = edge.to[0] - edge.from[0];
    const dz = edge.to[1] - edge.from[1];
    const length = Math.hypot(dx, dz);
    if (length < 1) continue;
    const count = Math.max(1, Math.round(length / step));
    const gapStart = edge.side === gapSide ? Math.floor(count / 2) - 1 : -1;
    const gapEnd = edge.side === gapSide ? Math.floor(count / 2) + 1 : -1;
    const rotation = Math.atan2(dx, dz);
    for (let i = 0; i < count; i += 1) {
      if (i >= gapStart && i <= gapEnd) continue;
      const t0 = i / count;
      const t1 = (i + 1) / count;
      const ax = edge.from[0] + dx * t0;
      const az = edge.from[1] + dz * t0;
      const bx = edge.from[0] + dx * t1;
      const bz = edge.from[1] + dz * t1;
      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      const ground = terrain.sampleHeight(mx, mz);
      parts.push(box(0.1, height, 0.1, ax, ground + height / 2, az));
      // две перекладины между столбами
      const railLength = Math.hypot(bx - ax, bz - az);
      parts.push(box(0.06, 0.07, railLength, (ax + bx) / 2, ground + height * 0.82, (az + bz) / 2, rotation));
      parts.push(box(0.06, 0.07, railLength, (ax + bx) / 2, ground + height * 0.45, (az + bz) / 2, rotation));
    }
  }
  return parts;
}

/** Детская площадка: качели, горка, песочница, карусель. */
function playgroundParts(x, z, terrain, random) {
  const parts = [];
  const ground = terrain.sampleHeight(x, z);
  // качели: две опоры-буквы А и перекладина
  const swingRotation = random() * Math.PI;
  const swingLength = 3.6;
  for (const offset of [-1.8, 1.8]) {
    const ox = x + Math.cos(swingRotation) * offset;
    const oz = z + Math.sin(swingRotation) * offset;
    const y = terrain.sampleHeight(ox, oz);
    parts.push(box(0.12, 2.3, 0.12, ox, y + 1.15, oz));
    parts.push(box(0.12, 2.3, 0.12, ox + 0.7, y + 1.15, oz + 0.3));
  }
  parts.push(box(0.1, 0.12, swingLength, x + 0.35, ground + 2.2, z + 0.15, swingRotation));
  // горка: площадка, лестница, скат
  const slideX = x + 3.2;
  const slideZ = z + 1.2;
  const slideY = terrain.sampleHeight(slideX, slideZ);
  parts.push(box(1.2, 0.12, 1.2, slideX, slideY + 0.9, slideZ));
  parts.push(box(0.1, 0.9, 0.1, slideX - 0.5, slideY + 0.45, slideZ - 0.5));
  parts.push(box(0.1, 0.9, 0.1, slideX + 0.5, slideY + 0.45, slideZ - 0.5));
  parts.push(box(0.8, 0.1, 2.6, slideX, slideY + 0.55, slideZ + 1.6, -0.35));
  // песочница
  const sandX = x - 2.6;
  const sandZ = z + 2.2;
  const sandY = terrain.sampleHeight(sandX, sandZ);
  for (const [dx, dz, w, d] of [[0, -1.1, 2.4, 0.18], [0, 1.1, 2.4, 0.18], [-1.1, 0, 0.18, 2.2], [1.1, 0, 0.18, 2.2]]) {
    parts.push(box(w, 0.28, d, sandX + dx, sandY + 0.14, sandZ + dz));
  }
  // карусель
  const carouselX = x + 1.2;
  const carouselZ = z + 4.2;
  const carouselY = terrain.sampleHeight(carouselX, carouselZ);
  parts.push(cylinder(1.1, 1.1, 0.12, carouselX, carouselY + 0.35, carouselZ, 16));
  parts.push(cylinder(0.08, 0.08, 0.6, carouselX, carouselY + 0.3, carouselZ, 8));
  return parts;
}

/** Кусты и клумбы в парках. */
function parkDetails(greenery, terrain, random) {
  const bushes = [];
  const flowers = [];
  for (const polygon of greenery || []) {
    const points = Array.isArray(polygon) ? polygon : polygon?.p;
    if (!Array.isArray(points) || points.length < 3) continue;
    const bounds = polygonBounds(points);
    const area = (bounds.maxX - bounds.minX) * (bounds.maxZ - bounds.minZ);
    if (area < 500) continue;
    const count = Math.min(18, Math.max(4, Math.round(area / 2500)));
    for (let i = 0; i < count; i += 1) {
      const x = bounds.minX + random() * (bounds.maxX - bounds.minX);
      const z = bounds.minZ + random() * (bounds.maxZ - bounds.minZ);
      const y = terrain.sampleHeight(x, z);
      const scale = 0.7 + random() * 0.9;
      if (!pointInPolygon(x,z,points) || terrain.roadExactAt?.(x,z) || terrain.onArtery?.(x,z,scale)) continue;
      const geometry = new THREE.IcosahedronGeometry(scale, 0);
      geometry.scale(1, 0.8, 1);
      geometry.translate(x, y + scale * 0.55, z);
      bushes.push(geometry);
      if (random() < 0.3) {
        const flowerGeometry = new THREE.IcosahedronGeometry(0.22 + random() * 0.12, 0);
        flowerGeometry.translate(x + 0.8, y + 0.35, z + 0.4);
        flowers.push(flowerGeometry);
      }
    }
  }
  return { bushes, flowers };
}

// Local axes follow the long wall of Шитова, 63. Keep the approach to the plaque open.
function schoolFence(terrain, six, barriers) {
  const parts=[];
  for(const [[x,z],[ex,ez]] of fenceRuns(schools[six?6:4])) {
    const count=Math.ceil(Math.hypot(ex-x,ez-z)/2.55);
    const dx=(ex-x)/count,dz=(ez-z)/count;
    const yaw=Math.atan2(dx,dz);
    for(let i=0;i<count;i++) {
      const px=x+i*dx,pz=z+i*dz;
      const y=terrain.meshHeightAt(px,pz),end=terrain.meshHeightAt(px+dx,pz+dz);
      const ox=Math.cos(yaw)*.05,oz=-Math.sin(yaw)*.05;
      const polygon=[[px+ox,pz+oz],[px+dx+ox,pz+dz+oz],
        [px+dx-ox,pz+dz-oz],[px-ox,pz-oz]];
      barriers.push({polygon,bounds:polygonBounds(polygon),padY:Math.min(y,end),
        topY:Math.max(y,end)+1.64,floors:1,schoolFence:six?6:4});
      for(let j=0;j<=10;j++) {
        if(j===0 && i>0) continue;
        const t=j/10,post=j===0||j===10;
        const w=post?.078:.025;
        parts.push(box(w,post?1.64:1.36,w,px+t*dx,y+t*(end-y)+.81,pz+t*dz,yaw));
      }
      for(const h of [.3,1.35]) {
        const rail=new THREE.BoxGeometry(.045,.056,Math.hypot(dx,dz,end-y));
        rail.rotateX(-Math.atan2(end-y,Math.hypot(dx,dz))).rotateY(yaw);
        parts.push(rail.translate(px+dx/2,(y+end)/2+h,pz+dz/2));
      }
    }
  }
  return parts;
}

export function buildCommunity({ amenities = [], buildings = [], terrain, greenery = [], detailedArea = () => false } = {}) {
  const group = new THREE.Group();
  group.name = 'community';
  group.userData.barriers=[];
  if (!terrain) return group;
  const random = mulberry32(4242);

  const fenceParts = [];
  const slideParts = [];
  const swingParts = [];
  const sandParts = [];

  for (const amenity of amenities) {
    if (amenity.type !== 'school' && amenity.type !== 'kindergarten') continue;
    if (amenity.type === 'kindergarten' && detailedArea(amenity.x, amenity.z)) continue;
    if (amenity.type==='school' && /№\s*[46]$/.test(amenity.name)) {
      const six=amenity.name.endsWith('6');
      fenceParts.push(...schoolFence(terrain,six,group.userData.barriers));
      const entry=new THREE.Group();
      entry.name=six?'Школа № 6':'Школа № 4';
      function panel(w,h,d,x,y,z,color) {
        const part=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color}));
        part.position.set(x,y,z);
        part.castShadow=part.receiveShadow=true;
        entry.add(part);
      }
      panel(4.85,3.38,.54,0,1.69,0,0xd3cbb0);
      panel(4.95,.16,2.1,0,3.32,.68,0x535e62);
      panel(4.86,.18,2.1,0,.09,.7,0xa6a19b);
      for(const s of [-1,1]){
        panel(1.02,2.56,.12,s*.54,1.43,.31,0x39464b);
        panel(.81,1.51,.1,s*.54,1.78,.39,0x748697);
        panel(.084,.41,.09,s*.14,1.34,.49,0xc0c3bf);
      }
      const [x,z,nx,nz]=six?[-815.7,126.5,.804,.594]:[-385.1,-437.6,.574,-.819];
      entry.position.set(x,terrain.meshHeightAt(x,z),z);
      entry.rotation.y=Math.atan2(nx,nz);
      const panelCanvas=document.createElement('canvas');
      panelCanvas.width=768;panelCanvas.height=96;
      const ctx=panelCanvas.getContext('2d');
      ctx.fillStyle='#194276';ctx.fillRect(0,0,768,96);
      ctx.textAlign='center';ctx.font='bold 62px Arial';ctx.fillStyle='#fff';
      ctx.fillText(entry.name.toUpperCase(),384,70);
      const map=new THREE.CanvasTexture(panelCanvas);
      map.colorSpace=THREE.SRGBColorSpace;
      const nameplate=new THREE.Mesh(new THREE.PlaneGeometry(4.95,.62),new THREE.MeshStandardMaterial({map}));
      nameplate.position.set(0,3.32,1.75);
      entry.add(nameplate);
      for(const s of [-1,1]){
        panel(.1,3.18,.1,2.21*s,1.64,1.48,0x41494e);
        panel(.98,2.15,.09,1.65*s,1.6,.31,0x536d78);
        for(const h of [.65,2.12]) panel(4.35,.055,.07,0,h,.42,0xbeb9ac);
      }
      if(six) {
        for(let i=0;i<15;i++){
          const d=i+.5, y=terrain.meshHeightAt(x+nx*d,z+nz*d);
          panel(3.7,.12,1,0,y-entry.position.y+.04,d,0xaaa79c);
          const corners=[[-1.85,i],[1.85,i],[1.85,i+1],[-1.85,i+1]]
            .map(([u,v])=>[x+nz*u+nx*v,z-nx*u+nz*v]);
          terrain.walkIndex.add(corners,0,y+.1);
        }
      }
      group.add(entry);
      continue;
    }
    const found = nearestBuilding(buildings, amenity.x, amenity.z, 110);
    if (found) {
      const bounds = polygonBounds(found.building.p);
      fenceParts.push(...fenceAround(bounds, terrain, 'south'));
      // площадка сбоку от здания
      const angle = Math.atan2(amenity.z - found.cz, amenity.x - found.cx) + 0.4;
      const px = found.cx + Math.cos(angle) * (Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) * 0.5 + 7);
      const pz = found.cz + Math.sin(angle) * (Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) * 0.5 + 16);
      const parts = playgroundParts(px, pz, terrain, random);
      slideParts.push(...parts);
    }
  }
  for (const amenity of amenities) {
    if (amenity.type !== 'playground') continue;
    if (detailedArea(amenity.x, amenity.z)) continue;
    slideParts.push(...playgroundParts(amenity.x, amenity.z, terrain, random));
  }

  const addMerged = (parts, color, roughness = 0.7) => {
    if (!parts.length) return;
    const geometry = mergeGeometries(parts);
    if (!geometry) return;
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.1 }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  addMerged(fenceParts, 0x3f5a45, 0.75);
  addMerged(slideParts, 0xb04a3a, 0.6);
  const { bushes, flowers } = parkDetails(greenery, terrain, random);
  addMerged(bushes, 0x3f6b45, 0.9);
  addMerged(flowers, 0xc86a8a, 0.8);
  return group;
}
