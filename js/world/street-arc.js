/** Осевая линия улицы: сборка непрерывной цепочки из кусков OSM, цепочка расстояний,
 *  поиск пересечений и «привязка» домов к улице (сторона, удалённость, фасад к улице).
 *  Общий помощник для детализации улиц (Моторостроителей и др.). */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';

const TAU = Math.PI * 2;

function midpoint(a, b) {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/**
 * Собирает все куски дороги с именем pattern в одну непрерывную цепочку.
 * Куски стыкуются по концам (допуск tolerance метров), лишние отбрасываются.
 * @returns {{points:number[][], cum:number[], total:number, at(s:number):number[],
 *   dir(s:number):number[], lateral(s:number, offset:number):number[],
 *   project(x:number,z:number):{s:number,side:number,distance:number},
 *   segments:Array, segmentOf(s:number):number}}
 */
export function makeStreetChain(roads, pattern, tolerance = 30) {
  const source = (roads || [])
    .filter((road) => pattern.test(String(road.l || '')))
    .map((road) => (road.p || []).filter((point) => Array.isArray(point) && point.length >= 2))
    .filter((points) => points.length >= 2)
    .map((points) => ({ points: points.map((p) => [Number(p[0]), Number(p[1])]), used: false }));

  if (source.length === 0) return null;

  // самый длинный кусок — основа
  let base = source[0];
  let bestLength = 0;
  for (const piece of source) {
    let length = 0;
    for (let i = 1; i < piece.points.length; i += 1) length += dist(piece.points[i - 1], piece.points[i]);
    if (length > bestLength) { bestLength = length; base = piece; }
  }
  base.used = true;
  const points = base.points.map((p) => [p[0], p[1]]);

  const extend = (atStart) => {
    for (let guard = 0; guard < 40; guard += 1) {
      const anchor = atStart ? points[0] : points[points.length - 1];
      let best = null;
      for (const piece of source) {
        if (piece.used) continue;
        const dFirst = dist(piece.points[0], anchor);
        const dLast = dist(piece.points[piece.points.length - 1], anchor);
        const d = Math.min(dFirst, dLast);
        if (d <= tolerance && (!best || d < best.d)) {
          best = { piece, d, flip: atStart ? dFirst < dLast : dLast < dFirst };
        }
      }
      if (!best) break;
      best.piece.used = true;
      const ordered = best.flip ? best.piece.points.slice().reverse() : best.piece.points.slice();
      if (atStart) {
        // ordered[последний] стыкуется с началом цепочки — дубликат отбрасываем
        points.unshift(...ordered.slice(0, -1));
      } else {
        // ordered[0] стыкуется с концом цепочки
        points.push(...ordered.slice(1));
      }
    }
  };
  extend(false);
  extend(true);
  for (const piece of source) piece.used = true;

  const cum = [0];
  for (let i = 1; i < points.length; i += 1) cum.push(cum[i - 1] + dist(points[i - 1], points[i]));
  const total = cum[cum.length - 1] || 1;

  const at = (s) => {
    const value = Math.max(0, Math.min(total, Number(s) || 0));
    let index = 0;
    while (index < cum.length - 2 && cum[index + 1] < value) index += 1;
    const span = cum[index + 1] - cum[index] || 1;
    const t = (value - cum[index]) / span;
    const a = points[index];
    const b = points[index + 1];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };

  const dir = (s) => {
    const a = at(Math.max(0, s - 1));
    const b = at(Math.min(total, s + 1));
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  };

  /** Точка на s, смещённая вбок на offset (offset>0 — влево по ходу от начала к концу). */
  const lateral = (s, offset) => {
    const [x, z] = at(s);
    const [dx, dz] = dir(s);
    return [x + dx * 0 + -dz * offset, z + dx * offset];
  };

  /** Проекция точки на цепочку: chainage, сторона (+1 слева по ходу), расстояние. */
  const project = (x, z) => {
    let best = { s: 0, side: 1, distance: Infinity };
    for (let i = 0; i < points.length - 1; i += 1) {
      const a = points[i];
      const b = points[i + 1];
      const vx = b[0] - a[0];
      const vz = b[1] - a[1];
      const len2 = vx * vx + vz * vz || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / len2));
      const px = a[0] + vx * t;
      const pz = a[1] + vz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < best.distance) {
        const side = Math.sign(-(x - a[0]) * vz + (z - a[1]) * vx) || 1;
        best = { s: cum[i] + (cum[i + 1] - cum[i]) * t, side, distance: d };
      }
    }
    return best;
  };

  return { points, cum, total, at, dir, lateral, project };
}

