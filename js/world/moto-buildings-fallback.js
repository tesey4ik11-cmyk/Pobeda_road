/** Детализация реальных домов улицы Моторостроителей: балконы/лоджии, панельный
 *  орнамент, входы с козырьками, номерные таблички. Версия-страховка на случай,
 *  если основной модуль недоступен; интерфейс совпадает с moto-buildings.js. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { streetFacing, facadePoint, mergeGeometries, hexColor } from './street-arc.js?v=2026-12-25-11';
import { makeOrnamentTexture } from './moto-textures.js?v=2026-12-25-11';

const STREET_RE = /моторостроител/i;

function normalize(value) {
  return String(value || '').toLowerCase().replaceAll('ё', 'е').trim();
}

function buildingArea(polygon) {
  let sum = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum / 2);
}

/** Дом по адресу — самое крупное пятно. */
function collectBuildings(buildings, config) {
  const wanted = new Set(Object.keys(config?.buildings || {}).map(normalize));
  const chosen = new Map();
  for (const building of buildings || []) {
    if (!Array.isArray(building?.p) || building.p.length < 4) continue;
    if (!STREET_RE.test(String(building.st || ''))) continue;
    const key = normalize(building.hn);
    if (!wanted.has(key)) continue;
    const area = buildingArea(building.p);
    const current = chosen.get(key);
    if (!current || area > current.area) chosen.set(key, { building, key, area });
  }
  return chosen;
}

