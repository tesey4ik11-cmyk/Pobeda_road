/** Вывески магазинов: реальные названия из OSM, атлас текстур — один draw call. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';

const CATEGORY_COLORS = {
  supermarket: ['#2a4a2f', '#f2e6cf'],
  convenience: ['#3d5a3a', '#f0e6cc'],
  grocery: ['#2f4a2f', '#f4ead6'],
  bakery: ['#6a4a2f', '#f7eedb'],
  butcher: ['#6a2f2a', '#f2e6cf'],
  pharmacy: ['#2f5a4a', '#eef7ef'],
  cafe: ['#5a4630', '#f7eedb'],
  restaurant: ['#5a3a2a', '#f7eedb'],
  bar: ['#3a2a2a', '#f0e0c0'],
  bank: ['#2f3f5a', '#e8eef8'],
  clothes: ['#5a2f4a', '#f2e6f0'],
  shoes: ['#4a3a2a', '#f0e6d8'],
  jewelry: ['#5a4a2a', '#f8eed8'],
  beauty: ['#5a2f3a', '#f7e8ee'],
  hairdresser: ['#5a2f3a', '#f7e8ee'],
  mobile_phone: ['#2f3a4a', '#e8f0f8'],
  electronics: ['#2a3a4a', '#e8f0f8'],
  furniture: ['#4a3a2a', '#f0e6d8'],
  florist: ['#3a5a2f', '#f0f7e8'],
  books: ['#2f3a5a', '#eef0f8'],
  stationery: ['#2f3a5a', '#eef0f8'],
  car_repair: ['#3a3a3a', '#e8e8e0'],
  car: ['#3a3a3a', '#e8e8e0'],
  dentist: ['#2f4a5a', '#eef7fb'],
  veterinary: ['#2f4a3a', '#eef7ef'],
  mall: ['#3a3a4a', '#f0f0f8'],
};
const FALLBACK_TEXTS = ['МАГАЗИН', 'ПРОДУКТЫ', 'АПТЕКА', 'ХЛЕБ', 'КАФЕ', 'ЦВЕТЫ', 'КНИГИ', 'ОДЕЖДА'];
const SLOT_W = 256;
const SLOT_H = 64;
const ATLAS_COLS = 8;
const ATLAS_ROWS = 32;
const MAX_SIGNS = ATLAS_COLS * ATLAS_ROWS; // 256

function drawSign(ctx, x, y, text, colors) {
  const [bg, fg] = colors || ['#2a2f26', '#e8dcc2'];
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, SLOT_W, SLOT_H);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 6;
  ctx.strokeRect(x + 4, y + 4, SLOT_W - 8, SLOT_H - 8);
  ctx.fillStyle = fg;
  let fontSize = 34;
  ctx.font = `700 ${fontSize}px Georgia, "Times New Roman", serif`;
  while (ctx.measureText(text).width > SLOT_W - 20 && fontSize > 14) {
    fontSize -= 4;
    ctx.font = `700 ${fontSize}px Georgia, "Times New Roman", serif`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + SLOT_W / 2, y + SLOT_H / 2 + 4);
}

/**
 * Ставит реальные вывески магазинов на ближайшие фасады.
 * @param {object} options { buildings, roads, terrain, centers, maxSigns, shops }
 */