/** Центроид многоугольника [[x,z],...]. */
export function polygonCentroid(polygon) {
  let x = 0;
  let z = 0;
  for (const point of polygon) { x += point[0]; z += point[1]; }
  return [x / polygon.length, z / polygon.length];
}

/** Площадь многоугольника (абсолютная). */
export function polygonArea(polygon) {
  let sum = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum / 2);
}

/**
 * Для дома находит ребро, обращённое к улице: ближайшее к оси, с наружной нормалью.
 * @returns {{s:number, side:number, distance:number, edge:{a:number[],b:number[],mx:number,mz:number,
 *   nx:number,nz:number,length:number,angle:number}, center:number[]}}
 */
export function streetFacing(building, chain) {
  const polygon = building?.p;
  if (!Array.isArray(polygon) || polygon.length < 3 || !chain) return null;
  const center = polygonCentroid(polygon);
  const anchor = chain.project(center[0], center[1]);
  let best = null;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 1.2) continue;
    const mx = (a[0] + b[0]) / 2;
    const mz = (a[1] + b[1]) / 2;
    const projected = chain.project(mx, mz);
    // нормаль ребра, направленная наружу от центра дома
    let nx = -(b[1] - a[1]) / length;
    let nz = (b[0] - a[0]) / length;
    if ((mx - center[0]) * nx + (mz - center[1]) * nz < 0) { nx = -nx; nz = -nz; }
    // наружная нормаль должна смотреть в сторону оси улицы
    const axis = chain.at(projected.s);
    const toAxisX = axis[0] - mx;
    const toAxisZ = axis[1] - mz;
    if (nx * toAxisX + nz * toAxisZ < 0) continue;
    const score = projected.distance;
    if (!best || score < best.score) {
      best = {
        score,
        s: projected.s,
        side: projected.side,
        distance: projected.distance,
        center,
        edge: { a: [a[0], a[1]], b: [b[0], b[1]], mx, mz, nx, nz, length, angle: Math.atan2(nx, nz) },
      };
    }
  }
  return best;
}

/** Точка на фасаде здания: центр ребра + сдвиг вдоль ребра (метры) + отступ наружу. */
export function facadePoint(edge, along = 0, out = 0) {
  const ux = (edge.b[0] - edge.a[0]) / edge.length;
  const uz = (edge.b[1] - edge.a[1]) / edge.length;
  return {
    x: edge.mx + ux * along + edge.nx * out,
    z: edge.mz + uz * along + edge.nz * out,
    ux, uz,
  };
}

/** Объединение простых геометрий (позиции/нормали/uv) в одну — для экономии draw calls. */
export function mergeGeometries(geometries) {
  const list = (geometries || []).filter(Boolean);
  if (list.length === 0) return null;
  let count = 0;
  for (const geometry of list) count += geometry.attributes.position.count;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const colors = new Float32Array(count * 3);
  const indices = [];
  let offset = 0;
  let hasUv = true;
  let hasColor = true;
  for (const geometry of list) {
    const position = geometry.attributes.position;
    positions.set(position.array, offset * 3);
    if (geometry.attributes.normal) normals.set(geometry.attributes.normal.array, offset * 3);
    if (geometry.attributes.uv) uvs.set(geometry.attributes.uv.array, offset * 2); else hasUv = false;
    if (geometry.attributes.color) {
      colors.set(geometry.attributes.color.array, offset * 3);
    } else {
      hasColor = false;
    }
    if (geometry.index) {
      for (let i = 0; i < geometry.index.count; i += 1) indices.push(geometry.index.getX(i) + offset);
    } else {
      for (let i = 0; i < position.count; i += 1) indices.push(i + offset);
    }
    offset += position.count;
  }
  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  result.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (hasUv) result.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (hasColor) result.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  result.setIndex(indices);
  result.computeBoundingSphere();
  return result;
}

/** Цвет-число из hex-строки (для материалов/vertexColors). */
export function hexColor(value, fallback = 0xffffff) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(value || '').trim());
  if (!match) return fallback;
  return parseInt(match[1], 16);
}

/** Простой canvas-текст в THREE.CanvasTexture с правильным цветовым пространством. */
export function canvasTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export { TAU };
