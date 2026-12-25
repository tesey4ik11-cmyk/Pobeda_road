#!/usr/bin/env node
/**
 * export-city.mjs — экспорт геоданных Тутаева для браузерной игры «прогулка по Тутаеву».
 *
 * Запуск:
 *   node tools/export-city.mjs                       # city.json, poi.json, export-report.md
 *   node tools/export-city.mjs --road-margin=400     # расширить обрезку дорог по краю площадки
 *   node tools/export-city.mjs --seed-trees          # (устар.) не нужно: посадка деревьев включена всегда
 *
 * Зависимостей нет — только стандартная библиотека Node.
 *
 * Входные данные (Godot-проект):
 *   tutaev_buildings_clean.geojson  — только для origin (центр bbox) и адресных POI
 *   tutaev.geojson                  — 708 зданий с building:levels
 *   tutaev_full.geojson             — полная выгрузка города (здания + дороги)
 *   roads.geojson                   — дороги центра (LineString)
 *   water_tutaev.geojson            — Волга, ручьи (полигоны)
 *   data/greenery_tutaev.geojson    — парки, трава, деревья (Point)
 *   map.osm                         — OSM-выгрузка центра (Юбилейная площадь, парк у ул. Ушакова)
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const DATA_DIR = path.join(ROOT, 'data');

const SRC_DIR = process.env.TUTAEV_SRC ||
  path.resolve(ROOT, '..', '..', 'project_tutaev_game', 'ulyana-tutaev-game');

const argNum = (name, def) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  const v = hit ? Number(hit.split('=')[1]) : NaN;
  return Number.isFinite(v) ? v : def;
};

// --- Константы из geo_utils.gd / terrain_generator.gd ---
const M_PER_DEG_LAT = 110540.0;
const M_PER_DEG_LON_BASE = 111320.0;
const FLOOR_HEIGHT = 3.0;
const MIN_BUILDING_H = 3.0;
const MAX_BUILDING_H = 30.0;

// --- Площадка ---
const BOUNDS_MARGIN = argNum('bounds-margin', 220.0);
const FULL_CITY = !process.argv.includes('--poi-bounds');
const ROAD_CLIP_MARGIN = argNum('road-margin', 60.0);
const POI_ONLY = process.argv.includes('--poi-only'); // пересобрать только poi.json (город не трогать)

// --- Спавн: дом «проспект 50-летия Победы, 10» (мини-вокзал/автостанция) ---
const SPAWN_HOUSE_ID = 'way/250159076';
const SPAWN_HOUSE_NAME = 'проспект 50-летия Победы, 10';
const SPAWN_REF_POINT = [-954.6, 505.7]; // центроид way/250159076 (запасной вариант / точка для bounds)

// --- Геометрия ---
const TOL = { building: 0.5, water: 0.5, greenery: 0.5, road: 1.0 };
const MAX_RING_POINTS = 40;
const MIN_RING_POINTS = 4;
const MIN_RING_AREA = 0.5;

// --- Деревья ---
const TREE_SEED = 2026;
const TREE_DENSITY_M2 = 150.0;   // 1 дерево на 150 м² в park/forest
const TREE_PARK_MAX = FULL_CITY ? 2000 : 1600;
const TREE_TOTAL_MAX = FULL_CITY ? 4000 : 1800;
const TREE_ROAD_STEP = 16.0;     // шаг вдоль дороги
const TREE_ROAD_OFFSET = 4.0;    // смещение от оси
const ROAD_TREE_KINDS = new Set(['residential', 'service', 'footway']);

// --- Внешние POI, которых нет в локальных выгрузках (живой OSM, Nominatim) ---
const EXTERNAL_POI = {
  leontievskoe: {
    lat: 57.8819045,
    lon: 39.5672509,
    src: 'в локальных выгрузках отсутствует; координаты OSM relation/3368081 «Леонтьевское кладбище» (landuse=cemetery), получены из живого OSM/Nominatim',
  },
  tulma: {
    lat: 57.8782912,
    lon: 39.5198497,
    src: 'в локальных выгрузках нет строки «Тульма»; координаты OSM relation/3358185 «ООО Льнокомбинат "Тульма"» (landuse=industrial), получены из живого OSM/Nominatim',
  },
};

// ---------------------------------------------------------------------------
// Утилиты
// ---------------------------------------------------------------------------

const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

function round1(v) {
  const r = Math.round(v * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
}

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function flattenCoords(geom) {
  const out = [];
  const walk = (c) => {
    if (!Array.isArray(c) || c.length === 0) return;
    if (typeof c[0] === 'number') {
      if (c.length >= 2) out.push(c);
      return;
    }
    for (const x of c) walk(x);
  };
  if (geom && geom.coordinates) walk(geom.coordinates);
  return out;
}

function outerRings(geom) {
  if (!geom) return [];
  if (geom.type === 'Polygon') return [geom.coordinates[0]];
  if (geom.type === 'MultiPolygon') return geom.coordinates.map((p) => p[0]);
  return [];
}

function linesOf(geom) {
  if (!geom) return [];
  if (geom.type === 'LineString') return [geom.coordinates];
  if (geom.type === 'MultiLineString') return geom.coordinates;
  return [];
}

function ringArea(points) {
  let a = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    a += (points[j][0] + points[i][0]) * (points[j][1] - points[i][1]);
  }
  return Math.abs(a) / 2;
}

function simplifyDP(points, tol) {
  const n = points.length;
  if (n < 3) return points.slice();
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b <= a + 1) continue;
    const [ax, az] = points[a];
    const [bx, bz] = points[b];
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz;
    let maxD = -1;
    let idx = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, pz] = points[i];
      let d;
      if (len2 === 0) {
        d = Math.hypot(px - ax, pz - az);
      } else {
        let t = ((px - ax) * dx + (pz - az) * dz) / len2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        d = Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
      }
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > tol && idx > 0) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(points[i]);
  return out;
}

function simplifyRingMeters(points, tol) {
  let pts = simplifyDP(points, tol);
  let t = tol;
  let guard = 0;
  while (pts.length > MAX_RING_POINTS && guard++ < 24) {
    t *= 1.5;
    pts = simplifyDP(points, t);
  }
  if (pts.length > MAX_RING_POINTS) {
    const step = pts.length / MAX_RING_POINTS;
    const dec = [];
    for (let i = 0; i < MAX_RING_POINTS; i++) dec.push(pts[Math.floor(i * step)]);
    pts = dec;
  }
  return pts;
}

function dedupeRing(points) {
  const out = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  while (out.length > 1) {
    const a = out[0];
    const b = out[out.length - 1];
    if (a[0] === b[0] && a[1] === b[1]) out.pop();
    else break;
  }
  return out;
}

function clipSegment(x0, z0, x1, z1, r) {
  let t0 = 0;
  let t1 = 1;
  const dx = x1 - x0;
  const dz = z1 - z0;
  const p = [-dx, dx, -dz, dz];
  const q = [x0 - r.minX, r.maxX - x0, z0 - r.minZ, r.maxZ - z0];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return null;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return null;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return null;
        if (t < t1) t1 = t;
      }
    }
  }
  return [t0, t1];
}

function clipPolyline(points, rect) {
  const runs = [];
  let cur = null;
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, z0] = points[i];
    const [x1, z1] = points[i + 1];
    const t = clipSegment(x0, z0, x1, z1, rect);
    if (!t) {
      cur = null;
      continue;
    }
    const ax = x0 + (x1 - x0) * t[0];
    const az = z0 + (z1 - z0) * t[0];
    const bx = x0 + (x1 - x0) * t[1];
    const bz = z0 + (z1 - z0) * t[1];
    if (!cur || t[0] > 0) {
      cur = [[ax, az], [bx, bz]];
      runs.push(cur);
    } else {
      cur.push([bx, bz]);
    }
    if (t[1] < 1) cur = null;
  }
  return runs.filter((r) => r.length >= 2);
}

function pointInRing(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function pointInRings(x, z, rings) {
  for (const r of rings) if (pointInRing(x, z, r)) return true;
  return false;
}

/** Индекс воды: bbox каждого кольца, чтобы не проверять все кольца на каждую точку. */
function buildWaterIndex(rings) {
  const items = rings.map((ring) => ({ ring, box: bboxOfRings([ring]) }));
  return {
    rings,
    items,
    inWater(x, z) {
      for (const it of items) {
        const b = it.box;
        if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
        if (pointInRing(x, z, it.ring)) return true;
      }
      return false;
    },
  };
}

function segDist(x, z, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = 0;
  if (l2 > 0) {
    t = ((x - ax) * dx + (z - az) * dz) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
  }
  return Math.hypot(x - (ax + t * dx), z - (az + t * dz));
}

function distToRing(x, z, ring) {
  let best = Infinity;
  for (let i = 0; i < ring.length - 1; i++) {
    const d = segDist(x, z, ring[i][0], ring[i][1], ring[i + 1][0], ring[i + 1][1]);
    if (d < best) best = d;
  }
  return best;
}

function distToRings(x, z, rings) {
  let best = Infinity;
  for (const r of rings) {
    const d = distToRing(x, z, r);
    if (d < best) best = d;
  }
  return best;
}

function nearRoadDistance(x, z, polylines) {
  let best = Infinity;
  for (const line of polylines) {
    for (let i = 0; i < line.length - 1; i++) {
      const d = segDist(x, z, line[i][0], line[i][1], line[i + 1][0], line[i + 1][1]);
      if (d < best) best = d;
    }
  }
  return best;
}

function bboxOfRings(rings) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const ring of rings) {
    for (const [x, z] of ring) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }
  return { minX, maxX, minZ, maxZ };
}

/** Длина набора полилиний (м). */
function polylinesLength(lines) {
  let len = 0;
  for (const line of lines) {
    for (let i = 0; i < line.length - 1; i++) {
      len += Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
    }
  }
  return len;
}

/** Точка на наборе полилиний по накопленной длине (м). */
function pointAtLength(lines, target) {
  let acc = 0;
  for (const line of lines) {
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az] = line[i];
      const [bx, bz] = line[i + 1];
      const d = Math.hypot(bx - ax, bz - az);
      if (acc + d >= target && d > 0) {
        const t = (target - acc) / d;
        return [ax + (bx - ax) * t, az + (bz - az) * t];
      }
      acc += d;
    }
  }
  return lines.length && lines[0].length ? lines[0][0] : [0, 0];
}

/** Середина набора полилиний по длине. */
function midOfPolylines(lines) {
  return pointAtLength(lines, polylinesLength(lines) / 2);
}

/** Ближайшая пара точек между двумя наборами полилиний и её середина. */
function closestPairMid(linesA, linesB) {
  let best = null;
  for (const la of linesA) {
    for (let i = 0; i < la.length - 1; i++) {
      for (const lb of linesB) {
        for (let j = 0; j < lb.length - 1; j++) {
          for (let ka = 0; ka <= 10; ka++) {
            const ta = ka / 10;
            const ax = la[i][0] + (la[i + 1][0] - la[i][0]) * ta;
            const az = la[i][1] + (la[i + 1][1] - la[i][1]) * ta;
            for (let kb = 0; kb <= 10; kb++) {
              const tb = kb / 10;
              const bx = lb[j][0] + (lb[j + 1][0] - lb[j][0]) * tb;
              const bz = lb[j][1] + (lb[j + 1][1] - lb[j][1]) * tb;
              const d = Math.hypot(ax - bx, az - bz);
              if (!best || d < best.d) best = { d, a: [ax, az], b: [bx, bz] };
            }
          }
        }
      }
    }
  }
  if (!best) return null;
  return { d: best.d, mid: [(best.a[0] + best.b[0]) / 2, (best.a[1] + best.b[1]) / 2] };
}

