import { canopy, leafTexture } from './foliage.js?v=2026-12-29-28';
/** Детализация улиц города по панорамам: тротуары с историческим мощением или
 *  бетоном, бордюры, фонари (старинные/современные), липы, скамейки, клумбы.
 *  Работает по конфигу data/street-detail.json: один набор merged-мешей на весь город. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { mergeGeometries } from './street-arc.js?v=2026-12-29-28';
import { isVictoryAvenue } from './avenue-layout.js?v=2026-12-29-28';
import { makePromenadeTexture, makePlazaTexture, makeAsphaltTexture } from './moto-textures.js?v=2026-12-29-28';

const STYLE = {
  historic: { sidewalk: 2.2, lamp: 'lantern', paving: 'brick', treeStep: 13, benchStep: 58, soil: true },
  mixed: { sidewalk: 2.4, lamp: 'lantern', paving: 'brick', treeStep: 12, benchStep: 46, soil: true },
  modern: { sidewalk: 2.6, lamp: 'modern', paving: 'concrete', treeStep: 14, benchStep: 70, soil: false },
  avenue: { sidewalk: 3.0, lamp: 'modern', paving: 'slabs', treeStep: 11, benchStep: 38, soil: true },
};

/** Простая цепочка по одному OSM-сегменту дороги (без сшивания соседних улиц). */
function polylineChain(points) {
  const cum = [0];
  for (let i = 1; i < points.length; i += 1) {
    cum.push(cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  const total = cum[cum.length - 1] || 0;
  const at = (s) => {
    const value = Math.max(0, Math.min(total, Number(s) || 0));
    let index = 0;
    while (index < cum.length - 2 && cum[index + 1] < value) index += 1;
    const span = cum[index + 1] - cum[index] || 1;
    const t = (value - cum[index]) / span;
    const a = points[index];
    const b = points[index + 1] || points[index];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const dir = (s) => {
    const a = at(Math.max(0, s - 1));
    const b = at(Math.min(total, s + 1));
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  };
  const lateral = (s, offset) => {
    const [x, z] = at(s);
    const [dx, dz] = dir(s);
    return [x - dz * offset, z + dx * offset];
  };
  return { total, at, dir, lateral };
}

function stripGeometry(chain, terrain, from, to, innerFrom, innerTo, uvRange, yOffset, uScale, vScale) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const step = 3.4;
  const count = Math.max(1, Math.ceil((to - from) / step));
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i += 1) {
      const s0 = from + ((to - from) * i) / count;
      const s1 = from + ((to - from) * (i + 1)) / count;
      if (terrain.onArtery?.(...chain.lateral((s0+s1)/2,side*(innerFrom+innerTo)/2))) continue;
      const a = chain.lateral(s0, side * innerFrom);
      const b = chain.lateral(s0, side * innerTo);
      const c = chain.lateral(s1, side * innerTo);
      const d = chain.lateral(s1, side * innerFrom);
      const uInner = uvRange ? uvRange[0] : 0;
      const uOuter = uvRange ? uvRange[1] : 1;
      const points = side < 0
        ? [[a, uInner, s0], [d, uInner, s1], [c, uOuter, s1], [b, uOuter, s0]]
        : [[a, uInner, s0], [b, uOuter, s0], [c, uOuter, s1], [d, uInner, s1]];
      const base = positions.length / 3;
      for (const [point, u, v] of points) {
        positions.push(point[0], terrain.meshHeightAt(point[0], point[1]) + yOffset, point[1]);
        uvs.push(u, v / vScale);
      }
      terrain.walkIndex?.add([a,b,c,d], yOffset);
      for (let k = 0; k < 4; k += 1) normals.push(0, 1, 0);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

/** Полоса газона/клумба по кромке тротуара. */
function flowerBedGeometry(x, z, rotation, terrain, width = 1.6, depth = 0.7, withFlowers = true) {
  const y = terrain.sampleHeight(x, z);
  const geometries = [
    new THREE.BoxGeometry(width, 0.24, depth).translate(x, y + 0.12, z),
  ];
  const soil = new THREE.BoxGeometry(width - 0.2, 0.12, depth - 0.18).translate(x, y + 0.24, z);
  const flowers = [];
  if (withFlowers) {
    const colors = [0xc0392b, 0xe2b13c, 0xd9d3c4];
    for (let i = 0; i < 6; i += 1) {
      const fx = x + (i % 3 - 1) * (width * 0.3);
      const fz = z + (Math.floor(i / 3) - 0.5) * (depth * 0.5);
      const stem = new THREE.CylinderGeometry(0.02, 0.025, 0.26, 5).translate(fx, y + 0.42, fz);
      colorize(stem, 0x4f6a34);
      flowers.push(stem);
      const head = new THREE.SphereGeometry(0.07, 5, 4).translate(fx, y + 0.56, fz);
      colorize(head, colors[i % colors.length]);
      flowers.push(head);
    }
  }
  return { granite: geometries, soil: [soil], flowers };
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

function curbGeometry(chain, terrain, from, to, offset, height = 0.24, width = 0.26) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const step = 4;
  const count = Math.max(1, Math.ceil((to - from) / step));
  const pushQuad = (points, normal) => {
    const base = positions.length / 3;
    for (const point of points) positions.push(point[0], point[1], point[2]);
    for (let k = 0; k < 4; k += 1) normals.push(normal[0], normal[1], normal[2]);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i += 1) {
      const s0 = from + ((to - from) * i) / count;
      const s1 = from + ((to - from) * (i + 1)) / count;
      if (terrain.onArtery?.(...chain.lateral((s0+s1)/2,side*offset))) continue;
      const inner0 = chain.lateral(s0, side * (offset - width / 2));
      const inner1 = chain.lateral(s1, side * (offset - width / 2));
      const outer0 = chain.lateral(s0, side * (offset + width / 2));
      const outer1 = chain.lateral(s1, side * (offset + width / 2));
      const top0 = terrain.meshHeightAt(inner0[0], inner0[1]) + height - 0.025;
      const top1 = terrain.meshHeightAt(inner1[0], inner1[1]) + height - 0.025;
      // верхняя грань бордюра
      pushQuad([
        [inner0[0], top0, inner0[1]],
        [inner1[0], top1, inner1[1]],
        [outer1[0], top1, outer1[1]],
        [outer0[0], top0, outer0[1]],
      ], [0, 1, 0]);
      // наружная вертикальная грань (видна с обочины)
      const bottom0 = terrain.meshHeightAt(outer0[0], outer0[1]) - 0.025;
      const bottom1 = terrain.meshHeightAt(outer1[0], outer1[1]) - 0.025;
      const dir = chain.dir((s0 + s1) / 2);
      const normal = [side * -dir[1], 0, side * dir[0]];
      pushQuad([
        [outer0[0], top0, outer0[1]],
        [outer1[0], top1, outer1[1]],
        [outer1[0], bottom1, outer1[1]],
        [outer0[0], bottom0, outer0[1]],
      ], normal);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

function lanternGeometry() {
  const parts = [];
  parts.push(new THREE.CylinderGeometry(0.055, 0.09, 3.5, 7).translate(0, 1.75, 0));
  parts.push(new THREE.BoxGeometry(0.35, 0.09, 0.35).translate(0, 3.55, 0));
  parts.push(new THREE.ConeGeometry(0.28, 0.24, 4).rotateY(Math.PI / 4).translate(0, 3.95, 0));
  return mergeGeometries(parts);
}

function lanternGlassGeometry() {
  return new THREE.BoxGeometry(0.24, 0.3, 0.24).translate(0, 3.72, 0);
}

function modernLampGeometry() {
  return mergeGeometries([
    new THREE.CylinderGeometry(0.07, 0.11, 6.2, 7).translate(0, 3.1, 0),
    new THREE.BoxGeometry(0.1, 0.1, 1.4).translate(0, 6.1, 0.55),
  ]);
}

function modernLampGlassGeometry() {
  return new THREE.BoxGeometry(0.34, 0.14, 0.6).translate(0, 6.02, 1.18);
}

function benchGeometry() {
  return mergeGeometries([
    new THREE.BoxGeometry(1.7, 0.07, 0.45).translate(0, 0.46, 0),
    new THREE.BoxGeometry(0.06, 0.42, 0.4).translate(-0.74, 0.23, 0),
    new THREE.BoxGeometry(0.06, 0.42, 0.4).translate(0.74, 0.23, 0),
    new THREE.BoxGeometry(1.7, 0.14, 0.05).translate(0, 0.68, -0.2),
  ]);
}

function lindenGeometry() {
  const parts = [];
  const trunk = new THREE.CylinderGeometry(0.13, 0.2, 2.9, 6).translate(0, 1.45, 0);
  colorize(trunk, 0x6a5641);
  parts.push(trunk);
  const layers = [
    [0, 4.2, 0, 1.25, 1.1, 0x5d7a38],
    [-0.75, 3.85, 0.35, 0.95, 0.95, 0x54702f],
    [0.8, 3.95, -0.3, 1.0, 1.0, 0x66833c],
    [0.1, 5.0, 0.2, 0.95, 0.85, 0x5d7a38],
  ];
  for (const [x, y, z, sx, sy, color] of layers) {
    const geometry = canopy(1, 1);
    geometry.scale(sx, sy, sx);
    geometry.translate(x, y, z);
    colorize(geometry, color);
    parts.push(geometry);
  }
  return mergeGeometries(parts);
}

function modernBollardGeometry() {
  return mergeGeometries([
    new THREE.CylinderGeometry(0.11, 0.14, 0.9, 6).translate(0, 0.45, 0),
    new THREE.SphereGeometry(0.13, 6, 5).translate(0, 0.9, 0),
  ]);
}

/**
 * @param {object} options
 * @param {Array} options.roads дороги OSM
 * @param {object} options.terrain рельеф
 * @param {object} options.config data/street-detail.json
 * @param {(x:number,z:number,r:number)=>boolean} options.isBlocked проверка занятости
 * @param {(x:number,z:number)=>boolean} options.isOnRoad проверка проезжей части
 */
export function buildStreetDetail({ roads = [], terrain, config = null, isBlocked = () => false, isOnRoad = () => false } = {}) {
  const group = new THREE.Group();
  group.name = 'street-detail';
  if (!terrain || !config || !Array.isArray(config.streets)) return group;

  const textures = {
    brick: makePromenadeTexture(),
    slabs: makePlazaTexture(),
    concrete: makeAsphaltTexture(),
  };
  const materials = {
    brick: new THREE.MeshStandardMaterial({
      map: textures.brick, roughness: 0.93, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
    slabs: new THREE.MeshStandardMaterial({
      map: textures.slabs, color: 0xcfc8bb, roughness: 0.94, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
    concrete: new THREE.MeshStandardMaterial({
      map: textures.concrete, color: 0xc9c6be, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
    curb: new THREE.MeshStandardMaterial({ color: 0x9d9a91, roughness: 0.9 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x33383b, roughness: 0.6, metalness: 0.45 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xffc061, emissiveIntensity: 0.8, roughness: 0.5 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x7d5b3a, roughness: 0.9 }),
    granite: new THREE.MeshStandardMaterial({ color: 0x8a877e, roughness: 0.9 }),
    soil: new THREE.MeshStandardMaterial({ color: 0x3f3428, roughness: 1 }),
  };

  const buckets = {
    brick: [], slabs: [], concrete: [], curb: [], metal: [],
    lampGlass: [], benches: [], trees: [], bollards: [], granite: [], soil: [], flowers: [],
  };
  const lampSpots = [];
  const treeSpots = [];
  const processed = [];
  let streetIndex = 0;

  for (const street of config.streets) {
    if (!street || !street.pattern) continue;
    let pattern;
    try {
      pattern = new RegExp(street.pattern, 'i');
    } catch {
      continue;
    }
    // каждый сегмент OSM обрабатываем отдельно: улицы бывают разорваны на куски,
    // и сшивание разных концов давало диагональные «мосты» через весь город
    const segments = [];
    for (const road of roads) {
      if (isVictoryAvenue(road)) continue;
      if (!pattern.test(String(road.l || ''))) continue;
      const points = (road.p || []).filter((point) => Array.isArray(point) && point.length >= 2).map((point) => [Number(point[0]), Number(point[1])]);
      if (points.length < 2) continue;
      const chain = polylineChain(points);
      if (chain.total >= 40) segments.push(chain);
    }
    if (segments.length === 0) continue;
    const style = { ...(STYLE[street.kind] || STYLE.historic), ...(street.overrides || {}) };
    let halfWidth = 0;
    for (const road of roads) {
      if (isVictoryAvenue(road)) continue;
      if (!pattern.test(String(road.l || ''))) continue;
      halfWidth = Math.max(halfWidth, (Number(road.w) || 6.5) / 2);
    }
    halfWidth = Math.max(2.2, halfWidth || 3.25);
    for (const chain of segments) {
    const from = Number(street.from) || 4;
    const to = Math.min(chain.total, Number(street.to) || chain.total - 4);
    if (to - from < 30) continue;
    const sidewalk = Number(street.sidewalk) || style.sidewalk;
    const uvRange = style.paving === 'brick' ? [0.055, 0.175] : style.paving === 'slabs' ? [0.5, 1] : [0.5, 1];
    const pavingMaterial = style.paving === 'brick' ? 'brick' : style.paving === 'slabs' ? 'slabs' : 'concrete';
    buckets[pavingMaterial].push(stripGeometry(
      chain, terrain, from, to, halfWidth + 0.42, halfWidth + 0.42 + sidewalk,
      uvRange, 0.14, 2.4, 3.2,
    ));
    buckets.curb.push(curbGeometry(chain, terrain, from, to, halfWidth + 0.3));
    // внешний бордюр не строим: кромка газона и так читается

    // фонари
    const lampStep = Number(street.lampStep) || (style.lamp === 'lantern' ? 26 : 30);
    let lampIndex = 0;
    for (let s = from + 8; s < to - 4; s += lampStep) {
      const side = lampIndex % 2 === 0 ? 1 : -1;
      const [x, z] = chain.lateral(s, side * (halfWidth + 0.42 + sidewalk - 0.55));
      if (isBlocked(x, z, 0.5) || isOnRoad(x, z)) continue;
      lampSpots.push({ x, z, angle: Math.atan2(chain.dir(s)[0], chain.dir(s)[1]), style: style.lamp });
      lampIndex += 1;
    }

    // деревья
    const treeStep = Number(street.treeStep) || style.treeStep;
    if (treeStep > 0) {
      let treeIndex = 0;
      for (let s = from + 10; s < to - 6; s += treeStep * 1.25) {
        const side = treeIndex % 2 === 0 ? -1 : 1;
        const [x, z] = chain.lateral(s, side * (halfWidth + 0.42 + sidewalk + 1.1));
        if (isBlocked(x, z, 0.7) || isOnRoad(x, z)) continue;
        treeSpots.push({ x, z, angle: (s * 0.37) % (Math.PI * 2) });
        treeIndex += 1;
      }
    }

    // скамейки
    const benchStep = Number(street.benchStep) || style.benchStep;
    if (benchStep > 0) {
      let benchIndex = 0;
      for (let s = from + 20; s < to - 12; s += benchStep) {
        const side = benchIndex % 2 === 0 ? 1 : -1;
        const [x, z] = chain.lateral(s, side * (halfWidth + 0.42 + sidewalk - 0.7));
        if (isBlocked(x, z, 0.6) || isOnRoad(x, z)) continue;
        const bench = benchGeometry();
        bench.applyMatrix4(new THREE.Matrix4().compose(
          new THREE.Vector3(x, terrain.sampleHeight(x, z) + 0.3, z),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(chain.dir(s)[0], chain.dir(s)[1]) + Math.PI / 2),
          new THREE.Vector3(1, 1, 1),
        ));
        buckets.benches.push(bench);
        benchIndex += 1;
      }
    }

    // клумбы на исторических улицах
    if (style.soil) {
      for (let s = from + 30; s < to - 20; s += 68) {
        const side = Math.floor(s / 68) % 2 === 0 ? 1 : -1;
        const [x, z] = chain.lateral(s, side * (halfWidth + 0.42 + sidewalk - 0.9));
        if (isBlocked(x, z, 0.8) || isOnRoad(x, z)) continue;
        const bed = flowerBedGeometry(x, z, 0, terrain);
        buckets.granite.push(...bed.granite);
        buckets.soil.push(...bed.soil);
        buckets.flowers.push(...bed.flowers);
      }
    }

    // болларды вдоль широких тротуаров проспекта
    if (style.paving === 'slabs' && street.bollards) {
      for (let s = from + 6; s < to - 4; s += 4.5) {
        for (const side of [-1, 1]) {
          const [x, z] = chain.lateral(s, side * (halfWidth + 0.5));
          if (isBlocked(x, z, 0.4) || terrain.onArtery?.(x,z)) continue;
          buckets.bollards.push(modernBollardGeometry().translate(x, terrain.sampleHeight(x, z) + 0.3, z));
        }
      }
    }
    processed.push(street.pattern);
    }
    streetIndex += 1;
  }

  if (lampSpots.length) {
    const lantern = lampSpots.filter((spot) => spot.style === 'lantern');
    const modern = lampSpots.filter((spot) => spot.style === 'modern');
    const buildLamps = (spots, bodyGeometry, glassGeometry) => {
      if (!spots.length) return;
      const bodies = new THREE.InstancedMesh(bodyGeometry, materials.metal, spots.length);
      const glasses = new THREE.InstancedMesh(glassGeometry, materials.glass, spots.length);
      const matrix = new THREE.Matrix4();
      spots.forEach((spot, index) => {
        matrix.compose(
          new THREE.Vector3(spot.x, terrain.sampleHeight(spot.x, spot.z) + 0.3, spot.z),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spot.angle),
          new THREE.Vector3(1, 1, 1),
        );
        bodies.setMatrixAt(index, matrix);
        glasses.setMatrixAt(index, matrix);
      });
      bodies.count = spots.length;
      glasses.count = spots.length;
      bodies.castShadow = true;
      group.add(bodies, glasses);
    };
    buildLamps(lantern, lanternGeometry(), lanternGlassGeometry());
    buildLamps(modern, modernLampGeometry(), modernLampGlassGeometry());
  }
  if (treeSpots.length) {
    const trees = new THREE.InstancedMesh(lindenGeometry(), new THREE.MeshStandardMaterial({ map: leafTexture(), vertexColors: true, roughness: 0.95 }), treeSpots.length);
    const matrix = new THREE.Matrix4();
    treeSpots.forEach((spot, index) => {
      const scale = 0.85 + (index % 3) * 0.06;
      matrix.compose(
        new THREE.Vector3(spot.x, terrain.sampleHeight(spot.x, spot.z) + 0.06, spot.z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spot.angle),
        new THREE.Vector3(scale, scale, scale),
      );
      trees.setMatrixAt(index, matrix);
    });
    trees.count = treeSpots.length;
    trees.castShadow = true;
    group.add(trees);
  }
  if (buckets.bollards.length) {
    const merged = mergeGeometries(buckets.bollards);
    if (merged) group.add(new THREE.Mesh(merged, materials.granite));
  }
  const push = (geometries, material, name) => {
    const merged = mergeGeometries(geometries.filter(Boolean));
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = name;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  push(buckets.brick, materials.brick, 'street-brick-walks');
  push(buckets.slabs, materials.slabs, 'street-slab-walks');
  push(buckets.concrete, materials.concrete, 'street-concrete-walks');
  push(buckets.curb, materials.curb, 'street-curbs');
  push(buckets.benches, materials.wood, 'street-benches');
  push(buckets.granite, materials.granite, 'street-beds');
  push(buckets.soil, materials.soil, 'street-soil');
  push(buckets.flowers, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), 'street-flowers');
  group.userData = { streets: processed.length, lamps: lampSpots.length, trees: treeSpots.length };
  return group;
}
