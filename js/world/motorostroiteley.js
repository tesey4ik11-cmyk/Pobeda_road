/** Улица Моторостроителей: единый слой детализации по панорамам Яндекс.Карт.
 *  Состав: покрытия и бульвар (moto-street.js), детали реальных домов (moto-buildings.js),
 *  вывески реальных магазинов и таблички. Все параметры — data/motorostroiteley.json. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { makeStreetChain, streetFacing, facadePoint, mergeGeometries, hexColor } from './street-arc.js?v=2026-12-25-23';
import { buildMotoStreet } from './moto-street.js?v=2026-12-25-23';
import { buildMotoBuildings } from './moto-buildings.js?v=2026-12-25-23';
import { makePlazaTexture, makeSignTexture } from './moto-textures.js?v=2026-12-25-23';
import { streetCrossings } from './street-intersections.js?v=2026-12-25-23';

const STREET_RE = /моторостроител/i;
/** Размер одного слота атласа вывесок. */
const SIGN_W = 512;
const SIGN_H = 128;
const ATLAS_COLS = 4;
// Distances from the centre of each street frontage, in metres (617, 686).
const SHOP_FRONTS={
  '54а':{'АПТЕКА':[0,2.45,2.39,.46],'АПРЕЛЬ':[-2.65,2.1,2.39,.46]},
  '56а':{'МАГНИТ':[0,4.2,2.43,.49]},
  '63':{'УЛЫБКА РАДУГИ':[-9.5,6.3,2.36,.52],'ЮГ':[9.5,4.1,2.36,.52],
    'ПЯТЁРОЧКА':[0,5.8,2.36,.52]},
  '53б':{'ЗОДИАК':[0,6.6,6.12,.87],DNS:[10.5,6.6,5.25,.78],
    'ЛУМУ':[0,9.8,2.77,.82],'МЫ ЗДЕСЬ! КАНЦЕЛЯРИЯ':[10.5,6.6,2.77,.72]},
  '57а':{'РУСЬМЕБЕЛЬ':[10.4,7.6,5.28,.75],'ДИКСИ':[0,6,2.63,.88],SOLO:[-10.4,4.2,2.64,.8]}
};

function normalize(value) {
  return String(value || '')
    .toLowerCase()
    .replaceAll('ё', 'е')
    .trim();
}

/** Дом по адресу улицы (самое крупное пятно, если адрес повторяется). */
function findBuildings(buildings, addresses) {
  const result = new Map();
  for (const building of buildings) {
    if (!Array.isArray(building?.p) || building.p.length < 3) continue;
    if (!STREET_RE.test(String(building.st || ''))) continue;
    const key = normalize(building.hn);
    if (!key) continue;
    if (!addresses || addresses.has(key)) {
      let area = 0;
      for (let i = 0; i < building.p.length; i += 1) {
        const a = building.p[i];
        const b = building.p[(i + 1) % building.p.length];
        area += a[0] * b[1] - b[0] * a[1];
      }
      const candidate = { building, area: Math.abs(area / 2) };
      const current = result.get(key);
    if (!current || (key==='63' && (Number(building.f)||2)<(Number(current.building.f)||2)) ||
      (!(key==='63' && (Number(building.f)||2)>(Number(current.building.f)||2)) && candidate.area > current.area))
      result.set(key, candidate);
    }
  }
  return result;
}

/** Ребро дома, на котором логично повесить вывеску: длинная наружная стена,
 *  обращённая к улице (для сложных пятен это витринный фасад, а не торец). */
function bestSignEdge(building, chain, maxDistance = 70, preferredIndex = null) {
  const polygon = building.p;
  const center = [0, 0];
  for (const point of polygon) { center[0] += point[0]; center[1] += point[1]; }
  center[0] /= polygon.length;
  center[1] /= polygon.length;
  let best = null;
  for (let i = 0; i < polygon.length; i += 1) {
    if(preferredIndex!==null && i!==preferredIndex)continue;
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 5) continue;
    const mx = (a[0] + b[0]) / 2;
    const mz = (a[1] + b[1]) / 2;
    let nx = -(b[1] - a[1]) / length;
    let nz = (b[0] - a[0]) / length;
    if ((mx - center[0]) * nx + (mz - center[1]) * nz < 0) { nx = -nx; nz = -nz; }
    const projected = chain.project(mx, mz);
    const axis = chain.at(projected.s);
    if (nx * (axis[0] - mx) + nz * (axis[1] - mz) < 0) continue;
    if (projected.distance > maxDistance) continue;
    const score = length - projected.distance * 0.4;
    if (!best || score > best.score) {
      best = { score, s: projected.s, distance: projected.distance, edge: { a: [a[0], a[1]], b: [b[0], b[1]], mx, mz, nx, nz, length } };
    }
  }
  return best;
}

