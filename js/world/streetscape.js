import { canopy } from './foliage.js?v=2026-12-29-28';
/** Уличная детализация: заборы частных домов, пешеходные переходы, таблички улиц. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { mulberry32, polygonBounds } from '../core/utils.js?v=2026-12-29-28';
import { isVictoryAvenue } from './avenue-layout.js?v=2026-12-29-28';

function mergeGeometries(geometries) {
  const list = geometries.filter(Boolean);
  if (list.length === 0) return null;
  let vertexCount = 0;
  for (const geometry of list) vertexCount += geometry.attributes.position.count;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = [];
  let offset = 0;
  for (const geometry of list) {
    positions.set(geometry.attributes.position.array, offset * 3);
    if (geometry.attributes.normal) normals.set(geometry.attributes.normal.array, offset * 3);
    if (geometry.attributes.uv) uvs.set(geometry.attributes.uv.array, offset * 2);
    if (geometry.index) {
      for (let i = 0; i < geometry.index.count; i += 1) indices.push(geometry.index.getX(i) + offset);
    } else {
      for (let i = 0; i < geometry.attributes.position.count; i += 1) indices.push(i + offset);
    }
    offset += geometry.attributes.position.count;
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
  matrix.compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotationY),
    new THREE.Vector3(1, 1, 1),
  );
  geometry.applyMatrix4(matrix);
  return geometry;
}

function centroid(polygon) {
  let x = 0;
  let z = 0;
  for (const point of polygon) {
    x += point[0];
    z += point[1];
  }
  return [x / polygon.length, z / polygon.length];
}

function roadPointCloud(roads) {
  const points = [];
  for (const road of roads) {
    for (const point of road.p || []) points.push(point);
  }
  return points;
}

/** Забор вдоль фасада частного дома: штакетник или металлические секции. */
function houseFence(building, roadPoints, terrain) {
  const polygon = building.p;
  if (!Array.isArray(polygon) || polygon.length < 3) return null;
  const [cx, cz] = centroid(polygon);
  const floors = Math.round(Number(building.f) || 2);
  if (floors > 2) return null;
  let best = null;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 5 || length > 60) continue;
    const mx = (a[0] + b[0]) / 2;
    const mz = (a[1] + b[1]) / 2;
    let distance = Infinity;
    for (const point of roadPoints) {
      const d = Math.hypot(point[0] - mx, point[1] - mz);
      if (d < distance) distance = d;
    }
    if (distance > 26) continue;
    if (!best || distance < best.distance) best = { a, b, mx, mz, distance, length };
  }
  if (!best) return null;

  const dx = best.b[0] - best.a[0];
  const dz = best.b[1] - best.a[1];
  const length = best.length || Math.hypot(dx, dz);
  let nx = -dz / length;
  let nz = dx / length;
  if ((best.mx - cx) * nx + (best.mz - cz) * nz < 0) {
    nx = -nx;
    nz = -nz;
  }
  const offset = 2.4;
  const ax = best.a[0] + nx * offset;
  const az = best.a[1] + nz * offset;
  const bx = best.b[0] + nx * offset;
  const bz = best.b[1] + nz * offset;
  const yard = mulberry32(Math.round((cx + cz) * 13) >>> 0);
  const wooden = String(building.m || '') === 'wood' || yard() < 0.55;
  const color = wooden ? 'wood' : 'metal';
  const posts = [];
  const rails = [];
  const pickets = [];
  const steps = Math.max(2, Math.round(length / 2.2));
  const gapStart = Math.floor(steps / 2) - 1;
  const gapEnd = Math.floor(steps / 2) + 1;
  const rotation = Math.atan2(dx, dz);
  for (let i = 0; i <= steps; i += 1) {
    if (i >= gapStart && i <= gapEnd) continue;
    const t = i / steps;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    const y = terrain.sampleHeight(x, z);
    posts.push(box(0.11, 1.35, 0.11, x, y + 0.67, z));
  }
  rails.push(box(0.07, 0.08, length, (ax + bx) / 2, terrain.sampleHeight((ax + bx) / 2, (az + bz) / 2) + 1.05, (az + bz) / 2, rotation));
  rails.push(box(0.07, 0.08, length, (ax + bx) / 2, terrain.sampleHeight((ax + bx) / 2, (az + bz) / 2) + 0.45, (az + bz) / 2, rotation));
  if (wooden) {
    const picketCount = Math.max(4, Math.round(length / 0.42));
    for (let i = 0; i < picketCount; i += 1) {
      const t = (i + 0.5) / picketCount;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      const y = terrain.sampleHeight(x, z);
      pickets.push(box(0.06, 1.15, 0.05, x, y + 0.62, z, rotation));
    }
  }
  return { wooden, posts, rails, pickets, cx, cz };
}

