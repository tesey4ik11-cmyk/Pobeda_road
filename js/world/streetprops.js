/** Тротуары, фонари, скамейки, урны и припаркованные машины. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { mulberry32 } from '../core/utils.js?v=2026-12-25-2';

function loadTexture(loader, path) {
  return new Promise((resolve) => {
    loader.load(path, (texture) => {
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.colorSpace = THREE.SRGBColorSpace;
      resolve(texture);
    }, undefined, () => resolve(null));
  });
}

/** Сводит несколько простых геометрий в одну (позиции/нормали/uv). */
function mergeGeometries(geometries) {
  const positions = [];
  const normals = [];
  const uvs = [];
  for (const geometry of geometries) {
    const nonIndexed = geometry.index ? geometry.toNonIndexed() : geometry;
    const position = nonIndexed.getAttribute('position');
    const normal = nonIndexed.getAttribute('normal');
    const uv = nonIndexed.getAttribute('uv');
    for (let i = 0; i < position.count; i += 1) {
      positions.push(position.getX(i), position.getY(i), position.getZ(i));
      if (normal) normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      if (uv) uvs.push(uv.getX(i), uv.getY(i));
    }
    if (nonIndexed !== geometry) nonIndexed.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (normals.length === positions.length) merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  if (uvs.length === (positions.length / 3) * 2) merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  merged.computeBoundingSphere();
  return merged;
}

function translated(geometry, x, y, z) {
  const clone = geometry.clone();
  clone.translate(x, y, z);
  return clone;
}

const ROAD_CLASS_WIDTH = {
  motorway: 15, trunk: 15, primary: 14, secondary: 12, tertiary: 9.5,
  unclassified: 6.5, residential: 6.5, living_street: 5.5, service: 4,
  pedestrian: 3, footway: 2.5, path: 2, cycleway: 2.5,
};

function roadWidthOf(road) {
  if (road.carriageway) return road.carriageway;
  const dataWidth = Number(road?.w) || 0;
  const classWidth = ROAD_CLASS_WIDTH[road?.k] || 5;
  return Math.max(dataWidth, classWidth);
}

/** Тротуары вдоль дорог. */
export async function buildSidewalks(roads, terrain, texturesRoot = 'assets/textures', isBlocked = () => false) {
  const loader = new THREE.TextureLoader();
  const texture = await loadTexture(loader, `${texturesRoot}/sidewalk.jpg`);
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const sidewalks = [];
  for (const road of roads || []) {
    const kind = road.k;
    if (kind === 'footway' || kind === 'path' || kind === 'pedestrian') continue;
    const points = road.p;
    if (!Array.isArray(points) || points.length < 2) continue;
    // ширина тротуара считается от фактической ширины полотна (у проспекта она 14 м)
    const roadWidth = Math.max(2, roadWidthOf(road));
    const half = roadWidth / 2;
    const sidewalkWidth = roadWidth >= 11 ? 3.1 : roadWidth >= 6.5 ? 2.4 : 2.0;
    for (const side of [-1, 1]) {
      const offset = half + (roadWidth >= 11 ? 0.55 : 0.4);
      let travelled = 0;
      for (let i = 0; i < points.length - 1; i += 1) {
        const [ax, az] = points[i];
        const [bx, bz] = points[i + 1];
        const dx = bx - ax;
        const dz = bz - az;
        const length = Math.hypot(dx, dz);
        if (length < 0.5) continue;
        const nx = (dz / length) * side;
        const nz = (-dx / length) * side;
        const width = sidewalkWidth;
        const pieces = Math.max(1, Math.ceil(length / 4));
        for (let piece = 0; piece < pieces; piece += 1) {
          const t0 = piece / pieces;
          const t1 = (piece + 1) / pieces;
          const sx = ax + dx * t0;
          const sz = az + dz * t0;
          const ex = ax + dx * t1;
          const ez = az + dz * t1;
          const midX = (sx + ex) / 2;
          const midZ = (sz + ez) / 2;
          if (terrain.waterAt && terrain.waterAt(midX, midZ)) continue;
          if (terrain.onArtery?.(midX+nx*(offset+width/2),midZ+nz*(offset+width/2),1.6,road)) continue;
          if (isBlocked(midX + nx * (offset + width / 2), midZ + nz * (offset + width / 2))) continue;
          const a1x = sx + nx * offset;
          const a1z = sz + nz * offset;
          const b1x = ex + nx * offset;
          const b1z = ez + nz * offset;
          const a2x = sx + nx * (offset + width);
          const a2z = sz + nz * (offset + width);
          const b2x = ex + nx * (offset + width);
          const b2z = ez + nz * (offset + width);
          const y0 = terrain.sampleHeight(a1x, a1z) + 0.22;
          const y1 = terrain.sampleHeight(b1x, b1z) + 0.22;
          const y2 = terrain.sampleHeight(a2x, a2z) + 0.22;
          const y3 = terrain.sampleHeight(b2x, b2z) + 0.22;
          const base = positions.length / 3;
          positions.push(a1x, y0, a1z, b1x, y1, b1z, b2x, y3, b2z, a2x, y2, a2z);
          normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
          const u0 = travelled / 3;
          const pieceLen = length / pieces;
          const u1 = (travelled + pieceLen) / 3;
          uvs.push(0, u0, 1, u0, 1, u1, 0, u1);
          indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
          travelled += pieceLen;
          sidewalks.push({ x: (a1x + b1x) / 2, z: (a1z + b1z) / 2, nx, nz, angle: Math.atan2(bx - ax, bz - az), y: (y0 + y1) / 2 });
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  const material = new THREE.MeshStandardMaterial({
    map: texture || null,
    color: texture ? 0xc8c4b8 : 0x9a9488,
    roughness: 0.95,
    polygonOffset: true,
    polygonOffsetFactor: -1.5,
    polygonOffsetUnits: -1.5,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.name = 'sidewalks';
  return { mesh, points: sidewalks };
}

/** Уличная мебель: скамейки, урны, фонари (инстансами). */
export function buildStreetProps(points, terrain, colliders, isOnRoad = () => false) {
  const random = mulberry32(4242);
  const benches = [];
  const bins = [];
  const lamps = [];
  const lampLights = [];
  let prev = null;
  let lampAcc = 0;
  let benchAcc = 0;
  let binAcc = 0;
  for (let i = 0; i < points.length; i += 1) {
    const point = points[i];
    if (Math.abs(point.x) > 900 || Math.abs(point.z) > 900) {
      prev = null;
      continue;
    }
    const step = prev ? Math.hypot(point.x - prev.x, point.z - prev.z) : 999;
    prev = point;
    if (benchSpotBlocked(point.x, point.z, colliders)) continue;
    // ставим на тротуар (0,8 м от бордюра), не на асфальт
    const placeX = point.x + (point.nx || 0) * 0.8;
    const placeZ = point.z + (point.nz || 0) * 0.8;
    if (isOnRoad(placeX, placeZ)) continue;
    const spot = { ...point, x: placeX, z: placeZ };
    lampAcc += pieceClamp(step);
    benchAcc += pieceClamp(step);
    binAcc += pieceClamp(step);
    if (lampAcc >= 10 && lamps.length < 4200) {
      lamps.push(spot);
      lampAcc = 0;
    }
    const benchX = point.x + (point.nx || 0) * 1.8;
    const benchZ = point.z + (point.nz || 0) * 1.8;
    if (benchAcc >= 40 && benches.length < 70 && random() < 0.7 && !isOnRoad(benchX, benchZ)) {
      benches.push({ ...spot, x: benchX, z: benchZ });
      benchAcc = 0;
    }
    if (binAcc >= 80 && bins.length < 45 && random() < 0.5) {
      bins.push(spot);
      binAcc = 0;
    }
  }
  const group = new THREE.Group();
  group.name = 'street-props';

  // скамейка
  const benchGeometry = mergeGeometries([
    translated(new THREE.BoxGeometry(1.8, 0.09, 0.52), 0, 0.47, 0),
    translated(new THREE.BoxGeometry(1.8, 0.5, 0.07), 0, 0.72, -0.24),
    translated(new THREE.BoxGeometry(0.08, 0.45, 0.45), -0.78, 0.23, 0),
    translated(new THREE.BoxGeometry(0.08, 0.45, 0.45), 0.78, 0.23, 0),
  ]);
  const benchMaterial = new THREE.MeshStandardMaterial({ color: 0x6f5638, roughness: 0.9 });
  const benchMesh = new THREE.InstancedMesh(benchGeometry, benchMaterial, Math.max(1, benches.length));
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3(1, 1, 1);
  benches.forEach((point, index) => {
    position.set(point.x, terrain.sampleHeight(point.x, point.z) + 0.02, point.z);
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), point.angle + Math.PI / 2);
    matrix.compose(position, quaternion, scale);
    benchMesh.setMatrixAt(index, matrix);
  });
  benchMesh.count = benches.length;
  benchMesh.castShadow = true;
  benchMesh.receiveShadow = true;
  group.add(benchMesh);

  // урна
  const binGeometry = new THREE.CylinderGeometry(0.24, 0.2, 0.8, 8);
  const binMaterial = new THREE.MeshStandardMaterial({ color: 0x3f4a3a, roughness: 0.8, metalness: 0.3 });
  const binMesh = new THREE.InstancedMesh(binGeometry, binMaterial, Math.max(1, bins.length));
  bins.forEach((point, index) => {
    position.set(point.x, terrain.sampleHeight(point.x, point.z) + 0.2, point.z);
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0);
    matrix.compose(position, quaternion, scale);
    binMesh.setMatrixAt(index, matrix);
  });
  binMesh.count = bins.length;
  binMesh.castShadow = true;
  group.add(binMesh);

  // фонарь: столб + светильник
  const postGeometry = mergeGeometries([
    translated(new THREE.CylinderGeometry(0.07, 0.1, 4.4, 6), 0, 2.2, 0),
    translated(new THREE.BoxGeometry(0.9, 0.07, 0.07), 0.42, 4.35, 0),
  ]);
  const postMaterial = new THREE.MeshStandardMaterial({ color: 0x2f3438, roughness: 0.6, metalness: 0.5 });
  const postMesh = new THREE.InstancedMesh(postGeometry, postMaterial, Math.max(1, lamps.length));
  const globeGeometry = new THREE.SphereGeometry(0.2, 8, 6);
  const globeMaterial = new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffb861, emissiveIntensity: 1.2 });
  const globeMesh = new THREE.InstancedMesh(globeGeometry, globeMaterial, Math.max(1, lamps.length));
  lamps.forEach((point, index) => {
    const y = terrain.sampleHeight(point.x, point.z);
    position.set(point.x, y, point.z);
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), point.angle);
    matrix.compose(position, quaternion, scale);
    postMesh.setMatrixAt(index, matrix);
    position.set(point.x + Math.cos(point.angle) * 0.9, y + 4.3, point.z - Math.sin(point.angle) * 0.9);
    matrix.compose(position, quaternion, scale);
    globeMesh.setMatrixAt(index, matrix);
    lampLights.push({ x: position.x, y: position.y, z: position.z });
  });
  postMesh.count = lamps.length;
  globeMesh.count = lamps.length;
  postMesh.castShadow = true;
  group.add(postMesh, globeMesh);
  return group;
}