export function buildShopSigns({ buildings = [], roads = [], terrain, centers = [], maxSigns = 220, shops = [] } = {}) {
  const group = new THREE.Group();
  group.name = 'shop-signs';
  if (!Array.isArray(buildings) || buildings.length === 0) return group;

  const prepared = buildingCenters(buildings);
  const roadPoints = [];
  for (const road of roads || []) {
    for (const point of road.p || []) {
      if (Array.isArray(point)) roadPoints.push(point);
    }
  }

  const nearCenter = () => true;
  const entries = [];

  if (Array.isArray(shops) && shops.length > 0) {
    for (const shop of shops) {
      if (entries.length >= Math.min(maxSigns, MAX_SIGNS)) break;
      const name = String(shop.name || '').trim();
      if (!name || !nearCenter(shop.x, shop.z)) continue;
      const building = nearestBuilding(prepared, shop.x, shop.z, 45);
      if (!building) continue;
      const facade = bestFacade(building, shop.x, shop.z, roadPoints);
      if (!facade) continue;
      entries.push({
        x: facade.mx + facade.nx * 0.14,
        y: (terrain ? terrain.sampleHeight(facade.mx, facade.mz) : 0) + 3.05,
        z: facade.mz + facade.nz * 0.14,
        rotation: Math.atan2(facade.nx, facade.nz),
        text: name.length > 26 ? `${name.slice(0, 24)}…` : name,
        width: Math.min(5.4, Math.max(2.2, 1.4 + name.length * 0.13)),
        colors: CATEGORY_COLORS[shop.category] || ['#2f3430', '#f0e6d2'],
      });
    }
  }

  if (entries.length < 36) {
    for (const building of prepared) {
      if (entries.length >= Math.min(maxSigns, MAX_SIGNS)) break;
      if (!nearCenter(building.cx, building.cz)) continue;
      const facade = bestFacade(building, building.cx, building.cz, roadPoints);
      if (!facade) continue;
      const text = FALLBACK_TEXTS[Math.abs(Math.round(building.cx + building.cz)) % FALLBACK_TEXTS.length];
      entries.push({
        x: facade.mx + facade.nx * 0.14,
        y: (terrain ? terrain.sampleHeight(facade.mx, facade.mz) : 0) + 3.05,
        z: facade.mz + facade.nz * 0.14,
        rotation: Math.atan2(facade.nx, facade.nz),
        text,
        width: Math.min(4.6, Math.max(2.2, facade.len * 0.42)),
        colors: ['#2a2f26', '#e8dcc2'],
      });
    }
  }

  if (entries.length === 0) return group;

  // атлас: каждая уникальная пара «текст+цвета» получает слот
  const slots = new Map();
  const canvas = document.createElement('canvas');
  canvas.width = SLOT_W * ATLAS_COLS;
  canvas.height = SLOT_H * ATLAS_ROWS;
  const ctx = canvas.getContext('2d');
  for (const entry of entries) {
    const key = `${entry.text}|${entry.colors[0]}|${entry.colors[1]}`;
    if (!slots.has(key)) {
      const index = slots.size;
      if (index >= MAX_SIGNS) continue;
      slots.set(key, { index, text: entry.text, colors: entry.colors });
    }
    entry.slot = slots.get(key);
  }
  for (const slot of slots.values()) {
    const col = slot.index % ATLAS_COLS;
    const row = Math.floor(slot.index / ATLAS_COLS);
    drawSign(ctx, col * SLOT_W, row * SLOT_H, slot.text, slot.colors);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.FrontSide });

  const positions = [];
  const uvs = [];
  const indices = [];
  const height = 0.34;
  for (const entry of entries) {
    if (!entry.slot) continue;
    const col = entry.slot.index % ATLAS_COLS;
    const row = Math.floor(entry.slot.index / ATLAS_COLS);
    const u0 = col / ATLAS_COLS;
    const u1 = (col + 1) / ATLAS_COLS;
    const v1 = 1 - row / ATLAS_ROWS;
    const v0 = 1 - (row + 1) / ATLAS_ROWS;
    const half = entry.width / 2;
    const cos = Math.cos(entry.rotation);
    const sin = Math.sin(entry.rotation);
    const corners = [
      [-half, 0], [half, 0], [half, height], [-half, height],
    ];
    const nx = Math.sin(entry.rotation);
    const nz = Math.cos(entry.rotation);
    // лицевая сторона (наружу от дома)
    const base = positions.length / 3;
    for (const [lx, ly] of corners) {
      positions.push(
        entry.x + lx * cos,
        entry.y + ly,
        entry.z - lx * sin,
      );
    }
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    // обратная сторона: тоже читается правильно, если смотреть с другой стороны
    const back = positions.length / 3;
    for (const [lx, ly] of corners) {
      positions.push(
        entry.x + lx * cos - nx * 0.03,
        entry.y + ly,
        entry.z - lx * sin - nz * 0.03,
      );
    }
    uvs.push(u1, v0, u0, v0, u0, v1, u1, v1);
    indices.push(back, back + 2, back + 1, back, back + 3, back + 2);
  }
  if (positions.length === 0) return group;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  group.add(mesh);

  return group;
}

function buildingCenters(buildings) {
  const result = [];
  for (const building of buildings) {
    const polygon = building?.p;
    if (!Array.isArray(polygon) || polygon.length < 3) continue;
    let cx = 0;
    let cz = 0;
    for (const [x, z] of polygon) {
      cx += x;
      cz += z;
    }
    cx /= polygon.length;
    cz /= polygon.length;
    const floors = Math.max(1, Math.round(Number(building.f) || 2));
    if (floors > 4) continue;
    result.push({ building, polygon, cx, cz, floors });
  }
  return result;
}

function nearestBuilding(prepared, x, z, maxDistance) {
  let best = null;
  for (const item of prepared) {
    const d = Math.hypot(item.cx - x, item.cz - z);
    if (!best || d < best.d) best = { ...item, d };
    if (best.d < 8) break;
  }
  return best && best.d <= maxDistance ? best : null;
}

function bestFacade(item, targetX, targetZ, roadPoints) {
  let best = null;
  const polygon = item.polygon;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const mx = (a[0] + b[0]) / 2;
    const mz = (a[1] + b[1]) / 2;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    if (len < 3.5) continue;
    let nx = -dz / len;
    let nz = dx / len;
    if ((mx - item.cx) * nx + (mz - item.cz) * nz < 0) {
      nx = -nx;
      nz = -nz;
    }
    let roadDistance = 999;
    for (const point of roadPoints) {
      const d = Math.hypot(point[0] - mx, point[1] - mz);
      if (d < roadDistance) roadDistance = d;
    }
    const d = Math.hypot(targetX - mx, targetZ - mz);
    if (!best || d < best.d) best = { mx, mz, nx, nz, len, d, roadDistance };
  }
  if (!best || best.roadDistance > 40) return null;
  return best;
}
