/** Заборы вокруг «социальных» зданий: школ, детских садов и крупных отдельно стоящих домов.
 *
 *  В данных OSM нет тегов school/kindergarten, поэтому здания подбираются эвристикой:
 *  близость к памятникам школ (school POI) + размер/этажность. Для каждого выбранного
 *  здания строится металлический забор по контуру с отступом от стены, с разрывом
 *  под ворота со стороны ближайшей дороги.
 *
 *  Производительность: ровно 3 draw call — инстансы стоек, merged-перекладины,
 *  merged-столбы ворот. Вся геометрия ставится на рельеф через terrain.sampleHeight.
 */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import {
  clamp,
  closestPointOnSegment,
  hashString,
  mulberry32,
  pointInPolygon,
  polygonArea,
  polygonBounds,
  polygonCentroid,
} from '../core/utils.js?v=2026-12-29-28';

/** Памятники, рядом с которыми находятся школы № 2 и № 4. */
const SCHOOL_MONUMENT_IDS = ['shkola-2', 'shitov', 'egorov'];
/** Слова-маркеры «социального» адреса в контенте памятников/POI. */
const SOCIAL_WORD = /школ|детск/i;

const FENCE = {
  /** Радиус поиска зданий вокруг школьных POI, м. */
  schoolRadius: 220,
  /** Сколько зданий максимум обносим забором. */
  maxBuildings: 20,
  /** Минимальная площадь здания рядом со школой (отсекает сараи), м². */
  schoolMinArea: 120,
  /** Порог «крупного отдельно стоящего» здания, м². */
  largeArea: 450,
  minFloors: 2,
  maxFloors: 4,
  /** Отступ забора от стены здания, м (требование — 3.0–4.5 м). */
  offsetMin: 3.0,
  offsetMax: 4.5,
  /** Шаг вертикальных стоек, м. */
  postSpacing: 2.5,
  /** Высота стойки, м. */
  postHeight: 2.0,
  /** Высоты перекладин над землёй, м. */
  railTop: 1.9,
  railMiddle: 0.95,
  /** Ширина разрыва под ворота, м. */
  gateWidth: 4.6,
  /** Минимальная ширина проёма по прямой (хорда на углу короче дуги), м. */
  gateMinWidth: 4.0,
  /** Высота и толщина столба ворот, м. */
  gatePostHeight: 2.3,
  gatePostSize: 0.22,
  /** Радиус прута стойки, м. */
  postRadius: 0.045,
  /** Толщина перекладины, м. */
  railThickness: 0.055,
  /** Отступ от границ карты, м. */
  boundsMargin: 2,
  /** Цвет тёмно-серого металла. */
  metalColor: 0x3b4046,
};

// ---------------------------------------------------------------------------
// Геометрия контуров
// ---------------------------------------------------------------------------