function pieceClamp(step) {
  return Math.max(0, Math.min(8, Number(step) || 0));
}

function benchSpotBlocked(x, z, colliders) {
  for (const collider of colliders || []) {
    const { minX, maxX, minZ, maxZ } = collider.bounds;
    if (x < minX - 1 || x > maxX + 1 || z < minZ - 1 || z > maxZ + 1) continue;
    return true;
  }
  return false;
}

/** Геометрия легковой машины с колёсами (общая для парковки и потока). */
function makeCarGeometry() {
  const bodyGeometry = mergeGeometries([
    translated(new THREE.BoxGeometry(1.8, 0.42, 4.15), 0, 0.52, 0),
    translated(new THREE.BoxGeometry(1.72, 0.22, 1.15), 0, 0.8, 1.45),   // капот
    translated(new THREE.BoxGeometry(1.72, 0.26, 0.95), 0, 0.82, -1.62), // багажник
    translated(new THREE.BoxGeometry(1.58, 0.46, 1.95), 0, 1.0, -0.1),   // салон
    translated(new THREE.BoxGeometry(1.5, 0.07, 1.0), 0, 1.26, -0.1),    // крыша
    translated(new THREE.BoxGeometry(1.55, 0.1, 0.12), 0, 0.58, 2.05),   // бампер
    translated(new THREE.BoxGeometry(1.55, 0.1, 0.12), 0, 0.58, -2.05),
  ]);
  const wheelGeometry = new THREE.CylinderGeometry(0.34, 0.34, 0.22, 10);
  const wheelTransforms = [
    [-0.82, 0.32, 1.35], [0.82, 0.32, 1.35], [-0.82, 0.32, -1.3], [0.82, 0.32, -1.3],
  ];
  const wheels = wheelTransforms.map(([x, y, z]) => {
    const geometry = wheelGeometry.clone();
    geometry.rotateZ(Math.PI / 2);
    geometry.translate(x, y, z);
    return geometry;
  });
  // стеклянный пояс кабины — тёмные окна, как у настоящей машины
  const glassGeometry = translated(new THREE.BoxGeometry(1.6, 0.28, 1.82), 0, 1.04, -0.1);
  const bodyCount = bodyGeometry.attributes.position.count;
  const glassCount = glassGeometry.attributes.position.count;
  const merged = mergeGeometries([bodyGeometry, glassGeometry, ...wheels]);
  const colors = new Float32Array(merged.attributes.position.count * 3);
  for (let i = 0; i < merged.attributes.position.count; i += 1) {
    if (i < bodyCount) {
      colors[i * 3] = 1; colors[i * 3 + 1] = 1; colors[i * 3 + 2] = 1;
    } else if (i < bodyCount + glassCount) {
      colors[i * 3] = 0.16; colors[i * 3 + 1] = 0.2; colors[i * 3 + 2] = 0.24;
    } else {
      colors[i * 3] = 0.12; colors[i * 3 + 1] = 0.12; colors[i * 3 + 2] = 0.13;
    }
  }
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return merged;
}

