import { canopy, leafTexture } from './foliage.js?v=2026-12-25-5';
import { applySurface, applyRoadMarkings } from '../graphics/materials.js?v=2026-12-25-5';
import { spatialMesh, spatialInstances } from '../graphics/spatial-batches.js?v=2026-12-25-5';
/** Земля: рельеф по heightmap, Волга, дороги, деревья. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { geoToWorld, mulberry32, clamp01, lerp, polygonArea } from '../core/utils.js?v=2026-12-25-5';

/** Текстура травы, сгенерированная на canvas. */
function createGrassTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#4a5b36';
  ctx.fillRect(0, 0, size, size);
  const random = mulberry32(424242);
  for (let i = 0; i < 2600; i += 1) {
    const x = random() * size;
    const y = random() * size;
    const shade = random();
    if (shade < 0.4) ctx.fillStyle = 'rgba(58,74,40,0.55)';
    else if (shade < 0.75) ctx.fillStyle = 'rgba(92,108,62,0.5)';
    else ctx.fillStyle = 'rgba(122,124,78,0.35)';
    ctx.fillRect(x, y, 1 + random() * 2, 1 + random() * 2);
  }
  for (let i = 0; i < 40; i += 1) {
    ctx.fillStyle = `rgba(${70 + random() * 30}, ${86 + random() * 26}, ${48 + random() * 20}, 0.22)`;
    ctx.beginPath();
    ctx.ellipse(random() * size, random() * size, 8 + random() * 22, 5 + random() * 14, random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/* ---------- площадки под домами ---------- */

/** Площадка под домом ниже основания стен на 2 см: земля не мерцает сквозь цоколь. */
const PAD_SURFACE_DROP = 0.02;
/** Минимальная зона ровной площадки вокруг контура дома, м. */
const PAD_CORE_MIN = 1.5;
/** Минимальное расстояние плавного перехода от площадки к обычному рельефу, м. */
const PAD_BLEND_MIN = 2.5;
/** Ячейка пространственного индекса площадок, м (2200 зданий — без индекса не перебрать). */
const PAD_CELL = 32;

/** Точка внутри полигона [[x,z], ...] (ray casting). */
function pointInPolygonXZ(x, z, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, zi] = polygon[i];
    const [xj, zj] = polygon[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Расстояние от точки до контура и признак «внутри»: { inside, distance }. */
function polygonDistance(x, z, polygon) {
  let best = Infinity;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const ax = polygon[j][0];
    const az = polygon[j][1];
    const bx = polygon[i][0];
    const bz = polygon[i][1];
    const dx = bx - ax;
    const dz = bz - az;
    const lengthSq = dx * dx + dz * dz;
    const t = lengthSq > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSq)) : 0;
    const px = ax + dx * t;
    const pz = az + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best) best = d;
  }
  const inside = pointInPolygonXZ(x, z, polygon);
  return { inside, distance: best };
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * p)));
  return sorted[index];
}

function resolveHeightScale(heights) {
  let min = Infinity;
  let max = -Infinity;
  for (const value of heights) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  if (!Number.isFinite(min)) return { min: 0, max: 0, scale: 1 };
  if (max > 3000) return { min, max, scale: 0.01 }; // сантиметры
  if (max > 400) return { min, max, scale: 0.1 }; // дециметры
  if (max > 210) return { min, max, scale: 1 }; // метры
  // нормализованные значения: разворачиваем в перепад ~45 м
  const relief = 45;
  return { min, max, scale: relief / Math.max(1, max - min) };
}

export class Terrain {
  constructor(heightmap, origin, { samplingOffset = heightmap?.samplingOffset } = {}) {
    this.map = heightmap;
    this.origin = origin;
    this.samplingOffset = samplingOffset || { x: 0, z: 0 };
    const values = Array.isArray(heightmap?.heights) ? heightmap.heights : [];
    this.info = resolveHeightScale(values);
    const sorted = [...values].sort((a, b) => a - b);
    this.baseRaw = percentile(sorted, 0.5);
    this.width = heightmap?.width || 0;
    this.height = heightmap?.height || 0;
    this.heights = values;

    if (this.width && this.height && values.length >= this.width * this.height) {
      const a = geoToWorld(heightmap.lat0, heightmap.lon0, origin);
      const b = geoToWorld(heightmap.lat1, heightmap.lon1, origin);
      this.minX = Math.min(a[0], b[0]);
      this.maxX = Math.max(a[0], b[0]);
      this.minZ = Math.min(a[1], b[1]);
      this.maxZ = Math.max(a[1], b[1]);
      this.valid = true;
    } else {
      this.valid = false;
      this.minX = -900;
      this.maxX = 900;
      this.minZ = -900;
      this.maxZ = 900;
    }
    this.cellX = (this.maxX - this.minX) / Math.max(1, this.width - 1);
    this.cellZ = (this.maxZ - this.minZ) / Math.max(1, this.height - 1);

    /** Горизонтальные площадки под домами (заполняются из buildings.js до постройки меша). */
    this.pads = [];
    this.padIndex = new Map();
    this.padBounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    this.padCore = PAD_CORE_MIN;
    this.padBlend = PAD_BLEND_MIN;
    this.meshGrid = null;
  }

  /** Вертикальный масштаб рельефа (1 — как в heightmap, 0.15 — сглаженные горы). */
  scaleVertical(factor) {
    const value = Number(factor);
    if (!Number.isFinite(value) || value <= 0) return;
    this.info.scale *= value;
  }

  /** Высота рельефа по heightmap, без площадок под домами. */
  rawHeight(x, z) {
    if (!this.valid) return 0;
    x += Number(this.samplingOffset.x) || 0;
    z += Number(this.samplingOffset.z) || 0;
    const u = (x - this.minX) / (this.maxX - this.minX);
    const v = (z - this.minZ) / (this.maxZ - this.minZ);
    return this.sampleClamped(clamp01(u), clamp01(v));
  }

  /** Мировая высота поверхности: рельеф с учётом горизонтальных площадок под домами. */
  sampleHeight(x, z) {
    const base = this.rawHeight(x, z);
    const pad = this.padAt(x, z);
    if (!pad) return base;
    return lerp(base, pad.y, pad.weight);
  }

  /**
   * Высота площадки под домом в точке: значение на ровной части площадки,
   * плавно сходящее к рельефу на краю. NaN — точки нет ни на одной площадке.
   */
  padHeightAt(x, z) {
    const pad = this.padAt(x, z);
    if (!pad) return Number.NaN;
    return lerp(this.rawHeight(x, z), pad.y, pad.weight);
  }