/** Знаковая площадь полигона [[x, z], ...] (как в buildings.js). */
function signedArea(polygon) {
  let sum = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

/** Убирает повторы и замыкающую точку, оставляя корректный контур. */
function cleanPolygon(polygon) {
  const points = [];
  for (const point of polygon) {
    if (!Array.isArray(point) || point.length < 2) continue;
    const x = Number(point[0]);
    const z = Number(point[1]);
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    const last = points[points.length - 1];
    if (last && Math.abs(last[0] - x) < 1e-4 && Math.abs(last[1] - z) < 1e-4) continue;
    points.push([x, z]);
  }
  while (points.length > 3) {
    const first = points[0];
    const last = points[points.length - 1];
    if (Math.abs(first[0] - last[0]) < 1e-4 && Math.abs(first[1] - last[1]) < 1e-4) points.pop();
    else break;
  }
  return points.length >= 3 ? points : null;
}

/**
 * Смещает контур наружу (distance > 0) с фаской углов — собственная версия
 * offsetRing из buildings.js. Возвращает null, если контур вырождается.
 */
function offsetRing(polygon, distance) {
  const count = polygon.length;
  if (count < 3 || Math.abs(distance) < 1e-6) return polygon.map(([x, z]) => [x, z]);
  const sign = signedArea(polygon) >= 0 ? 1 : -1;
  const dirs = [];
  const normals = [];
  for (let i = 0; i < count; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % count];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (length < 1e-5) {
      dirs.push([1, 0]);
      normals.push([0, 1]);
      continue;
    }
    dirs.push([dx / length, dz / length]);
    normals.push([(sign * dz) / length, (-sign * dx) / length]);
  }
  const ring = [];
  const maxMiter = Math.abs(distance) * 2.8;
  for (let i = 0; i < count; i += 1) {
    const prev = (i - 1 + count) % count;
    const a0x = polygon[prev][0] + normals[prev][0] * distance;
    const a0z = polygon[prev][1] + normals[prev][1] * distance;
    const b0x = polygon[i][0] + normals[i][0] * distance;
    const b0z = polygon[i][1] + normals[i][1] * distance;
    const cross = dirs[prev][0] * dirs[i][1] - dirs[prev][1] * dirs[i][0];
    let px;
    let pz;
    if (Math.abs(cross) < 1e-4) {
      px = (a0x + b0x) / 2;
      pz = (a0z + b0z) / 2;
    } else {
      const t = ((b0x - a0x) * dirs[i][1] - (b0z - a0z) * dirs[i][0]) / cross;
      px = a0x + dirs[prev][0] * t;
      pz = a0z + dirs[prev][1] * t;
    }
    const vx = polygon[i][0];
    const vz = polygon[i][1];
    const mx = px - vx;
    const mz = pz - vz;
    const miter = Math.hypot(mx, mz);
    if (miter > maxMiter && miter > 1e-6) {
      px = vx + (mx / miter) * maxMiter;
      pz = vz + (mz / miter) * maxMiter;
    }
    if (!Number.isFinite(px) || !Number.isFinite(pz)) return null;
    ring.push([px, pz]);
  }
  const areaRatio = signedArea(ring) / signedArea(polygon);
  if (!(areaRatio > 0.35)) return null;
  for (let i = 0; i < count; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % count];
    const c = ring[i];
    const d = ring[(i + 1) % count];
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const fx = d[0] - c[0];
    const fz = d[1] - c[1];
    const el = Math.hypot(ex, ez);
    const fl = Math.hypot(fx, fz);
    if (el < 1e-4 || fl < 1e-4) continue;
    if ((ex * fx + ez * fz) / (el * fl) < 0.4) return null;
  }
  return ring;
}

/** Запасной вариант контура — прямоугольник по bounds здания, расширенный на отступ. */
function rectangleRing(polygon, distance) {
  const { minX, maxX, minZ, maxZ } = polygonBounds(polygon);
  return [
    [minX - distance, minZ - distance],
    [maxX + distance, minZ - distance],
    [maxX + distance, maxZ + distance],
    [minX - distance, maxZ + distance],
  ];
}

/** Разбивает контур на отрезки с накопленной длиной. */
function ringInfo(ring) {
  const segments = [];
  let total = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 1e-3) continue;
    segments.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], length, from: total });
    total += length;
  }
  return { segments, total };
}

/** Точка на контуре по дуговой координате s. */
function ringPointAt(info, s) {
  const total = info.total;
  const wrapped = ((s % total) + total) % total;
  const segments = info.segments;
  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i];
    const isLast = i === segments.length - 1;
    if (wrapped <= segment.from + segment.length || isLast) {
      const t = clamp((wrapped - segment.from) / segment.length, 0, 1);
      return {
        x: segment.ax + (segment.bx - segment.ax) * t,
        z: segment.az + (segment.bz - segment.az) * t,
      };
    }
  }
  const first = segments[0];
  return { x: first.ax, z: first.az };
}

/** Равномерная выборка точек по контуру (для проверки пересечений). */
function sampleRing(ring, step) {
  const info = ringInfo(ring);
  const samples = [];
  for (let s = 0; s < info.total; s += step) samples.push(ringPointAt(info, s));
  return samples;
}

// ---------------------------------------------------------------------------
// Выбор зданий
// ---------------------------------------------------------------------------

/** Этажность: f из данных, иначе h / 3 (как в buildings.js). */
function resolveFloors(building) {
  const floors = Number(building?.f);
  if (Number.isFinite(floors) && floors > 0) return Math.max(1, Math.min(10, Math.round(floors)));
  const height = Number(building?.h);
  if (Number.isFinite(height) && height > 0) return Math.max(1, Math.min(10, Math.round(height / 3)));
  return 1;
}

