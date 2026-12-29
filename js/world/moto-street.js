import { Fleet } from './vehicles.js?v=2026-12-29-31';
import { canopy, leafTexture } from './foliage.js?v=2026-12-29-31';
import { subtractCrossings } from './street-intersections.js?v=2026-12-29-31';
/** Улица Моторостроителей: покрытия, бульвар, арка, малые формы, деревья, транспорт.
 *  Всё строится по осевой линии из OSM и параметрам data/motorostroiteley.json.
 *  Ничего не меняет в существующих мешах — только добавляет детализацию поверх. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { mergeGeometries, hexColor } from './street-arc.js?v=2026-12-29-31';
import {
  makePromenadeTexture,
  makePlazaTexture,
  makeGrassTexture,
  makeSignTexture,
  makeBannerTexture,
  makeStreetFlagTexture,
  makeClearanceTexture,
  makeGarlandTexture,
} from './moto-textures.js?v=2026-12-29-31';

/* Высоты над рельефом: дорога в игре лежит на +0.2, площадки — чуть выше. */
const Y_PAVED = 0.12;
const Y_WALK = 0.13;
/* газон приподнят над старым тротуаром, чтобы тот не просвечивал галькой */
const Y_GRASS = 0.025;
const Y_MARK = 0.225;

function tiledMaterial(texture, { color = 0xffffff, roughness = 0.92 } = {}) {
  if (texture) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  return new THREE.MeshStandardMaterial({
    map: texture || null,
    color,
    roughness,
    metalness: 0.02,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

function simpleMaterial(color, { roughness = 0.9, metalness = 0, emissive = null, emissiveIntensity = 0 } = {}) {
  const material = new THREE.MeshStandardMaterial({ color, roughness, metalness });
  if (emissive !== null) {
    material.emissive = new THREE.Color(emissive);
    material.emissiveIntensity = emissiveIntensity;
  }
  return material;
}

/**
 * Полоса покрытия вдоль цепочки: четырёхугольники с UV в метрах.
 */
function buildStrip(chain, terrain, options) {
  const {
    from, to, innerFrom = 0, innerTo = 8, bothSides = true, side: onlySide = 1,
    yOffset = Y_PAVED, uScale = 8, vScale = 8, step = 3.2, uvRange = null,
  } = options;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const sides = bothSides ? [-1, 1] : [onlySide];
  const count = Math.max(1, Math.ceil((to - from) / step));
  for (const side of sides) {
    for (let i = 0; i < count; i += 1) {
      const s0 = from + ((to - from) * i) / count;
      const s1 = from + ((to - from) * (i + 1)) / count;
      const a = chain.lateral(s0, side * innerFrom);
      const b = chain.lateral(s0, side * innerTo);
      const c = chain.lateral(s1, side * innerTo);
      const d = chain.lateral(s1, side * innerFrom);
      const uInner = uvRange ? uvRange[0] : (side * innerFrom) / uScale;
      const uOuter = uvRange ? uvRange[1] : (side * innerTo) / uScale;
      // обход вершин всегда против часовой стрелки сверху: у зеркальной стороны
      // иначе грани смотрят вниз и меш читается тёмным (освещение снизу)
      const points = side < 0
        ? [[a, uInner, s0], [d, uInner, s1], [c, uOuter, s1], [b, uOuter, s0]]
        : [[a, uInner, s0], [b, uOuter, s0], [c, uOuter, s1], [d, uInner, s1]];
      const base = positions.length / 3;
      for (const [point, u, v] of points) {
        const y = terrain.meshHeightAt(point[0], point[1]) + yOffset;
        positions.push(point[0], y, point[1]);
        uvs.push(u, v / vScale);
      }
      if (yOffset === Y_PAVED || yOffset === Y_WALK) {
        terrain.walkIndex?.add([a,b,c,d], yOffset);
      }
      for (let k = 0; k < 4; k += 1) normals.push(0, 1, 0);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

/** Бордюр по кромке покрытия. */
function buildCurb(chain, terrain, from, to, offset, { height = 0.26, width = 0.28, step = 3 } = {}) {
  const geometries = [];
  const count = Math.max(1, Math.ceil((to - from) / step));
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i += 1) {
      const s0 = from + ((to - from) * i) / count;
      const s1 = from + ((to - from) * (i + 1)) / count;
      const p0 = chain.lateral(s0, side * offset);
      const p1 = chain.lateral(s1, side * offset);
      const length = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      if (length < 0.3) continue;
      const geometry = new THREE.BoxGeometry(width, height, length + 0.06);
      const mx = (p0[0] + p1[0]) / 2;
      const mz = (p0[1] + p1[1]) / 2;
      const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3(mx, terrain.meshHeightAt(mx, mz) + height / 2 - 0.025, mz),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(p1[0] - p0[0], p1[1] - p0[1])),
        new THREE.Vector3(1, 1, 1),
      );
      geometry.applyMatrix4(matrix);
      geometries.push(geometry);
    }
  }
  return mergeGeometries(geometries);
}

/* ---------- геометрии малых форм ---------- */

function bollardGeometry() {
  const geometry = new THREE.CylinderGeometry(0.17, 0.24, 0.58, 4);
  geometry.rotateY(Math.PI / 4);
  geometry.translate(0, 0.29, 0);
  return geometry;
}

function benchGeometry() {
  const parts=[],wood=0x9b6946,steel=0x404c4d;
  const box=(w,h,d,x,y,z,c)=>parts.push(colorize(new THREE.BoxGeometry(w,h,d).translate(x,y,z),c));
  for(const z of [-.68,.68]){
    box(.52,.08,.08,0,.08,z,steel);
    box(.07,.37,.07,-.19,.25,z,steel);
    box(.07,.85,.07,.22,.46,z,steel);
    box(.58,.07,.08,0,.43,z,steel);
  }
  for(let i=0;i<5;i++)box(.105,.055,1.9,(i-2)*.12,.48,0,wood);
  for(let i=0;i<3;i++)box(.06,.13,1.9,.26,.66+i*.16,0,wood);
  return mergeGeometries(parts);
}

function lampGeometry() {
  return mergeGeometries([
    new THREE.CylinderGeometry(0.07, 0.11, 6.4, 7).translate(0, 3.2, 0),
    new THREE.BoxGeometry(0.1, 0.1, 1.5).translate(0, 6.3, 0.6),
    new THREE.BoxGeometry(0.1, 0.1, 1.2).translate(0, 6.5, -0.5),
  ]);
}

function lanternGeometry() {
  return mergeGeometries([
    // тёмный корпус светильника и небольшое светящееся дно
    new THREE.BoxGeometry(0.3, 0.1, 0.56).translate(0, 6.3, 1.24),
    new THREE.BoxGeometry(0.26, 0.1, 0.44).translate(0, 6.46, -1.0),
  ]);
}

function utilityPoleGeometry() {
  return mergeGeometries([
    new THREE.CylinderGeometry(0.12, 0.18, 8, 6).translate(0, 4, 0),
    new THREE.BoxGeometry(1.6, 0.09, 0.09).translate(0, 7.1, 0),
    new THREE.BoxGeometry(1.2, 0.09, 0.09).translate(0, 6.5, 0),
  ]);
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

function treeBranch(from,to,radius,color) {
  const a=new THREE.Vector3(...from),b=new THREE.Vector3(...to);
  const direction=b.clone().sub(a),length=direction.length();
  const branch=new THREE.CylinderGeometry(radius*.45,radius,length,5);
  branch.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize()));
  const center=a.add(b).multiplyScalar(.5);
  return colorize(branch.translate(center.x,center.y,center.z),color);
}

function lindenGeometry() {
  const parts = [];
  parts.push(colorize(new THREE.CylinderGeometry(0.14, 0.22, 3.0, 6).translate(0, 1.5, 0), 0x6a5641));
  for(const [x,z] of [[-.8,.36],[.82,-.32],[-.38,-.55],[.46,.56]])
    parts.push(treeBranch([0,2.1,0],[x,4.05,z],.085,0x6a5641));
  const layers = [
    [0, 4.35, 0, 1.22, 1.12, 0x5d7a38],
    [-0.78, 3.95, 0.36, 0.92, 0.92, 0x54702f],
    [0.82, 4.05, -0.32, 0.98, 0.98, 0x66833c],
    [0.16, 5.05, 0.26, 0.92, 0.86, 0x5d7a38],
    [-0.38, 4.62, -0.55, 0.78, 0.78, 0x4f6b2c],
    [0.46, 3.62, 0.56, 0.74, 0.74, 0x53702e],
  ];
  for (const [x, y, z, sx, sy, color] of layers) {
    const geometry = canopy(1, 2);
    geometry.scale(sx, sy, sx);
    geometry.translate(x, y, z);
    parts.push(colorize(geometry, color));
  }
  // Smaller clusters break up the outline of the crown at street level.
  for(let i=0;i<14;i++){
    const angle=i*2.39996,level=i%3,rad=[1.29,1.18,.79][level];
    const leaf=canopy(1,0);
    leaf.scale(.44+(i%3)*.06,.40+(i%2)*.10,.44+(i%3)*.06);
    leaf.translate(Math.cos(angle)*rad,3.8+level*.59,Math.sin(angle)*rad);
    parts.push(colorize(leaf,[0x658040,0x587434,0x728a47][i%3]));
  }
  return mergeGeometries(parts);
}

function birchGeometry() {
  const parts = [];
  parts.push(colorize(new THREE.CylinderGeometry(0.09, 0.15, 4.6, 6).translate(0, 2.3, 0), 0xd6d2c4));
  const layers = [
    [-0.42, 5.35, 0.24, 1.02, 1.35, 0x6f8a45],
    [0.52, 5.0, -0.22, 0.9, 1.1, 0x7a944c],
    [0.1, 6.1, 0.12, 0.76, 0.95, 0x849b54],
    [-0.15, 4.6, -0.5, 0.7, 0.8, 0x698440],
  ];
  for (const [x, y, z, sx, sy, color] of layers) {
    const geometry = canopy(1, 2);
    geometry.scale(sx, sy, sx);
    geometry.translate(x, y, z);
    parts.push(colorize(geometry, color));
  }
  return mergeGeometries(parts);
}

function buildArch({ chain, terrain, config }) {
  const group = new THREE.Group();
  group.name = 'moto-arch';
  const arch = config.arch || {};
  const s = Number(arch.s) || 0;
  const halfWidth = Math.max(6, (Number(arch.width) || 15) / 2);
  const height = Number(arch.height) || 7.2;
  const [cx, cz] = chain.at(s);
  const dir = chain.dir(s);
  const rotY = Math.atan2(dir[0], dir[1]);
  const groundY = terrain.sampleHeight(cx, cz) + Y_PAVED;

  const bars = [];
  const addBar = (x1, y1, x2, y2, thickness = 0.09) => {
    const length = Math.hypot(x2 - x1, y2 - y1);
    if (length < 0.01) return;
    const geometry = new THREE.BoxGeometry(thickness, length, thickness);
    geometry.rotateZ(Math.atan2(x2 - x1, y2 - y1));
    geometry.translate((x1 + x2) / 2, (y1 + y2) / 2, 0);
    bars.push(geometry);
  };
  for (const side of [-1, 1]) {
    const x = side * halfWidth;
    for (const offset of [-0.26, 0.26]) addBar(x + offset, 0, x + offset, height * 0.55, 0.1);
    const panels = 5;
    for (let i = 0; i < panels; i += 1) {
      const y0 = (height * 0.55 * i) / panels;
      const y1 = (height * 0.55 * (i + 1)) / panels;
      addBar(x - 0.26, y0, x + 0.26, y1, 0.07);
      addBar(x + 0.26, y0, x - 0.26, y1, 0.07);
    }
    for (let i = 0; i <= panels; i += 1) {
      const y = (height * 0.55 * i) / panels;
      addBar(x - 0.26, y, x + 0.26, y, 0.06);
    }
  }
  const beamY = height * 0.72;
  const panels = 12;
  for (let i = 0; i < panels; i += 1) {
    const x0 = -halfWidth + (2 * halfWidth * i) / panels;
    const x1 = -halfWidth + (2 * halfWidth * (i + 1)) / panels;
    addBar(x0, beamY, x1, beamY, 0.08);
    addBar(x0, beamY + 0.5, x1, beamY + 0.5, 0.08);
    addBar(x0, beamY, x1, beamY + 0.5, 0.06);
  }
  for (const side of [-1, 1]) addBar(side * halfWidth, height * 0.55, side * halfWidth, beamY + 0.5, 0.1);

  const steelMesh = new THREE.Mesh(mergeGeometries(bars), simpleMaterial(0x9aa0a4, { roughness: 0.5, metalness: 0.55 }));
  steelMesh.castShadow = true;
  steelMesh.receiveShadow = true;
  group.add(steelMesh);

  const bannerTexture = makeBannerTexture(arch.text || 'С ДНЁМ ВЕЛИКОЙ ПОБЕДЫ!');
  const bannerWidth = halfWidth * 2 - 0.4;
  const bannerSingle = new THREE.MeshStandardMaterial({
    map: bannerTexture,
    side: THREE.FrontSide,
    roughness: 0.82,
    metalness: 0,
    emissive: new THREE.Color(0x2a0606),
    emissiveIntensity: 0.35,
  });
  // два полотнища лицом в обе стороны: с изнанки текст не зеркалится
  const bannerFront = new THREE.Mesh(new THREE.PlaneGeometry(bannerWidth, 1.55), bannerSingle);
  bannerFront.position.set(0, beamY - 0.8, 0.04);
  group.add(bannerFront);
  const bannerBack = new THREE.Mesh(new THREE.PlaneGeometry(bannerWidth, 1.55), bannerSingle);
  bannerBack.position.set(0, beamY - 0.8, -0.04);
  bannerBack.rotation.y = Math.PI;
  group.add(bannerBack);

  const clearanceTexture = makeClearanceTexture(arch.clearance || '3,0');
  const clearanceMaterial = new THREE.MeshStandardMaterial({
    map: clearanceTexture, transparent: true, side: THREE.DoubleSide, roughness: 0.7,
  });
  const clearance = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), clearanceMaterial);
  clearance.position.set(0, beamY + 0.62, 0.03);
  group.add(clearance);

  const strapGeometries = [];
  for (let i = -3; i <= 3; i += 1) {
    const x = (i / 3) * (halfWidth - 1.2);
    strapGeometries.push(new THREE.BoxGeometry(0.05, 1.7, 0.05).translate(x, beamY - 0.8, 0.07));
  }
  group.add(new THREE.Mesh(mergeGeometries(strapGeometries), simpleMaterial(0x5c6266, { roughness: 0.55, metalness: 0.45 })));

  group.position.set(cx, groundY, cz);
  group.rotation.y = rotY;
  return group;
}