/** Припаркованные машины (одна геометрия + инстансы с цветом). */
export function buildCars(points, terrain, colliders, isOnRoad = () => false) {
  const random = mulberry32(777);
  const spots = [];
  for (const point of points) {
    if (Math.abs(point.x) > 850 || Math.abs(point.z) > 850) continue;
    if (random() < 0.84) continue;
    if (spots.length >= 64) break;
    if (benchSpotBlocked(point.x, point.z, colliders)) continue;
    // паркуем у самого бордюра: сдвигаем от тротуара к краю полосы
    const carX = point.x - point.nx * 1.7;
    const carZ = point.z - point.nz * 1.7;
    if (!isOnRoad(carX, carZ)) continue;
    spots.push({ ...point, x: carX, z: carZ });
  }
  const carGeometry = makeCarGeometry();
  const carMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35, color: 0xffffff });
  const cars = new THREE.InstancedMesh(carGeometry, carMaterial, Math.max(1, spots.length));
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3(1, 1, 1);
  const colors = [0x8a2f2f, 0x2f4a6a, 0xcfcfcf, 0x2f3a33, 0x6a6a6a, 0xb8a468, 0x4a2f4f];
  spots.forEach((point, index) => {
    position.set(point.x, terrain.sampleHeight(point.x, point.z) + 0.02, point.z);
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), point.angle + Math.PI / 2);
    matrix.compose(position, quaternion, scale);
    cars.setMatrixAt(index, matrix);
    cars.setColorAt(index, new THREE.Color(colors[index % colors.length]));
  });
  cars.count = spots.length;
  cars.frustumCulled = false;
  cars.castShadow = true;
  cars.receiveShadow = true;
  if (cars.instanceColor) cars.instanceColor.needsUpdate = true;
  return cars;
}


