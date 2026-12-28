import { Fleet } from './vehicles.js?v=2026-12-25-21';
import { applySurface } from '../graphics/materials.js?v=2026-12-25-21';
import { spatialMesh, spatialInstances } from '../graphics/spatial-batches.js?v=2026-12-25-21';
/** Тротуары, фонари, скамейки, урны и припаркованные машины. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { mulberry32 } from '../core/utils.js?v=2026-12-25-21';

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
  return dataWidth > 0 ? dataWidth : classWidth;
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
          if (terrain.roadIndex?.hit(midX + nx * (offset + width / 2), midZ + nz * (offset + width / 2),
            { ignore: road, drivable: true, margin: .6 })) continue;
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
          const height = (x, z) => terrain.meshHeightAt(x, z);
          const y0 = height(a1x, a1z) + .13;
          const y1 = height(b1x, b1z) + .13;
          const y2 = height(a2x, a2z) + .13;
          const y3 = height(b2x, b2z) + .13;
          terrain.walkIndex?.add([[a1x,a1z],[b1x,b1z],[b2x,b2z],[a2x,a2z]], .13);
          const base = positions.length / 3;
          positions.push(a1x, y0, a1z, b1x, y1, b1z, b2x, y3, b2z, a2x, y2, a2z);
          normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
          const u0 = travelled / 3;
          const pieceLen = length / pieces;
          const u1 = (travelled + pieceLen) / 3;
          uvs.push(0, u0, 1, u0, 1, u1, 0, u1);
          indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
          // Close the kerb down to the actual ground on both edges.
          for (const [ax, az, ay, bx, bz, by] of [[a1x,a1z,y0,b1x,b1z,y1],[a2x,a2z,y2,b2x,b2z,y3]]) {
            const edge = positions.length / 3;
            positions.push(ax,ay,az,bx,by,bz,bx,height(bx,bz)-.025,bz,ax,height(ax,az)-.025,az);
            const len = Math.hypot(bx-ax,bz-az) || 1, nxEdge = (bz-az)/len, nzEdge = -(bx-ax)/len;
            normals.push(nxEdge,0,nzEdge,nxEdge,0,nzEdge,nxEdge,0,nzEdge,nxEdge,0,nzEdge);
            uvs.push(0,0,len/3,0,len/3,.06,0,.06);
            indices.push(edge,edge+1,edge+2,edge,edge+2,edge+3);
          }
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
  applySurface(material, 'masonry');
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.name = 'sidewalks';
  return { mesh: spatialMesh(mesh), points: sidewalks };
}

/** Уличная мебель: скамейки, урны, фонари (инстансами). */
export function buildStreetProps(points, terrain, colliders, isOnRoad = () => false, isBlocked = null) {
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
    const step = prev ? Math.hypot(point.x - prev.x, point.z - prev.z) : 999;
    prev = point;
    if (isBlocked ? isBlocked(point.x, point.z) : benchSpotBlocked(point.x, point.z, colliders)) continue;
    // ставим на тротуар (0,8 м от бордюра), не на асфальт
    const placeX = point.x + (point.nx || 0) * 0.8;
    const placeZ = point.z + (point.nz || 0) * 0.8;
    if (isOnRoad(placeX, placeZ)) continue;
    const spot = { ...point, x: placeX, z: placeZ };
    lampAcc += pieceClamp(step);
    benchAcc += pieceClamp(step);
    binAcc += pieceClamp(step);
    if (lampAcc >= 25) {
      lamps.push(spot);
      lampAcc = 0;
    }
    const benchX = point.x + (point.nx || 0) * 1.8;
    const benchZ = point.z + (point.nz || 0) * 1.8;
    if (benchAcc >= 55 && random() < 0.35 && !isOnRoad(benchX, benchZ)) {
      benches.push({ ...spot, x: benchX, z: benchZ });
      benchAcc = 0;
    }
    if (binAcc >= 90 && random() < 0.25) {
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
    position.set(point.x, (terrain.roadSurfaceAt(point.x,point.z) || terrain.sampleHeight(point.x,point.z)+.2)+.025, point.z);
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), point.angle);
    matrix.compose(position, quaternion, scale);
    benchMesh.setMatrixAt(index, matrix);
  });
  benchMesh.count = benches.length;
  benchMesh.castShadow = true;
  benchMesh.receiveShadow = true;
  group.add(spatialInstances(benchMesh));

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
  group.add(spatialInstances(binMesh));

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
  group.add(spatialInstances(postMesh), spatialInstances(globeMesh));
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

/** Припаркованные машины (одна геометрия + инстансы с цветом). */
export function buildCars(points, terrain, colliders, isOnRoad = () => false, isBlocked = null) {
  const random = mulberry32(777);
  const spots = [];
  let candidates = 0;
  for (const point of points) {
    if (random() < 0.84) continue;
    if (isBlocked ? isBlocked(point.x, point.z) : benchSpotBlocked(point.x, point.z, colliders)) continue;
    // паркуем у самого бордюра: сдвигаем от тротуара к краю полосы
    const carX = point.x - point.nx * 1.7;
    const carZ = point.z - point.nz * 1.7;
    if (!isOnRoad(carX, carZ)) continue;
    const spot = { ...point, x: carX, z: carZ };
    candidates++;
    if (spots.length < 72) spots.push(spot);
    else {
      const index = Math.floor(random() * candidates);
      if (index < spots.length) spots[index] = spot;
    }
  }
  const cars = new Fleet(spots.length, { cullRadius: globalThis.matchMedia?.('(pointer: coarse)').matches ? 140 : 260 });
  cars.name='parked-cars';
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3(1, 1, 1);
  const colors = [0x8a2f2f, 0x2f4a6a, 0xcfcfcf, 0x2f3a33, 0x6a6a6a, 0xb8a468, 0x4a2f4f];
  spots.forEach((point, index) => {
    position.set(point.x, (terrain.roadSurfaceAt(point.x,point.z) || terrain.sampleHeight(point.x,point.z)+.2)+.025, point.z);
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), point.angle);
    matrix.compose(position, quaternion, scale);
    cars.setMatrixAt(index, matrix);
    cars.setColorAt(index, new THREE.Color(colors[index % colors.length]));
  });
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