// ---------------------------------------------------------------------------
// Минимальный парсер OSM XML
// ---------------------------------------------------------------------------

function attr(line, name) {
  const m = line.match(new RegExp('\\s' + name + '="([^"]*)"'));
  return m ? m[1] : undefined;
}

function tagKV(line) {
  const k = line.match(/\sk="([^"]*)"/);
  const v = line.match(/\sv="([^"]*)"/);
  if (!k || !v) return null;
  return [k[1], v[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')];
}

function parseOsm(file) {
  const text = fs.readFileSync(file, 'utf8');
  const nodes = new Map();
  const nodeTags = new Map();
  const ways = new Map();
  const rels = new Map();
  let cur = null;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('<node ')) {
      const id = attr(line, 'id');
      nodes.set(id, [Number(attr(line, 'lon')), Number(attr(line, 'lat'))]);
      cur = { kind: 'node', id, tags: {} };
    } else if (line.startsWith('<way ')) {
      cur = { kind: 'way', id: attr(line, 'id'), tags: {}, refs: [] };
    } else if (line.startsWith('<relation ')) {
      cur = { kind: 'relation', id: attr(line, 'id'), tags: {}, members: [] };
    } else if (line.startsWith('<nd ') && cur && cur.kind === 'way') {
      cur.refs.push(attr(line, 'ref'));
    } else if (line.startsWith('<member ') && cur && cur.kind === 'relation') {
      cur.members.push({ type: attr(line, 'type'), ref: attr(line, 'ref'), role: attr(line, 'role') });
    } else if (line.startsWith('<tag ') && cur && cur.tags) {
      const kv = tagKV(line);
      if (kv) cur.tags[kv[0]] = kv[1];
    } else if (line.startsWith('</way>') && cur && cur.kind === 'way') {
      ways.set(cur.id, cur);
      cur = null;
    } else if (line.startsWith('</relation>') && cur && cur.kind === 'relation') {
      rels.set(cur.id, cur);
      cur = null;
    } else if (line.startsWith('</node>') && cur && cur.kind === 'node') {
      if (Object.keys(cur.tags).length) nodeTags.set(cur.id, cur.tags);
      cur = null;
    }
  }
  return { nodes, nodeTags, ways, rels };
}

