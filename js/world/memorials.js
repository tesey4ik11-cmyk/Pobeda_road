/** Благоустройство вокруг памятников: гранитные площадки, ступени, клумбы,
 *  венки, цепные ограждения, скамейки, фонари, флаги, дорожки к улице.
 *  Работает по массиву world.monuments ({id, def, position, radius}) и дорогам OSM. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { mergeGeometries, hexColor } from './street-arc.js?v=2026-12-25-12';
import { makePlazaTexture, makeStreetFlagTexture } from './moto-textures.js?v=2026-12-25-12';

/** Площадка и набор элементов по типу памятника. */
const PRESETS = {
  complex: { halfW: 14.2, halfD: 10.8, benches: 3, lamps: 4, flags: 0, beds: 2, wreaths: 3, fence: false, trees: 4 },
  'eternal-flame': { halfW: 7.6, halfD: 7.2, benches: 2, lamps: 4, flags: 0, beds: 2, wreaths: 1, fence: true, trees: 2 },
  obelisk: { halfW: 7.5, halfD: 6.0, benches: 2, lamps: 4, flags: 0, beds: 2, wreaths: 2, fence: true, trees: 2 },
  statue: { halfW: 7.0, halfD: 6.0, benches: 2, lamps: 4, flags: 0, beds: 2, wreaths: 2, fence: true, trees: 3, paving: 'red' },
  stele: { halfW: 6.6, halfD: 5.2, benches: 2, lamps: 2, flags: 0, beds: 2, wreaths: 1, fence: false, trees: 2 },
  'sign-wall': { halfW: 3.4, halfD: 2.6, benches: 0, lamps: 0, flags: 0, beds: 1, wreaths: 1, fence: false, trees: 0 },
  afghan: { halfW: 5.6, halfD: 4.8, benches: 1, lamps: 2, flags: 0, beds: 2, wreaths: 1, fence: false, trees: 2, paving: 'red' },
  bust: { halfW: 5.0, halfD: 4.4, benches: 2, lamps: 2, flags: 0, beds: 2, wreaths: 1, fence: true, trees: 1 },
  cemetery: { halfW: 9.0, halfD: 7.0, benches: 2, lamps: 2, flags: 0, beds: 2, wreaths: 2, fence: true, trees: 3 },
  plaque: { halfW: 2.4, halfD: 1.8, benches: 0, lamps: 0, flags: 0, beds: 0, wreaths: 1, fence: false, trees: 0 },
  cathedral: { halfW: 1, halfD: 1, benches: 0, lamps: 0, flags: 0, beds: 0, wreaths: 0, fence: false, trees: 0 },
};

function nearestRoad(roads, x, z) {
  let best = null;
  for (const road of roads || []) {
    const points = road.p;
    if (!Array.isArray(points) || points.length < 2) continue;
    for (let i = 0; i < points.length - 1; i += 1) {
      const a = points[i];
      const b = points[i + 1];
      const vx = b[0] - a[0];
      const vz = b[1] - a[1];
      const lengthSq = vx * vx + vz * vz || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / lengthSq));
      const px = a[0] + vx * t;
      const pz = a[1] + vz * t;
      const distance = Math.hypot(px - x, pz - z);
      if (!best || distance < best.distance) {
        const length = Math.hypot(vx, vz) || 1;
        best = { distance, x: px, z: pz, dx: vx / length, dz: vz / length, road };
      }
    }
  }
  return best;
}

function sampleMaxHeight(terrain, x, z, halfW, halfD) {
  let max = -Infinity;
  for (const dx of [-halfW, 0, halfW]) {
    for (const dz of [-halfD, 0, halfD]) {
      max = Math.max(max, terrain.sampleHeight(x + dx, z + dz));
    }
  }
  return Number.isFinite(max) ? max : terrain.sampleHeight(x, z);
}

function sampleMinHeight(terrain, x, z, halfW, halfD) {
  let min = Infinity;
  for (const dx of [-halfW, 0, halfW]) {
    for (const dz of [-halfD, 0, halfD]) {
      min = Math.min(min, terrain.sampleHeight(x + dx, z + dz));
    }
  }
  return Number.isFinite(min) ? min : terrain.sampleHeight(x, z);
}