  /** Внутри контура дома площадка «главная»: соседние площадки задавливаются, иначе дом провисает. */
  setPads(pads) {
    const source = Array.isArray(pads) ? pads : [];
    const valid = [];
    const index = new Map();
    const bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (const pad of source) {
      if (!pad || !Array.isArray(pad.polygon) || pad.polygon.length < 3 || !Number.isFinite(pad.padY)) continue;
      let { minX, maxX, minZ, maxZ } = pad.bounds || { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
      if (!Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(minZ) || !Number.isFinite(maxZ)) {
        minX = Infinity; maxX = -Infinity; minZ = Infinity; maxZ = -Infinity;
        for (const [x, z] of pad.polygon) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
        }
      }
      const entry = { polygon: pad.polygon, padY: pad.padY, y: pad.padY - PAD_SURFACE_DROP, minX, maxX, minZ, maxZ };
      valid.push(entry);
      // площадка попадает во все ячейки, которые накрывает её bbox с зоной перехода
      const x0 = Math.floor((minX - this.padBlend) / PAD_CELL);
      const x1 = Math.floor((maxX + this.padBlend) / PAD_CELL);
      const z0 = Math.floor((minZ - this.padBlend) / PAD_CELL);
      const z1 = Math.floor((maxZ + this.padBlend) / PAD_CELL);
      for (let ix = x0; ix <= x1; ix += 1) {
        for (let iz = z0; iz <= z1; iz += 1) {
          const key = `${ix}:${iz}`;
          let list = index.get(key);
          if (!list) {
            list = [];
            index.set(key, list);
          }
          list.push(entry);
        }
      }
      if (minX < bounds.minX) bounds.minX = minX;
      if (maxX > bounds.maxX) bounds.maxX = maxX;
      if (minZ < bounds.minZ) bounds.minZ = minZ;
      if (maxZ > bounds.maxZ) bounds.maxZ = maxZ;
    }
    this.pads = valid;
    this.padIndex = index;
    this.padBounds = bounds;
    return valid.length;
  }

  /**
   * Высота площадки и её вес в точке (null — площадок рядом нет).
   * Внутри контура вес 1, дальше core — 1, затем плавный спад до blend.
   */
  padAt(x, z) {
    const index = this.padIndex;
    if (!index || index.size === 0) return null;
    const bounds = this.padBounds;
    if (x < bounds.minX - this.padBlend || x > bounds.maxX + this.padBlend
      || z < bounds.minZ - this.padBlend || z > bounds.maxZ + this.padBlend) return null;
    const list = index.get(`${Math.floor(x / PAD_CELL)}:${Math.floor(z / PAD_CELL)}`);
    if (!list || list.length === 0) return null;
    const core = this.padCore;
    const blend = this.padBlend;
    const near = [];
    let ownDepth = 0;
    for (const pad of list) {
      const { inside, distance } = polygonDistance(x, z, pad.polygon);
      let weight = 1;
      if (inside) {
        if (distance > ownDepth) ownDepth = distance;
      } else {
        if (distance >= blend) continue;
        weight = distance <= core ? 1 : (blend - distance) / (blend - core);
      }
      near.push({ pad, weight, inside });
    }
    if (near.length === 0) return null;
    // внутри пятна дома действует только его площадка, соседние террасы не подмешиваются:
    // иначе пол дома «провисает» к соседнему двору. За стеной площадки снова уравниваются.
    const exclusive = ownDepth > 0 ? 1 : 0;
    let sumWeight = 0;
    let sumY = 0;
    for (const item of near) {
      const weight = item.inside ? item.weight : item.weight * (1 - exclusive);
      if (weight <= 0) continue;
      sumWeight += weight;
      sumY += weight * item.pad.y;
    }
    if (sumWeight <= 0) return null;
    return { y: sumY / sumWeight, weight: Math.min(1, sumWeight) };
  }

  /** Высота меша рельефа в точке (по фактической сетке, которую видит игрок). */
  meshHeightAt(x, z) {
    const grid = this.meshGrid;
    if (!grid) return this.sampleHeight(x, z);
    const fx = ((x - grid.minX) / (grid.maxX - grid.minX)) * grid.segX;
    const fz = ((z - grid.minZ) / (grid.maxZ - grid.minZ)) * grid.segZ;
    const ix = Math.max(0, Math.min(grid.segX - 1, Math.floor(fx)));
    const iz = Math.max(0, Math.min(grid.segZ - 1, Math.floor(fz)));
    const tx = clamp01(fx - ix);
    const tz = clamp01(fz - iz);
    const row = grid.segX + 1;
    const y00 = grid.y[iz * row + ix];
    const y10 = grid.y[iz * row + ix + 1];
    const y01 = grid.y[(iz + 1) * row + ix];
    const y11 = grid.y[(iz + 1) * row + ix + 1];
    // Match the two triangles used by the terrain mesh.
    if (tx + tz <= 1) return y00 + (y10 - y00) * tx + (y01 - y00) * tz;
    return y11 + (y01 - y11) * (1 - tx) + (y10 - y11) * (1 - tz);
  }

  sampleClamped(u, v) {
    const fx = u * (this.width - 1);
    const fz = v * (this.height - 1);
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const x1 = Math.min(this.width - 1, x0 + 1);
    const z1 = Math.min(this.height - 1, z0 + 1);
    const tx = fx - x0;
    const tz = fz - z0;
    const h00 = this.heightAt(x0, z0);
    const h10 = this.heightAt(x1, z0);
    const h01 = this.heightAt(x0, z1);
    const h11 = this.heightAt(x1, z1);
    return lerp(lerp(h00, h10, tx), lerp(h01, h11, tx), tz);
  }

  heightAt(x, z) {
    const index = z * this.width + x;
    const raw = this.heights[index];
    if (!Number.isFinite(raw)) return 0;
    return (raw - this.baseRaw) * this.info.scale;
  }