/** Светофоры и пешеходные переходы на перекрёстках магистральных улиц. */
export function buildTrafficLights(roads, terrain) {
  // Светофоры — только на проспекте 50-летия Победы (по просьбе заказчика)
  const isAvenue = (road) =>
    Boolean(road?.spawnHint) || /50-летия|проспект/i.test(String(road?.l || ''));
  const wide = [];
  for (const road of roads || []) {
    if (!isAvenue(road)) continue;
    const width = Math.max(2, roadWidthOf(road));
    if (width < 8) continue;
    const points = road.p;
    if (!Array.isArray(points) || points.length < 2) continue;
    wide.push({ road, width, points });
  }
  const crossingRoads = (roads || [])
    .map((road) => ({ road, width: Math.max(2, roadWidthOf(road)), points: road.p }))
    .filter((item) => Array.isArray(item.points) && item.points.length >= 2 && item.width >= 5);
  const intersections = [];
  const near = (x, z) => intersections.some((item) => Math.hypot(item.x - x, item.z - z) < 26);
  for (let i = 0; i < wide.length; i += 1) {
    const a = wide[i];
    for (let j = 0; j < crossingRoads.length; j += 1) {
      const b = crossingRoads[j];
      if (b.road === a.road) continue;
      let found = null;
      for (let ai = 0; ai < a.points.length - 1 && !found; ai += 1) {
        const [ax, az] = a.points[ai];
        const [bx, bz] = a.points[ai + 1];
        for (let bi = 0; bi < b.points.length - 1 && !found; bi += 1) {
          const [cx, cz] = b.points[bi];
          const [dx, dz] = b.points[bi + 1];
          const denom = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx);
          if (Math.abs(denom) < 1e-6) continue;
          const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / denom;
          const u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / denom;
          if (t > 0.05 && t < 0.95 && u > 0.05 && u < 0.95) {
            found = { x: ax + (bx - ax) * t, z: az + (bz - az) * t, widthA: a.width, widthB: b.width, angleA: Math.atan2(bx - ax, bz - az), angleB: Math.atan2(dx - cx, dz - cz) };
          }
        }
      }
      if (!found) {
        // дороги в OSM часто разбиты на участки: конец одной почти совпадает с концом другой
        for (const ea of [a.points[0], a.points[a.points.length - 1]]) {
          for (const eb of [b.points[0], b.points[b.points.length - 1]]) {
            if (Math.hypot(ea[0] - eb[0], ea[1] - eb[1]) < 9) {
              found = {
                x: (ea[0] + eb[0]) / 2,
                z: (ea[1] + eb[1]) / 2,
                widthA: a.width,
                widthB: b.width,
                angleA: Math.atan2(b.points[1][0] - b.points[0][0], b.points[1][1] - b.points[0][1]),
                angleB: 0,
              };
              break;
            }
          }
          if (found) break;
        }
      }
      if (found && !near(found.x, found.z)) {
        intersections.push(found);
        if (intersections.length >= 14) break;
      }
    }
    if (intersections.length >= 18) break;
  }

  const group = new THREE.Group();
  group.name = 'traffic-lights';
  const poleMaterial = new THREE.MeshStandardMaterial({ color: 0x2f3438, roughness: 0.6, metalness: 0.5 });
  const housingMaterial = new THREE.MeshStandardMaterial({ color: 0x24282a, roughness: 0.7, metalness: 0.2 });
  const redMaterial = new THREE.MeshStandardMaterial({ color: 0x8a1f1f, emissive: 0xff2a1a, emissiveIntensity: 1.4 });
  const yellowMaterial = new THREE.MeshStandardMaterial({ color: 0x8a6a1f, emissive: 0xffb31a, emissiveIntensity: 0.35 });
  const greenMaterial = new THREE.MeshStandardMaterial({ color: 0x1f5a32, emissive: 0x2aff6a, emissiveIntensity: 0.3 });

  const poleGeometry = new THREE.CylinderGeometry(0.07, 0.09, 3.2, 6);
  const housingGeometry = new THREE.BoxGeometry(0.34, 0.95, 0.24);
  const lightGeometry = new THREE.SphereGeometry(0.1, 8, 6);
  const poleMesh = new THREE.InstancedMesh(poleGeometry, poleMaterial, Math.max(1, intersections.length));
  const housingMesh = new THREE.InstancedMesh(housingGeometry, housingMaterial, Math.max(1, intersections.length));
  const redMesh = new THREE.InstancedMesh(lightGeometry, redMaterial, Math.max(1, intersections.length));
  const yellowMesh = new THREE.InstancedMesh(lightGeometry, yellowMaterial, Math.max(1, intersections.length));
  const greenMesh = new THREE.InstancedMesh(lightGeometry, greenMaterial, Math.max(1, intersections.length));
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3(1, 1, 1);

  intersections.forEach((item, index) => {
    const baseOffset = Math.max(item.widthA, item.widthB) / 2 + 2.2;
    let x = 0;
    let z = 0;
    let placed = false;
    for (const extra of [0, 2.5, 5, 8]) {
      for (let side = 0; side < 4; side += 1) {
        const angle = item.angleA + Math.PI / 2 + side * (Math.PI / 2);
        const offset = baseOffset + extra;
        const cx = item.x + Math.cos(angle) * offset;
        const cz = item.z - Math.sin(angle) * offset;
        if (terrain.roadSurfaceAt && Number.isFinite(terrain.roadSurfaceAt(cx, cz))) continue;
        x = cx;
        z = cz;
        placed = true;
        break;
      }
      if (placed) break;
    }
    if (!placed) return;
    const y = terrain.sampleHeight(x, z);
    position.set(x, y + 1.6, z);
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), item.angleA);
    matrix.compose(position, quaternion, scale);
    poleMesh.setMatrixAt(index, matrix);
    position.set(x, y + 3.05, z);
    matrix.compose(position, quaternion, scale);
    housingMesh.setMatrixAt(index, matrix);
    // три огня на корпусе (лицом к перекрёстку)
    const faceX = -Math.sin(item.angleA + Math.PI);
    const faceZ = -Math.cos(item.angleA + Math.PI);
    const lightOffsets = [[0, 0.32, redMesh], [0, 0, yellowMesh], [0, -0.32, greenMesh]];
    for (const [ox, oy, mesh] of lightOffsets) {
      position.set(x + faceX * 0.14, y + 3.05 + oy, z + faceZ * 0.14);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(index, matrix);
    }
  });
  for (const mesh of [poleMesh, housingMesh, redMesh, yellowMesh, greenMesh]) {
    mesh.count = intersections.length;
    mesh.castShadow = true;
    group.add(mesh);
  }

  // пешеходные переходы: полосы на подходах
  const stripes = [];
  for (const item of intersections) {
    for (const [angle, width] of [[item.angleA, item.widthA], [item.angleB, item.widthB]]) {
      const dirX = Math.sin(angle);
      const dirZ = Math.cos(angle);
      const normalX = Math.cos(angle);
      const normalZ = -Math.sin(angle);
      const centerX = item.x + dirX * (width / 2 + 1.6);
      const centerZ = item.z + dirZ * (width / 2 + 1.6);
      for (let stripe = -3; stripe <= 3; stripe += 1) {
        const sx = centerX + normalX * stripe * 0.9;
        const sz = centerZ + normalZ * stripe * 0.9;
        const half = width / 2 - 0.4;
        const corners = [
          [sx - normalX * 0.28, sz - normalZ * 0.28],
          [sx + normalX * 0.28, sz + normalZ * 0.28],
          [sx + normalX * 0.28 + dirX * half * 0.42, sz + normalZ * 0.28 + dirZ * half * 0.42],
          [sx - normalX * 0.28 + dirX * half * 0.42, sz - normalZ * 0.28 + dirZ * half * 0.42],
        ];
        for (const [px, pz] of corners) {
          stripes.push(px, terrain.sampleHeight(px, pz) + 0.22, pz);
        }
      }
    }
  }
  if (stripes.length > 0) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(stripes, 3));
    const indices = [];
    for (let i = 0; i < stripes.length / 3; i += 4) {
      indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.9, transparent: true, opacity: 0.9 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'crosswalks';
    group.add(mesh);
  }
  return group;
}


