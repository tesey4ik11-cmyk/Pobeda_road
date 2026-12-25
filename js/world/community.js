/** Детали городской среды: заборы школ и садов, детские площадки, кусты и клумбы. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { mulberry32, polygonBounds, pointInPolygon } from '../core/utils.js?v=2026-12-25-2';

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

export function buildCommunity({ amenities = [], buildings = [], terrain, greenery = [] } = {}) {
  const group = new THREE.Group();
  group.name = 'community';
  if (!terrain) return group;
  const random = mulberry32(4242);

  const fenceParts = [];
  const slideParts = [];
  const swingParts = [];
  const sandParts = [];

  for (const amenity of amenities) {
    if (amenity.type !== 'school' && amenity.type !== 'kindergarten') continue;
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