/** Детерминированный псевдослучайный генератор (как в остальных модулях). */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Текстурная плоскость с тайлингом по метрам. */
function tiledPlane(texture, width, depth, metersPerTile = 4) {
  const geometry = new THREE.PlaneGeometry(width, depth);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, uv.getX(i) * (width / metersPerTile), uv.getY(i) * (depth / metersPerTile));
  }
  return geometry;
}

function box(width, height, depth, x, y, z, rotation = 0) {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotation),
    new THREE.Vector3(1, 1, 1),
  );
  geometry.applyMatrix4(matrix);
  return geometry;
}

function benchGeometry() {
  const parts = [];
  for (let i = 0; i < 3; i += 1) {
    parts.push(new THREE.BoxGeometry(1.7, 0.06, 0.16).translate(0, 0.46, -0.22 + i * 0.18));
  }
  for (let i = 0; i < 2; i += 1) {
    parts.push(new THREE.BoxGeometry(1.7, 0.14, 0.05).translate(0, 0.72 + i * 0.2, -0.28));
  }
  for (const side of [-1, 1]) {
    parts.push(new THREE.BoxGeometry(0.08, 0.44, 0.5).translate(side * 0.74, 0.23, 0));
  }
  return mergeGeometries(parts);
}

function lampGeometry() {
  return mergeGeometries([
    new THREE.CylinderGeometry(0.07, 0.12, 3.4, 8).translate(0, 1.7, 0),
    new THREE.BoxGeometry(0.5, 0.08, 0.08).translate(0, 3.4, 0),
  ]);
}

function parkTreeGeometry() {
  const parts = [];
  const trunk = new THREE.CylinderGeometry(0.14, 0.22, 2.8, 6).translate(0, 1.4, 0);
  colorize(trunk, 0x6a5641);
  parts.push(trunk);
  const layers = [
    [0, 4.1, 0, 1.35, 1.2, 0x557336],
    [-0.8, 3.7, 0.4, 1.0, 0.95, 0x4d6a30],
    [0.85, 3.8, -0.35, 1.05, 1.0, 0x5f7d3c],
    [0.1, 4.9, 0.2, 0.95, 0.85, 0x557336],
    [-0.4, 4.4, -0.6, 0.8, 0.8, 0x48632c],
  ];
  for (const [x, y, z, sx, sy, color] of layers) {
    const geometry = new THREE.IcosahedronGeometry(1, 2);
    geometry.scale(sx, sy, sx);
    geometry.translate(x, y, z);
    colorize(geometry, color);
    parts.push(geometry);
  }
  return mergeGeometries(parts);
}