/** Собирает точки POI школ: явные id + любые памятники/POI с «школа/детский» в адресе. */
function collectSchoolAnchors(monuments, poi) {
  const anchors = [];
  const seen = new Set();
  const poiMap = poi && typeof poi === 'object' ? poi : {};

  const add = (id, x, z, source) => {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const point = poiMap[id];
    if (point && point.inBounds === false) return;
    const key = `${id}:${x.toFixed(1)}:${z.toFixed(1)}`;
    if (seen.has(key)) return;
    seen.add(key);
    anchors.push({ id: String(id), x, z, source });
  };

  if (Array.isArray(monuments)) {
    for (const item of monuments) {
      if (!item || typeof item !== 'object') continue;
      const def = item.def && typeof item.def === 'object' ? item.def : item;
      const id = item.id ?? def.id;
      if (!id) continue;
      const name = typeof def.name === 'string' ? def.name : '';
      const address = typeof def.address === 'string' ? def.address : '';
      if (!SCHOOL_MONUMENT_IDS.includes(id) && !SOCIAL_WORD.test(name) && !SOCIAL_WORD.test(address)) continue;
      const position = item.position && typeof item.position === 'object' ? item.position : null;
      const point = poiMap[id];
      const x = position && Number.isFinite(position.x) ? position.x : point?.x;
      const z = position && Number.isFinite(position.z) ? position.z : point?.z;
      add(id, x, z, 'monument');
    }
  }

  // явные POI школ — даже если monuments ещё не собраны
  for (const id of SCHOOL_MONUMENT_IDS) {
    const point = poiMap[id];
    if (point) add(id, point.x, point.z, 'poi');
  }

  // на случай, если школа/сад есть только в описании POI
  for (const [id, item] of Object.entries(poiMap)) {
    if (!item || typeof item !== 'object') continue;
    if (!SOCIAL_WORD.test(String(item.src || ''))) continue;
    add(id, item.x, item.z, 'poi-src');
  }

  return anchors;
}

/** Плоские отрезки дорог для поиска ближайшей дороги к зданию. */
function collectRoadSegments(roads) {
  const segments = [];
  for (const road of Array.isArray(roads) ? roads : []) {
    const points = road?.p;
    if (!Array.isArray(points) || points.length < 2) continue;
    for (let i = 0; i < points.length - 1; i += 1) {
      const a = points[i];
      const b = points[i + 1];
      if (!Array.isArray(a) || !Array.isArray(b)) continue;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 0.5) continue;
      segments.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], length });
    }
  }
  return segments;
}