function osmObjectCoords(osm, id) {
  const pts = [];
  if (osm.ways.has(id)) {
    const w = osm.ways.get(id);
    for (const ref of w.refs) {
      const p = osm.nodes.get(ref);
      if (p) pts.push(p);
    }
    return { tags: w.tags, pts, kind: 'way' };
  }
  if (osm.rels.has(id)) {
    const rel = osm.rels.get(id);
    for (const m of rel.members) {
      if (m.type === 'way' && osm.ways.has(m.ref)) {
        for (const ref of osm.ways.get(m.ref).refs) {
          const p = osm.nodes.get(ref);
          if (p) pts.push(p);
        }
      } else if (m.type === 'node' && osm.nodes.has(m.ref)) {
        pts.push(osm.nodes.get(m.ref));
      }
    }
    return { tags: rel.tags, pts, kind: 'relation' };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Экспорт
// ---------------------------------------------------------------------------

const stat = {
  buildingsCandidates: 0,
  buildingsDedupId: 0,
  buildingsDedupCentroid: 0,
  buildingsOutside: 0,
  buildingsOut: 0,
  buildingsDroppedRing: 0,
  buildingsDroppedDegenerate: 0,
  roadsLines: 0,
  roadsFromCenter: 0,
  roadsFromFull: 0,
  roadsLinesOutside: 0,
  roadsPieces: 0,
  waterFeatures: 0,
  waterRings: 0,
  waterDropped: 0,
  greeneryFeatures: 0,
  greeneryRings: 0,
  greeneryDropped: 0,
  pointTrees: 0,
  parkTrees: 0,
  roadTrees: 0,
  treesSkippedWater: 0,
};

function main() {
  const t0 = Date.now();
  const files = {
    origin: path.join(SRC_DIR, 'tutaev_buildings_clean.geojson'),
    buildingsRich: path.join(SRC_DIR, 'tutaev.geojson'),
    buildingsFull: path.join(SRC_DIR, 'tutaev_full.geojson'),
    roads: path.join(SRC_DIR, 'roads.geojson'),
    water: path.join(SRC_DIR, 'water_tutaev.geojson'),
    greenery: path.join(SRC_DIR, 'data', 'greenery_tutaev.geojson'),
    osm: path.join(SRC_DIR, 'map.osm'),
  };
  for (const [k, p] of Object.entries(files)) {
    if (!fs.existsSync(p)) throw new Error(`Не найден входной файл (${k}): ${p}\nЗадайте TUTAEV_SRC, если путь другой.`);
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });

  const originFC = readJSON(files.origin);
  const richFC = readJSON(files.buildingsRich);
  const fullFC = readJSON(files.buildingsFull);
  const roadsFC = readJSON(files.roads);
  const waterFC = readJSON(files.water);
  const greeneryFC = readJSON(files.greenery);
  const osm = parseOsm(files.osm);

  // --- 1. origin (не меняется: центр bbox tutaev_buildings_clean) ----------
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const ft of originFC.features) {
    for (const [lon, lat] of flattenCoords(ft.geometry)) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
    }
  }
  const lat0 = (minLat + maxLat) / 2;
  const lon0 = (minLon + maxLon) / 2;
  const mPerDegLon = M_PER_DEG_LON_BASE * Math.cos((lat0 * Math.PI) / 180);
  const project = (lon, lat) => [(lon - lon0) * mPerDegLon, -(lat - lat0) * M_PER_DEG_LAT];
  const unproject = (x, z) => [x / mPerDegLon + lon0, -z / M_PER_DEG_LAT + lat0];

  // --- 2. Вода и зелень в метрах (для bridge, деревьев и слоёв) -----------
  const waterRings = [];
  for (const ft of waterFC.features) {
    const geom = ft.geometry;
    if (!geom || (geom.type !== 'Polygon' && geom.type !== 'MultiPolygon')) continue;
    stat.waterFeatures++;
    for (const rawRing of outerRings(geom)) {
      stat.waterRings++;
      const geo = dedupeRing(rawRing);
      if (geo.length < 3) {
        stat.waterDropped++;
        continue;
      }
      let pts = geo.map(([lon, lat]) => project(lon, lat));
      pts = simplifyRingMeters(pts, TOL.water);
      const rounded = pts.map(([x, z]) => [round1(x), round1(z)]);
      if (rounded.length < MIN_RING_POINTS || ringArea(rounded) < MIN_RING_AREA) {
        stat.waterDropped++;
        continue;
      }
      waterRings.push(rounded);
    }
  }
  const waterIndex = buildWaterIndex(waterRings);

  const greeneryRings = []; // {p, t}
  const parkRings = [];
  const pointTreePts = [];
  for (const ft of greeneryFC.features) {
    const geom = ft.geometry;
    const p = ft.properties || {};
    if (!geom) continue;
    if (geom.type === 'Point') {
      const [lon, lat] = geom.coordinates;
      pointTreePts.push(project(lon, lat));
      continue;
    }
    if (geom.type !== 'Polygon' && geom.type !== 'MultiPolygon') continue;
    stat.greeneryFeatures++;
    let t = 'grass';
    if (p.leisure === 'park') t = 'park';
    else if (p.landuse === 'forest' || p.natural === 'wood') t = 'forest';
    for (const rawRing of outerRings(geom)) {
      stat.greeneryRings++;
      const geo = dedupeRing(rawRing);
      if (geo.length < 3) {
        stat.greeneryDropped++;
        continue;
      }
      let pts = geo.map(([lon, lat]) => project(lon, lat));
      pts = simplifyRingMeters(pts, TOL.greenery);
      const rounded = pts.map(([x, z]) => [round1(x), round1(z)]);
      if (rounded.length < MIN_RING_POINTS || ringArea(rounded) < MIN_RING_AREA) {
        stat.greeneryDropped++;
        continue;
      }
      greeneryRings.push({ p: rounded, t });
      if (t === 'park' || t === 'forest') parkRings.push(rounded);
    }
  }

  // --- 3. Дороги «сырые» (без обрезки) — нужны для моста и nearRoad --------
  const rawRoads = []; // {p:[[x,z]..], hw, id, src}
  const seenRoadIds = new Set();
  const collectRoads = (fc, srcName) => {
    let n = 0;
    for (const ft of fc.features) {
      const p = ft.properties || {};
      if (!p.highway) continue;
      const rid = String(p['@id'] || '');
      if (rid && seenRoadIds.has(rid)) continue;
      const ls = linesOf(ft.geometry);
      if (!ls.length) continue;
      if (rid) seenRoadIds.add(rid);
      for (const line of ls) {
        const projected = line.map(([lon, lat]) => project(lon, lat));
        if (String(p.oneway) === '-1') projected.reverse();
        if (projected.length < 2) continue;
        rawRoads.push({
          p: projected,
          hw: p.highway,
          id: rid,
          src: srcName,
          name: String(p.name || ''),
          lanes: p.lanes,
          widthTag: p.width,
          oneway: String(p.oneway || '').toLowerCase(),
          surface: String(p.surface || ''),
        });
        n++;
      }
    }
    return n;
  };
  stat.roadsFromCenter = collectRoads(roadsFC, 'roads.geojson');
  stat.roadsFromFull = collectRoads(fullFC, 'tutaev_full.geojson');
  stat.roadsLines = rawRoads.length;

  // --- 4. POI ------------------------------------------------------------
  const poi = {};
  // Исходные 14 id: по ним считается bounds площадки (не меняем при добавлении памятников)
  const CORE_POI_IDS = ['park-pobedy', 'yubileynaya', 'krestovozdvizhensky', 'troitsky', 'voskresensky',
    'gospital-yaroslavskaya-93', 'gospital-lunacharskogo-40a', 'leontievskoe', 'shkola-2', 'tulma',
    'shitov', 'egorov', 'spawn', 'bridge'];
  // 8 памятников из реестра ВМО Тутаевского МР (добавлены позже, на bounds не влияют)
  const MONUMENT_IDS = ['afghan-obelisk', 'internationalists', 'ushakov-bust', 'tutaev-monument',
    'repressed-memorial', 'pokrovskoe-blokadniki', 'bratskaya-4927', 'opkh-tutaevo'];
  const poiOrder = [...CORE_POI_IDS, ...MONUMENT_IDS];
  const missing = [];

  const centroidLL = (ft) => {
    const pts = flattenCoords(ft.geometry);
    if (!pts.length) return null;
    let sx = 0;
    let sy = 0;
    for (const [lon, lat] of pts) {
      sx += lon;
      sy += lat;
    }
    return [sx / pts.length, sy / pts.length];
  };
  const idOf = (ft) => String((ft.properties || {})['@id'] || '');
  const findByName = (fc, re) => {
    for (const ft of fc.features) {
      const nm = String((ft.properties || {}).name || '');
      if (nm && re.test(nm)) return ft;
    }
    return null;
  };
  const normHN = (v) => String(v || '').replace(/\s+/g, '').toLowerCase();
  const findByAddress = (fc, streetRe, hnList) => {
    const want = hnList.map(normHN);
    const out = [];
    for (const ft of fc.features) {
      const p = ft.properties || {};
      if (!streetRe.test(String(p['addr:street'] || ''))) continue;
      if (!want.includes(normHN(p['addr:housenumber']))) continue;
      out.push({ ft, building: String(p.building || ''), id: idOf(ft) });
    }
    out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return out;
  };
  const addPoi = (id, lonLat, src) => {
    if (!lonLat) {
      missing.push(id);
      return;
    }
    const [lon, lat] = lonLat;
    const [x, z] = project(lon, lat);
    poi[id] = { x: round1(x), z: round1(z), src, lat, lon };
  };

  // 4.1 Юбилейная площадь
  let yubileynayaLL = null;
  for (const [, rel] of osm.rels) {
    if (rel.tags.place === 'square' && /Юбилейн/i.test(rel.tags.name || '')) {
      const o = osmObjectCoords(osm, rel.id);
      if (o && o.pts.length) {
        let sx = 0;
        let sy = 0;
        for (const [lon, lat] of o.pts) {
          sx += lon;
          sy += lat;
        }
        yubileynayaLL = [sx / o.pts.length, sy / o.pts.length];
        addPoi('yubileynaya', yubileynayaLL,
          `map.osm relation/${rel.id} place=square name="Юбилейная площадь", центр по вершинам членов`);
      }
      break;
    }
  }
  if (!yubileynayaLL) missing.push('yubileynaya');

  // 4.2 Парк Победы — безымянный leisure=park напротив ул. Ушакова 38-44
  const ushakovaHouses = findByAddress(fullFC, /Ушакова/i, ['38', '40', '42', '44']);
  let parkPobedy = null;
  if (ushakovaHouses.length) {
    const hp = ushakovaHouses.map((h) => centroidLL(h.ft)).filter(Boolean);
    const hx = hp.reduce((s, p) => s + project(p[0], p[1])[0], 0) / hp.length;
    const hz = hp.reduce((s, p) => s + project(p[0], p[1])[1], 0) / hp.length;
    let best = null;
    for (const ft of greeneryFC.features) {
      const p = ft.properties || {};
      if (p.leisure !== 'park') continue;
      const pts = flattenCoords(ft.geometry);
      if (pts.length < 3) continue;
      let sx = 0;
      let sy = 0;
      for (const [lon, lat] of pts) {
        const [x, z] = project(lon, lat);
        sx += x;
        sy += z;
      }
      const cx = sx / pts.length;
      const cz = sy / pts.length;
      const d = Math.hypot(cx - hx, cz - hz);
      if (!best || d < best.d) best = { d, cx, cz, id: idOf(ft), named: Boolean(p.name) };
    }
    if (best && best.d < 150) {
      const [lon, lat] = unproject(best.cx, best.cz);
      parkPobedy = [lon, lat];
      addPoi('park-pobedy', parkPobedy,
        `greenery_tutaev.geojson ${best.id} leisure=park${best.named ? '' : ' (name отсутствует)'}: центр в ${Math.round(best.d)} м от домов 38-44 по ул. Ушакова — адрес Парка Победы по открытым данным`);
    }
  }
  if (!parkPobedy) missing.push('park-pobedy');

  // 4.3 Соборы
  const krest = findByName(fullFC, /Воздвижения Креста/i);
  if (krest) {
    addPoi('krestovozdvizhensky', centroidLL(krest),
      `tutaev_full.geojson: name="Собор Воздвижения Креста Господня" (Крестовоздвиженская ул., 47А), amenity=place_of_worship`);
  } else missing.push('krestovozdvizhensky');

  const voskres = findByName(fullFC, /^Воскресенский собор$/);
  if (voskres) {
    addPoi('voskresensky', centroidLL(voskres),
      `tutaev_full.geojson: name="Воскресенский собор" (Соборная ул., 13А), amenity=place_of_worship`);
  } else missing.push('voskresensky');

  const troits = findByName(fullFC, /Троицк/i);
  if (troits) {
    addPoi('troitsky', centroidLL(troits),
      `tutaev_full.geojson: name="${troits.properties.name}" — единственный объект с «Троицк» в данных (отдельного «Троицкого собора» в выгрузке нет)`);
  } else missing.push('troitsky');

  // 4.4 Адресные POI
  const yar93 = findByAddress(fullFC, /Ярославская/i, ['93']);
  if (yar93.length) {
    addPoi('gospital-yaroslavskaya-93', centroidLL(yar93[0].ft),
      'tutaev_full.geojson: addr:street="Ярославская улица" addr:housenumber="93" (тег hospital у дома отсутствует)');
  } else missing.push('gospital-yaroslavskaya-93');

  const lun40 = findByAddress(originFC, /Луначарск/i, ['40а']).concat(findByAddress(fullFC, /Луначарск/i, ['40а']));
  if (lun40.length) {
    const nm = (lun40[0].ft.properties || {}).name;
    addPoi('gospital-lunacharskogo-40a', centroidLL(lun40[0].ft),
      `addr:street="улица Луначарского" addr:housenumber="40А"${nm ? ` (в данных — «${nm}»)` : ''}; тег hospital отсутствует`);
  } else missing.push('gospital-lunacharskogo-40a');

  const sh63 = findByAddress(originFC, /Шитова/i, ['63']);
  if (sh63.length) {
    addPoi('shitov', centroidLL(sh63[0].ft),
      'tutaev_buildings_clean.geojson: addr:street="улица Шитова" addr:housenumber="63"');
  } else missing.push('shitov');

  const len96 = findByAddress(fullFC, /Ленина/i, ['96']);
  if (len96.length) {
    const pub = len96.find((x) => x.building && x.building !== 'house' && x.building !== 'apartments');
    const house = len96.find((x) => x !== pub);
    const schoolFt = pub || len96[0];
    const otherFt = house || len96[len96.length - 1];
    addPoi('shkola-2', centroidLL(schoolFt.ft),
      `tutaev_full.geojson: addr:street="улица Ленина" addr:housenumber="96" (дома 96/36 в данных нет — взято здание по адресу, building=${String((schoolFt.ft.properties || {}).building || '?')})`);
    if (otherFt && otherFt !== schoolFt) {
      addPoi('egorov', centroidLL(otherFt.ft),
        'tutaev_full.geojson: второе здание с addr:street="улица Ленина" addr:housenumber="96" (памятника Егорову в OSM-выгрузке нет)');
    } else missing.push('egorov');
  } else {
    missing.push('shkola-2');
    missing.push('egorov');
  }

  // 4.5 Внешние POI (нет в выгрузках)
  for (const [id, ext] of Object.entries(EXTERNAL_POI)) {
    addPoi(id, [ext.lon, ext.lat], ext.src);
  }

  // 4.6 spawn — у дома «проспект 50-летия Победы, 10» (мини-вокзал/автостанция):
  //     ближайшая проходимая точка (тротуар/дорога), не внутри здания.
  let spawnHouse = null;
  for (const ft of fullFC.features) {
    if (idOf(ft) === SPAWN_HOUSE_ID) {
      spawnHouse = ft;
      break;
    }
  }
  if (!spawnHouse) {
    const byAddr = findByAddress(fullFC, /Победы/i, ['10']);
    if (byAddr.length) spawnHouse = byAddr[0].ft;
  }
  let spawnTarget = null;
  if (spawnHouse) {
    const c = centroidLL(spawnHouse);
    if (c) spawnTarget = project(c[0], c[1]);
  }
  if (!spawnTarget) spawnTarget = SPAWN_REF_POINT.slice();
  {
    const [sx, sz] = spawnTarget;
    // «не внутри здания»: проверяем не только сам дом, но и все дома в радиусе 250 м
    const houseRings = [];
    const addRings = (ft) => {
      if (!ft || !ft.geometry) return;
      for (const ring of outerRings(ft.geometry)) houseRings.push(ring.map(([lon, lat]) => project(lon, lat)));
    };
    addRings(spawnHouse);
    for (const ft of fullFC.features) {
      const p = ft.properties || {};
      if (!p.building) continue;
      const c = centroidLL(ft);
      if (!c) continue;
      const [bx, bz] = project(c[0], c[1]);
      if (Math.hypot(bx - sx, bz - sz) > 250) continue;
      addRings(ft);
    }
    const insideHouse = (x, z) => houseRings.some((ring) => pointInRing(x, z, ring));
    const pen = { footway: 0, path: 0, residential: 2, service: 2.5, tertiary: 3, secondary: 4, primary: 5 };
    let best = null;
    for (const rd of rawRoads) {
      const k = ROAD_KIND[rd.hw] || 'service';
      const pn = (pen[k] ?? 4) * 30;
      for (let i = 0; i < rd.p.length - 1; i++) {
        const [ax, az] = rd.p[i];
        const [bx, bz] = rd.p[i + 1];
        const dx = bx - ax;
        const dz = bz - az;
        const l2 = dx * dx + dz * dz;
        let t = 0;
        if (l2 > 0) {
          t = ((sx - ax) * dx + (sz - az) * dz) / l2;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
        }
        const px = ax + dx * t;
        const pz = az + dz * t;
        const d = Math.hypot(sx - px, sz - pz);
        const score = d + pn;
        if (best && score >= best.score) continue;
        if (insideHouse(px, pz)) continue; // спавн не внутри здания
        best = { score, x: px, z: pz, d, k };
      }
    }
    if (best) {
      poi.spawn = {
        x: round1(best.x),
        z: round1(best.z),
        src: `ближайшая проходимая точка у дома «${SPAWN_HOUSE_NAME}»: ${best.k}-дорога в ${Math.round(best.d)} м от центроида дома, точка не внутри здания`,
        spawnName: SPAWN_HOUSE_NAME,
        lat: 0,
        lon: 0,
      };
    }
  }
  if (!poi.spawn) {
    poi.spawn = {
      x: round1(spawnTarget[0]),
      z: round1(spawnTarget[1]),
      src: `центроид дома «${SPAWN_HOUSE_NAME}» (дорога рядом не найдена)`,
      spawnName: SPAWN_HOUSE_NAME,
      lat: 0,
      lon: 0,
    };
    missing.push('spawn');
  }

  // 4.7 Восемь памятников из реестра ВМО Тутаевского МР
  //     (http://admtmr.ru/den-pobedy/reestr-voenno-memorialnykh-obektov.php, позиции 4, 13-17)
  //     Если объекта нет в OSM — ставим ближайший адрес/геометрию и помечаем «приблизительно».
  const streetLines = (namePart) => {
    const out = [];
    for (const ft of fullFC.features) {
      const p = ft.properties || {};
      if (!p.highway) continue;
      if (!String(p.name || '').includes(namePart)) continue;
      for (const line of linesOf(ft.geometry)) out.push(line.map(([lon, lat]) => project(lon, lat)));
    }
    return out;
  };
  const osmNamed = (re, kind) => {
    for (const [id, tags] of osm.nodeTags) {
      const nm = String(tags.name || '');
      if (!nm || !re.test(nm)) continue;
      if (kind && tags.historic !== kind) continue;
      const c = osm.nodes.get(id);
      if (c) return { id, tags, lonLat: [c[0], c[1]] };
    }
    return null;
  };

  // 1) Обелиск воинам-землякам, погибшим в Афганистане и «горячих точках» — ул. Комсомольская, сквер
  const afghan = osmNamed(/афган/i, 'memorial');
  if (afghan) {
    addPoi('afghan-obelisk', afghan.lonLat,
      `map.osm node/${afghan.id} historic=memorial name="${afghan.tags.name}" на ул. Комсомольской — совпадает с адресом из реестра ВМО (обелиск в сквере)`);
  } else missing.push('afghan-obelisk');

  // 2) Памятник воинам-интернационалистам — ул. Благовещенская (в OSM нет → середина улицы)
  const blagLines = streetLines('Благовещенская');
  if (blagLines.length) {
    const [mx, mz] = midOfPolylines(blagLines);
    addPoi('internationalists', unproject(mx, mz),
      'приблизительно: объекта в OSM нет; точка — середина ул. Благовещенской (по геометрии дорог OSM), адрес из реестра ВМО');
  } else missing.push('internationalists');

  // 3) Бюст адмирала Ф.Ф. Ушакова — пересечение ул. Панина и ул. Крестовоздвиженской
  const paninaLines = streetLines('Панина');
  const krestLines = streetLines('Крестовоздвиженская');
  const bustCross = paninaLines.length && krestLines.length ? closestPairMid(paninaLines, krestLines) : null;
  if (bustCross && bustCross.d < 60) {
    addPoi('ushakov-bust', unproject(bustCross.mid[0], bustCross.mid[1]),
      'приблизительно: бюста в OSM нет; точка — пересечение ул. Панина и ул. Крестовоздвиженской (по геометрии дорог OSM); адрес памятника — ул. Панина, 9-12');
  } else missing.push('ushakov-bust');

  // 4) Памятник И.П. Тутаеву — Сквер СССР, ул. Романовская
  const parkSssr = findByName(greeneryFC, /СССР/);
  if (parkSssr) {
    addPoi('tutaev-monument', centroidLL(parkSssr),
      `приблизительно: памятника в OSM нет; точка — центр «Парка СССР» (Сквер СССР) на ул. Романовской (greenery ${idOf(parkSssr)})`);
  } else missing.push('tutaev-monument');

  // 5) Мемориальный знак пострадавшим от сталинских репрессий — ул. Дементьева, старое кладбище
  const repressed = osmNamed(/репресс/i);
  if (repressed) {
    addPoi('repressed-memorial', repressed.lonLat,
      `map.osm node/${repressed.id} historic=memorial name="${repressed.tags.name}" — старое городское кладбище, ул. Дементьева (совпадает с реестром ВМО)`);
  } else missing.push('repressed-memorial');

  // 6) Братская могила ленинградцев-блокадников — Покровское кладбище (в OSM кладбища нет)
  let pokrovChurch = null;
  for (const ft of fullFC.features) {
    const p = ft.properties || {};
    if (p.amenity !== 'place_of_worship') continue;
    if (/Покров/i.test(String(p.name || ''))) {
      pokrovChurch = ft;
      break;
    }
  }
  if (pokrovChurch) {
    addPoi('pokrovskoe-blokadniki', centroidLL(pokrovChurch),
      'приблизительно: Покровского кладбища в OSM нет; точка — Покровская церковь (Покровская пл.) как ближайший ориентир кладбища');
  } else missing.push('pokrovskoe-blokadniki');

  // 7) Братская могила 23 воинов, умерших в госпитале № 4927 — ул. Дементьева, городское кладбище
  const vovMem = osmNamed(/погибшим в ВОВ/i, 'memorial');
  if (vovMem) {
    addPoi('bratskaya-4927', vovMem.lonLat,
      `приблизительно: отдельной «братской могилы 23 воинов» в OSM нет; взята ближайшая точка — map.osm node/${vovMem.id} «${vovMem.tags.name}» на старом городском кладбище (ул. Дементьева)`);
  } else missing.push('bratskaya-4927');

  // 8) Обелиск работникам ОПХ «Тутаево» — ул. Ленина, посёлок ОПХ (Левобережье)
  const opkhBlds = [];
  for (const ft of fullFC.features) {
    const p = ft.properties || {};
    if (String(p['addr:street'] || '') !== 'улица Ленина') continue;
    if (String(p.building || '') !== 'apartments') continue;
    const num = parseInt(String(p['addr:housenumber'] || ''), 10);
    if (!Number.isFinite(num) || num < 95) continue;
    opkhBlds.push(ft);
  }
  if (opkhBlds.length) {
    let sx = 0;
    let sz = 0;
    for (const ft of opkhBlds) {
      const c = centroidLL(ft);
      const [x, z] = project(c[0], c[1]);
      sx += x;
      sz += z;
    }
    addPoi('opkh-tutaevo', unproject(sx / opkhBlds.length, sz / opkhBlds.length),
      `приблизительно: обелиска в OSM нет; точка — северная часть ул. Ленина (дома 95А, 97, 98А, район пос. ОПХ «Тутаево»), среднее по ${opkhBlds.length} домам`);
  } else missing.push('opkh-tutaevo');

  // --- 5. Границы площадки: bbox POI + точка спавна + запас ----------------
  const poiBoxPts = [];
  for (const id of CORE_POI_IDS) {
    if (id === 'bridge') continue;
    if (poi[id]) poiBoxPts.push([poi[id].x, poi[id].z]);
  }
  // точка спавна (и референсная точка дома) входят в bbox площадки
  if (poi.spawn) poiBoxPts.push([poi.spawn.x, poi.spawn.z]);
  poiBoxPts.push([SPAWN_REF_POINT[0], SPAWN_REF_POINT[1]]);
  const pb = bboxOfRings([poiBoxPts]);
  const bounds = {
    minX: round1(pb.minX - BOUNDS_MARGIN),
    maxX: round1(pb.maxX + BOUNDS_MARGIN),
    minZ: round1(pb.minZ - BOUNDS_MARGIN),
    maxZ: round1(pb.maxZ + BOUNDS_MARGIN),
  };
  const inside = (x, z, m = 0) =>
    x >= bounds.minX - m && x <= bounds.maxX + m && z >= bounds.minZ - m && z <= bounds.maxZ + m;

  // --- 6. Мост через Волгу (в OSM моста нет — синтезируем створ) ----------
  const poiSearchRect = {
    minX: pb.minX - 300, maxX: pb.maxX + 300,
    minZ: pb.minZ - 300, maxZ: pb.maxZ + 300,
  };
  const bridgeResult = findBridgeCrossing(rawRoads, waterIndex, poiSearchRect);
  if (bridgeResult) {
    const [[ax, az], [bx, bz]] = bridgeResult.crossing;
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    poi.bridge = {
      x: round1(mx),
      z: round1(mz),
      src: `моста через Волгу в OSM нет (в городе летом паром); створ найден по паре ближайших концов дорог на разных берегах: ${bridgeResult.where} (длина ${Math.round(bridgeResult.side)} м), ширина 5 м`,
      lat: 0,
      lon: 0,
      crossing: [[round1(ax), round1(az)], [round1(bx), round1(bz)]],
      width: 5,
    };
  } else {
    missing.push('bridge');
  }

  // пересчитать границы: исходные POI (в т.ч. spawn) + створ моста + запас
  const allPoiPts = [];
  for (const id of CORE_POI_IDS) {
    const p = poi[id];
    if (!p) continue;
    allPoiPts.push([p.x, p.z]);
    if (p.crossing) for (const c of p.crossing) allPoiPts.push(c);
  }
  allPoiPts.push([SPAWN_REF_POINT[0], SPAWN_REF_POINT[1]]);
  const pb2 = bboxOfRings([allPoiPts]);
  // Keep the complete source extent, including water, greenery and POIs.
  if (FULL_CITY) {
    for (const fc of [fullFC, richFC]) {
      for (const feature of fc.features) {
        for (const [lon, lat] of flattenCoords(feature.geometry)) {
          const [x, z] = project(lon, lat);
          if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
          pb2.minX = Math.min(pb2.minX, x);
          pb2.maxX = Math.max(pb2.maxX, x);
          pb2.minZ = Math.min(pb2.minZ, z);
          pb2.maxZ = Math.max(pb2.maxZ, z);
        }
      }
    }
    for (const road of rawRoads) for (const [x, z] of road.p) {
      pb2.minX = Math.min(pb2.minX, x);
      pb2.maxX = Math.max(pb2.maxX, x);
      pb2.minZ = Math.min(pb2.minZ, z);
      pb2.maxZ = Math.max(pb2.maxZ, z);
    }
    for (const ring of [...waterRings, ...greeneryRings.map(feature => feature.p)]) {
      for (const [x, z] of ring) {
        pb2.minX = Math.min(pb2.minX, x);
        pb2.maxX = Math.max(pb2.maxX, x);
        pb2.minZ = Math.min(pb2.minZ, z);
        pb2.maxZ = Math.max(pb2.maxZ, z);
      }
    }
  }
  bounds.minX = round1(pb2.minX - BOUNDS_MARGIN);
  bounds.maxX = round1(pb2.maxX + BOUNDS_MARGIN);
  bounds.minZ = round1(pb2.minZ - BOUNDS_MARGIN);
  bounds.maxZ = round1(pb2.maxZ + BOUNDS_MARGIN);

  // --- 7. Здания ---------------------------------------------------------
  const buildingOut = [];
  const seenBuildingIds = new Set();
  const seenCentroids = new Set();
  const buildingSources = [
    { fc: richFC, name: 'tutaev.geojson' },
    { fc: fullFC, name: 'tutaev_full.geojson' },
  ];
  const hasBuildingTag = (p) =>
    Boolean(p.building) || (Boolean(p['addr:street']) && Boolean(p['addr:housenumber']));

  for (const { fc, name } of buildingSources) {
    for (const ft of fc.features) {
      const p = ft.properties || {};
      if (!hasBuildingTag(p)) continue;
      const geom = ft.geometry;
      if (!geom || (geom.type !== 'Polygon' && geom.type !== 'MultiPolygon')) continue;
      stat.buildingsCandidates++;
      const id = idOf(ft);
      if (id && seenBuildingIds.has(id)) {
        stat.buildingsDedupId++;
        continue;
      }
      const cLL = centroidLL(ft);
      if (!cLL) continue;
      const [cx, cz] = project(cLL[0], cLL[1]);
      const ckey = `${Math.round(cx)}|${Math.round(cz)}`;
      if (seenCentroids.has(ckey)) {
        stat.buildingsDedupCentroid++;
        continue;
      }
      if (id) seenBuildingIds.add(id);
      seenCentroids.add(ckey);

      const rings = outerRings(geom);
      // берём только дома, целиком попадающие на площадку
      let fullyInside = true;
      for (const ring of rings) {
        for (const [lon, lat] of ring) {
          const [x, z] = project(lon, lat);
          if (!inside(x, z)) {
            fullyInside = false;
            break;
          }
        }
        if (!fullyInside) break;
      }
      if (!fullyInside) {
        stat.buildingsOutside++;
        continue;
      }

      // высота/этажи/материал — по правилам building_geometry.gd
      const levelsRaw = p['building:levels'];
      const heightRaw = p.height;
      let floors = null;
      let height = null;
      let levelsParsed = 0;
      if (levelsRaw !== undefined && levelsRaw !== null && String(levelsRaw).trim() !== '') {
        const n = parseInt(String(levelsRaw).trim(), 10);
        if (Number.isFinite(n) && n > 0) {
          levelsParsed = n;
          floors = n;
          height = n * FLOOR_HEIGHT;
        }
      }
      if (height === null && heightRaw !== undefined && heightRaw !== null && String(heightRaw).trim() !== '') {
        let hs = String(heightRaw).trim().toLowerCase();
        if (hs.endsWith('m')) hs = hs.slice(0, -1).trim();
        hs = hs.replace(',', '.');
        const hm = parseFloat(hs);
        if (Number.isFinite(hm) && hm > 0) {
          height = hm;
          floors = Math.max(1, Math.round(hm / FLOOR_HEIGHT));
        }
      }
      if (height === null) {
        floors = floors === null ? 2 : floors;
        height = floors * FLOOR_HEIGHT;
      }
      if (floors === null) floors = Math.max(1, Math.round(height / FLOOR_HEIGHT));
      height = Math.min(MAX_BUILDING_H, Math.max(MIN_BUILDING_H, height));
      floors = Math.min(10, Math.max(1, Math.round(floors)));

      let mat = String(p['building:material'] || p.material || '').toLowerCase();
      let m = null;
      if (mat.includes('brick')) m = 'brick';
      else if (mat.includes('panel') || mat.includes('concrete') || mat.includes('block')) m = 'panel';
      else if (mat.includes('plaster') || mat.includes('stucco') || mat.includes('cement')) m = 'plaster';
      else if (mat.includes('metal') || mat.includes('steel') || mat.includes('glass') || mat.includes('profiled')) m = 'metal';
      if (!m) {
        const btype = String(p.building || '').toLowerCase();
        if (levelsParsed >= 5 || btype === 'apartments') m = 'panel';
        else m = 'brick';
      }

      const r = fnv1a(id || `${p['addr:street'] || ''}|${p['addr:housenumber'] || ''}|${rings[0]?.length}`) % 5;
      const st = String(p['addr:street'] || '');
      const hn = String(p['addr:housenumber'] || '');

      for (const rawRing of rings) {
        const geo = dedupeRing(rawRing);
        if (geo.length < 3) {
          stat.buildingsDroppedRing++;
          continue;
        }
        let pts = geo.map(([lon, lat]) => project(lon, lat));
        pts = simplifyRingMeters(pts, TOL.building);
        const rounded = pts.map(([x, z]) => [round1(x), round1(z)]);
        if (rounded.length < MIN_RING_POINTS) {
          stat.buildingsDroppedRing++;
          continue;
        }
        if (ringArea(rounded) < MIN_RING_AREA) {
          stat.buildingsDroppedDegenerate++;
          continue;
        }
        buildingOut.push({ p: rounded, h: round1(height), f: floors, m, r, st, hn });
      }
    }
  }
  stat.buildingsOut = buildingOut.length;

  // --- 8. Дороги: обрезка по bounds + ROAD_CLIP_MARGIN --------------------
  const clipRect = {
    minX: bounds.minX - ROAD_CLIP_MARGIN,
    maxX: bounds.maxX + ROAD_CLIP_MARGIN,
    minZ: bounds.minZ - ROAD_CLIP_MARGIN,
    maxZ: bounds.maxZ + ROAD_CLIP_MARGIN,
  };
  const roadOut = [];
  const pieceCountFor = (margin) => {
    const rect = {
      minX: bounds.minX - margin, maxX: bounds.maxX + margin,
      minZ: bounds.minZ - margin, maxZ: bounds.maxZ + margin,
    };
    let n = 0;
    for (const rd of rawRoads) {
      for (const run of clipPolyline(rd.p, rect)) if (run.length >= 2) n++;
    }
    return n;
  };
  for (const rd of rawRoads) {
    const kind = ROAD_KIND[rd.hw] || 'service';
    const width = roadWidth(rd);
    const name = rd.name || '';
    const runs = clipPolyline(rd.p, clipRect);
    if (!runs.length) {
      stat.roadsLinesOutside++;
      continue;
    }
    for (const run of runs) {
      if (run.length < 2) continue;
      const simp = simplifyDP(run, TOL.road);
      const rounded = simp.map(([x, z]) => [round1(x), round1(z)]);
      if (rounded.length < 2) continue;
      const oneway = ['yes', 'true', '1', '-1'].includes(rd.oneway);
      roadOut.push({ p: rounded, w: width, k: kind, l: name, ...(oneway ? { oneway: true } : {}), ...(rd.surface ? { surface: rd.surface } : {}) });
      stat.roadsPieces++;
    }
  }

  // --- 9. Деревья --------------------------------------------------------
  const rnd = mulberry32(TREE_SEED);
  const trees = [];
  const treeInWater = (x, z) => waterIndex.inWater(x, z);

  // 9.1 Point-деревья из greenery
  for (const [x, z] of pointTreePts) {
    const rx = round1(x);
    const rz = round1(z);
    if (!inside(rx, rz)) continue;
    if (treeInWater(rx, rz)) {
      stat.treesSkippedWater++;
      continue;
    }
    const s = Math.round((0.8 + rnd() * 0.5) * 100) / 100;
    trees.push([rx, rz, s]);
    stat.pointTrees++;
  }

  // 9.2 Посадка в парках/лесах: 1 дерево на 150 м², максимум 1600
  let parkBudget = TREE_PARK_MAX;
  for (const ring of parkRings) {
    if (parkBudget <= 0 || trees.length >= TREE_TOTAL_MAX) break;
    const bb = bboxOfRings([ring]);
    if (!inside(bb.minX, bb.minZ) && !inside(bb.maxX, bb.maxZ) && !inside((bb.minX + bb.maxX) / 2, (bb.minZ + bb.maxZ) / 2)) continue;
    let n = Math.min(parkBudget, Math.floor(ringArea(ring) / TREE_DENSITY_M2));
    let tries = 0;
    const maxTries = n * 60;
    while (n > 0 && tries < maxTries && trees.length < TREE_TOTAL_MAX) {
      tries++;
      const x = bb.minX + rnd() * (bb.maxX - bb.minX);
      const z = bb.minZ + rnd() * (bb.maxZ - bb.minZ);
      if (!pointInRing(x, z, ring)) continue;
      const s = Math.round((0.8 + rnd() * 0.5) * 100) / 100;
      const rx = round1(x);
      const rz = round1(z);
      if (!inside(rx, rz)) continue;
      if (treeInWater(rx, rz)) {
        n--;
        parkBudget--;
        stat.treesSkippedWater++;
        continue;
      }
      trees.push([rx, rz, s]);
      n--;
      parkBudget--;
      stat.parkTrees++;
    }
  }

  // 9.3 Деревья вдоль дорог: каждые ~16 м (или реже, чтобы уложиться в лимит),
  //     со смещением 4 м от оси, равномерно по всем подходящим дорогам.
  const eligibleRoads = roadOut.filter((rd) => ROAD_TREE_KINDS.has(rd.k));
  let roadTreeBudget = Math.max(0, TREE_TOTAL_MAX - trees.length);
  if (roadTreeBudget > 0 && eligibleRoads.length) {
    let totalLen = 0;
    for (const rd of eligibleRoads) {
      for (let i = 0; i < rd.p.length - 1; i++) {
        totalLen += Math.hypot(rd.p[i + 1][0] - rd.p[i][0], rd.p[i + 1][1] - rd.p[i][1]);
      }
    }
    const step = Math.max(TREE_ROAD_STEP, totalLen / roadTreeBudget);
    let side = 1;
    for (const rd of eligibleRoads) {
      if (trees.length >= TREE_TOTAL_MAX) break;
      let carry = step / 2;
      for (let i = 0; i < rd.p.length - 1; i++) {
        const [ax, az] = rd.p[i];
        const [bx, bz] = rd.p[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.5) continue;
        const ux = (bx - ax) / len;
        const uz = (bz - az) / len;
        let d = carry;
        while (d <= len && trees.length < TREE_TOTAL_MAX) {
          const px = ax + ux * d - uz * TREE_ROAD_OFFSET * side;
          const pz = az + uz * d + ux * TREE_ROAD_OFFSET * side;
          side = -side;
          d += step;
          const rx = round1(px);
          const rz = round1(pz);
          if (!inside(rx, rz)) continue;
          if (treeInWater(rx, rz)) {
            stat.treesSkippedWater++;
            continue;
          }
          const s = Math.round((0.8 + rnd() * 0.5) * 100) / 100;
          trees.push([rx, rz, s]);
          stat.roadTrees++;
        }
        carry = d - len;
      }
    }
  }

  // --- 10. nearRoad / inBounds для каждого POI ---------------------------
  const roadPolylines = roadOut.map((r) => r.p);
  for (const id of poiOrder) {
    const p = poi[id];
    if (!p) continue;
    let d = nearRoadDistance(p.x, p.z, roadPolylines);
    if (id === 'bridge' && p.crossing) {
      // у моста важна достижимость створа с берегов, а не середины реки
      const d1 = nearRoadDistance(p.crossing[0][0], p.crossing[0][1], roadPolylines);
      const d2 = nearRoadDistance(p.crossing[1][0], p.crossing[1][1], roadPolylines);
      p.bankDist = [round1(d1), round1(d2)];
      d = Math.min(d1, d2);
    }
    p.nearRoad = Number.isFinite(d) ? round1(d) : null;
    p.inBounds = inside(p.x, p.z);
    delete p.lat;
    delete p.lon;
  }

  // --- 11. Сборка и запись ----------------------------------------------
  const city = {
    origin: {
      lat: Math.round(lat0 * 1e7) / 1e7,
      lon: Math.round(lon0 * 1e7) / 1e7,
    },
    bounds,
    coverage: { mode: FULL_CITY ? 'godot-full' : 'poi-bounds', source: 'tutaev_full.geojson', margin: BOUNDS_MARGIN },
    buildings: buildingOut,
    roads: roadOut,
    water: waterRings.map((p) => ({ p })),
    greenery: greeneryRings,
    trees,
  };

  const cityJson = JSON.stringify(city);
  const poiJson = JSON.stringify(poi);
  const cityPath = path.join(DATA_DIR, 'city.json');
  let cityUnchanged = true;
  if (POI_ONLY) {
    // режим --poi-only: city.json не пересобираем, только сверяем с тем, что получилось бы
    const prev = fs.existsSync(cityPath) ? fs.readFileSync(cityPath, 'utf8') : null;
    cityUnchanged = prev === cityJson;
    console.log(cityUnchanged
      ? 'city.json: не изменён (пересчёт совпал с файлом)'
      : 'ВНИМАНИЕ: пересчитанный city.json отличается от файла; файл не тронут (--poi-only)');
  } else {
    fs.writeFileSync(cityPath, cityJson, 'utf8');
  }
  fs.writeFileSync(path.join(DATA_DIR, 'poi.json'), poiJson, 'utf8');

  const rawBytes = Buffer.byteLength(cityJson, 'utf8');
  const gzBytes = zlib.gzipSync(Buffer.from(cityJson, 'utf8')).length;
  const poiRaw = Buffer.byteLength(poiJson, 'utf8');

  // --- 12. Автопроверки -------------------------------------------------
  const problems = [];
  for (const b of buildingOut) for (const [x, z] of b.p) if (!inside(x, z, 0.05)) problems.push(`здание вне bounds: ${x},${z}`);
  for (const rd of roadOut) for (const [x, z] of rd.p) if (!inside(x, z, ROAD_CLIP_MARGIN + 1)) problems.push(`дорога вне bounds+${ROAD_CLIP_MARGIN}: ${x},${z}`);
  for (const g of greeneryRings) for (const [x, z] of g.p) if (!inside(x, z, 4000)) problems.push(`зелень слишком далеко: ${x},${z}`);
  for (const id of poiOrder) {
    if (!poi[id]) problems.push(`POI отсутствует: ${id}`);
    else if (poi[id].nearRoad === null) problems.push(`nearRoad не посчитан: ${id}`);
  }
  // проверки спавна (по требованию: в bounds и nearRoad < 40 м)
  if (poi.spawn) {
    if (!poi.spawn.inBounds) problems.push('spawn вне bounds');
    if (!(poi.spawn.nearRoad < 40)) problems.push(`spawn: nearRoad = ${poi.spawn.nearRoad} м (нужно < 40)`);
    const spawnInsideBuilding = buildingOut.some((b) => pointInRing(poi.spawn.x, poi.spawn.z, b.p));
    if (spawnInsideBuilding) problems.push('spawn внутри здания');
  } else {
    problems.push('spawn отсутствует');
  }
  const poiInside = poiOrder.filter((id) => poi[id] && poi[id].inBounds).length;
  const missingFinal = poiOrder.filter((id) => !poi[id]);

  const layerBox = {
    buildings: bboxOfRings(buildingOut.map((b) => b.p)),
    roads: roadOut.length ? bboxOfRings(roadOut.map((r) => r.p)) : null,
    water: waterRings.length ? bboxOfRings(waterRings) : null,
    greenery: greeneryRings.length ? bboxOfRings(greeneryRings.map((g) => g.p)) : null,
  };
  const roadPieceStats = {
    60: pieceCountFor(60),
    250: pieceCountFor(250),
    400: pieceCountFor(400),
  };

  // --- 13. Отчёт --------------------------------------------------------
  const f = (v) => (Number.isFinite(v) ? v.toFixed(1) : '—');
  const kb = (n) => `${(n / 1024).toFixed(1)} КБ`;
  const lines = [];
  lines.push('# Отчёт об экспорте геоданных — tutaev-walk');
  lines.push('');
  lines.push(`Сгенерировано: \`tools/export-city.mjs\` (${new Date().toISOString()}), ${Date.now() - t0} мс, режим: ${POI_ONLY ? '**--poi-only** (city.json и heightmap.json не пересобирались)' : 'полный'}.`);
  lines.push('');
  lines.push(`Источник: ${path.basename(SRC_DIR)}`);
  lines.push('');
  lines.push('## Система координат');
  lines.push('');
  lines.push('| параметр | значение |');
  lines.push('| --- | --- |');
  lines.push(`| origin.lat | ${city.origin.lat} |`);
  lines.push(`| origin.lon | ${city.origin.lon} |`);
  lines.push(`| метров/° по долготе | ${mPerDegLon.toFixed(2)} |`);
  lines.push(`| метров/° по широте | ${M_PER_DEG_LAT} |`);
  lines.push('| x | (lon−lon0)·111320·cos(lat0) — восток |');
  lines.push('| z | −(lat−lat0)·110540 — юг |');
  lines.push('');
  lines.push('Формулы из `geo_utils.gd` / `terrain_generator.gd`. origin — центр bbox `tutaev_buildings_clean.geojson` (не менялся при расширении площадки).');
  lines.push('');
  lines.push('## city.json');
  lines.push('');
  lines.push('| слой | в источнике | в файле |');
  lines.push('| --- | --- | --- |');
  lines.push(`| buildings | ${stat.buildingsCandidates} кандидатов (tutaev.geojson + tutaev_full.geojson) | **${buildingOut.length}** |`);
  lines.push(`| roads | ${stat.roadsLines} линий (roads.geojson ${stat.roadsFromCenter} + tutaev_full ${stat.roadsFromFull}, дедуп по @id) | **${roadOut.length}** кусков |`);
  lines.push(`| water | ${stat.waterFeatures} полигонов / ${stat.waterRings} колец | ${waterRings.length} колец |`);
  lines.push(`| greenery | ${stat.greeneryFeatures} полигонов | ${greeneryRings.length} колец |`);
  lines.push(`| trees | ${stat.pointTrees} Point + посадка | **${trees.length}** |`);
  lines.push('');
  lines.push(`- **Размер city.json: ${rawBytes} байт (${kb(rawBytes)}) raw; ${gzBytes} байт (${kb(gzBytes)}) gzip.**`);
  lines.push(`- Размер poi.json: ${poiRaw} байт.`);
  lines.push(`- **bounds (м): minX=${bounds.minX}, maxX=${bounds.maxX}, minZ=${bounds.minZ}, maxZ=${bounds.maxZ}**`);
  lines.push(`- Размер площадки: ${f(bounds.maxX - bounds.minX)} × ${f(bounds.maxZ - bounds.minZ)} м (${((bounds.maxX - bounds.minX) * (bounds.maxZ - bounds.minZ) / 1e6).toFixed(2)} км²).`);
  lines.push(FULL_CITY
    ? `- bounds = полная выгрузка Godot, дороги, вода, зелень и POI + запас ${BOUNDS_MARGIN} м по каждой стороне.`
    : `- bounds = bbox координат всех POI включая точку спавна + запас ${BOUNDS_MARGIN} м по каждой стороне.`);
  lines.push(`- origin не менялся, поэтому heightmap.json и poi.json согласованы со старой версией.`);
  lines.push('');
  lines.push('Фактические границы слоёв (м, от origin):');
  lines.push('');
  lines.push('| слой | minX | maxX | minZ | maxZ |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const key of ['buildings', 'roads', 'water', 'greenery']) {
    const b = layerBox[key];
    lines.push(b ? `| ${key} | ${f(b.minX)} | ${f(b.maxX)} | ${f(b.minZ)} | ${f(b.maxZ)} |` : `| ${key} | — | — | — | — |`);
  }
  lines.push('');
  lines.push('Детали обработки:');
  lines.push('');
  lines.push(`- **здания**: \`tutaev.geojson\` (708, с \`building:levels\`) + \`tutaev_full.geojson\`, фильтр «есть тег building или addr:street+addr:housenumber», дедуп по \`@id\` (${stat.buildingsDedupId}) и по центроиду с округлением до 1 м (${stat.buildingsDedupCentroid}), отброшено за пределами площадки ${stat.buildingsOutside}; упрощение 0.5 м, ≤${MAX_RING_POINTS} точек на кольцо.`);
  lines.push(`- **дороги**: все LineString/MultiLineString с \`highway\` из \`roads.geojson\` и \`tutaev_full.geojson\` (второй источник добавлен, потому что \`roads.geojson\` покрывает только центр: lat ≤ 57.882, lon ≤ 39.5568 — без него улиц нет у Троицкой церкви, ул. Ленина и Парка Победы); обрезка по bounds + ${ROAD_CLIP_MARGIN} м (ключ \`--road-margin=N\`), упрощение 1 м; полностью вне площадки ${stat.roadsLinesOutside} линий. **Ширина \`w\`** — по тегу \`width\` → \`lanes\`×3.25 → таблице классов (\`highway\`), для проспекта без тега oneway минимум 14 м. Поля oneway и surface сохраняются при наличии; **\`l\`** — \`name\` улицы из OSM (пустая строка, если тега нет).`);
  lines.push(`- **вода**: ${stat.waterRings} колец → ${waterRings.length}, без обрезки по bounds (иначе Волга обрывается), упрощение 0.5 м.`);
  lines.push(`- **зелень**: ${stat.greeneryRings} колец → ${greeneryRings.length}, без обрезки, упрощение 0.5 м.`);
  lines.push(`- **деревья**: ${stat.pointTrees} Point-дерева + ${stat.parkTrees} посажено в парках (1 на 150 м², mulberry32 seed ${TREE_SEED}, максимум ${TREE_PARK_MAX}) + ${stat.roadTrees} вдоль дорог (шаг ${TREE_ROAD_STEP} м, смещение ${TREE_ROAD_OFFSET} м, k=residential/service/footway; при нехватке лимита шаг автоматически увеличивается, чтобы аллеи были по всей карте), всего **${trees.length}** при лимите ${TREE_TOTAL_MAX}; s = 0.8…1.3; кандидаты в воде отброшены (${stat.treesSkippedWater}), вне bounds не ставятся.`);
  lines.push('');
  lines.push('Высота здания: `building:levels` × 3 м → иначе `height` → иначе 2 этажа (6 м); ограничение 3…30 м. Материал: тег `building:material`, иначе эвристика `building_geometry.gd` (levels ≥ 5 или `building=apartments` → panel, иначе brick).');
  lines.push('');
  lines.push('### Дороги: сколько кусков даёт какой запас обрезки');
  lines.push('');
  lines.push('| запас | кусков |');
  lines.push('| --- | --- |');
  for (const k of Object.keys(roadPieceStats)) lines.push(`| ${k} м | ${roadPieceStats[k]} |`);
  lines.push('');
  lines.push(`При заданном в задании запасе ${ROAD_CLIP_MARGIN} м получается ${roadOut.length} кусков — ` +
    (roadOut.length >= 500
      ? 'цель ≥500 выполнена.'
      : `цель ≥500 пока не достигается; в прямоугольник с запасом 400 м попадает ${roadPieceStats[400]} кусков (ключ \`--road-margin=400\`).`));
  lines.push('');

  // --- ширины и названия дорог ---
  const roadLens = roadOut.map((r) => ({ ...r, len: polylineLength(r.p) }));
  const namedPieces = roadLens.filter((r) => r.l);
  const byName = new Map();
  for (const r of roadLens) {
    const key = r.l || '(без названия)';
    const acc = byName.get(key) || { len: 0, pieces: 0, widths: new Set() };
    acc.len += r.len;
    acc.pieces++;
    acc.widths.add(r.w);
    byName.set(key, acc);
  }
  const topNames = [...byName.entries()]
    .filter(([n]) => n !== '(без названия)')
    .sort((a, b) => b[1].len - a[1].len)
    .slice(0, 10);
  const byKind = new Map();
  for (const r of roadLens) {
    const acc = byKind.get(r.k) || { pieces: 0, len: 0, widths: [] };
    acc.pieces++;
    acc.len += r.len;
    acc.widths.push(r.w);
    byKind.set(r.k, acc);
  }
  const median = (arr) => {
    if (!arr.length) return 0;
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  const prosp = roadLens.filter((r) => PROSPEKT_RE.test(r.l));
  const prospWidths = [...new Set(prosp.map((r) => r.w))].sort((a, b) => a - b);
  const prospLen = prosp.reduce((s, r) => s + r.len, 0);
  const prospBox = prosp.length ? bboxOfRings(prosp.map((r) => r.p)) : null;
  lines.push('### Дороги: названия и ширины');
  lines.push('');
  lines.push(`Кусков с названием: **${namedPieces.length} из ${roadLens.length}** (${((100 * namedPieces.length) / roadLens.length).toFixed(1)}%), уникальных названий: ${byName.size - (byName.has('(без названия)') ? 1 : 0)}. Ширина: \`width\` → \`lanes\`×3.25 → таблица по \`highway\`; для проспекта без oneway минимум 14 м.`);
  lines.push('');
  lines.push('Топ-10 улиц по суммарной длине (в пределах площадки):');
  lines.push('');
  lines.push('| # | улица | длина, м | кусков | ширина, м |');
  lines.push('| --- | --- | --- | --- | --- |');
  topNames.forEach(([name, acc], i) => {
    const ws = [...acc.widths].sort((a, b) => a - b);
    lines.push(`| ${i + 1} | ${name} | ${Math.round(acc.len)} | ${acc.pieces} | ${ws.join(' / ')} |`);
  });
  lines.push('');
  lines.push('Распределение ширин по классам:');
  lines.push('');
  lines.push('| класс | кусков | длина, м | w мин | w медиана | w макс |');
  lines.push('| --- | --- | --- | --- | --- | --- |');
  for (const [k, acc] of [...byKind.entries()].sort((a, b) => b[1].len - a[1].len)) {
    const ws = acc.widths;
    lines.push(`| ${k} | ${acc.pieces} | ${Math.round(acc.len)} | ${Math.min(...ws)} | ${median(ws)} | ${Math.max(...ws)} |`);
  }
  lines.push('');
  if (prosp.length) {
    const mids = prosp.slice(0, 6).map((r) => {
      const mid = r.p[Math.floor(r.p.length / 2)];
      return `(${mid[0]}; ${mid[1]})`;
    });
    lines.push(`**проспект 50-летия Победы**: ${prosp.length} кусков, суммарная длина ${Math.round(prospLen)} м, ширина **${prospWidths.join(' / ')} м**` +
      (prospBox ? `, bbox x ${round1(prospBox.minX)}…${round1(prospBox.maxX)}, z ${round1(prospBox.minZ)}…${round1(prospBox.maxZ)}` : '') +
      `; середины кусков: ${mids.join(', ')}${prosp.length > 6 ? ', …' : ''}.`);
    lines.push('');
    lines.push('Параллельные односторонние проезжие части проспекта сохраняются раздельно. Для них ширина определяется тегами lanes или width без дополнительного расширения.');
    lines.push('');
  }
  lines.push('## poi.json');
  lines.push('');
  lines.push(`Найдено **${poiOrder.filter((id) => poi[id]).length}** из ${poiOrder.length} id; в bounds: ${poiInside}.`);
  lines.push('');
  lines.push('| id | x | z | inBounds | nearRoad, м | чем найден |');
  lines.push('| --- | --- | --- | --- | --- | --- |');
  for (const id of poiOrder) {
    const p = poi[id];
    if (!p) {
      lines.push(`| ${id} | — | — | — | — | **не найден** |`);
      continue;
    }
    lines.push(`| ${id} | ${p.x} | ${p.z} | ${p.inBounds ? 'да' : 'НЕТ'} | ${p.nearRoad === null ? '—' : p.nearRoad} | ${p.src} |`);
  }
  lines.push('');
  // --- спавн ---
  if (poi.spawn) {
    const sp = poi.spawn;
    lines.push('### spawn (точка появления игрока)');
    lines.push('');
    lines.push(`- \`spawnName\`: **${sp.spawnName || SPAWN_HOUSE_NAME}** (OSM \`${SPAWN_HOUSE_ID}\`, мини-вокзал/автостанция);`);
    lines.push(`- координаты: **x = ${sp.x}, z = ${sp.z}**; \`nearRoad\` = ${sp.nearRoad} м, \`inBounds\` = ${sp.inBounds};`);
    lines.push(`- ${sp.src}.`);
    lines.push(`- дом \`${SPAWN_HOUSE_ID}\` центроид (${round1(spawnTarget[0])}; ${round1(spawnTarget[1])}) — под спавн взята ближайшая проходимая точка, а не сам центроид.`);
    lines.push('');
  }
  if (poi.bridge) {
    lines.push(`**bridge**: створ \`crossing = ${JSON.stringify(poi.bridge.crossing)}\`, \`width = ${poi.bridge.width}\`, длина створа ${f(Math.hypot(poi.bridge.crossing[1][0] - poi.bridge.crossing[0][0], poi.bridge.crossing[1][1] - poi.bridge.crossing[0][1]))} м. ` +
      `Точки створа — концы дорог на берегах (расстояние до ближайшей дороги от каждого берега: ${JSON.stringify(poi.bridge.bankDist)} м), x/z — середина створа. ` +
      'Это не реальный мост (в OSM моста через Волгу нет): створ найден по паре ближайших концов дорог на разных берегах; место совпадает с исторической переправой («Переправа г. Тутаев», OSM way/283096444).');
    lines.push('');
  }
  // --- новые памятники (реестр ВМО) ---
  const monFound = MONUMENT_IDS.filter((id) => poi[id]);
  const monInside = MONUMENT_IDS.filter((id) => poi[id] && poi[id].inBounds);
  const monOutside = MONUMENT_IDS.filter((id) => poi[id] && !poi[id].inBounds);
  const monApprox = MONUMENT_IDS.filter((id) => poi[id] && /приблизительн/i.test(poi[id].src));
  lines.push('### Новые памятники (реестр военно-мемориальных объектов)');
  lines.push('');
  lines.push(`Геокодировано **${monFound.length} из ${MONUMENT_IDS.length}**; **в bounds ${monInside.length}**, вне bounds ${monOutside.length}.`);
  lines.push('');
  if (monInside.length) {
    lines.push('- в bounds: ' + monInside.map((id) => `\`${id}\` (${poi[id].x}; ${poi[id].z})`).join(', ') + ';');
  }
  if (monOutside.length) {
    lines.push('- вне bounds (`inBounds:false`, игра их пропустит): ' + monOutside.map((id) => `\`${id}\` (${poi[id].x}; ${poi[id].z}, nearRoad ${poi[id].nearRoad} м)`).join(', ') + ';');
  }
  if (monApprox.length) {
    lines.push('- **«приблизительно»** (объекта нет в OSM, взята ближайшая точка/адрес): ' + monApprox.map((id) => `\`${id}\``).join(', ') + ';');
  }
  lines.push('- адреса/названия — из реестра ВМО Тутаевского МР (admtmr.ru/den-pobedy/reestr-voenno-memorialnykh-obektov.php): позиции 4 (ОПХ), 6-7 (блокадники, Покровское кладбище), 13-17 (Афганистан, интернационалисты, бюст Ушакова, памятник И.П. Тутаеву, репрессии). Отдельной «братской могилы 23 воинов» в реестре нет — для `bratskaya-4927` взята ближайшая точка на том же кладбище. Объектов в `tutaev_full.geojson`/`tutaev.geojson` нет; в `map.osm` есть три мемориальных узла (афганский, репрессии, мемориал ВОВ) — они использованы как точные.');
  lines.push('');
  if (missingFinal.length) {
    lines.push('Не найдено: ' + missingFinal.map((s) => `\`${s}\``).join(', '));
    lines.push('');
  }
  lines.push('## heightmap.json');
  lines.push('');
  lines.push('<!-- heightmap:begin -->');
  lines.push('_раздел заполняется `tools/export-heightmap.py`_');
  lines.push('<!-- heightmap:end -->');
  lines.push('');
  lines.push('## Запуск');
  lines.push('');
  lines.push('```');
  lines.push('cd C:\\...\\tutaev-walk');
  lines.push('node tools/export-city.mjs                   # полная пересборка: city.json + poi.json + отчёт');
  lines.push('node tools/export-city.mjs --poi-only        # только poi.json + отчёт (city.json не трогается)');
  lines.push('node tools/export-city.mjs --road-margin=400 # больше дорог по краю площадки (полная пересборка)');
  lines.push('python tools/export-heightmap.py             # → data/heightmap.json (обновляет раздел в отчёте)');
  lines.push('```');
  lines.push('');
  lines.push('Скрипты не требуют npm-пакетов; путь к Godot-проекту задаётся константой `SRC_DIR` или переменной окружения `TUTAEV_SRC`.');
  lines.push('');
  lines.push('## Допущения и решения');
  lines.push('');
  lines.push(FULL_CITY ? `1. **Площадка** охватывает полную выгрузку Godot, дороги и POI с запасом ${BOUNDS_MARGIN} м. Исходная система координат сохранена.` : `1. **Площадка** охватывает POI и точку спавна с запасом ${BOUNDS_MARGIN} м.`);
  lines.push('2. **Здания** — только целиком попавшие в bounds (по всем вершинам кольца), поэтому все координаты в bounds; дома за краем не экспортируются.');
  lines.push('3. **Дороги** — из двух источников: `roads.geojson` покрывает только центральную часть (lat ≤ 57.882), поэтому добавлены `highway`-линии из `tutaev_full.geojson`; иначе Парк Победы, ул. Ушакова, ул. Ленина и Троицкая церковь оказались бы без улиц (nearRoad в сотни метров).');
  lines.push('4. **Вода и зелень** сохраняются за пределами игровой площадки. DEM охватывает около 6.5 × 7 км. На краях за его пределами используются крайние значения высоты.');
  lines.push(`5. **Деревья** генерируются детерминированно по зелёным зонам и вдоль дорог. Лимит составляет ${TREE_TOTAL_MAX}. Их положение приблизительное.`);
  lines.push('6. **Мост**: реального моста через Волгу в OSM нет; створ синтезирован по ближайшим концам дорог на разных берегах (см. блок `bridge`) и совпал с исторической переправой.');
  lines.push('7. **POI `leontievskoe` и `tulma`** отсутствуют во всех локальных выгрузках (`map.osm`, `tutaev_full`, `tutaev.geojson`, `tutaev_buildings_clean`, `greenery`) — координаты взяты из живого OSM по id relation/3368081 и relation/3358185 (проверено через Nominatim), это указано в `src`.');
  lines.push('8. **POI `troitsky`** — объекта «Троицкий собор» нет, взята «Троицкая церковь» (единственное совпадение по «Троицк»).');
  lines.push('9. **`nearRoad`** — расстояние от точки POI до ближайшего сегмента дороги из `city.json` (метры, 0.1); `inBounds` — попадание в bounds.');
  lines.push('10. **heightmap.json**: `heights` — целые **дециметры** (920…1660 = 92.0…166.0 м над уровнем моря), строка 0 = север (lat0).');
  lines.push('11. **Числа** округлены до 0.1 м; JSON компактный, UTF-8 без BOM.');
  lines.push('13. **Ширины дорог** берутся из width, затем из lanes × 3.25, затем из таблицы классов. Односторонние проезжие части сохраняются раздельно. Поля oneway и surface переносятся при наличии.');
  lines.push(`12. **8 новых памятников** могут иметь приблизительные координаты. Вне bounds осталось ${monOutside.length}${monOutside.length ? ` (${monOutside.join(', ')})` : ' — все 8 внутри площадки'}. Объекты искались в \`map.osm\` (найдено 3 мемориальных узла), в \`tutaev_full\`/\`tutaev\` их нет — остальные геокодированы по адресам: середина улицы, пересечение улиц по геометрии дорог, центр соответствующего сквера/церкви; в \`src\` такие точки помечены «приблизительно».`);
  lines.push('');
  lines.push('## Замечания автопроверки');
  lines.push('');
  if (problems.length) {
    for (const pr of problems.slice(0, 20)) lines.push(`- ${pr}`);
    if (problems.length > 20) lines.push(`- … ещё ${problems.length - 20}`);
  } else {
    lines.push('- здания: все координаты в bounds;');
    lines.push(`- дороги: все координаты в bounds + ${ROAD_CLIP_MARGIN} м;`);
    lines.push(`- POI: ${poiOrder.filter((id) => poi[id]).length}/${poiOrder.length} на месте, nearRoad посчитан для всех, в bounds ${poiInside};`);
    lines.push(`- spawn: в bounds = ${poi.spawn && poi.spawn.inBounds}, nearRoad = ${poi.spawn ? poi.spawn.nearRoad : '—'} м (< 40), не внутри здания;`);
    lines.push(`- деревья: ${trees.length} ≤ ${TREE_TOTAL_MAX}, все в bounds и не в воде;`);
    lines.push('- JSON валиден; в объектах `roads` добавлено поле `l` (название улицы), остальная структура city.json прежняя (данные зданий/воды/зелени/деревьев и bounds не менялись).');
  }
  lines.push('');

  const reportPath = path.join(DATA_DIR, 'export-report.md');
  let reportText = lines.join('\n');
  if (fs.existsSync(reportPath)) {
    const prev = fs.readFileSync(reportPath, 'utf8');
    const m = prev.match(/<!-- heightmap:begin -->([\s\S]*?)<!-- heightmap:end -->/);
    if (m && !/_раздел заполняется/.test(m[1])) {
      reportText = reportText.replace(/<!-- heightmap:begin -->[\s\S]*?<!-- heightmap:end -->/,
        `<!-- heightmap:begin -->${m[1]}<!-- heightmap:end -->`);
    }
  }
  fs.writeFileSync(reportPath, reportText, 'utf8');

  // --- 14. Консоль ------------------------------------------------------
  console.log('=== export-city.mjs ===' + (POI_ONLY ? ' (--poi-only)' : ''));
  console.log(`origin: ${city.origin.lat}, ${city.origin.lon}`);
  console.log(`bounds: ${bounds.minX}..${bounds.maxX} / ${bounds.minZ}..${bounds.maxZ}`);
  console.log(`buildings: ${buildingOut.length} (кандидатов ${stat.buildingsCandidates}, дедуп ${stat.buildingsDedupId}+${stat.buildingsDedupCentroid}, вне площадки ${stat.buildingsOutside})`);
  console.log(`roads: ${roadOut.length} кусков (линий в источниках ${stat.roadsLines}: roads.geojson ${stat.roadsFromCenter} + tutaev_full ${stat.roadsFromFull}), вне площадки ${stat.roadsLinesOutside}`);
  console.log(`roads width: ${[...new Set(roadOut.map((r) => r.w))].sort((a, b) => a - b).join(', ')} м; с названием ${roadOut.filter((r) => r.l).length}/${roadOut.length}`);
  console.log(`water: ${waterRings.length} колец; greenery: ${greeneryRings.length} колец`);
  console.log(`trees: ${trees.length} (point ${stat.pointTrees}, park ${stat.parkTrees}, road ${stat.roadTrees})`);
  console.log(`poi: ${poiOrder.filter((id) => poi[id]).length}/${poiOrder.length}, в bounds ${poiInside}`);
  for (const id of MONUMENT_IDS) {
    const p = poi[id];
    console.log(`  ${id.padEnd(22)} ${p ? `${String(p.x).padStart(8)} ${String(p.z).padStart(9)} inBounds=${p.inBounds ? 'true ' : 'false'} nearRoad=${p.nearRoad}` : 'НЕ НАЙДЕН'}`);
  }
  console.log(`city.json: ${rawBytes} B raw, ${gzBytes} B gzip; poi.json: ${poiRaw} B`);
  if (prosp && prosp.length) console.log(`проспект 50-летия Победы: ${prosp.length} кусков, ${Math.round(prospLen)} м, ширина ${prospWidths.join('/')} м`);
  if (poi.spawn) console.log(`spawn: (${poi.spawn.x}; ${poi.spawn.z}) nearRoad=${poi.spawn.nearRoad} inBounds=${poi.spawn.inBounds} — ${poi.spawn.spawnName}`);
  if (bridgeResult) console.log(`bridge: ${Math.round(bridgeResult.side)} м, crossing ${JSON.stringify(poi.bridge.crossing)}`);
  if (problems.length) {
    console.warn(`ВНИМАНИЕ: ${problems.length} замечаний автопроверки`);
    for (const pr of problems.slice(0, 10)) console.warn('  ' + pr);
  }
  if (rawBytes > 1.2 * 1024 * 1024) console.warn('ВНИМАНИЕ: city.json больше 1.2 МБ');
}