/** Фонари в парках и скверах: по периметру зелёных полигонов с шагом 10 м. */
export function buildParkLamps(polygons, terrain, isOnRoad = () => false) {
  const spots = [];
  for (const item of polygons || []) {
    const polygon = Array.isArray(item) ? item : item?.p;
    if (!Array.isArray(polygon) || polygon.length < 3) continue;
    let area = 0;
    for (let i = 0; i < polygon.length; i += 1) {
      const [x1, z1] = polygon[i];
      const [x2, z2] = polygon[(i + 1) % polygon.length];
      area += x1 * z2 - x2 * z1;
    }
    if (Math.abs(area / 2) < 900) continue;
    for (let i = 0; i < polygon.length; i += 1) {
      const [ax, az] = polygon[i];
      const [bx, bz] = polygon[(i + 1) % polygon.length];
      const length = Math.hypot(bx - ax, bz - az);
      if (length < 1) continue;
      const steps = Math.max(1, Math.floor(length / 10));
      for (let k = 0; k <= steps; k += 1) {
        const t = k / steps;
        const x = ax + (bx - ax) * t;
        const z = az + (bz - az) * t;
        if (isOnRoad(x, z)) continue;
        spots.push({ x, z, angle: Math.atan2(bx - ax, bz - az) });
        if (spots.length >= 700) break;
      }
      if (spots.length >= 700) break;
    }
    if (spots.length >= 700) break;
  }
  const group = new THREE.Group();
  group.name = 'park-lamps';
  const postGeometry = mergeGeometries([
    translated(new THREE.CylinderGeometry(0.07, 0.1, 3.6, 6), 0, 1.8, 0),
    translated(new THREE.BoxGeometry(0.7, 0.06, 0.06), 0.33, 3.55, 0),
  ]);
  const postMaterial = new THREE.MeshStandardMaterial({ color: 0x2f3438, roughness: 0.6, metalness: 0.5 });
  const globeGeometry = new THREE.SphereGeometry(0.18, 8, 6);
  const globeMaterial = new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffb861, emissiveIntensity: 1.2 });
  const posts = new THREE.InstancedMesh(postGeometry, postMaterial, Math.max(1, spots.length));
  const globes = new THREE.InstancedMesh(globeGeometry, globeMaterial, Math.max(1, spots.length));
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3(1, 1, 1);
  spots.forEach((spot, index) => {
    const y = terrain.sampleHeight(spot.x, spot.z);
    position.set(spot.x, y, spot.z);
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), spot.angle);
    matrix.compose(position, quaternion, scale);
    posts.setMatrixAt(index, matrix);
    position.set(spot.x + Math.cos(spot.angle) * 0.7, y + 3.5, spot.z - Math.sin(spot.angle) * 0.7);
    matrix.compose(position, quaternion, scale);
    globes.setMatrixAt(index, matrix);
  });
  posts.count = spots.length;
  globes.count = spots.length;
  posts.castShadow = true;
  group.add(posts, globes);
  return group;
}