  /** Сетка рельефа. */
  /** Рельеф: локальная сетка вокруг города, вода вырезана, под дорогами грунт опущен. */
  createMesh(waterLevel = null, options = {}) {
    const bounds = options.bounds || null;
    const roads = options.roads || [];
    const waterPolygons = options.waterPolygons || [];
    let minX = this.minX;
    let maxX = this.maxX;
    let minZ = this.minZ;
    let maxZ = this.maxZ;
    if (bounds) {
      // The playable source extends beyond the DEM in the north. Continue
      // the edge samples so the complete city always has a ground surface.
      const pad = 350;
      minX = bounds.minX - pad;
      maxX = bounds.maxX + pad;
      minZ = bounds.minZ - pad;
      maxZ = bounds.maxZ + pad;
    }
    this.meshBounds = { minX, maxX, minZ, maxZ };
    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;
    const segX = Math.max(120, Math.min(720, Math.round(spanX / 12)));
    const segZ = Math.max(100, Math.min(820, Math.round(spanZ / 12)));
    const stepX = spanX / segX;
    const stepZ = spanZ / segZ;

    // ---- площадки под домами: индекс строится до дорожной маски,
    // чтобы высота дороги рядом с домом совпадала с площадкой
    // шаг сетки рельефа ~12.5 м: площадка должна накрывать хотя бы ячейку,
    // иначе терраса под домом не нарисуется и стена снова уйдёт в гору
    const cellSize = Math.max(stepX, stepZ);
    this.padCore = Math.max(PAD_CORE_MIN, cellSize * 0.62);
    this.padBlend = Math.max(PAD_BLEND_MIN, cellSize * 1.15);
    if (Array.isArray(options.pads)) this.setPads(options.pads);
    else if (this.pads.length > 0) this.setPads(this.pads);
    let padVertices = 0;

    // ---- дорожные маски: полотно (+0.18) и ядро (для высоты игрока)
    const maskCell = 6;
    const maskW = Math.ceil(spanX / maskCell) + 2;
    const maskH = Math.ceil(spanZ / maskCell) + 2;
    const roadMask = new Float32Array(maskW * maskH).fill(Number.NaN);
    const coreMask = new Float32Array(maskW * maskH).fill(Number.NaN);
    const setMask = (mask, x, z, value) => {
      const ix = Math.floor((x - minX) / maskCell);
      const iz = Math.floor((z - minZ) / maskCell);
      if (ix < 0 || iz < 0 || ix >= maskW || iz >= maskH) return;
      const index = iz * maskW + ix;
      if (!(mask[index] >= value)) mask[index] = value;
    };
    for (const road of roads) {
      const points = road.p;
      if (!Array.isArray(points) || points.length < 2) continue;
      const width = Math.max(2, effectiveRoadWidth(road));
      const coreHalf = Math.max(1, width / 2);
      const shoulderHalf = coreHalf + 2.5;
      for (let i = 0; i < points.length - 1; i += 1) {
        const [ax, az] = points[i];
        const [bx, bz] = points[i + 1];
        const dx = bx - ax;
        const dz = bz - az;
        const length = Math.hypot(dx, dz);
        if (length < 0.3) continue;
        const nx = dz / length;
        const nz = -dx / length;
        for (let t = 0; t <= length; t += 2.5) {
          const cx = ax + (dx * t) / length;
          const cz = az + (dz * t) / length;
          const surface = this.sampleHeight(cx, cz) + 0.2;
          for (let offset = -shoulderHalf; offset <= shoulderHalf; offset += 1.5) {
            setMask(roadMask, cx + nx * offset, cz + nz * offset, surface);
            if (Math.abs(offset) <= coreHalf) setMask(coreMask, cx + nx * offset, cz + nz * offset, surface);
          }
        }
      }
    }

    // ---- водная маска: где вода, там рельеф опускается ко дну плавным спуском от берега
    const waterCell = 4; // м, шаг растра воды — кромка берега не «лестницей»
    const waterW = Math.max(2, Math.ceil(spanX / waterCell) + 2);
    const waterH = Math.max(2, Math.ceil(spanZ / waterCell) + 2);
    const waterMask = new Uint8Array(waterW * waterH);
    const hasWater = Number.isFinite(waterLevel) && Array.isArray(waterPolygons) && waterPolygons.length > 0;
    let waterDistance = null;
    if (hasWater) {
      fillWaterMask(waterMask, waterW, waterH, waterCell, minX, minZ, waterPolygons);
      waterDistance = buildWaterDistanceField(waterMask, waterW, waterH, waterCell);
    }
    // расстояние от точки до кромки воды (0 вне воды, растёт вглубь)
    const waterDistanceAt = (x, z) => {
      if (!waterDistance) return 0;
      const fx = (x - minX) / waterCell - 0.5;
      const fz = (z - minZ) / waterCell - 0.5;
      const ix = Math.floor(fx);
      const iz = Math.floor(fz);
      const tx = fx - ix;
      const tz = fz - iz;
      const at = (jx, jz) => {
        if (jx < 0 || jz < 0 || jx >= waterW || jz >= waterH) return 0;
        return waterDistance[jz * waterW + jx];
      };
      return lerp(lerp(at(ix, iz), at(ix + 1, iz), tx), lerp(at(ix, iz + 1), at(ix + 1, iz + 1), tx), tz);
    };
    const waterMaskAt = (x, z) => {
      if (!hasWater) return false;
      const ix = Math.floor((x - minX) / waterCell);
      const iz = Math.floor((z - minZ) / waterCell);
      if (ix < 0 || iz < 0 || ix >= waterW || iz >= waterH) return false;
      return waterMask[iz * waterW + ix] === 1;
    };

    const roadNear = (mask, x, z) => {
      const ix = Math.floor((x - minX) / maskCell);
      const iz = Math.floor((z - minZ) / maskCell);
      let best = Number.NaN;
      for (let dz = -1; dz <= 1; dz += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const jx = ix + dx;
          const jz = iz + dz;
          if (jx < 0 || jz < 0 || jx >= maskW || jz >= maskH) continue;
          const value = mask[jz * maskW + jx];
          if (Number.isFinite(value) && (!(best >= value))) best = value;
        }
      }
      return best;
    };
    this.roadSurfaceAt = (x, z) => roadNear(coreMask, x, z);
    // точная проверка одной ячейки: точка именно на асфальте, без соседних ячеек
    this.roadExactAt = (x, z) => {
      const ix = Math.floor((x - minX) / maskCell);
      const iz = Math.floor((z - minZ) / maskCell);
      if (ix < 0 || iz < 0 || ix >= maskW || iz >= maskH) return false;
      return Number.isFinite(coreMask[iz * maskW + ix]);
    };
    // ядро проезжей части (без обочин/тротуаров) — для проверок «на асфальте ли»
    this.coreSurfaceAt = (x, z) => roadNear(coreMask, x, z);
    this.waterAt = (x, z) => waterMaskAt(x, z);