/* ---------- киоск ---------- */

function buildKiosk({ chain, terrain, kiosk }) {
  const group = new THREE.Group();
  const s = Number(kiosk.s) || 0;
  const side = Number(kiosk.side) || 1;
  const offset = Number(kiosk.offset) || 12;
  const width = Number(kiosk.width) || 5.4;
  const depth = Number(kiosk.depth) || 3.6;
  const [x, z] = chain.lateral(s, side * offset);
  const y = terrain.sampleHeight(x, z);
  const dir = chain.dir(s);
  const rotY = Math.atan2(dir[0], dir[1]) + Math.PI / 2 + (side < 0 ? Math.PI : 0);
  const bodyMaterial = simpleMaterial(hexColor(kiosk.wall || '#8b8172'), { roughness: 0.85 });
  const roofMaterial = simpleMaterial(0x4a4f52, { roughness: 0.7, metalness: 0.2 });
  const glassMaterial = simpleMaterial(0x456473, { roughness: 0.22, metalness: 0.25 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(width, 3.0, depth), bodyMaterial);
  body.position.set(0, 1.5, 0);
  body.castShadow = true;
  group.add(body);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(width + 0.7, 0.18, depth + 0.7), roofMaterial);
  roof.position.set(0, 3.1, 0);
  roof.castShadow = true;
  group.add(roof);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 1.7, 0.08), glassMaterial);
  glass.position.set(0, 1.45, depth / 2 + 0.02);
  group.add(glass);
  const metalParts=[];
  const trim=(w,h,d,x,y,z)=>metalParts.push(new THREE.BoxGeometry(w,h,d).translate(x,y,z));
  const front=depth/2+.075,windowWidth=width*.72;
  for(const x of [-windowWidth/2,0,windowWidth/2])trim(.045,1.76,.055,x,1.45,front);
  for(const y of [.57,1.92,2.32])trim(windowWidth+.07,.045,.055,0,y,front);
  trim(windowWidth+.18,.075,.28,0,.57,front+.07);
  // Side service door and the folded metal edges of the roof.
  trim(.065,2.36,.06,width/2+.025,1.2,-.53);
  trim(.065,2.36,.06,width/2+.025,1.2,.53);
  trim(.065,.06,1.12,width/2+.025,2.38,0);
  trim(width+.68,.09,.08,0,3.04,depth/2+.34);
  const frame=new THREE.Mesh(mergeGeometries(metalParts),simpleMaterial(0x636b69,{roughness:.65,metalness:.25}));
  group.add(frame);
  const door=new THREE.Mesh(new THREE.BoxGeometry(.045,2.23,.98),simpleMaterial(0x434a48));
  door.position.set(width/2+.02,1.16,0);group.add(door);
  const handle=new THREE.Mesh(new THREE.BoxGeometry(.065,.32,.045),simpleMaterial(0xa6aaa6));
  handle.position.set(width/2+.065,1.13,.34);group.add(handle);
  if (kiosk.name) {
    const texture = makeSignTexture(kiosk.name, kiosk.bg || '#2f4a6a', kiosk.fg || '#ffffff');
    const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8 });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.86, Math.max(0.7, width * 0.22)), material);
    sign.position.set(0, 2.72, depth / 2 + 0.12);
    group.add(sign);
  }
  group.position.set(x, y, z);
  group.rotation.y = rotY;
  return group;
}