// ---------------------------------------------------------------------------
// Классификация дорог
// ---------------------------------------------------------------------------

const ROAD_KIND = {
  motorway: 'primary', motorway_link: 'primary',
  trunk: 'primary', trunk_link: 'primary',
  primary: 'primary', primary_link: 'primary',
  secondary: 'secondary', secondary_link: 'secondary',
  tertiary: 'tertiary', tertiary_link: 'tertiary',
  residential: 'residential', living_street: 'residential',
  service: 'service', services: 'service',
  footway: 'footway', pedestrian: 'footway',
  path: 'path', steps: 'path', track: 'path', bridleway: 'path',
};
const WIDTH_OF = { primary: 10, secondary: 8, tertiary: 7, residential: 6, service: 4, footway: 2.5, path: 2 };

// Ширины по классу дороги (по ТЗ от 04.12): моторвеи/транки 15, primary 13, secondary 11,
// tertiary 9, residential 6.5, unclassified 6, service 4, living_street 5, pedestrian/footway/path 2.5.
const CLASS_WIDTH = {
  motorway: 15, motorway_link: 15, trunk: 15, trunk_link: 15,
  primary: 13, primary_link: 13,
  secondary: 11, secondary_link: 11,
  tertiary: 9, tertiary_link: 9,
  residential: 6.5, living_street: 5, unclassified: 6,
  service: 4, services: 4,
  pedestrian: 2.5, footway: 2.5, path: 2.5,
};
const PROSPEKT_RE = /50-летия\s+Победы|проспект/i;