    // ---- рельеф: русло реки ниже уровня воды на bedDepth, спуск от берега — shoreRamp метров
    const shoreRamp = 26;
    const bedDepth = 2.4;
    const bedY = hasWater ? waterLevel - bedDepth : 0;
    const vertexCount = (segX + 1) * (segZ + 1);
    const positions = new Float32Array(vertexCount * 3);
    const colors = new Float32Array(vertexCount * 3);
    const normals = new Float32Array(vertexCount * 3);
    const uvs = new Float32Array(vertexCount * 2);
    const gridY = new Float32Array(vertexCount);
    const waterFactor = new Float32Array(vertexCount);
    const indices = [];
    const random = mulberry32(20260509);
    let pointer = 0;
    for (let iz = 0; iz <= segZ; iz += 1) {
      const z = lerp(minZ, maxZ, iz / segZ);
      for (let ix = 0; ix <= segX; ix += 1) {
        const x = lerp(minX, maxX, ix / segX);
        let y = this.rawHeight(x, z);
        let wet = 0;
        if (hasWater) {
          const distance = waterDistanceAt(x, z);
          if (distance > 0 && y < waterLevel + 1.2) {
            wet = clamp01(distance / shoreRamp);
            if (y > bedY) y += (bedY - y) * wet;
          }
        }
        const roadY = roadNear(roadMask, x, z);
        if (Number.isFinite(roadY)) y = Math.min(y, roadY - 0.9);
        // площадка под домом — последней: она главнее рельефа и дороги,
        // иначе фундамент окажется в яме или на бугре
        const pad = this.padAt(x, z);
        if (pad) {
          const weight = wet > 0 ? pad.weight * (1 - wet) : pad.weight;
          if (weight > 0) {
            y = lerp(y, pad.y, weight);
            padVertices += 1;
          }
        }
        const index = pointer;
        positions[index * 3] = x;
        positions[index * 3 + 1] = y;
        positions[index * 3 + 2] = z;
        uvs[index * 2] = x / 8.5;
        uvs[index * 2 + 1] = z / 8.5;
        gridY[index] = y;
        waterFactor[index] = wet;
        const noise = random() * 0.08;
        const wetSand = wet > 0 ? clamp01(1 - wet * 1.8) : 0;
        let r = 0.58 + noise + clamp01(y / 120) * 0.05;
        let g = 0.63 + noise + clamp01(y / 120) * 0.04;
        let b = 0.5 + noise * 0.6;
        if (wetSand > 0) {
          r += 0.16 * wetSand;
          g += 0.06 * wetSand;
          b -= 0.08 * wetSand;
        }
        colors[index * 3] = r;
        colors[index * 3 + 1] = g;
        colors[index * 3 + 2] = b;
        pointer += 1;
      }
    }
    // нормали: у берега и в русле — по фактическому рельефу, чтобы спуск был плавным
    for (let iz = 0; iz <= segZ; iz += 1) {
      const z = lerp(minZ, maxZ, iz / segZ);
      for (let ix = 0; ix <= segX; ix += 1) {
        const index = iz * (segX + 1) + ix;
        const x = lerp(minX, maxX, ix / segX);
        let nx;
        let ny;
        let nz;
        if (waterFactor[index] > 0) {
          const left = gridY[iz * (segX + 1) + Math.max(0, ix - 1)];
          const right = gridY[iz * (segX + 1) + Math.min(segX, ix + 1)];
          const down = gridY[Math.max(0, iz - 1) * (segX + 1) + ix];
          const up = gridY[Math.min(segZ, iz + 1) * (segX + 1) + ix];
          nx = -(right - left);
          nz = -(up - down);
          ny = 2 * Math.min(stepX, stepZ);
        } else {
          const e = 2;
          const hx = this.sampleHeight(x + e, z) - this.sampleHeight(x - e, z);
          const hz = this.sampleHeight(x, z + e) - this.sampleHeight(x, z - e);
          nx = -hx;
          nz = -hz;
          ny = 2 * e;
        }
        const len = Math.hypot(nx, ny, nz) || 1;
        normals[index * 3] = nx / len;
        normals[index * 3 + 1] = ny / len;
        normals[index * 3 + 2] = nz / len;
      }
    }
    for (let iz = 0; iz < segZ; iz += 1) {
      for (let ix = 0; ix < segX; ix += 1) {
        const a = iz * (segX + 1) + ix;
        const b = a + 1;
        const c = a + (segX + 1);
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    const material = applySurface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }), 'grass');
    new THREE.TextureLoader().load('assets/textures/photo_grass.jpg', (texture) => {
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.colorSpace = THREE.SRGBColorSpace;
      material.map = texture;
      material.needsUpdate = true;
    }, undefined, () => {});
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.name = 'terrain';
    // фактическая сетка меша: по ней проверяется посадка домов (meshHeightAt)
    this.meshGrid = { minX, maxX, minZ, maxZ, segX, segZ, y: gridY };
    this.padStats = {
      pads: this.pads.length,
      vertices: padVertices,
      totalVertices: vertexCount,
      cell: Math.round(cellSize * 10) / 10,
      core: Math.round(this.padCore * 10) / 10,
      blend: Math.round(this.padBlend * 10) / 10,
    };
    mesh.userData = { ...this.padStats };
    return spatialMesh(mesh, 650);
  }
}

/** Заливка растровой маски воды: полигоны растрируются построчно (scanline). */
function fillWaterMask(mask, width, height, cell, minX, minZ, polygons) {
  for (const polygon of polygons) {
    if (!Array.isArray(polygon) || polygon.length < 3) continue;
    let pMinZ = Infinity;
    let pMaxZ = -Infinity;
    for (const [, z] of polygon) {
      if (z < pMinZ) pMinZ = z;
      if (z > pMaxZ) pMaxZ = z;
    }
    let iz0 = Math.floor((pMinZ - minZ) / cell);
    let iz1 = Math.ceil((pMaxZ - minZ) / cell);
    if (iz0 < 0) iz0 = 0;
    if (iz1 >= height) iz1 = height - 1;
    const xs = [];
    for (let iz = iz0; iz <= iz1; iz += 1) {
      const z = minZ + (iz + 0.5) * cell;
      xs.length = 0;
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
        const xi = polygon[i][0];
        const zi = polygon[i][1];
        const xj = polygon[j][0];
        const zj = polygon[j][1];
        if ((zi > z) !== (zj > z)) xs.push(((xj - xi) * (z - zi)) / (zj - zi) + xi);
      }
      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);
      const row = iz * width;
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = xs[k];
        const xb = xs[k + 1];
        let ix0 = Math.ceil((xa - minX) / cell - 0.5);
        let ix1 = Math.floor((xb - minX) / cell - 0.5);
        if (ix0 < 0) ix0 = 0;
        if (ix1 >= width) ix1 = width - 1;
        for (let ix = ix0; ix <= ix1; ix += 1) mask[row + ix] = 1;
      }
    }
  }
}