/** Пешеходные переходы в местах пересечения улиц. */
function crosswalks(roads, terrain, isOnRoad) {
  const mainRoads = roads.filter((road) => ['primary', 'secondary', 'tertiary'].includes(String(road.k || '').toLowerCase()) && (road.p || []).length >= 2);
  const points = roadPointCloud(mainRoads);
  const stripes = [];
  const seen = [];
  for (const road of mainRoads) {
    if(isVictoryAvenue(road))continue;
    const roadPoints = road.p || [];
    let walked = 0;
    for (let i = 0; i < roadPoints.length - 1; i += 1) {
      const a = roadPoints[i];
      const b = roadPoints[i + 1];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 8) continue;
      const steps = Math.max(1, Math.floor(length / 20));
      for (let step = 0; step < steps; step += 1) {
        const t = (step + 0.5) / steps;
        const x = a[0] + (b[0] - a[0]) * t;
        const z = a[1] + (b[1] - a[1]) * t;
        if(terrain.victoryLayout?.nearJunction(x,z,32))continue;
        if (seen.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 55)) continue;
        let nearby = 0;
        for (const point of points) {
          if (Math.hypot(point[0] - x, point[1] - z) < 6.5) nearby += 1;
          if (nearby > 12) break;
        }
        if (nearby < 6) continue;
        if (isOnRoad && !isOnRoad(x, z)) continue;
        seen.push([x, z]);
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len;
        const nz = dx / len;
        const width = Math.max(6, Math.min(14, Number(road.w) || 8));
        const rotation = Math.atan2(nx, nz);
        const ground = terrain.sampleHeight(x, z) + 0.34;
        for (let stripe = -3; stripe <= 3; stripe += 1) {
          const offset = stripe * 1.1;
          stripes.push(box(width, 0.02, 0.55, x + nx * offset, ground, z + nz * offset, rotation));
        }
        if (seen.length >= 40) break;
      }
      if (seen.length >= 40) break;
      walked += length;
    }
    if (seen.length >= 40) break;
  }
  return stripes;
}

function makeSignTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1f3f6b';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#e8e4d8';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 502, 118);
  ctx.fillStyle = '#f2efe6';
  let size = 54;
  ctx.font = `600 ${size}px Arial, sans-serif`;
  while (ctx.measureText(text).width > 470 && size > 22) {
    size -= 3;
    ctx.font = `600 ${size}px Arial, sans-serif`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 68);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Таблички с названиями улиц на перекрёстках. */
function streetSigns(roads, terrain, intersections) {
  const names = new Map();
  for (const road of roads) {
    const name = String(road.l || '').trim();
    if (!name) continue;
    const points = road.p || [];
    for (const [x, z] of intersections) {
      let near = false;
      for (const point of points) {
        if (Math.hypot(point[0] - x, point[1] - z) < 25) {
          near = true;
          break;
        }
      }
      if (near && !names.has(name)) names.set(name, { x, z, name });
    }
  }
  const group = new THREE.Group();
  let count = 0;
  for (const entry of names.values()) {
    if (count >= 24) break;
    const y = terrain.sampleHeight(entry.x, entry.z);
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 3.1, 8),
      new THREE.MeshStandardMaterial({ color: 0x6a6a66, roughness: 0.7, metalness: 0.4 }),
    );
    pole.position.set(entry.x + 3, y + 1.55, entry.z + 3);
    group.add(pole);
    const material = new THREE.MeshBasicMaterial({ map: makeSignTexture(entry.name), side: THREE.DoubleSide });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.65), material);
    sign.position.set(entry.x + 3, y + 3.05, entry.z + 3.04);
    group.add(sign);
    count += 1;
  }
  return group;
}