function widthFor(hw, kind) {
  if (hw === 'motorway' || hw === 'trunk' || hw === 'primary') return 10;
  if (hw === 'secondary') return 8;
  if (hw === 'tertiary') return 7;
  if (hw === 'residential' || hw === 'living_street') return 6;
  if (hw === 'service') return 4;
  if (hw === 'footway' || hw === 'pedestrian') return 2.5;
  if (hw === 'path' || hw === 'steps') return 2;
  return kind ? (WIDTH_OF[kind] ?? 4) : 4;
}

/** Первое число из строки («7.5», «7,5», «7 m», «2;3» → 2). */
function firstNumber(v) {
  if (v === null || v === undefined) return null;
  const m = String(v).replace(',', '.').match(/\d+(\.\d+)?/);
  if (!m) return null;
  const n = parseFloat(m[0]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Ширина дороги (м) по реальным данным:
 *   1) тег width (метры), 2) lanes × 3.25, 3) таблица по highway;
 *   для «проспекта»/«50-летия Победы» — не меньше 14 м (и не меньше 12 м для проспекта с тегами).
 */
function roadWidth(rd) {
  let w = null;
  const wTag = firstNumber(rd.widthTag);
  if (wTag !== null) w = wTag;
  if (w === null) {
    const lanes = firstNumber(rd.lanes);
    if (lanes !== null) w = lanes * 3.25;
  }
  if (w === null) w = CLASS_WIDTH[rd.hw] ?? widthFor(rd.hw, ROAD_KIND[rd.hw] || 'service');
  const name = String(rd.name || '');
  if (PROSPEKT_RE.test(name) && !['yes', 'true', '1', '-1'].includes(rd.oneway)) {
    w = Math.max(w, 14); // магистраль — минимум 14 м (правило 2, поглощает «не тоньше 12» для проспекта)
  }
  return Math.round(w * 10) / 10;
}