function numberAtlas(addresses) {
  const cellW = 128;
  const cellH = 96;
  const cols = 6;
  const rows = Math.max(1, Math.ceil(addresses.length / cols));
  const canvas = document.createElement('canvas');
  canvas.width = cellW * cols;
  canvas.height = cellH * rows;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f2f0e8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  addresses.forEach((address, index) => {
    const x = (index % cols) * cellW;
    const y = Math.floor(index / cols) * cellH;
    ctx.fillStyle = '#1f3f6b';
    ctx.fillRect(x + 4, y + 4, cellW - 8, cellH - 8);
    ctx.fillStyle = '#f2f0e8';
    ctx.font = `700 ${cellH * 0.52}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(address).toUpperCase(), x + cellW / 2, y + cellH / 2 + 2);
    // перерисовываем текстуру один раз
    void x; void y;
  });
  texture.needsUpdate = true;
  return { texture, cellW, cellH, cols, rows };
}

export function buildMotoBuildings({ buildings = [], pads = [], chain, terrain, config = null } = {}) {
  const group = new THREE.Group();
  group.name = 'moto-buildings';
  if (!chain || !terrain || !config) return group;
  const selected = collectBuildings(buildings, config);
  if (selected.size === 0) return group;

  const padByBuilding = new Map();
  for (const pad of pads || []) if (pad?.building) padByBuilding.set(pad.building, Number(pad.padY));

  const concrete = [];
  const railings = [];
  const glazing = [];
  const dark = [];
  const white = [];
  const ornaments = [];
  const plates = [];
  const addresses = [];

  for (const { building, key } of selected.values()) {
    const style = config.buildings?.[key] || config.buildings?.[building.hn] || null;
    if (!style) continue;
    const facing = streetFacing(building, chain);
    if (!facing || facing.distance > 80) continue;
    const floors = Math.max(1, Math.min(10, Math.round(Number(building.f) || Math.round((Number(building.h) || 9) / 3))));
    const padY = padByBuilding.get(building);
    const baseY = Number.isFinite(padY) ? padY : terrain.sampleHeight(facing.edge.mx, facing.edge.mz);
    const kind = String(style.kind || '');
    const isPanel = kind === 'panel5' || kind === 'panel9';
    if (isPanel) {
      const glazed = style.balconies === 'glazed' || kind === 'panel9';
      const axisStep = kind === 'panel9' ? 3.05 : 3.3;
      const edge = facing.edge;
      const count = Math.max(2, Math.floor((edge.length - 2.4) / axisStep));
      for (let floor = 1; floor < floors; floor += 1) {
        for (let axis = 0; axis < count; axis += 1) {
          const along = -edge.length / 2 + 1.2 + axis * axisStep + axisStep / 2;
          if (along > edge.length / 2 - 1.2) continue;
          const point = facadePoint(edge, along, 0.32);
          const y = baseY + floor * 3 + 0.05;
          const slab = new THREE.BoxGeometry(2.35, 0.14, glazed ? 1.35 : 1.1);
          slab.translate(point.x, y, point.z);
          concrete.push(slab);
          if (glazed) {
            const glassPanel = new THREE.BoxGeometry(2.3, 1.55, 0.05);
            glassPanel.translate(point.x, y + 0.85, point.z);
            glazing.push(glassPanel);
            const frame = new THREE.BoxGeometry(2.42, 1.68, 0.08);
            frame.translate(point.x, y + 0.85, point.z);
            white.push(frame);
          } else {
            const railing = new THREE.BoxGeometry(2.3, 0.9, 0.07);
            railing.translate(point.x, y + 0.52, point.z);
            railings.push(railing);
          }
        }
      }
      // орнамент на 9-этажках
      if (style.ornament) {
        const edge = facing.edge;
        const texture = makeOrnamentTexture(style.ornament);
        for (const fraction of [0.26, 0.74]) {
          const along = (fraction - 0.5) * edge.length;
          const point = facadePoint(edge, along, 0.09);
          const height = Math.max(6, floors * 3 - 2.6);
          const plane = new THREE.PlaneGeometry(2.0, height);
          const matrix = new THREE.Matrix4().compose(
            new THREE.Vector3(point.x, baseY + 1.4 + height / 2, point.z),
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(edge.nx, edge.nz)),
            new THREE.Vector3(1, 1, 1),
          );
          plane.applyMatrix4(matrix);
          ornaments.push({ geometry: plane, texture });
        }
      }
      // водосточные трубы по краям
      for (const side of [-1, 1]) {
        const point = facadePoint(edge, side * (edge.length / 2 - 0.5), 0.22);
        const pipe = new THREE.CylinderGeometry(0.07, 0.07, floors * 3, 6);
        pipe.translate(point.x, baseY + (floors * 3) / 2, point.z);
        dark.push(pipe);
      }
    } else {
      // магазины: витрина и дверь
      const edge = facing.edge;
      const point = facadePoint(edge, 0, 0.2);
      const glass = new THREE.BoxGeometry(Math.min(4.2, edge.length * 0.5), 1.9, 0.1);
      glass.translate(point.x, baseY + 1.75, point.z);
      glazing.push(glass);
      const door = new THREE.BoxGeometry(1.15, 2.15, 0.12);
      const doorPoint = facadePoint(edge, Math.min(edge.length * 0.32, 4.2), 0.2);
      door.translate(doorPoint.x, baseY + 1.1, doorPoint.z);
      dark.push(door);
    }
    // козырёк и крыльцо
    const entrance = facadePoint(facing.edge, 0, 0.55);
    const canopy = new THREE.BoxGeometry(2.8, 0.16, 1.5);
    canopy.translate(entrance.x, baseY + 2.6, entrance.z);
    concrete.push(canopy);
    for (const side of [-1, 1]) {
      const post = new THREE.BoxGeometry(0.1, 2.6, 0.1);
      const postPoint = facadePoint(facing.edge, side * 1.2, 1.15);
      post.translate(postPoint.x, baseY + 1.3, postPoint.z);
      dark.push(post);
    }
    const door = new THREE.BoxGeometry(1.15, 2.15, 0.12);
    door.translate(entrance.x, baseY + 1.1, entrance.z);
    dark.push(door);
    // номерная табличка
    const platePoint = facadePoint(facing.edge, -2.4, 0.16);
    addresses.push(String(building.hn || ''));
    plates.push({ x: platePoint.x, y: baseY + 2.45, z: platePoint.z, angle: Math.atan2(facing.edge.nx, facing.edge.nz) });
  }

  const pushMesh = (geometries, material, name) => {
    const merged = mergeGeometries(geometries.filter(Boolean));
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    group.add(mesh);
  };

  pushMesh(concrete, new THREE.MeshStandardMaterial({ color: 0xc9c4b8, roughness: 0.9 }), 'moto-balcony-slabs');
  pushMesh(railings, new THREE.MeshStandardMaterial({ color: 0xbfc3c0, roughness: 0.65, metalness: 0.35 }), 'moto-balcony-railings');
  pushMesh(white, new THREE.MeshStandardMaterial({ color: 0xe8e6de, roughness: 0.75 }), 'moto-loggia-frames');
  pushMesh(dark, new THREE.MeshStandardMaterial({ color: 0x3a3f42, roughness: 0.7, metalness: 0.25 }), 'moto-dark-details');
  pushMesh(glazing, new THREE.MeshStandardMaterial({
    color: 0x8fb0bd, roughness: 0.18, metalness: 0.25, transparent: true, opacity: 0.38,
  }), 'moto-glazing');

  if (ornaments.length) {
    const byTexture = new Map();
    for (const item of ornaments) {
      if (!byTexture.has(item.texture)) byTexture.set(item.texture, []);
      byTexture.get(item.texture).push(item.geometry);
    }
    for (const [texture, geometries] of byTexture) {
      const merged = mergeGeometries(geometries);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({
        map: texture, transparent: true, roughness: 0.8, side: THREE.DoubleSide, alphaTest: 0.08,
      }));
      mesh.name = 'moto-ornaments';
      group.add(mesh);
    }
  }

  if (plates.length) {
    const atlas = numberAtlas(addresses);
    const texture = new THREE.CanvasTexture(atlas.texture.image);
    texture.colorSpace = THREE.SRGBColorSpace;
    const positions = [];
    const uvs = [];
    const indices = [];
    plates.forEach((plate, index) => {
      const col = index % atlas.cols;
      const row = Math.floor(index / atlas.cols);
      const u0 = col / atlas.cols;
      const u1 = (col + 1) / atlas.cols;
      const v1 = 1 - row / atlas.rows;
      const v0 = 1 - (row + 1) / atlas.rows;
      const halfW = 0.36;
      const halfH = 0.25;
      const cos = Math.cos(plate.angle);
      const sin = Math.sin(plate.angle);
      const corners = [
        [-halfW, -halfH], [halfW, -halfH], [halfW, halfH], [-halfW, halfH],
      ];
      const base = positions.length / 3;
      for (const [lx, ly] of corners) {
        positions.push(
          plate.x + lx * cos + 0.02 * sin,
          plate.y + ly,
          plate.z - lx * sin + 0.02 * cos,
        );
      }
      uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: texture, roughness: 0.75 }));
    mesh.name = 'moto-house-plates';
    group.add(mesh);
  }

  void hexColor;
  return group;
}