/** Расстояние (м) от ячейки воды до ближайшей суши: чамфер-дистанция в 2 прохода. */
function buildWaterDistanceField(mask, width, height, cell) {
  const count = width * height;
  const far = 1e6;
  const dist = new Float32Array(count);
  for (let i = 0; i < count; i += 1) dist[i] = mask[i] ? far : 0;
  const d1 = 1;
  const d2 = Math.SQRT2;
  for (let iz = 0; iz < height; iz += 1) {
    for (let ix = 0; ix < width; ix += 1) {
      const i = iz * width + ix;
      let value = dist[i];
      if (value === 0) continue;
      if (ix > 0) value = Math.min(value, dist[i - 1] + d1);
      if (iz > 0) {
        value = Math.min(value, dist[i - width] + d1);
        if (ix > 0) value = Math.min(value, dist[i - width - 1] + d2);
        if (ix + 1 < width) value = Math.min(value, dist[i - width + 1] + d2);
      }
      dist[i] = value;
    }
  }
  for (let iz = height - 1; iz >= 0; iz -= 1) {
    for (let ix = width - 1; ix >= 0; ix -= 1) {
      const i = iz * width + ix;
      let value = dist[i];
      if (value === 0) continue;
      if (ix + 1 < width) value = Math.min(value, dist[i + 1] + d1);
      if (iz + 1 < height) {
        value = Math.min(value, dist[i + width] + d1);
        if (ix + 1 < width) value = Math.min(value, dist[i + width + 1] + d2);
        if (ix > 0) value = Math.min(value, dist[i + width - 1] + d2);
      }
      dist[i] = value;
    }
  }
  for (let i = 0; i < count; i += 1) dist[i] *= cell;
  return dist;
}

/** Отсечение полигона по прямоугольнику (Сазерленд–Ходжмен). */
function clipPolygonToRect(polygon, rect) {
  const edges = [
    { axis: 0, sign: 1, limit: rect.minX },
    { axis: 0, sign: -1, limit: -rect.maxX },
    { axis: 1, sign: 1, limit: rect.minZ },
    { axis: 1, sign: -1, limit: -rect.maxZ },
  ];
  let output = polygon;
  for (const edge of edges) {
    if (output.length === 0) return [];
    const input = output;
    output = [];
    const value = ([x, z]) => (edge.axis === 0 ? x : z) * edge.sign;
    for (let i = 0; i < input.length; i += 1) {
      const current = input[i];
      const previous = input[(i + input.length - 1) % input.length];
      const insideCurrent = value(current) >= edge.limit;
      const insidePrevious = value(previous) >= edge.limit;
      if (insideCurrent !== insidePrevious) {
        const vc = value(current);
        const vp = value(previous);
        const t = (edge.limit - vp) / (vc - vp || 1e-6);
        output.push([previous[0] + (current[0] - previous[0]) * t, previous[1] + (current[1] - previous[1]) * t]);
      }
      if (insideCurrent) output.push(current);
    }
  }
  return output;
}

/** Уровень воды: медиана высот внутри крупнейших водоёмов (дно русла) минус запас. */
export function computeWaterLevel(terrain, waterPolygons) {
  const ranked = (waterPolygons || [])
    .filter((polygon) => Array.isArray(polygon) && polygon.length > 2)
    .map((polygon) => ({ polygon, area: Math.abs(polygonArea(polygon)) }))
    .sort((a, b) => b.area - a.area);
  const main = ranked.filter((item) => item.area > 30000).slice(0, 4).map((item) => item.polygon);
  const source = main.length > 0 ? main : ranked.map((item) => item.polygon);
  if (source.length === 0) return -1;
  // высоты внутри водоёмов: именно дно, а не кромка берега
  const heights = [];
  const step = 40;
  for (const polygon of source) {
    let pMinX = Infinity;
    let pMaxX = -Infinity;
    let pMinZ = Infinity;
    let pMaxZ = -Infinity;
    for (const [x, z] of polygon) {
      if (x < pMinX) pMinX = x;
      if (x > pMaxX) pMaxX = x;
      if (z < pMinZ) pMinZ = z;
      if (z > pMaxZ) pMaxZ = z;
    }
    for (let gz = pMinZ; gz <= pMaxZ; gz += step) {
      for (let gx = pMinX; gx <= pMaxX; gx += step) {
        let inside = false;
        for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
          const [xi, zi] = polygon[i];
          const [xj, zj] = polygon[j];
          if ((zi > gz) !== (zj > gz) && gx < ((xj - xi) * (gz - zi)) / (zj - zi) + xi) inside = !inside;
        }
        if (inside) heights.push(terrain.sampleHeight(gx, gz));
      }
    }
  }
  if (heights.length === 0) {
    for (const polygon of source) for (const [x, z] of polygon) heights.push(terrain.sampleHeight(x, z));
  }
  if (heights.length === 0) return -1;
  heights.sort((a, b) => a - b);
  const median = percentile(heights, 0.5);
  const low = percentile(heights, 0.05);
  if (!Number.isFinite(median)) return -1;
  // вода чуть ниже поймы: берег остаётся над водой, а русло вырезается на 2.4 м ниже
  return Math.min(median - 0.3, low + 0.6);
}

/**
 * Поверхность воды: полигоны триангулируются (с учётом индексов ShapeGeometry!),
 * отсекаются по границам рельефа, укладываются на уровень воды.
 */