/* ---------- основная сборка ---------- */

export function buildMotoStreet({ chain, terrain, config, crossings: roadCrossings = [] } = {}) {
  const group = new THREE.Group();
  group.name = 'moto-street';
  if (!chain || !terrain || !config) return group;

  const sections = (Array.isArray(config.sections) ? config.sections : []).flatMap(section =>
    subtractCrossings(Number(section.from) || 0, Math.min(chain.total, Number(section.to) || 0), roadCrossings)
      .map(([from, to]) => ({ ...section, from, to })));
  const total = chain.total;
  const promenadeTexture = makePromenadeTexture();
  const plazaTexture = makePlazaTexture();
  const grassTexture = makeGrassTexture();

  const promenadeMaterial = tiledMaterial(promenadeTexture, { color: 0xd8d0c2, roughness: 0.94 });
  const plazaMaterial = tiledMaterial(plazaTexture, { color: 0xcfc8bb, roughness: 0.94 });
  const lawnMaterial = tiledMaterial(grassTexture, { color: 0xaab292, roughness: 1 });
  lawnMaterial.userData.seasonRole='ground';
  const walkMaterial = tiledMaterial(plazaTexture, { color: 0xe7ded2, roughness: 0.96 });
  for(const m of [promenadeMaterial,plazaMaterial,walkMaterial])m.userData.seasonRole='paving';
  const curbMaterial = simpleMaterial(0x9d9a91, { roughness: 0.9 });

  const promenadeSections = [];
  const asphaltSections = [];
  let promenadeFrom = total;
  let promenadeTo = 0;

  for (const section of sections) {
    const from = Math.max(0, Math.min(total, Number(section.from) || 0));
    const to = Math.max(0, Math.min(total, Number(section.to) || 0));
    if (to - from < 2) continue;
    const halfWidth = Number(section.halfWidth) || 4.6;
    if (section.kind === 'promenade' || section.kind === 'plaza') {
      promenadeSections.push({ from, to, halfWidth, kind: section.kind, lawn: Number(section.lawn) || 0 });
      promenadeFrom = Math.min(promenadeFrom, from);
      promenadeTo = Math.max(promenadeTo, to);
      group.add(new THREE.Mesh(
        buildStrip(chain, terrain, {
          from, to, innerFrom: 0, innerTo: halfWidth, uvRange: [0.5, 1],
          yOffset: Y_PAVED, uScale: section.kind === 'plaza' ? 9.5 : 8.6, vScale: section.kind === 'plaza' ? 9.5 : 8.6,
        }),
        section.kind === 'plaza' ? plazaMaterial : promenadeMaterial,
      ));
      if (Number(section.lawn) > 0) {
        const lawn = Number(section.lawn);
        group.add(new THREE.Mesh(
          buildStrip(chain, terrain, { from, to, innerFrom: halfWidth, innerTo: halfWidth + lawn, yOffset: Y_GRASS, uScale: 6, vScale: 6 }),
          lawnMaterial,
        ));
        group.add(new THREE.Mesh(
          buildCurb(chain, terrain, from, to, halfWidth + lawn, { height: 0.16, width: 0.22 }),
          curbMaterial,
        ));
      }
      group.add(new THREE.Mesh(
        buildCurb(chain, terrain, from, to, halfWidth, { height: 0.24, width: 0.28 }),
        curbMaterial,
      ));
    } else {
      asphaltSections.push({ from, to, halfWidth, sidewalk: Number(section.sidewalk) || 2.4, verge: Number(section.verge) || 3.4 });
      const sidewalk = Number(section.sidewalk) || 2.4;
      const verge = Number(section.verge) || 3.4;
      group.add(new THREE.Mesh(
        buildStrip(chain, terrain, { from, to, innerFrom: halfWidth + 0.22, innerTo: halfWidth + 0.22 + sidewalk, yOffset: Y_WALK, uScale: 5, vScale: 5 }),
        walkMaterial,
      ));
      group.add(new THREE.Mesh(
        buildStrip(chain, terrain, { from, to, innerFrom: halfWidth + 0.22 + sidewalk, innerTo: halfWidth + 0.22 + sidewalk + verge, yOffset: Y_GRASS, uScale: 6, vScale: 6 }),
        lawnMaterial,
      ));
      group.add(new THREE.Mesh(
        buildCurb(chain, terrain, from, to, halfWidth, { height: 0.24, width: 0.26 }),
        curbMaterial,
      ));
    }
  }

  /* ---------- разметка ---------- */
  const markMaterial = new THREE.MeshStandardMaterial({
    color: 0xe8e6dc,
    roughness: 0.8,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const markGeometries = [];
  // зебры: полосы поперёк улицы
  for (const crossing of Array.isArray(config.crossings) ? config.crossings : []) {
    const s = Number(crossing) || 0;
    const paved=promenadeSections.some(section=>s>=section.from&&s<=section.to);
    const dir = chain.dir(s);
    for (let i = -4; i <= 4; i += 1) {
      const [x, z] = chain.lateral(s,i*.94);
      const bar = new THREE.BoxGeometry(.48,.012,3.8);
      const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3(x, terrain.meshHeightAt(x, z) + (paved ? Y_PAVED+.014 : Y_MARK), z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(dir[0], dir[1])),
        new THREE.Vector3(1, 1, 1),
      );
      bar.applyMatrix4(matrix);
      markGeometries.push(bar);
    }
  }
  if (markGeometries.length) {
    const marks = new THREE.Mesh(mergeGeometries(markGeometries), markMaterial);
    marks.name = 'moto-markings';
    marks.receiveShadow = true;
    group.add(marks);
  }

  /* ---------- болларды ---------- */
  const bollardSpots = [];
  const skipNear = (s, list, radius) => list.some((value) => Math.abs(value - s) < radius);
  const crossings = (Array.isArray(config.crossings) ? config.crossings : []).map(Number);
  if(config.arch?.exit) crossings.push(config.arch.exit);
  const archS = Number(config.arch?.s) || -100;
  for (const section of promenadeSections) {
    for (let s = section.from + 4; s <= section.to - 3; s += Number(config.props?.bollardStep) || 3.2) {
      if (skipNear(s, crossings, 5) || Math.abs(s - archS) < 4) continue;
      for (const side of [-1, 1]) {
        const [x, z] = chain.lateral(s, side * (section.halfWidth - 0.42));
        bollardSpots.push({ x, z });
      }
    }
  }
  if (bollardSpots.length) {
    const bollards = new THREE.InstancedMesh(bollardGeometry(), simpleMaterial(0xb4aea2, { roughness: 0.88 }), bollardSpots.length);
    const matrix = new THREE.Matrix4();
    bollardSpots.forEach((spot, index) => {
      matrix.compose(
        new THREE.Vector3(spot.x, terrain.sampleHeight(spot.x, spot.z) + Y_PAVED, spot.z),
        new THREE.Quaternion(),
        new THREE.Vector3(1, 1, 1),
      );
      bollards.setMatrixAt(index, matrix);
    });
    bollards.count = bollardSpots.length;
    bollards.castShadow = true;
    bollards.receiveShadow = true;
    bollards.name = 'moto-bollards';
    group.add(bollards);
  }

  /* ---------- скамейки-блоки ---------- */
  const benchSpots = [];
  for (const section of promenadeSections) {
    let index = 0;
    const step = Number(config.props?.benchStep) || 14;
    for (let s = section.from + 10; s <= section.to - 8; s += step) {
      if (skipNear(s, crossings, 7) || Math.abs(s - archS) < 6) continue;
      const dir = chain.dir(s);
      const side = index % 2 ? -1 : 1;
      const [x, z] = chain.lateral(s, side * (section.halfWidth - 1.5));
      if((config.kiosks||[]).some(k=>k.paved&&Math.abs(k.s-s)<3&&k.side===side))continue;
      benchSpots.push({ x, z, angle: Math.atan2(dir[0], dir[1])+(side>0?Math.PI:0) });
      index += 1;
    }
  }
  if (benchSpots.length) {
    const benches = new THREE.InstancedMesh(benchGeometry(), new THREE.MeshStandardMaterial({vertexColors:true,roughness:.88}), benchSpots.length);
    const matrix = new THREE.Matrix4();
    benchSpots.forEach((spot, index) => {
      matrix.compose(
        new THREE.Vector3(spot.x, terrain.sampleHeight(spot.x, spot.z) + Y_PAVED, spot.z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spot.angle),
        new THREE.Vector3(1, 1, 1),
      );
      benches.setMatrixAt(index, matrix);
    });
    benches.count = benchSpots.length;
    benches.castShadow = true;
    benches.receiveShadow = true;
    benches.name = 'moto-benches';
    group.add(benches);
  }

  /* ---------- фонари, флаги, гирлянды ---------- */
  const lampSpots = [];
  for (const section of promenadeSections) {
    let index = 0;
    for (let s = section.from + 8; s < section.to - 4; s += Number(config.props?.lampStep) || 26) {
      const side = index % 2 === 0 ? 1 : -1;
      const [x, z] = chain.lateral(s, side * (section.halfWidth - 0.85));
      lampSpots.push({ x, z, s, side, angle: Math.atan2(chain.dir(s)[0], chain.dir(s)[1]) });
      index += 1;
    }
  }
  for (const section of asphaltSections) {
    let index = 0;
    for (let s = section.from + 10; s < section.to - 6; s += (Number(config.props?.lampStep) || 26) + 6) {
      const side = index % 2 === 0 ? -1 : 1;
      const [x, z] = chain.lateral(s, side * (section.halfWidth + section.sidewalk + 0.7));
      lampSpots.push({ x, z, s, side, angle: Math.atan2(chain.dir(s)[0], chain.dir(s)[1]) });
      index += 1;
    }
  }
  if (lampSpots.length) {
    const postMaterial = simpleMaterial(0x3a4044, { roughness: 0.55, metalness: 0.45 });
    const lamps = new THREE.InstancedMesh(lampGeometry(), postMaterial, lampSpots.length);
    const lanterns = new THREE.InstancedMesh(lanternGeometry(), simpleMaterial(0xffe6b0, {
      roughness: 0.4, emissive: 0xffc061, emissiveIntensity: 0.9,
    }), lampSpots.length);
    const matrix = new THREE.Matrix4();
    lampSpots.forEach((spot, index) => {
      const y = terrain.sampleHeight(spot.x, spot.z) + Y_PAVED;
      const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spot.angle);
      matrix.compose(new THREE.Vector3(spot.x, y, spot.z), quaternion, new THREE.Vector3(1, 1, 1));
      lamps.setMatrixAt(index, matrix);
      lanterns.setMatrixAt(index, matrix);
    });
    lamps.count = lampSpots.length;
    lanterns.count = lampSpots.length;
    lamps.castShadow = true;
    group.add(lamps, lanterns);

    // красные флаги на столбах
    const flagTexture = makeStreetFlagTexture();
    const flagMaterial = new THREE.MeshStandardMaterial({
      map: flagTexture, side: THREE.DoubleSide, roughness: 0.85,
      emissive: new THREE.Color(0x2a0a0a), emissiveIntensity: 0.3,
    });
    const flagGeometries = [];
    for (const spot of lampSpots) {
      const plane = new THREE.PlaneGeometry(0.78, 2.1);
      const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3(spot.x + Math.cos(spot.angle) * 0, terrain.sampleHeight(spot.x, spot.z) + 4.15, spot.z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spot.angle + Math.PI / 2),
        new THREE.Vector3(1, 1, 1),
      );
      plane.applyMatrix4(matrix);
      flagGeometries.push(plane);
    }
    if (flagGeometries.length) {
      const flags = new THREE.Mesh(mergeGeometries(flagGeometries), flagMaterial);
      flags.name = 'moto-flags';
      group.add(flags);
    }
  }

  /* ---------- деревья, кусты ---------- */
  const treeSpotsLinden = [];
  const treeSpotsBirch = [];
  const pushTree = (x, z, kind) => {
    if(terrain.roadIndex?.hit(x,z,{margin:.75}) ||
      terrain.walkIndex?.offsetAt(x,z,terrain.meshHeightAt(x,z))>0)return;
    if (kind === 'birch') treeSpotsBirch.push({ x, z });
    else treeSpotsLinden.push({ x, z });
  };
  // Plant in the narrow lawns visible in the street panoramas. Keep the
  // forecourt, service entrances and school gate open.
  const planting=[
    [-1, [620,642,672,707,736,781,800,819,842,875,908,932]],
    [ 1, [627,654,677,705,730,753,785,805,834,858,880,907,935,950]]
  ];
  for(const [side,locations] of planting)for(const s of locations){
    const section=promenadeSections.find(a=>s>a.from+3&&s<a.to-3);
    if(!section||skipNear(s,crossings,5)||Math.abs(s-archS)<5||Math.abs(s-(config.arch?.exit||-100))<5)continue;
    const [x,z]=chain.lateral(s,side*(section.halfWidth+2.2));
    pushTree(x,z,Math.round(s)%4===0?'birch':'linden');
  }
  for(const section of asphaltSections){
    for(let s=section.from+8;s<section.to-6;s+=11.5){
      const side=Math.floor(s/11.5)%2===0?-1:1;
      const [x,z]=chain.lateral(s,side*(section.halfWidth+section.sidewalk+1.7));
      pushTree(x,z,Math.round(s)%3===0?'birch':'linden');
    }
  }
  const leaves=leafTexture();
  leaves.wrapS=leaves.wrapT=THREE.RepeatWrapping;
  const treeMaterial = new THREE.MeshStandardMaterial({ map:leaves, vertexColors: true, roughness: 0.95, metalness: 0 });
  for (const [spots, geometry] of [[treeSpotsLinden, lindenGeometry()], [treeSpotsBirch, birchGeometry()]]) {
    if (!spots.length) continue;
    const trees = new THREE.InstancedMesh(geometry, treeMaterial, spots.length);
    const matrix = new THREE.Matrix4();
    spots.forEach((spot, index) => {
      matrix.compose(
        new THREE.Vector3(spot.x, terrain.sampleHeight(spot.x, spot.z) + Y_GRASS, spot.z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (index * 1.7) % (Math.PI * 2)),
        new THREE.Vector3(0.92 + (index % 3) * 0.06, 0.95 + (index % 4) * 0.05, 0.92 + (index % 3) * 0.06),
      );
      trees.setMatrixAt(index, matrix);
    });
    trees.count = spots.length;
    trees.castShadow = true;
    trees.receiveShadow = false;
    trees.name = 'moto-trees';
    group.add(trees);
  }

  /* ---------- гирлянды флажков через бульвар ---------- */
  const garlandTexture = makeGarlandTexture();
  const garlandMaterial = new THREE.MeshStandardMaterial({
    map: garlandTexture, transparent: true, side: THREE.DoubleSide, roughness: 0.85, alphaTest: 0.15,
  });
  const garlandGeometries = [];
  for (const section of promenadeSections) {
    for (let s = section.from + 30; s < section.to - 20; s += Number(config.props?.garlandStep) || 46) {
      const plane = new THREE.PlaneGeometry(section.halfWidth * 2 + 3, 0.62);
      const [x, z] = chain.at(s);
      const dir = chain.dir(s);
      const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3(x, terrain.sampleHeight(x, z) + 5.6, z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(dir[0], dir[1]) + Math.PI / 2),
        new THREE.Vector3(1, 1, 1),
      );
      plane.applyMatrix4(matrix);
      garlandGeometries.push(plane);
    }
  }
  if (garlandGeometries.length) {
    const garlands = new THREE.Mesh(mergeGeometries(garlandGeometries), garlandMaterial);
    garlands.name = 'moto-garlands';
    group.add(garlands);
  }

  /* ---------- арка ---------- */
  if (config.arch) group.add(buildArch({ chain, terrain, config }));
  if(config.arch?.exit) group.add(buildArch({chain,terrain,config:{arch:{...config.arch,s:config.arch.exit}}}));

  /* ---------- киоски ---------- */
  for (const kiosk of Array.isArray(config.kiosks) ? config.kiosks : []) {
    try {
      if (roadCrossings.some(gap => kiosk.s >= gap.from - 5 && kiosk.s <= gap.to + 5)) continue;
      const center = chain.lateral(kiosk.s, kiosk.side * kiosk.offset);
      const radius = Math.hypot(kiosk.width, kiosk.depth) / 2;
      if (terrain.onArtery?.(...center, radius)) continue;
      if(kiosk.paved){
        const pad=buildStrip(chain,terrain,{from:kiosk.s-kiosk.width/2-.4,to:kiosk.s+kiosk.width/2+.4,
          innerFrom:6.95,innerTo:kiosk.offset+kiosk.depth/2+.4,bothSides:false,side:kiosk.side,
          yOffset:Y_WALK,uScale:4,vScale:4});
        const paving=new THREE.Mesh(pad,walkMaterial);
        paving.receiveShadow=true;group.add(paving);
      }
      group.add(buildKiosk({ chain, terrain, kiosk }));
    } catch { /* пропускаем битый элемент конфига */ }
  }

  /* ---------- припаркованные машины ---------- */
  const carSpots = (Array.isArray(config.parkedCars) ? config.parkedCars : []).filter(car => {
    if(promenadeSections.some(section=>car.s>=section.from && car.s<=section.to && Math.abs(car.offset)<=section.halfWidth+1.5)) return false;
    const [x,z] = chain.lateral(Number(car.s) || 0, (Number(car.side) || 1) * (Number(car.offset) || 7));
    return !terrain.roadIndex?.hit(x,z,{margin:2.5,drivable:true,matches:r=>/50-летия победы/i.test(r.l || '')});
  });
  if (carSpots.length) {
    const cars = new Fleet(carSpots.length);
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    carSpots.forEach((car, index) => {
      const [x, z] = chain.lateral(Number(car.s) || 0, (Number(car.side) || 1) * (Number(car.offset) || 7));
      const dir = chain.dir(Number(car.s) || 0);
      matrix.compose(
        new THREE.Vector3(x, Math.max(terrain.meshHeightAt(x,z) + Y_PAVED, terrain.roadSurfaceAt?.(x,z) || -Infinity), z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(dir[0], dir[1]) + (Number(car.angle) || 0)),
        new THREE.Vector3(1, 1, 1),
      );
      cars.setMatrixAt(index, matrix);
      color.set(car.color || '#b8bcc0');
      cars.setColorAt(index, color);
    });
    cars.count = carSpots.length;
    cars.castShadow = true;
    cars.receiveShadow = true;
    cars.name = 'moto-cars';
    group.add(cars);
  }

  /* ---------- столбы и провода (южный участок) ---------- */
  const poleSpots = [];
  for (const section of asphaltSections) {
    for (let s = section.from + 20; s < section.to - 10; s += 42) {
      const [x, z] = chain.lateral(s, (section.halfWidth + section.sidewalk + 0.5));
      poleSpots.push({ x, z });
    }
  }
  if (poleSpots.length) {
    const poles = new THREE.InstancedMesh(utilityPoleGeometry(), simpleMaterial(0x5b5148, { roughness: 0.9 }), poleSpots.length);
    const matrix = new THREE.Matrix4();
    poleSpots.forEach((spot, index) => {
      matrix.compose(
        new THREE.Vector3(spot.x, terrain.sampleHeight(spot.x, spot.z) + Y_WALK, spot.z),
        new THREE.Quaternion(),
        new THREE.Vector3(1, 1, 1),
      );
      poles.setMatrixAt(index, matrix);
    });
    poles.count = poleSpots.length;
    poles.castShadow = true;
    group.add(poles);

    const wirePositions = [];
    for (let i = 1; i < poleSpots.length; i += 1) {
      const a = poleSpots[i - 1];
      const b = poleSpots[i];
      for (const height of [7.1, 6.5, 6.9]) {
        const segments = 6;
        for (let k = 0; k < segments; k += 1) {
          const t0 = k / segments;
          const t1 = (k + 1) / segments;
          const sag = (v) => Math.sin(Math.PI * v) * 0.35;
          const ya = terrain.sampleHeight(a.x, a.z) + height - sag(t0);
          const yb = terrain.sampleHeight(b.x, b.z) + height - sag(t1);
          wirePositions.push(a.x + (b.x - a.x) * t0, ya, a.z + (b.z - a.z) * t0);
          wirePositions.push(a.x + (b.x - a.x) * t1, yb, a.z + (b.z - a.z) * t1);
        }
      }
    }
    if (wirePositions.length) {
      const wireGeometry = new THREE.BufferGeometry();
      wireGeometry.setAttribute('position', new THREE.Float32BufferAttribute(wirePositions, 3));
      const wires = new THREE.LineSegments(wireGeometry, new THREE.LineBasicMaterial({ color: 0x2c2c2c, transparent: true, opacity: 0.7 }));
      wires.name = 'moto-wires';
      group.add(wires);
    }
  }

  void promenadeFrom;
  void promenadeTo;
  return group;
}