function colorize(geometry, hex) {
  const color = new THREE.Color(hex);
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Дорожка от площадки к ближайшей дороге — полосой по рельефу. */
function pathStrip(terrain, fromX, fromZ, toX, toZ, width, yOffset) {
  const length = Math.hypot(toX - fromX, toZ - fromZ);
  if (length < 1) return null;
  const steps = Math.max(2, Math.ceil(length / 3));
  const ux = (toX - fromX) / length;
  const uz = (toZ - fromZ) / length;
  const nx = -uz;
  const nz = ux;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i < steps; i += 1) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const x0 = fromX + ux * length * t0;
    const z0 = fromZ + uz * length * t0;
    const x1 = fromX + ux * length * t1;
    const z1 = fromZ + uz * length * t1;
    const points=[[x0+nx*width/2,z0+nz*width/2],[x0-nx*width/2,z0-nz*width/2],
      [x1-nx*width/2,z1-nz*width/2],[x1+nx*width/2,z1+nz*width/2]];
    const base=positions.length/3;
    for(const [x,z] of points) positions.push(x,terrain.meshHeightAt(x,z)+yOffset,z);
    terrain.walkIndex?.add(points,yOffset);
    for (let k = 0; k < 4; k += 1) normals.push(0, 1, 0);
    uvs.push(0, t0 * length / 3, 1, t0 * length / 3, 1, t1 * length / 3, 0, t1 * length / 3);
    indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

/**
 * @param {object} options
 * @param {Array} options.monuments world.monuments
 * @param {object} options.terrain рельеф
 * @param {Array} options.roads дороги OSM
 */
export function buildMemorialEnvironments({ monuments = [], terrain, roads = [] } = {}) {
  const group = new THREE.Group();
  group.name = 'memorial-environments';
  if (!terrain || !Array.isArray(monuments) || monuments.length === 0) return group;

  const textures = {
    plaza: makePlazaTexture(),
    flag: makeStreetFlagTexture(),
  };
  const materials = {
    paving: new THREE.MeshStandardMaterial({
      map: textures.plaza, roughness: 0.93, metalness: 0.02,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
    pavingRed: new THREE.MeshStandardMaterial({
      map: textures.plaza, color: 0xbb8b78, roughness: 0.93, metalness: 0.02,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
    granite: new THREE.MeshStandardMaterial({ color: 0x9d9a92, roughness: 0.85 }),
    graniteDark: new THREE.MeshStandardMaterial({ color: 0x6f6c66, roughness: 0.8 }),
    soil: new THREE.MeshStandardMaterial({ color: 0x3f3428, roughness: 1 }),
    green: new THREE.MeshStandardMaterial({ color: 0x4a6030, roughness: 0.95, vertexColors: true }),
    wood: new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.9 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x4a4f52, roughness: 0.55, metalness: 0.45 }),
    globe: new THREE.MeshStandardMaterial({ color: 0xfff2cf, emissive: 0xffcf82, emissiveIntensity: 0.9, roughness: 0.5 }),
    flag: new THREE.MeshStandardMaterial({
      map: textures.flag, side: THREE.DoubleSide, roughness: 0.85,
      emissive: new THREE.Color(0x2a0606), emissiveIntensity: 0.25,
    }),
  };

  const buckets = {
    paving: [], pavingRed: [], granite: [], graniteDark: [], soil: [], wood: [], metal: [], globe: [], flag: [],
    wreath: [], trees: [],
  };
  const chainPositions = [];
  const flowerMatrices = [];
  const random = mulberry32(90210);

  const addFlowerBed = (cx, cz, width, depth, rotation, y) => {
    buckets.granite.push(box(width + 0.36, 0.26, depth + 0.36, cx, y + 0.1, cz, rotation));
    buckets.soil.push(box(width, 0.16, depth, cx, y + 0.2, cz, rotation));
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    const count = Math.max(6, Math.round(width * depth * 2.2));
    for (let i = 0; i < count; i += 1) {
      const lx = (random() - 0.5) * width * 0.82;
      const lz = (random() - 0.5) * depth * 0.78;
      const x = cx + lx * cos + lz * sin;
      const z = cz - lx * sin + lz * cos;
      flowerMatrices.push({ x, y: y + 0.52, z });
    }
  };

  for (const monument of monuments) {
    if(monument.id==='voskresensky') {
      const {x,z}=monument.position, angle=monument.group.rotation.y;
      const dx=-Math.sin(angle), dz=-Math.cos(angle);
      const path=pathStrip(terrain,x+25*dx,z+25*dz,x+34*dx,z+34*dz,4.58,.14);
      if(path)buckets.paving.push(path);
      continue;
    }
    if (monument.id==='shitov') {
      const path=pathStrip(terrain,-384.8,-437.5,-369.6,-459.2,3.8,.14);
      if(path) buckets.paving.push(path);
      continue;
    }
    const model = String(monument?.def?.model || '');
    const preset = PRESETS[model];
    if (!preset) continue;
    const baseX = Number(monument.position?.x);
    const baseZ = Number(monument.position?.z);
    if (!Number.isFinite(baseX) || !Number.isFinite(baseZ)) continue;
    // соборы: не заливаем плиткой холм — только дорожка, клумбы у входа, скамейки и фонари
    if (model === 'cathedral') {
      const roadTo = nearestRoad(roads, baseX, baseZ);
      if (roadTo && roadTo.distance > 6) {
        const startX = roadTo.x;
        const startZ = roadTo.z;
        const endX = baseX + (roadTo.x - baseX) * (9 / roadTo.distance);
        const endZ = baseZ + (roadTo.z - baseZ) * (9 / roadTo.distance);
        const path = pathStrip(terrain, startX, startZ, endX, endZ, 3.2, 0.16);
        if (path) buckets.paving.push(path);
        const yEnd = terrain.sampleHeight(endX, endZ) + 0.18;
        const dirX = (baseX - roadTo.x) / roadTo.distance;
        const dirZ = (baseZ - roadTo.z) / roadTo.distance;
        for (const side of [-1, 1]) {
          const bx = endX + dirZ * side * 3.2;
          const bz = endZ - dirX * side * 3.2;
          addFlowerBed(bx, bz, 2.4, 1.2, Math.atan2(dirX, dirZ), yEnd);
        }
        for (const side of [-1, 1]) {
          const bx = endX + dirZ * side * 5.6 + dirX * 2.2;
          const bz = endZ - dirX * side * 5.6 + dirZ * 2.2;
          const bench = benchGeometry();
          bench.applyMatrix4(new THREE.Matrix4().compose(
            new THREE.Vector3(bx, terrain.sampleHeight(bx, bz) + 0.12, bz),
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(dirX, dirZ)),
            new THREE.Vector3(1, 1, 1),
          ));
          buckets.wood.push(bench);
        }
        for (const t of [0.25, 0.55, 0.85]) {
          const px = startX + (endX - startX) * t + dirZ * 2.3;
          const pz = startZ + (endZ - startZ) * t - dirX * 2.3;
          const py = terrain.sampleHeight(px, pz) + 0.12;
          const lamp = lampGeometry();
          lamp.applyMatrix4(new THREE.Matrix4().makeTranslation(px, py, pz));
          buckets.metal.push(lamp);
          buckets.globe.push(new THREE.SphereGeometry(0.17, 8, 6).translate(px, py + 3.42, pz));
        }
      }
      continue;
    }

    const road = nearestRoad(roads, baseX, baseZ);
    const towardRoad = road ? Math.atan2(road.x - baseX, road.z - baseZ) : 0;

    // площадка повторяет ориентацию самого памятника (у комплексов — своя ось)
    const modelRotation = Number(monument.group?.rotation?.y);
    const rotation = model==='plaque' ? monument.group.children[0].rotation.y : Number.isFinite(modelRotation) ? modelRotation : towardRoad;
    const halfW = preset.halfW;
    const halfD = preset.halfD;
    // мемориальные доски висят на стене — площадку выносим от стены к улице
    let x = baseX;
    let z = baseZ;
    if (model === 'plaque') {
      x += Math.sin(rotation) * (halfD + 0.6);
      z += Math.cos(rotation) * (halfD + 0.6);
    }
    const yTop = sampleMaxHeight(terrain, x, z, halfW, halfD) + 0.14;
    const yMin = sampleMinHeight(terrain, x, z, halfW, halfD);
    const plinthDepth = Math.max(0.9, yTop - yMin + 0.6);

    // каменное основание, утопленное в рельеф, + плитка
    buckets.graniteDark.push(box(halfW * 2 + 0.9, plinthDepth, halfD * 2 + 0.9, x, yTop - plinthDepth / 2 - 0.02, z, rotation));
    const pavingBucket = preset.paving === 'red' ? buckets.pavingRed : buckets.paving;
    pavingBucket.push(box2Plane(textures, halfW * 2, halfD * 2, x, yTop + 0.02, z, rotation));
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[
      x+u*halfW*Math.cos(rotation)+v*halfD*Math.sin(rotation),
      z-u*halfW*Math.sin(rotation)+v*halfD*Math.cos(rotation)]);
    terrain.walkIndex?.add(corners,0,yTop+.02);
    // у бюстов — круглая клумба-кольцо вокруг постамента, как у памятника Тутаеву
    if (model === 'bust') {
      const inner = 2.3;
      const outer = 3.4;
      const ringSoil = new THREE.RingGeometry(inner, outer, 28, 1);
      ringSoil.rotateX(-Math.PI / 2);
      ringSoil.translate(x, yTop + 0.18, z);
      buckets.soil.push(ringSoil);
      for (const radius of [inner, outer]) {
        const torus = new THREE.TorusGeometry(radius, 0.09, 5, 28);
        torus.rotateX(Math.PI / 2);
        torus.translate(x, yTop + 0.2, z);
        buckets.granite.push(torus);
      }
      const rows = monument.id === 'tutaev-monument' ? 4 : 1;
      for (let row=0; row<rows; row++) {
        const count=rows===1 ? 26 : 78+row*7;
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2 + row*.32;
          const radius = inner + .22 + (rows===1 ? random()*.7 : row*.22+random()*.06);
          flowerMatrices.push({ x: x + Math.cos(angle) * radius, y: yTop + .47+random()*.065, z: z + Math.sin(angle) * radius,
            tint: rows===1 ? null : row===1 ? 0xffc324 : 0xe22529 });
        }
      }
    }
    // бордюр по периметру
    const curbHeight = 0.2;
    const curbY = yTop + 0.06;
    buckets.granite.push(box(halfW * 2 + 0.7, curbHeight, 0.34, x, curbY, z - (halfD + 0.2), rotation));
    buckets.granite.push(box(halfW * 2 + 0.7, curbHeight, 0.34, x, curbY, z + (halfD + 0.2), rotation));
    buckets.granite.push(box(0.34, curbHeight, halfD * 2 + 0.7, x - (halfW + 0.2), curbY, z, rotation));
    buckets.granite.push(box(0.34, curbHeight, halfD * 2 + 0.7, x + (halfW + 0.2), curbY, z, rotation));

    // ступени-подход с фронта
    if (model === 'complex' || model === 'obelisk' || model === 'bust') {
      const front = halfD + 0.9;
      const fx = x + Math.sin(rotation) * front;
      const fz = z + Math.cos(rotation) * front;
      buckets.granite.push(box(Math.min(9, halfW * 1.4), 0.16, 1.5, fx, yTop - 0.02, fz, rotation));
      buckets.granite.push(box(Math.min(7, halfW * 1.05), 0.32, 0.9, fx, yTop - 0.18, fz, rotation));
    }

    // клумбы с двух сторон от входа
    if (preset.beds > 0) {
      const bedOffset = halfD - 1.1;
      for (const side of [-1, 1]) {
        const bx = x + Math.cos(rotation) * side * (halfW * 0.55) + Math.sin(rotation) * bedOffset;
        const bz = z - Math.sin(rotation) * side * (halfW * 0.55) + Math.cos(rotation) * bedOffset;
        addFlowerBed(bx, bz, 2.6, 1.2, rotation, yTop);
      }
    }

    // венки у подножия
    for (let i = 0; i < preset.wreaths; i += 1) {      const angle = (i / Math.max(1, preset.wreaths)) * Math.PI * 2 + 0.4;
      const radius = model === 'complex' ? 2.6 : 1.9;
      const wx = x + Math.cos(angle) * radius;
      const wz = z + Math.sin(angle) * radius;
      const torus = new THREE.TorusGeometry(0.42, 0.11, 6, 14);
      torus.rotateX(Math.PI / 2);
      torus.rotateZ(angle);
      torus.translate(wx, yTop + 0.14, wz);
      buckets.wreath.push(torus);
    }

    // скамейки по бокам
    for (let i = 0; i < preset.benches; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const along = model === 'complex' ? halfW * 0.55 : halfW * 0.6;
      const lateral = halfD - 1.6;
      const bx = x + Math.cos(rotation) * side * lateral + Math.sin(rotation) * along;
      const bz = z - Math.sin(rotation) * side * lateral + Math.cos(rotation) * along;
      const bench = benchGeometry();
      const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3(bx, yTop + 0.06, bz),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotation + Math.PI / 2),
        new THREE.Vector3(1, 1, 1),
      );
      bench.applyMatrix4(matrix);
      buckets.wood.push(bench);
    }

    // фонари по углам
    for (let i = 0; i < preset.lamps; i += 1) {
      const angle = (i / Math.max(1, preset.lamps)) * Math.PI * 2 + Math.PI / 4;
      const lx = x + Math.cos(angle) * (halfW - 0.9);
      const lz = z + Math.sin(angle) * (halfD - 0.9);
      const lamp = lampGeometry();
      lamp.applyMatrix4(new THREE.Matrix4().makeTranslation(lx, yTop, lz));
      buckets.metal.push(lamp);
      const globe = new THREE.SphereGeometry(0.17, 8, 6).translate(lx, yTop + 3.42, lz);
      buckets.globe.push(globe);
    }

    // флаги у входа
    for (let i = 0; i < preset.flags; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const px = x + Math.cos(rotation) * side * (halfW - 1.3) + Math.sin(rotation) * (halfD + 1.1);
      const pz = z - Math.sin(rotation) * side * (halfW - 1.3) + Math.cos(rotation) * (halfD + 1.1);
      const pole = new THREE.CylinderGeometry(0.045, 0.06, 4.4, 6).translate(px, yTop + 2.2, pz);
      buckets.metal.push(pole);
      const flag = new THREE.PlaneGeometry(1.15, 2.2);
      flag.applyMatrix4(new THREE.Matrix4().compose(
        new THREE.Vector3(px + 0.6, yTop + 3.3, pz),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotation + Math.PI / 2),
        new THREE.Vector3(1, 1, 1),
      ));
      buckets.flag.push(flag);
    }

    // цепное ограждение по периметру (с проходом спереди)
    if (preset.fence) {
      const inset = 0.55;
      const posts = [];
      const perSideX = Math.max(3, Math.round(halfW / 1.9));
      const perSideZ = Math.max(2, Math.round(halfD / 1.9));
      const pushPost = (px, pz) => {
        const post = new THREE.CylinderGeometry(0.045, 0.06, 0.85, 6).translate(px, yTop + 0.42, pz);
        buckets.graniteDark.push(post);
        posts.push([px, pz]);
      };
      for (let i = 0; i <= perSideX; i += 1) {
        const t = -halfW + 0.4 + (i / perSideX) * (halfW * 2 - 0.8);
        pushPost(x + Math.cos(rotation) * t + Math.sin(rotation) * -(halfD - inset), z - Math.sin(rotation) * t + Math.cos(rotation) * -(halfD - inset));
        if (i < perSideX * 0.35 || i > perSideX * 0.65) {
          pushPost(x + Math.cos(rotation) * t + Math.sin(rotation) * (halfD - inset), z - Math.sin(rotation) * t + Math.cos(rotation) * (halfD - inset));
        }
      }
      for (let i = 0; i <= perSideZ; i += 1) {
        const t = -halfD + 0.4 + (i / perSideZ) * (halfD * 2 - 0.8);
        pushPost(x + Math.cos(rotation) * -(halfW - inset) + Math.sin(rotation) * t, z - Math.sin(rotation) * -(halfW - inset) + Math.cos(rotation) * t);
        pushPost(x + Math.cos(rotation) * (halfW - inset) + Math.sin(rotation) * t, z - Math.sin(rotation) * (halfW - inset) + Math.cos(rotation) * t);
      }
      for (let i = 1; i < posts.length; i += 1) {
        const a = posts[i - 1];
        const b = posts[i];
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 3.4) continue;
        const segments = 4;
        for (let k = 0; k < segments; k += 1) {
          const t0 = k / segments;
          const t1 = (k + 1) / segments;
          const sag = (v) => -Math.sin(Math.PI * v) * 0.22;
          chainPositions.push(a[0] + (b[0] - a[0]) * t0, yTop + 0.72 + sag(t0), a[1] + (b[1] - a[1]) * t0);
          chainPositions.push(a[0] + (b[0] - a[0]) * t1, yTop + 0.72 + sag(t1), a[1] + (b[1] - a[1]) * t1);
        }
      }
    }

    // деревья позади мемориала: фронт к улице остаётся открытым
    const rearAngle = towardRoad + Math.PI;
    for (let i = 0; i < preset.trees; i += 1) {
      const spread = (i - (preset.trees - 1) / 2) * 0.62;
      const angle = rearAngle + spread;
      const radius = 1.15 + (i % 2) * 0.12;
      const tx = x + Math.cos(angle) * (halfW + 3.5) * radius;
      const tz = z + Math.sin(angle) * (halfD + 3.5) * radius;
      const tree = parkTreeGeometry();
      const scale = 0.6 + (i % 3) * 0.05;
      tree.applyMatrix4(new THREE.Matrix4().compose(
        new THREE.Vector3(tx, terrain.sampleHeight(tx, tz), tz),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle),
        new THREE.Vector3(scale, scale, scale),
      ));
      buckets.trees.push(tree);
    }

    // дорожка к ближайшей дороге: от ближайшей точки периметра к проезжей части
    if (road && road.distance > 2) {
      const toRoadX = road.x - x;
      const toRoadZ = road.z - z;
      const toRoadLength = Math.hypot(toRoadX, toRoadZ) || 1;
      const dirX = toRoadX / toRoadLength;
      const dirZ = toRoadZ / toRoadLength;
      // пересечение луча с прямоугольником площадки (в локальных осях)
      const localX = dirX * Math.cos(-rotation) - dirZ * Math.sin(-rotation);
      const localZ = dirX * Math.sin(-rotation) + dirZ * Math.cos(-rotation);
      const scaleX = Math.abs(localX) > 1e-4 ? (halfW + 0.5) / Math.abs(localX) : Infinity;
      const scaleZ = Math.abs(localZ) > 1e-4 ? (halfD + 0.5) / Math.abs(localZ) : Infinity;
      const edge = Math.min(scaleX, scaleZ);
      const startX = x + dirX * edge;
      const startZ = z + dirZ * edge;
      const path = pathStrip(terrain, startX, startZ, road.x, road.z, model === 'plaque' ? 1.6 : 2.6, 0.12);
      if (path) buckets.paving.push(path);
    }
  }

  const push = (geometries, material, name) => {
    const merged = mergeGeometries(geometries.filter(Boolean));
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  push(buckets.paving, materials.paving, 'memorial-plazas');
  push(buckets.pavingRed, materials.pavingRed, 'memorial-plazas-red');
  push(buckets.granite, materials.granite, 'memorial-granite');
  push(buckets.graniteDark, materials.graniteDark, 'memorial-granite-dark');
  push(buckets.soil, materials.soil, 'memorial-soil');
  push(buckets.wood, materials.wood, 'memorial-benches');
  push(buckets.metal, materials.metal, 'memorial-metal');
  push(buckets.globe, materials.globe, 'memorial-lamps');
  push(buckets.flag, materials.flag, 'memorial-flags');
  push(buckets.wreath, new THREE.MeshStandardMaterial({ color: 0x3f5a32, roughness: 0.95 }), 'memorial-wreaths');
  push(buckets.trees, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), 'memorial-trees');
  if (flowerMatrices.length) {
    const colors = [0xc0392b, 0xe2b13c, 0xd9d3c4, 0xc0392b, 0xd2683c];
    const stems = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.016, 0.022, 0.34, 5),
      new THREE.MeshStandardMaterial({ color: 0x4f6a34, roughness: 0.9 }),
      flowerMatrices.length,
    );
    const heads = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.085, 6, 5),
      new THREE.MeshStandardMaterial({ roughness: 0.7 }),
      flowerMatrices.length,
    );
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    flowerMatrices.forEach((flower, index) => {
      matrix.makeTranslation(flower.x, flower.y - 0.17, flower.z);
      stems.setMatrixAt(index, matrix);
      matrix.makeTranslation(flower.x, flower.y, flower.z);
      heads.setMatrixAt(index, matrix);
      color.set(flower.tint ?? colors[index % colors.length]);
      heads.setColorAt(index, color);
    });
    stems.count = flowerMatrices.length;
    heads.count = flowerMatrices.length;
    stems.castShadow = false;
    heads.castShadow = false;
    group.add(stems, heads);
  }
  if (chainPositions.length) {
    const chainGeometry = new THREE.BufferGeometry();
    chainGeometry.setAttribute('position', new THREE.Float32BufferAttribute(chainPositions, 3));
    const chains = new THREE.LineSegments(chainGeometry, new THREE.LineBasicMaterial({ color: 0x2f3436, transparent: true, opacity: 0.85 }));
    chains.name = 'memorial-chains';
    group.add(chains);
  }
  return group;
}

/** Плоский прямоугольник плитки с UV-тайлингом (Box-грань через PlaneGeometry). */
function box2Plane(textures, width, depth, x, y, z, rotation) {
  const geometry = tiledPlane(textures.plaza, width, depth, 4);
  geometry.rotateX(-Math.PI / 2);
  geometry.rotateY(-rotation);
  geometry.translate(x, y, z);
  return geometry;
}