/** Уличные деревья вдоль тротуаров. */
function streetTrees(sidewalkPoints, terrain, random) {
  const trunks = [];
  const crownsDark = [];
  const crownsLight = [];
  if (!Array.isArray(sidewalkPoints)) return { trunks, crownsDark, crownsLight };
  let count = 0;
  for (let i = 0; i < sidewalkPoints.length; i += 1) {
    if (count >= 320) break;
    if (random() > 0.22) continue;
    const point = sidewalkPoints[i];
    if (!point || !Number.isFinite(point.x)) continue;
    const x = point.x + (point.nx || 0) * 2.0;
    const z = point.z + (point.nz || 0) * 2.0;
    if(terrain.inMotoLandscape?.(x,z) || terrain.roadIndex?.hit(x,z,{margin:.6}) ||
      terrain.walkIndex?.offsetAt(x,z,terrain.meshHeightAt(x,z))>0)continue;
    const y = terrain.sampleHeight(x, z);
    const scale = 0.85 + random() * 0.5;
    const trunk = new THREE.CylinderGeometry(0.12, 0.18, 2.4 * scale, 6);
    trunk.translate(x, y + 1.2 * scale, z);
    trunks.push(trunk);
    const crownGeometry = canopy(1.05 * scale, 1);
    crownGeometry.scale(1, 1.25, 1);
    crownGeometry.translate(x, y + 2.9 * scale, z);
    if (random() < 0.5) crownsDark.push(crownGeometry);
    else crownsLight.push(crownGeometry);
    count += 1;
  }
  return { trunks, crownsDark, crownsLight };
}

export function buildStreetscape({ roads = [], buildings = [], sidewalkPoints = [], terrain, isOnRoad } = {}) {
  const group = new THREE.Group();
  group.name = 'streetscape';
  if (!terrain || roads.length === 0) return group;
  const points = roadPointCloud(roads);
  const random = mulberry32(9090);
  const woodPosts = [];
  const woodRails = [];
  const woodPickets = [];
  const metalPosts = [];
  const metalRails = [];
  let fenceCount = 0;
  for (const building of buildings) {
    if (fenceCount >= 180) break;
    if (Math.abs(random() * 100) < 45) continue;
    const fence = houseFence(building, points, terrain);
    if (!fence) continue;
    if (fence.wooden) {
      woodPosts.push(...fence.posts);
      woodRails.push(...fence.rails);
      woodPickets.push(...fence.pickets);
    } else {
      metalPosts.push(...fence.posts);
      metalRails.push(...fence.rails);
    }
    fenceCount += 1;
  }
  const addMerged = (parts, material) => {
    if (!parts.length) return;
    const geometry = mergeGeometries(parts);
    if (!geometry) return;
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  addMerged([...woodPosts, ...woodRails], new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 0.9 }));
  addMerged(woodPickets, new THREE.MeshStandardMaterial({ color: 0x7d5a3a, roughness: 0.9 }));
  addMerged([...metalPosts, ...metalRails], new THREE.MeshStandardMaterial({ color: 0x3f5a45, roughness: 0.65, metalness: 0.35 }));

  const stripes = crosswalks(roads, terrain, isOnRoad);
  if (stripes.length) {
    addMerged(stripes, new THREE.MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }));
  }

  // таблички улиц ставим на найденных переходах
  const intersectionPoints = [];
  const mainRoads = roads.filter((road) => ['primary', 'secondary', 'tertiary'].includes(String(road.k || '').toLowerCase()));
  const cloud = roadPointCloud(mainRoads);
  for (const road of mainRoads) {
    for (const point of road.p || []) {
      let near = 0;
      for (const other of cloud) {
        if (other !== point && Math.hypot(other[0] - point[0], other[1] - point[1]) < 6.5) near += 1;
        if (near > 8) break;
      }
      if (near >= 4) intersectionPoints.push(point);
      if (intersectionPoints.length >= 60) break;
    }
    if (intersectionPoints.length >= 60) break;
  }
  const signs = streetSigns(roads, terrain, intersectionPoints);
  group.add(signs);

  const trees = streetTrees(sidewalkPoints, terrain, random);
  addMerged(trees.trunks, new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.95 }));
  addMerged(trees.crownsDark, new THREE.MeshStandardMaterial({ color: 0x3f5a35, roughness: 0.9, flatShading: false }));
  addMerged(trees.crownsLight, new THREE.MeshStandardMaterial({ color: 0x5f7a45, roughness: 0.9, flatShading: false }));
  return group;
}