/**
 * Вывески магазинов на фасадах по панорамам: один атлас + один меш.
 */
function buildShopSigns({ chain, terrain, buildings, config, pads }) {
  const group = new THREE.Group();
  group.name = 'moto-shop-signs';
  const entries = Array.isArray(config?.shops) ? config.shops : [];
  if (!chain || entries.length === 0) return group;
  const addressSet = new Set(entries.map((entry) => normalize(entry.addr)));
  const found = findBuildings(buildings, addressSet);
  const padByBuilding = new Map();
  for (const pad of pads || []) if (pad?.building) padByBuilding.set(pad.building, pad.padY);

  const placements = [];
  for (const entry of entries) {
    const key = normalize(entry.addr);
    const record = found.get(key);
    if (!record) continue;
    const preferred={'54а':2,'56а':0,'63':0}[key]??null;
    const facing = bestSignEdge(record.building, chain, Number(entry.maxDistance) || 70,preferred);
    if (!facing) continue;
    const padY = padByBuilding.get(record.building);
    const groundY = Number.isFinite(padY) ? padY : terrain.sampleHeight(facing.edge.mx, facing.edge.mz);
    placements.push({ entry, facing, groundY, buildingFloors: Number(record.building.f) || 2 });
  }
  if (placements.length === 0) return group;
  group.userData.shops = placements.map(p => ({ address: p.entry.addr, name: p.entry.name }));

  // группируем по дому, чтобы несколько вывесок не наезжали друг на друга
  const byBuilding = new Map();
  for (const placement of placements) {
    const key = normalize(placement.entry.addr);
    if (!byBuilding.has(key)) byBuilding.set(key, []);
    byBuilding.get(key).push(placement);
  }
  for (const list of byBuilding.values()) {
    list.sort((a, b) => a.entry.name.localeCompare(b.entry.name));
    const count = list.length;
    const edgeLength = Math.max(2.4, list[0].facing.edge.length - 0.8);
    const maxWidth = Math.max(2.0, edgeLength / count - 0.3);
    list.forEach((placement, index) => {
      const width = Math.min(maxWidth, Math.max(2.6, 1.3 + String(placement.entry.name).length * 0.2));
      const spread = Math.min(edgeLength - width - 0.2, Math.max(0, (edgeLength - width) * 0.72));
      placement.width = width;
      placement.along = count === 1 ? 0 : -spread / 2 + (spread * index) / Math.max(1, count - 1);
      const floors = Math.max(1, Math.round(Number(placement.buildingFloors) || 5));
      // вывеска — фризовая полоса над витринами первого этажа, как на панорамах
      if (floors <= 1) {
        placement.height = 0.6;
        placement.y = placement.groundY + 2.2;
      } else {
        // Keep the entire sign below the first balcony slab.
        placement.height = .58;
        placement.y = placement.groundY + 2.36;
        if (['56','58'].includes(placement.entry.addr)) {
          const bays = Math.max(1, Math.round(list[0].facing.edge.length/18))*6;
          placement.along = -.5*list[0].facing.edge.length/bays;
          placement.width = 2.35;
          placement.y = placement.groundY + 2.48;
        }
      }
      const layout=SHOP_FRONTS[placement.entry.addr]?.[placement.entry.name];
      if(layout){
        const [offset,width,y,height]=layout;
        placement.along=offset;placement.width=width;placement.height=height;
        placement.y=placement.groundY+y;
        placement.depth=['54а','56а'].includes(placement.entry.addr) ? .36 : .64;
        if(placement.entry.addr==='63')placement.depth=1.6;
      }
    });
  }

  const mall=byBuilding.get('53б')?.[0];
  if(mall){
    const edge=mall.facing.edge, half=edge.length/2-.25;
    const point=(u,v)=>{const q=facadePoint(edge,u,v);return [q.x,q.z]};
    for(let i=0;i<4;i++){
      const depth=.89+i*.33;
      terrain.walkIndex.add([point(-half,0),point(half,0),point(half,depth),point(-half,depth)],0,mall.groundY+.14*(4-i)+.0125);
    }
    const vertices=[],uv=[],faces=[],cols=30,rows=17;
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const u=(2*i/cols-1)*half,v=1.86+j;
      const [x,z]=point(u,v);
      const ground=terrain.meshHeightAt(x,z);
      const y=j===0?Math.max(mall.groundY+.024,ground+.036):ground+.036;
      vertices.push(x,y,z);
      uv.push(u/4,v/4);
      if(i&&j){
        const k=vertices.length/3-1;
        faces.push(k-cols-2,k-1,k,k-cols-2,k,k-cols-1);
      }
    }
    terrain.walkIndex.add([point(-half,1.86),point(half,1.86),point(half,1.86+rows),point(-half,1.86+rows)],.036);
    const floor=new THREE.BufferGeometry();
    floor.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    floor.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    floor.setIndex(faces);floor.computeVertexNormals();
    const tiles=makePlazaTexture();
    tiles.wrapS=tiles.wrapT=THREE.RepeatWrapping;
    const square=new THREE.Mesh(floor,new THREE.MeshStandardMaterial({map:tiles,color:0xd9d3ca,roughness:.94}));
    square.name='zodiac-square';square.receiveShadow=true;group.add(square);
  }

  // атлас
  const canvas = document.createElement('canvas');
  const rows = Math.max(1, Math.ceil(placements.length / ATLAS_COLS));
  canvas.width = SIGN_W * ATLAS_COLS;
  canvas.height = SIGN_H * rows;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  placements.forEach((placement, index) => {
    const slot = makeSignTexture(placement.entry.name, placement.entry.bg || '#2f3430', placement.entry.fg || '#f0e6d2');
    const col = index % ATLAS_COLS;
    const row = Math.floor(index / ATLAS_COLS);
    if (slot?.image) ctx.drawImage(slot.image, col * SIGN_W, row * SIGN_H, SIGN_W, SIGN_H);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.8,
    metalness: 0.05,
    emissive: new THREE.Color(0x111111),
    emissiveIntensity: 0.18,
    side: THREE.DoubleSide,
  });

  const positions = [];
  const uvs = [];
  const indices = [];
  placements.forEach((placement, index) => {
    const { facing } = placement;
    const height = placement.height;
    const y = placement.y;
    const entrance = ['56','58'].includes(placement.entry.addr);
    const point = facadePoint(facing.edge, placement.along, placement.depth || (entrance ? 1.57 : placement.entry.addr === '63а' ? .74 : .32));
    const width = placement.width;
    const half = width / 2;
    const ux = (facing.edge.b[0] - facing.edge.a[0]) / facing.edge.length;
    const uz = (facing.edge.b[1] - facing.edge.a[1]) / facing.edge.length;
    // нормаль грани из порядка вершин: (-uz, 0, ux); если она смотрит внутрь — разворачиваем
    const faceNx = -uz;
    const faceNz = ux;
    const flip = faceNx * facing.edge.nx + faceNz * facing.edge.nz < 0;
    const col = index % ATLAS_COLS;
    const row = Math.floor(index / ATLAS_COLS);
    const u0 = col / ATLAS_COLS;
    const u1 = (col + 1) / ATLAS_COLS;
    const v1 = 1 - row / rows;
    const v0 = 1 - (row + 1) / rows;
    const corners = [
      [point.x - ux * half, y, point.z - uz * half],
      [point.x + ux * half, y, point.z + uz * half],
      [point.x + ux * half, y + height, point.z + uz * half],
      [point.x - ux * half, y + height, point.z - uz * half],
    ];
    const base = positions.length / 3;
    for (const corner of corners) positions.push(corner[0], corner[1], corner[2]);
    if (flip) {
      uvs.push(u1, v0, u0, v0, u0, v1, u1, v1);
      indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
    } else {
      uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'moto-shop-sign-faces';
  group.add(mesh);
  const frames = [], glass = [];
  const rails46 = [];
  for (const p of placements.filter(p => p.entry.frontage)) {
    const e = p.facing.edge, angle = Math.atan2(e.nx, e.nz);
    const add = (bucket, w, h, d, along, y, out) => {
      const q = facadePoint(e, along, out);
      bucket.push(new THREE.BoxGeometry(w,h,d).rotateY(angle).translate(q.x,p.groundY+y,q.z));
    };
    if (p.entry.addr==='46') {
      for(let k=0;k<4;k++){
        const d=.85+k*.29, h=.4-k*.1;
        add(frames,1.94,h,.3,p.along,h/2,d);
        for(const side of [-.94,.94]){
          add(rails46,.045,.85,.045,p.along+side,h+.425,d);
          add(rails46,.06,.055,.32,p.along+side,h+.85,d);
        }
      }
    }
    add(frames,p.width+.12,.69,.14,p.along,2.65,.23);
    add(frames,1.35,2.27,.13,p.along,1.16,.19);
    add(glass,1.12,2.06,.07,p.along,1.16,.27);
    add(frames,.055,2.06,.08,p.along,1.16,.32);
    add(frames,.07,.35,.09,p.along+.32,1.14,.36);
    add(frames,1.65,.12,.8,p.along,.06,.36);
  }
  for (const [parts, color, roughness] of [[rails46,0x9e3743,.57],[frames,0x59666c,.65],[glass,0x345563,.25]]) {
    if (!parts.length) continue;
    const detail = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({color,roughness}));
    detail.castShadow = true;
    group.add(detail);
  }
  return group;
}

/** Панельный фриз: оранжево-терракотовая полоса по верху фасада 5- и 9-этажек —
 *  характерная деталь серии на панорамах Моторостроителей. */
function buildPanelFriezes({ buildings, pads, chain, terrain, config }) {
  const group = new THREE.Group();
  group.name = 'moto-friezes';
  if (!chain || !config) return group;
  const padByBuilding = new Map();
  for (const pad of pads || []) if (pad?.building) padByBuilding.set(pad.building, pad.padY);
  const styles = config.buildings || {};
  const friezeGeometries = [];
  const lightGeometries = [];
  for (const building of buildings) {
    if (!Array.isArray(building?.p) || building.p.length < 3) continue;
    if (!STREET_RE.test(String(building.st || ''))) continue;
    const style = styles[normalize(building.hn)];
    if (!style) continue;
    const kind = String(style.kind || '').toLowerCase();
    if (kind !== 'panel5' && kind !== 'panel9') continue;
    const floors = Math.max(1, Math.round(Number(building.f) || 5));
    if (floors < 4) continue;
    const facing = streetFacing(building, chain);
    if (!facing || facing.distance > 80) continue;
    const padY = padByBuilding.get(building);
    const baseY = Number.isFinite(padY) ? padY : terrain.sampleHeight(facing.edge.mx, facing.edge.mz);
    const edge = facing.edge;
    const along = Math.max(2.4, edge.length - 1.1);
    const topY = baseY + floors * 3;
    const point = facadePoint(edge, 0, 0.1);
    const angle = Math.atan2(edge.nx, edge.nz);
    const strip = new THREE.BoxGeometry(along, 0.56, 0.12);
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(point.x, topY - 0.72, point.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle),
      new THREE.Vector3(1, 1, 1),
    );
    strip.applyMatrix4(matrix);
    friezeGeometries.push(strip);
    const light = new THREE.BoxGeometry(along, 0.1, 0.14);
    const lightMatrix = new THREE.Matrix4().compose(
      new THREE.Vector3(point.x, topY - 1.06, point.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle),
      new THREE.Vector3(1, 1, 1),
    );
    light.applyMatrix4(lightMatrix);
    lightGeometries.push(light);
  }
  if (friezeGeometries.length === 0) return group;
  const friezeColor = hexColor((config.arch?.frieze) || '#9a5a42', 0x9a5a42);
  const friezeMesh = new THREE.Mesh(mergeGeometries(friezeGeometries), new THREE.MeshStandardMaterial({
    color: friezeColor, roughness: 0.82, metalness: 0.02,
  }));
  friezeMesh.name = 'moto-friezes-panels';
  friezeMesh.castShadow = true;
  group.add(friezeMesh);
  const lightMesh = new THREE.Mesh(mergeGeometries(lightGeometries), new THREE.MeshStandardMaterial({
    color: 0xe6e0d2, roughness: 0.9,
  }));
  group.add(lightMesh);
  return group;
}