/** Потоковые машины: едут по дорогам, появляются впереди и плавно исчезают. */
export function createTraffic(roads, terrain, count = 7, surfaceAt = null) {
  const lines = (roads || [])
    .map((road) => {
      const points = (Array.isArray(road.p) ? road.p : []).filter(
        (point) => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]),
      );
      const width = Math.max(4, Number(road.w) || roadWidthOf(road) || 6.5);
      const roadClass = String(road.k || '').toLowerCase();
      const drivable = road.spawnHint || roadClass === 'primary' || roadClass === 'secondary' || roadClass === 'tertiary';
      points.width = width;
      return drivable && width >= 7 ? points : [];
    })
    .filter((points) => points.length >= 2);
  const group = new THREE.Group();
  group.name = 'traffic';
  if (!lines.length) return { group, update() {} };

  const merged = makeCarGeometry();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, roughness: 0.55, metalness: 0.35 });
  const mesh = new THREE.InstancedMesh(merged, material, Math.max(1, count));
  mesh.frustumCulled = false; // инстансы разбросаны по городу — иначе меш целиком отсекается
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  const colors = [0x8a2f2f, 0x2f4a6a, 0xcfcfcf, 0x2f3a33, 0x6a6a6a, 0xb8a468, 0x4a2f4f];
  const cars = [];
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3(1, 1, 1);
  const random = mulberry32(5150);

  const placeOnLine = (index) => {
    if (lines.length === 0) return null;
    const line = lines[Math.floor(random() * lines.length)];
    if (!line || line.length < 2) return null;
    const seg = Math.min(line.length - 2, Math.max(0, Math.floor(random() * (line.length - 1))));
    return { line, seg, t: random(), speed: 7 + random() * 6, fade: 0.01 };
  };
  const pointOn = (state) => {
    if (!state || !Array.isArray(state.line) || state.line.length < 2) {
      const fresh = placeOnLine(0);
      if (!fresh) return null;
      Object.assign(state, fresh);
    }
    const line = state.line;
    let seg = Number.isFinite(state.seg) ? Math.floor(state.seg) : 0;
    seg = Math.max(0, Math.min(seg, line.length - 2));
    state.seg = seg;
    const a = line[seg];
    const b = line[Math.min(line.length - 1, seg + 1)];
    if (!Array.isArray(a) || !Array.isArray(b)) {
      const fresh = placeOnLine(0);
      if (!fresh) return null;
      Object.assign(state, fresh);
      return pointOn(state);
    }
    const t = Number.isFinite(state.t) ? Math.max(0, Math.min(1, state.t)) : 0;
    return {
      x: a[0] + (b[0] - a[0]) * t,
      z: a[1] + (b[1] - a[1]) * t,
      dx: b[0] - a[0],
      dz: b[1] - a[1],
    };
  };

  for (let i = 0; i < count; i += 1) {
    const state = placeOnLine(i);
    cars.push(state);
    mesh.setColorAt(i, new THREE.Color(colors[i % colors.length]));
  }

  /** Переставить машину на дорогу впереди игрока (вне кадра). */
  const respawnAhead = (state, playerPos, fx, fz) => {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const next = placeOnLine(0);
      if (!next) break;
      const point = pointOn(next);
      if (!point) continue;
      const dx = point.x - playerPos.x;
      const dz = point.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      const dot = (dx / (dist || 1)) * fx + (dz / (dist || 1)) * fz;
      if (dist > 50 && dist < 200 && dot > 0.1) {
        Object.assign(state, next);
        state.fade = 0.45;
        return;
      }
    }
    // если впереди не нашлось места — ставим на любую дорогу, но с валидными индексами
    const fallback = placeOnLine(0);
    if (fallback) Object.assign(state, fallback);
    state.fade = 0.45;
  };

  const update = (dt, playerPos, camYaw = 0) => {
    const fx = -Math.sin(camYaw);
    const fz = -Math.cos(camYaw);
    cars.forEach((state, index) => {
      const point = pointOn(state);
      if (!point) return;
      const segLength = Math.hypot(point.dx, point.dz) || 1;
      state.t += (state.speed * dt) / segLength;
      if (state.t >= 1) {
        state.seg += 1;
        state.t = 0;
        if (state.seg >= state.line.length - 1) {
          respawnAhead(state, playerPos, fx, fz);
        }
      }
      const p = pointOn(state);
      if (!p) return;
      const dx = p.x - playerPos.x;
      const dz = p.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      const dot = (dx / (dist || 1)) * fx + (dz / (dist || 1)) * fz;
      if (dist > 200 || (dist > 110 && dot < -0.25)) {
        respawnAhead(state, playerPos, fx, fz);
        return;
      }
      if (state.fade < 1) state.fade = Math.min(1, state.fade + dt / 0.5);
      const p2 = pointOn(state);
      const yaw = Math.atan2(p2.dx, p2.dz);
      const segLen = Math.hypot(p2.dx, p2.dz) || 1;
      // едем по центру правой полосы: смещение зависит от ширины дороги
      const lineWidth = Number(state.line.width) || 6.5;
      const laneOffset = Math.min(lineWidth / 2 - 1.25, Math.max(1.2, lineWidth * 0.2));
      const laneX = p2.x + (-p2.dz / segLen) * laneOffset;
      const laneZ = p2.z + (p2.dx / segLen) * laneOffset;
      const surface = typeof surfaceAt === 'function' ? surfaceAt(laneX, laneZ) : terrain.sampleHeight(laneX, laneZ);
      const y = surface + 0.16;
      position.set(laneX, y, laneZ);
      quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      scale.setScalar(Math.max(0.01, state.fade));
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(index, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };

  return { group, mesh, cars, update };
}