/** Ближайшая точка дороги к зданию (центроид → отрезки дорог). */
function nearestRoadPoint(cx, cz, roadSegments) {
  let best = null;
  let bestDistSq = Infinity;
  for (const segment of roadSegments) {
    const [px, pz] = closestPointOnSegment(cx, cz, segment.ax, segment.az, segment.bx, segment.bz);
    const dx = px - cx;
    const dz = pz - cz;
    const distSq = dx * dx + dz * dz;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      best = { x: px, z: pz };
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// План забора
// ---------------------------------------------------------------------------

/** Ищет дуговую координату на контуре, ближайшую к точке (для ворот). */
function nearestRingCoordinate(info, point) {
  let bestS = 0;
  let bestDistSq = Infinity;
  for (const segment of info.segments) {
    const [px, pz] = closestPointOnSegment(point.x, point.z, segment.ax, segment.az, segment.bx, segment.bz);
    const dx = px - segment.ax;
    const dz = pz - segment.az;
    const distSq = (px - point.x) * (px - point.x) + (pz - point.z) * (pz - point.z);
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      const t = segment.length > 0 ? clamp(Math.hypot(dx, dz) / segment.length, 0, 1) : 0;
      bestS = segment.from + t * segment.length;
    }
  }
  return bestS;
}

/**
 * Строит план забора для одного здания: контур, стойки, перекладины, ворота.
 * Возвращает null, если контур вырожден или забор не имеет смысла.
 */
function buildFencePlan(building, offset, roadSegments) {
  const polygon = building.polygon;
  let ring = offsetRing(polygon, offset);
  if (!ring || ring.length < 3) ring = rectangleRing(polygon, offset);
  if (!ring || ring.length < 3) return null;
  const info = ringInfo(ring);
  if (info.total < FENCE.gateWidth + 14) return null;

  // ворота — на стороне, обращённой к ближайшей дороге
  const roadPoint = nearestRoadPoint(building.centroid[0], building.centroid[1], roadSegments);
  const gateS = roadPoint ? nearestRingCoordinate(info, roadPoint) : info.total / 2;

  const gateHalf = FENCE.gateWidth / 2;
  // на углу дуга длиннее хорды: расширяем проём, пока он не станет 4+ м по прямой
  let halfStart = gateHalf;
  let halfEnd = gateHalf;
  const chordWidth = () => {
    const a = ringPointAt(info, gateS - halfStart);
    const b = ringPointAt(info, gateS + halfEnd);
    return Math.hypot(a.x - b.x, a.z - b.z);
  };
  let guard = 0;
  while (chordWidth() < FENCE.gateMinWidth && guard < 24) {
    halfStart += 0.15;
    halfEnd += 0.15;
    guard += 1;
  }
  const openingStart = (((gateS - halfStart) % info.total) + info.total) % info.total;
  const openingEnd = openingStart + halfStart + halfEnd;

  const posts = [];
  const gatePosts = [];
  const fencePoints = [];

  const firstGatePoint = ringPointAt(info, openingEnd);
  gatePosts.push({ x: firstGatePoint.x, z: firstGatePoint.z });
  fencePoints.push({ ...firstGatePoint, gate: true });

  for (let s = openingEnd + FENCE.postSpacing; s < openingStart + info.total - 0.4; s += FENCE.postSpacing) {
    const point = ringPointAt(info, s);
    posts.push({ x: point.x, z: point.z });
    fencePoints.push({ x: point.x, z: point.z, gate: false });
  }

  const lastGatePoint = ringPointAt(info, openingStart + info.total);
  gatePosts.push({ x: lastGatePoint.x, z: lastGatePoint.z });
  fencePoints.push({ ...lastGatePoint, gate: true });

  if (posts.length < 3) return null;

  return { ring, info, gateS, gatePosts, posts, fencePoints, roadPoint };
}

/** Проверка: забор не заходит в здания и не вылезает за границы карты. */
function isFenceClear(plan, building, ctx) {
  const samples = [...sampleRing(plan.ring, 2.0), ...plan.posts, ...plan.gatePosts];
  const bounds = ctx.cityBounds;
  const margin = FENCE.boundsMargin;
  for (const point of samples) {
    if (bounds) {
      if (point.x < bounds.minX + margin || point.x > bounds.maxX - margin) return false;
      if (point.z < bounds.minZ + margin || point.z > bounds.maxZ - margin) return false;
    }
    // собственное здание: отступ обязан быть наружу
    if (pointInPolygon(point.x, point.z, building.polygon)) return false;
  }

  const ringBounds = polygonBounds(plan.ring);
  for (const obstacle of ctx.obstacles) {
    const b = obstacle.bounds;
    if (!b) continue;
    if (ringBounds.maxX + 0.1 < b.minX || ringBounds.minX - 0.1 > b.maxX) continue;
    if (ringBounds.maxZ + 0.1 < b.minZ || ringBounds.minZ - 0.1 > b.maxZ) continue;
    // не проверяем само здание (и его возможный дубль в коллайдерах)
    if (obstacle.polygon === building.sourcePolygon) continue;
    if (sameBounds(b, building.bounds)) continue;
    if (!Array.isArray(obstacle.polygon) || obstacle.polygon.length < 3) continue;
    for (const point of samples) {
      if (point.x < b.minX || point.x > b.maxX || point.z < b.minZ || point.z > b.maxZ) continue;
      if (pointInPolygon(point.x, point.z, obstacle.polygon)) return false;
    }
  }
  return true;
}

function sameBounds(a, b) {
  return (
    Math.abs(a.minX - b.minX) < 1e-3 &&
    Math.abs(a.maxX - b.maxX) < 1e-3 &&
    Math.abs(a.minZ - b.minZ) < 1e-3 &&
    Math.abs(a.maxZ - b.maxZ) < 1e-3
  );
}

// ---------------------------------------------------------------------------
// Геометрия: коробки и слияние
// ---------------------------------------------------------------------------

/** Добавляет в буфер коробку (длинная ось — X, вдоль dirX/dirZ), с плоскими нормалями. */
function appendBox(data, cx, cy, cz, halfX, halfY, halfZ, dirX, dirZ) {
  const exX = dirX;
  const exZ = dirZ;
  const ezX = -dirZ;
  const ezZ = dirX;
  const faces = [
    { normal: [-exX, 0, -exZ], corners: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
    { normal: [exX, 0, exZ], corners: [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]] },
    { normal: [0, -1, 0], corners: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]] },
    { normal: [0, 1, 0], corners: [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]] },
    { normal: [-ezX, 0, -ezZ], corners: [[-1, -1, -1], [-1, 1, -1], [1, 1, -1], [1, -1, -1]] },
    { normal: [ezX, 0, ezZ], corners: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  ];
  for (const face of faces) {
    const points = face.corners.map(([sx, sy, sz]) => [
      cx + exX * sx * halfX + ezX * sz * halfZ,
      cy + sy * halfY,
      cz + exZ * sx * halfX + ezZ * sz * halfZ,
    ]);
    // гарантируем внешнюю ориентацию грани
    const ux = points[1][0] - points[0][0];
    const uy = points[1][1] - points[0][1];
    const uz = points[1][2] - points[0][2];
    const vx = points[2][0] - points[0][0];
    const vy = points[2][1] - points[0][1];
    const vz = points[2][2] - points[0][2];
    const crossX = uy * vz - uz * vy;
    const crossY = uz * vx - ux * vz;
    const crossZ = ux * vy - uy * vx;
    const dot = crossX * face.normal[0] + crossY * face.normal[1] + crossZ * face.normal[2];
    const ordered = dot < 0 ? [points[0], points[2], points[1], points[3]] : points;
    const base = data.position.length / 3;
    for (const point of ordered) {
      data.position.push(point[0], point[1], point[2]);
      data.normal.push(face.normal[0], face.normal[1], face.normal[2]);
    }
    data.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

function accumulatorToGeometry(data) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(data.normal, 3));
  geometry.setIndex(data.index);
  geometry.computeBoundingSphere();
  return geometry;
}