export function buildWater(waterPolygons, level, texturePath, options = {}) {
  const group = new THREE.Group();
  group.name = 'water';
  const material = new THREE.MeshStandardMaterial({
    color: 0x3b7f95,
    roughness: 0.16,
    metalness: 0.14,
    transparent: true,
    opacity: 0.9,
    emissive: 0x0d2632,
    emissiveIntensity: 0.5,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const textureLoader = new THREE.TextureLoader();
  textureLoader.load(
    texturePath,
    (texture) => {
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.colorSpace = THREE.NoColorSpace;
      material.normalMap = texture;
      material.normalScale = new THREE.Vector2(0.14, 0.14);
      material.needsUpdate = true;
    },
    undefined,
    () => {},
  );

  const bounds = options.bounds || null;
  const positions = [];
  const uvs = [];
  const indices = [];
  const stats = { polygons: 0, triangles: 0, area: 0, polygonArea: 0 };
  for (const source of waterPolygons || []) {
    if (!Array.isArray(source) || source.length < 3) continue;
    const polygon = bounds
      ? clipPolygonToRect(source, { minX: bounds.minX + 0.5, maxX: bounds.maxX - 0.5, minZ: bounds.minZ + 0.5, maxZ: bounds.maxZ - 0.5 })
      : source;
    if (!polygon || polygon.length < 3) continue;
    stats.polygonArea += Math.abs(polygonArea(polygon));
    const shape = new THREE.Shape();
    shape.moveTo(polygon[0][0], -polygon[0][1]);
    for (let i = 1; i < polygon.length; i += 1) shape.lineTo(polygon[i][0], -polygon[i][1]);
    shape.closePath();
    const geometry = new THREE.ShapeGeometry(shape);
    geometry.rotateX(-Math.PI / 2);
    const position = geometry.getAttribute('position');
    const index = geometry.getIndex();
    const base = positions.length / 3;
    for (let i = 0; i < position.count; i += 1) {
      const px = position.getX(i);
      const pz = position.getZ(i);
      positions.push(px, 0, pz);
      uvs.push(px / 26, pz / 26);
    }
    // ShapeGeometry индексированная: треугольники берём по index, а не по порядку вершин
    if (index && index.count >= 3) {
      for (let i = 0; i + 2 < index.count; i += 3) {
        indices.push(base + index.getX(i), base + index.getX(i + 1), base + index.getX(i + 2));
      }
    } else {
      for (let i = 0; i + 2 < position.count; i += 3) {
        indices.push(base + i, base + i + 1, base + i + 2);
      }
    }
    geometry.dispose();
    stats.polygons += 1;
  }
  if (indices.length === 0) return { group, material, mesh: null, stats };
  // нормаль вверх: треугольники с «обратным» обходом разворачиваем,
  // иначе вода не видна сверху (это и была причина «травы вместо Волги»)
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3;
    const b = indices[i + 1] * 3;
    const c = indices[i + 2] * 3;
    const ax = positions[a];
    const az = positions[a + 2];
    const bx = positions[b];
    const bz = positions[b + 2];
    const cx = positions[c];
    const cz = positions[c + 2];
    const ny = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    stats.area += Math.abs(ny) / 2;
    if (ny < 0) {
      const swap = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = swap;
    }
  }
  stats.triangles = indices.length / 3;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  const normals = new Float32Array(positions.length);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'water-surface';
  mesh.position.y = level;
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  mesh.userData = { level, ...stats };
  group.add(mesh);
  group.userData = { level, ...stats };
  return { group, material, mesh, stats };
}

/** Дороги: лента по полилинии с шириной. */
function loadTextureImage(loader, path) {
  return new Promise((resolve) => {
    loader.load(path, (texture) => resolve(texture.image || null), undefined, () => resolve(null));
  });
}

/** Текстура дороги: асфальт + разметка (осевая, полосы, края). */
function makeRoadTexture(style, asphalt) {
  const width = 512;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (asphalt) {
    ctx.fillStyle = '#777673';
    ctx.fillRect(0,0,width,height);
    ctx.globalAlpha = .32;
    for(let i=0;i<3;i++) for(let j=0;j<3;j++) {
      ctx.save();
      ctx.translate((i+i%2)*width/3,(j+j%2)*height/3);
      ctx.scale(i%2?-1:1,j%2?-1:1);
      ctx.drawImage(asphalt,0,0,width/3,height/3);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  } else {
    ctx.fillStyle = '#4a4c4a';
    ctx.fillRect(0, 0, width, height);
  }
  // лёгкая колея и загрязнение
  ctx.fillStyle = 'rgba(30,30,30,0.07)';
  for (const x of [width * 0.22, width * 0.78]) {
    ctx.fillRect(x - 26, 0, 52, height);
  }
  const paint = 'rgba(238,236,226,0.88)';
  const centerY = (y) => y;
  const line = (x, y, w, h, color = paint) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  if (style === 'divided') {
    for(const x of [.04,.96]) line(x*width,0,4,height);
    for(const x of [1/3,2/3]) for(let y=0;y<height;y+=128) line(x*width,y,4,56);
  } else if (style === 'avenue') {
    // две сплошные осевые + прерывистые между полосами
    line(width / 2 - 7, 0, 3, height);
    line(width / 2 + 4, 0, 3, height);
    line(width * 0.06, 0, 4, height, 'rgba(238,236,226,0.55)');
    line(width * 0.94 - 4, 0, 4, height, 'rgba(238,236,226,0.55)');
    for (let y = 0; y < height; y += 120) {
      line(width * 0.25 - 1, centerY(y), 3, 56, 'rgba(238,236,226,0.75)');
      line(width * 0.75 - 1, centerY(y), 3, 56, 'rgba(238,236,226,0.75)');
    }
  } else if (style === 'street') {
    // прерывистая осевая
    for (let y = 0; y < height; y += 120) {
      line(width / 2 - 1, y, 3, 58, 'rgba(238,236,226,0.75)');
    }
    line(width * 0.045, 0, 3, height, 'rgba(238,236,226,0.5)');
    line(width * 0.955 - 3, 0, 3, height, 'rgba(238,236,226,0.5)');
  } else if (style === 'lane') {
    line(width * 0.05, 0, 3, height, 'rgba(238,236,226,0.4)');
    line(width * 0.95 - 3, 0, 3, height, 'rgba(238,236,226,0.4)');
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.repeat.set(1, 1);
  return texture;
}

const ROAD_CLASS_WIDTH = {
  motorway: 15, trunk: 15, primary: 14, secondary: 12, tertiary: 9.5,
  unclassified: 6.5, residential: 6.5, living_street: 5.5, service: 4,
  pedestrian: 3, footway: 2.5, path: 2, cycleway: 2.5,
};

/** Ширина проезжей части: данные OSM, но не уже нормы для класса улицы. */
export function effectiveRoadWidth(road) {
  if (road.carriageway) return road.carriageway;
  const dataWidth = Number(road?.w) || 0;
  const classWidth = ROAD_CLASS_WIDTH[road?.k] || 5;
  return dataWidth > 0 ? dataWidth : classWidth;
}

export async function buildRoads(roads, terrain, materialsRoot) {
  // Check real road segments rather than the coarse terrain mask at intersections.
  const arteries = [];
  for (const road of roads) {
    if (!/50-летия победы|моторостроител/i.test(road.l)) continue;
    for (let i=1;i<road.p.length;i++) {
      const [x,z]=road.p[i-1], [ex,ez]=road.p[i];
      const dx=ex-x,dz=ez-z;
      arteries.push({road,x,z,dx,dz,len2:dx*dx+dz*dz||1,r:effectiveRoadWidth(road)/2});
    }
  }
  terrain.onArtery = (x,z,margin=0,ignore=null) => arteries.some(a=>{
    if (ignore===a.road) return false;
    const t=Math.max(0,Math.min(1,((x-a.x)*a.dx+(z-a.z)*a.dz)/a.len2));
    return (x-a.x-t*a.dx)**2+(z-a.z-t*a.dz)**2 < (a.r+margin)**2;
  });
  const loader = new THREE.TextureLoader();
  const asphalt = await loadTextureImage(loader, `${materialsRoot}/photo_asphalt.jpg`);
  const styles = ['divided', 'avenue', 'street', 'lane', 'foot'];
  const buckets = {};
  for (const style of styles) {
    buckets[style] = { position: [], normal: [], uv: [], index: [] };
  }
  const curbData = { position: [], normal: [], uv: [], index: [] };
  let distanceTotal = 0;

  const addQuad = (bucket, points, uvs, yOffset = 0, fixedY = null) => {
    const baseIndex = bucket.position.length / 3;
    for (let i = 0; i < 4; i += 1) {
      const [x, z] = points[i];
      const y = fixedY === null ? terrain.sampleHeight(x, z) + yOffset : fixedY;
      bucket.position.push(x, y, z);
      bucket.normal.push(0, 1, 0);
      bucket.uv.push(uvs[i][0], uvs[i][1]);
    }
    bucket.index.push(baseIndex, baseIndex + 1, baseIndex + 2, baseIndex, baseIndex + 2, baseIndex + 3);
  };

  for (const road of roads || []) {
    const points = road.p;
    if (!Array.isArray(points) || points.length < 2) continue;
    const width = Math.max(2, effectiveRoadWidth(road));
    const name = String(road.l || '').toLowerCase();
    let style = 'lane';
    if (road.k === 'footway' || road.k === 'path' || road.k === 'pedestrian') style = 'foot';
    else if (road.carriageway && width >= 5.5) style = 'divided';
    else if (width >= 11 || name.includes('проспект')) style = 'avenue';
    else if (width >= 6.5 && ['primary','secondary','tertiary'].includes(road.k)) style = 'street';
    const bucket = buckets[style];
    const half = width / 2;
    let travelled = 0;
    for (let i = 0; i < points.length - 1; i += 1) {
      const [ax, az] = points[i];
      const [bx, bz] = points[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 0.3) continue;
      // не рисуем дорогу в воде (подъезд к переправе уходит в Волгу)
      if (terrain.waterAt && terrain.waterAt((ax + bx) / 2, (az + bz) / 2)) continue;
      const nx = dz / length;
      const nz = -dx / length;
      const pieces = Math.max(1, Math.ceil(length / 3));
      for (let piece = 0; piece < pieces; piece += 1) {
        const t0 = piece / pieces;
        const t1 = (piece + 1) / pieces;
        const sx = ax + dx * t0;
        const sz = az + dz * t0;
        const ex = ax + dx * t1;
        const ez = az + dz * t1;
        const mx = (sx + ex) / 2;
        const mz = (sz + ez) / 2;
        // плоское поперечное сечение по высоте оси — дорога не «ломается» и не висит над склоном
        const roadY = terrain.sampleHeight(mx, mz) + 0.2;
        const u0 = travelled / 10;
        const travelledNext = travelled + length / pieces;
        const u1 = travelledNext / 10;
        addQuad(
          bucket,
          [
            [sx + nx * half, sz + nz * half],
            [sx - nx * half, sz - nz * half],
            [ex - nx * half, ez - nz * half],
            [ex + nx * half, ez + nz * half],
          ],
          [[0, u0], [1, u0], [1, u1], [0, u1]],
          style === 'foot' ? 0.15 : style === 'lane' ? 0.18 : style === 'street' ? 0.2 : 0.215,
        );
        // вертикальный борт по краям полотна — закрывает щели над склоном
        for (const side of [-1, 1]) {
          if (terrain.onArtery(mx+nx*half*side,mz+nz*half*side,1,road)) continue;
          const edgeA = [sx + nx * half * side, sz + nz * half * side];
          const edgeB = [ex + nx * half * side, ez + nz * half * side];
          const edgeAY = terrain.sampleHeight(...edgeA) + .21;
          const edgeBY = terrain.sampleHeight(...edgeB) + .21;
          const bottomAY = Math.min(edgeAY - .16, terrain.meshHeightAt(...edgeA) - .08);
          const bottomBY = Math.min(edgeBY - .16, terrain.meshHeightAt(...edgeB) - .08);
          const baseIndex = curbData.position.length / 3;
          for (const [px, pz, py] of [
            [edgeA[0], edgeA[1], edgeAY],
            [edgeB[0], edgeB[1], edgeBY],
            [edgeB[0], edgeB[1], bottomBY],
            [edgeA[0], edgeA[1], bottomAY],
          ]) {
            curbData.position.push(px, py, pz);
            curbData.normal.push(nx * side, 0, nz * side);
            curbData.uv.push(0, py / 2);
          }
          if (side > 0) curbData.index.push(baseIndex, baseIndex + 1, baseIndex + 2, baseIndex, baseIndex + 2, baseIndex + 3);
          else curbData.index.push(baseIndex, baseIndex + 2, baseIndex + 1, baseIndex, baseIndex + 3, baseIndex + 2);
        }
        if (style !== 'foot') {
          const curbWidth = style === 'avenue' ? 0.42 : 0.32;
          for (const side of [-1, 1]) {
            if (terrain.onArtery(mx+nx*half*side,mz+nz*half*side,1,road)) continue;
            const offsetA = half + curbWidth / 2;
            const offsetB = half + curbWidth / 2 + curbWidth;
            addQuad(
              curbData,
              [
                [sx + nx * offsetA * side, sz + nz * offsetA * side],
                [sx + nx * offsetB * side, sz + nz * offsetB * side],
                [ex + nx * offsetB * side, ez + nz * offsetB * side],
                [ex + nx * offsetA * side, ez + nz * offsetA * side],
              ],
              [[0, u0], [1, u0], [1, u1], [0, u1]],
              0.24,
            );
          }
        }
        travelled = travelledNext;
      }
      distanceTotal += length;
    }
    // заплатки на концах полилиний — закрывают щели на перекрёстках
    const capAt = (px, pz, dirX, dirZ) => {
      const halfAlong = Math.min(1.8, width * 0.22);
      const halfAcross = half / 1.0;
      const ux = dirX;
      const uz = dirZ;
      const vx = -uz;
      const vz = ux;

      addQuad(
        bucket,
        [
          [px - ux * halfAlong - vx * halfAcross, pz - uz * halfAlong - vz * halfAcross],
          [px - ux * halfAlong + vx * halfAcross, pz - uz * halfAlong + vz * halfAcross],
          [px + ux * halfAlong + vx * halfAcross, pz + uz * halfAlong + vz * halfAcross],
          [px + ux * halfAlong - vx * halfAcross, pz + uz * halfAlong - vz * halfAcross],
        ],
        [[0, -2000], [1, -2000], [1, -2000], [0, -2000]],
        0.185,
      );
    };
    const first = points[0];
    const second = points[1];
    const last = points[points.length - 1];
    const beforeLast = points[points.length - 2];
    const firstLen = Math.hypot(second[0] - first[0], second[1] - first[1]) || 1;
    const lastLen = Math.hypot(last[0] - beforeLast[0], last[1] - beforeLast[1]) || 1;
    capAt(first[0], first[1], (second[0] - first[0]) / firstLen, (second[1] - first[1]) / firstLen);
    capAt(last[0], last[1], (last[0] - beforeLast[0]) / lastLen, (last[1] - beforeLast[1]) / lastLen);
  }

  const group = new THREE.Group();
  group.name = 'roads';
  let triangles = 0;
  const asphaltMap = makeRoadTexture('plain', asphalt);
  asphaltMap.wrapS = THREE.RepeatWrapping;
  for (const style of styles) {
    const bucket = buckets[style];
    if (bucket.position.length === 0) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(bucket.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(bucket.normal, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(bucket.uv, 2));
    geometry.setIndex(bucket.index);
    geometry.computeBoundingSphere();
    const material = new THREE.MeshStandardMaterial({
      map: asphaltMap,
      color: style === 'foot' ? 0xbdb8aa : 0xcac6bd,
      roughness: 0.94,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    applySurface(material, 'asphalt');
    if (style !== 'foot') applyRoadMarkings(material, style);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.name = `roads-${style}`;
    group.add(spatialMesh(mesh));
    triangles += bucket.index.length / 3;
  }
  if (curbData.position.length > 0) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(curbData.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(curbData.normal, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(curbData.uv, 2));
    geometry.setIndex(curbData.index);
    geometry.computeBoundingSphere();
    const material = new THREE.MeshStandardMaterial({ color: 0xb8b4a8, roughness: 0.95 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.name = 'road-curbs';
    group.add(spatialMesh(mesh));
  }
  return { mesh: group, distanceTotal, triangles };
}

/** Деревья: ствол + крона инстансами. */
export function buildTrees(trees, terrain, isBlocked = () => false, isOnRoad = () => false) {
  const group = new THREE.Group();
  group.name = 'trees';
  if (!Array.isArray(trees) || trees.length === 0) return group;
  // деревья не растут на асфальте и внутри зданий
  trees = trees.filter(([x, z]) => !isOnRoad(x, z) && !isBlocked(x, z));
  const trunkGeometry = new THREE.CylinderGeometry(0.12, 0.2, 2.2, 6);
  trunkGeometry.translate(0, 1.1, 0);
  const crownGeometry = canopy(1.3, 1);
  crownGeometry.scale(1, 0.95, 1);
  crownGeometry.translate(0, 2.9, 0);
  const crownTopGeometry = canopy(0.88, 1);
  crownTopGeometry.translate(0, 4.0, 0);
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1 });
  const leaves = leafTexture();
  const crownMaterial = new THREE.MeshStandardMaterial({ map: leaves, alphaMap: leaves, alphaTest: .43, color: 0xffffff, roughness: 0.95, flatShading: false });
  const trunkMesh = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, trees.length);
  const crownMesh = new THREE.InstancedMesh(crownGeometry, crownMaterial, trees.length);
  const crownTopMesh = new THREE.InstancedMesh(crownTopGeometry, crownMaterial, trees.length);
  trunkMesh.castShadow = true;
  crownMesh.castShadow = true;
  crownTopMesh.castShadow = true;
  crownMesh.receiveShadow = false;
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const position = new THREE.Vector3();
  const color = new THREE.Color();
  const random = mulberry32(777);
  trees.forEach(([x, z, s], index) => {
    const y = terrain.sampleHeight(x, z);
    const treeScale = Math.max(0.55, Math.min(1.15, Number(s) || 1));
    position.set(x, y, z);
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), random() * Math.PI * 2);
    scale.set(treeScale, treeScale * (0.9 + random() * 0.3), treeScale);
    matrix.compose(position, quaternion, scale);
    trunkMesh.setMatrixAt(index, matrix);
    crownMesh.setMatrixAt(index, matrix);
    crownTopMesh.setMatrixAt(index, matrix);
    color.setHSL(0.25 + random() * 0.05, 0.34 + random() * 0.12, 0.36 + random() * 0.1);
    crownMesh.setColorAt(index, color);
    crownTopMesh.setColorAt(index, color);
  });
  trunkMesh.instanceMatrix.needsUpdate = true;
  crownMesh.instanceMatrix.needsUpdate = true;
  crownTopMesh.instanceMatrix.needsUpdate = true;
  if (crownMesh.instanceColor) crownMesh.instanceColor.needsUpdate = true;
  if (crownTopMesh.instanceColor) crownTopMesh.instanceColor.needsUpdate = true;
  group.add(spatialInstances(trunkMesh), spatialInstances(crownMesh), spatialInstances(crownTopMesh));
  return group;
}