/**
 * @param {object} options
 * @param {Array} options.roads дороги OSM
 * @param {Array} options.buildings здания OSM
 * @param {object} options.terrain рельеф
 * @param {Array} options.pads площадки домов (world.buildingPads)
 * @param {Array} options.shops магазины (не обязательны)
 * @param {object} options.config содержимое data/motorostroiteley.json
 */
export function buildMotorostroiteley({ roads = [], buildings = [], terrain, pads = [], shops = [], config = null } = {}) {
  const group = new THREE.Group();
  group.name = 'motorostroiteley';
  if (!terrain || !config) return group;
  const chain = makeStreetChain(roads, STREET_RE);
  if (!chain) return group;

  // покрытия, бульвар, арка, малые формы
  try {
    const crossings = streetCrossings(chain, roads, road => /50-летия победы/i.test(road.l || ''), 2);
    group.add(buildMotoStreet({ chain, terrain, config, crossings }));
  } catch (error) {
    console.warn('Моторостроителей: уличный слой не собран', error);
  }

  // детали реальных домов: балконы, орнамент, входы, таблички
  try {
    group.add(buildMotoBuildings({ buildings, pads, chain, terrain, config }));
  } catch (error) {
    console.warn('Моторостроителей: слой домов не собран', error);
  }

  // оранжевый панельный фриз по верху фасадов
  try {
    group.add(buildPanelFriezes({ buildings, pads, chain, terrain, config }));
  } catch (error) {
    console.warn('Моторостроителей: фриз не собран', error);
  }

  // вывески магазинов по панорамам
  try {
    group.add(buildShopSigns({ chain, terrain, buildings, config, pads }));
  } catch (error) {
    console.warn('Моторостроителей: вывески не собраны', error);
  }

  void shops;
  return group;
}