// ---------------------------------------------------------------------------
// Публичная сборка
// ---------------------------------------------------------------------------

/**
 * Строит заборы вокруг школ/детских садов и крупных отдельно стоящих зданий.
 *
 * @param {object} options
 * @param {Array<{polygon: Array<[number,number]>, bounds: object}>} [options.colliders] — коллайдеры зданий
 * @param {{sampleHeight: (x:number,z:number)=>number}} [options.terrain] — рельеф
 * @param {Array<object>} [options.monuments] — this.monuments (или monumentDefs)
 * @param {object} [options.poi] — data/poi.json
 * @param {object} [options.city] — data/city.json
 * @returns {THREE.Group}
 */
export function buildFences({ colliders = [], terrain, monuments = [], poi = {}, city = {}, excludeArea = () => false } = {}) {
  const group = new THREE.Group();
  group.name = 'fences';
  group.userData = { buildings: [], anchors: [], gates: 0, posts: 0, drawCalls: 0 };

  const buildings = Array.isArray(city?.buildings) ? city.buildings : [];
  if (buildings.length === 0) return group;

  const sampleHeight = (x, z) => (terrain && typeof terrain.sampleHeight === 'function' ? terrain.sampleHeight(x, z) : 0);
  const anchors = collectSchoolAnchors(monuments, poi);
  const roadSegments = collectRoadSegments(city?.roads || []);
  const cityBounds =
    city?.bounds && Number.isFinite(city.bounds.minX) && Number.isFinite(city.bounds.maxX) &&
    Number.isFinite(city.bounds.minZ) && Number.isFinite(city.bounds.maxZ)
      ? {
          minX: city.bounds.minX,
          maxX: city.bounds.maxX,
          minZ: city.bounds.minZ,
          maxZ: city.bounds.maxZ,
        }
      : null;

  // препятствия для проверки: коллайдеры, а если их нет — контуры из city.buildings
  const obstacleSource = Array.isArray(colliders) && colliders.length > 0
    ? colliders
    : buildings.map((building) => ({ polygon: building.p, bounds: polygonBounds(cleanPolygon(building.p) || []) }));
  const obstacles = collectObstacles(obstacleSource);

  const ctx = { obstacles, cityBounds };

  // 1. Готовим кандидатов и их расстояния до школьных POI
  const candidates = [];
  for (let index = 0; index < buildings.length; index += 1) {
    const building = buildings[index];
    const polygon = cleanPolygon(building?.p);
    if (!polygon) continue;
    const area = polygonArea(polygon);
    if (area < FENCE.schoolMinArea) continue;
    const floors = resolveFloors(building);
    if (floors < FENCE.minFloors || floors > FENCE.maxFloors) continue;
    const centroid=polygonCentroid(polygon);
    // The marked courtyards use their mapped site boundaries.
    if (excludeArea(centroid[0],centroid[1])) continue;

    let distance = Infinity;
    let anchorId = null;
    for (const anchor of anchors) {
      const dx = polygonCentroid(polygon)[0] - anchor.x;
      const dz = polygonCentroid(polygon)[1] - anchor.z;
      const current = Math.hypot(dx, dz);
      if (current < distance) {
        distance = current;
        anchorId = anchor.id;
      }
    }
    // School 4 has an aligned fence in community.js. Proximity alone
    // must not enclose unrelated houses in this block.
    if (anchorId === 'shitov' && distance <= FENCE.schoolRadius) continue;
    const nearSchool = anchors.length > 0 && distance <= FENCE.schoolRadius;
    const large = area > FENCE.largeArea;
    if (!nearSchool && !large) continue;

    candidates.push({
      index,
      street: typeof building.st === 'string' ? building.st : '',
      house: typeof building.hn === 'string' ? building.hn : '',
      polygon,
      sourcePolygon: building.p,
      bounds: polygonBounds(polygon),
      centroid,
      area,
      floors,
      distance,
      anchorId,
      nearSchool,
      large,
    });
  }

  // приоритет — ближайшие к POI школ; без POI — по площади
  if (anchors.length > 0) {
    candidates.sort((a, b) => (a.distance - b.distance) || (b.area - a.area));
  } else {
    candidates.sort((a, b) => b.area - a.area);
  }

  // 2. Планируем заборы, отбрасывая те, что задевают соседние здания
  const accepted = [];
  for (const candidate of candidates) {
    if (accepted.length >= FENCE.maxBuildings) break;
    const seed = hashString(`${candidate.street}|${candidate.house}|${candidate.index}`);
    const random = mulberry32(seed);
    const preferredOffset = FENCE.offsetMin + random() * (FENCE.offsetMax - FENCE.offsetMin);
    const offsets = [preferredOffset];
    if (Math.abs(preferredOffset - FENCE.offsetMin) > 0.15) offsets.push(FENCE.offsetMin);

    for (const offset of offsets) {
      const plan = buildFencePlan(candidate, offset, roadSegments);
      if (!plan) continue;
      if (!isFenceClear(plan, candidate, ctx)) continue;
      accepted.push({ building: candidate, plan, offset });
      break;
    }
  }

  if (accepted.length === 0) {
    group.userData.anchors = anchors.map((anchor) => anchor.id);
    return group;
  }

  // 3. Собираем инстансы стоек, перекладины и столбы ворот
  const posts = [];
  const gatePosts = [];
  const railBoxes = [];
  const report = [];

  for (const item of accepted) {
    const { building, plan, offset } = item;
    for (const post of plan.posts) {
      const y = sampleHeight(post.x, post.z);
      posts.push({ x: post.x, y: y + FENCE.postHeight / 2, z: post.z });
    }
    for (const post of plan.gatePosts) {
      const y = sampleHeight(post.x, post.z);
      gatePosts.push({ x: post.x, y: y + FENCE.gatePostHeight / 2, z: post.z });
    }
    for (let i = 0; i < plan.fencePoints.length - 1; i += 1) {
      const a = plan.fencePoints[i];
      const b = plan.fencePoints[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.hypot(dx, dz);
      if (length < 0.08) continue;
      const dirX = dx / length;
      const dirZ = dz / length;
      const yA = sampleHeight(a.x, a.z);
      const yB = sampleHeight(b.x, b.z);
      for (const railHeight of [FENCE.railTop, FENCE.railMiddle]) {
        railBoxes.push({
          x: (a.x + b.x) / 2,
          y: (yA + yB) / 2 + railHeight,
          z: (a.z + b.z) / 2,
          halfLength: length / 2,
          dirX,
          dirZ,
        });
      }
    }
    report.push({
      index: building.index,
      street: building.street,
      house: building.house,
      area: Math.round(building.area),
      floors: building.floors,
      offset: Number(offset.toFixed(2)),
      gate: { x: Number(gatePointCenterX(plan).toFixed(1)), z: Number(gatePointCenterZ(plan).toFixed(1)) },
      posts: plan.posts.length + plan.gatePosts.length,
    });
  }

  const material = new THREE.MeshStandardMaterial({
    color: FENCE.metalColor,
    roughness: 0.55,
    metalness: 0.55,
  });

  // стойки — один InstancedMesh
  const postGeometry = new THREE.CylinderGeometry(FENCE.postRadius, FENCE.postRadius * 1.2, FENCE.postHeight, 6, 1);
  const postMesh = new THREE.InstancedMesh(postGeometry, material, posts.length);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3(1, 1, 1);
  posts.forEach((post, index) => {
    position.set(post.x, post.y, post.z);
    matrix.compose(position, quaternion, scale);
    postMesh.setMatrixAt(index, matrix);
  });
  postMesh.instanceMatrix.needsUpdate = true;
  postMesh.count = posts.length;
  postMesh.castShadow = true;
  postMesh.receiveShadow = true;
  postMesh.name = 'fence-posts';
  if (typeof postMesh.computeBoundingSphere === 'function') postMesh.computeBoundingSphere();
  group.add(postMesh);

  // перекладины — merged BoxGeometry (одна геометрия, один draw call)
  const rails = { position: [], normal: [], index: [] };
  for (const rail of railBoxes) {
    appendBox(
      rails,
      rail.x,
      rail.y,
      rail.z,
      rail.halfLength,
      FENCE.railThickness / 2,
      FENCE.railThickness / 2,
      rail.dirX,
      rail.dirZ,
    );
  }
  const railMesh = new THREE.Mesh(accumulatorToGeometry(rails), material);
  railMesh.castShadow = true;
  railMesh.receiveShadow = true;
  railMesh.name = 'fence-rails';
  group.add(railMesh);

  // столбы ворот — merged, выше и толще обычных стоек
  const gateData = { position: [], normal: [], index: [] };
  const gateHalf = FENCE.gatePostSize / 2;
  for (const post of gatePosts) {
    appendBox(gateData, post.x, post.y, post.z, gateHalf, FENCE.gatePostHeight / 2, gateHalf, 1, 0);
  }
  const gateMesh = new THREE.Mesh(accumulatorToGeometry(gateData), material);
  gateMesh.castShadow = true;
  gateMesh.receiveShadow = true;
  gateMesh.name = 'fence-gate-posts';
  group.add(gateMesh);

  group.userData = {
    buildings: report,
    anchors: anchors.map((anchor) => anchor.id),
    gates: accepted.length,
    posts: posts.length,
    gatePosts: gatePosts.length,
    rails: railBoxes.length,
    drawCalls: 3,
  };
  return group;
}

/** Воротная точка: середина разрыва (для отчёта). */
function gatePointCenterX(plan) {
  const first = plan.gatePosts[0];
  const last = plan.gatePosts[plan.gatePosts.length - 1];
  return (first.x + last.x) / 2;
}

function gatePointCenterZ(plan) {
  const first = plan.gatePosts[0];
  const last = plan.gatePosts[plan.gatePosts.length - 1];
  return (first.z + last.z) / 2;
}

/** Нормализует список препятствий (коллайдеров) до {polygon, bounds}. */
function collectObstacles(source) {
  const obstacles = [];
  for (const item of Array.isArray(source) ? source : []) {
    if (!item) continue;
    const polygon = Array.isArray(item.polygon) ? item.polygon : null;
    if (!polygon || polygon.length < 3) continue;
    const bounds = item.bounds && Number.isFinite(item.bounds.minX)
      ? item.bounds
      : polygonBounds(polygon);
    if (!bounds || !Number.isFinite(bounds.minX)) continue;
    obstacles.push({ polygon, bounds });
  }
  return obstacles;
}