/** Длина полилинии (м). */
function polylineLength(pts) {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    len += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  }
  return len;
}

// ---------------------------------------------------------------------------
// Поиск створа моста: пара ближайших концов дорог на разных берегах
// ---------------------------------------------------------------------------

function findBridgeCrossing(rawRoads, waterIndex, rect) {
  const waterRings = waterIndex.rings;
  if (!waterRings.length) return null;
  const inRect = (x, z) => x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ;

  // «большая вода» = Волга (крупные кольца): мост должен пересекать реку, а не пруд
  const bigRings = waterRings
    .map((ring) => ({ ring, area: ringArea(ring) }))
    .filter((r) => r.area >= 50000)
    .map((r) => r.ring);
  const bigIndex = buildWaterIndex(bigRings);
  const testIndex = bigRings.length ? bigIndex : waterIndex;

  // кандидаты: концы полилиний (в приоритете) и все вершины (прореженные)
  const ends = [];
  const verts = [];
  const seenGrid = new Set();
  const pushV = (p) => {
    if (!inRect(p[0], p[1])) return;
    const key = `${Math.round(p[0] / 4)}|${Math.round(p[1] / 4)}`;
    if (seenGrid.has(key)) return;
    seenGrid.add(key);
    verts.push(p);
  };
  for (const rd of rawRoads) {
    if (!rd.p.length) continue;
    for (const p of rd.p) pushV(p);
    const a = rd.p[0];
    const b = rd.p[rd.p.length - 1];
    if (inRect(a[0], a[1])) ends.push(a);
    if (inRect(b[0], b[1])) ends.push(b);
  }

  const bankFilter = (pts) => {
    const out = [];
    for (const p of pts) {
      if (waterIndex.inWater(p[0], p[1])) continue; // не в воде
      if (bigIndex.inWater(p[0], p[1])) continue;
      const d = distToRings(p[0], p[1], waterRings);
      if (d < 160 && d > 1) out.push({ p, d });
    }
    out.sort((a, b) => a.d - b.d);
    return out.map((o) => o.p).slice(0, 600);
  };

  const search = (pts, maxSide, index) => {
    const cand = bankFilter(pts);
    let best = null;
    for (let i = 0; i < cand.length; i++) {
      for (let j = i + 1; j < cand.length; j++) {
        const a = cand[i];
        const b = cand[j];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (d > maxSide) continue;
        if (best && d >= best.d) continue;
        // створ должен почти целиком лежать над водой
        let insideCount = 0;
        const samples = 14;
        for (let k = 0; k <= samples; k++) {
          const t = k / samples;
          const x = a[0] + (b[0] - a[0]) * t;
          const z = a[1] + (b[1] - a[1]) * t;
          if (index.inWater(x, z)) insideCount++;
        }
        if (insideCount < Math.ceil(samples * 0.85)) continue;
        best = { d, a, b };
      }
    }
    return best;
  };

  const attempts = [
    { pts: ends, where: 'концы дорог-тупиков у воды (створ через Волгу)' },
    { pts: verts, where: 'вершины дорог у воды (створ через Волгу)' },
    { pts: ends, where: 'концы дорог-тупиков у воды', index: waterIndex },
    { pts: verts, where: 'вершины дорог у воды', index: waterIndex },
  ];
  for (const at of attempts) {
    const best = search(at.pts, 700, at.index || testIndex);
    if (best) return { crossing: [best.a, best.b], side: best.d, where: at.where };
  }
  return null;
}

main();
