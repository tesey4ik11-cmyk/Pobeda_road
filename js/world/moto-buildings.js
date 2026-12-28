/** Детализация РЕАЛЬНЫХ домов улицы Моторостроителей (Тутаев): балконы и остеклённые
 *  лоджии, оранжевый панельный орнамент девятиэтажек, входы с козырьками и крыльцом,
 *  витрины магазинов, таблички номеров домов, водосточные трубы и антенны.
 *
 *  Модуль работает поверх js/world/street-arc.js: дома привязываются к осевой линии
 *  улицы (streetFacing/facadePoint), детали строятся в местной системе фасада
 *  (X — вдоль стены, Z — наружу к улице) и сразу запекаются в мировые координаты.
 *  Вся геометрия слита по материалам (mergeGeometries), поэтому вся улица — это
 *  около восьми draw calls. Ничего в переданных объектах не мутируется.
 *
 *  @param {object} options
 *  @param {Array} options.buildings дома OSM (city.buildings)
 *  @param {Array} options.pads площадки домов ({ building, padY }) из world.buildingPads
 *  @param {object} options.chain цепочка улицы из makeStreetChain()
 *  @param {object} options.terrain рельеф (fallback для padY)
 *  @param {object} options.config содержимое data/motorostroiteley.json (поле buildings)
 *  @returns {THREE.Group} группа 'moto-buildings'
 */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { streetFacing, facadePoint, mergeGeometries, hexColor, canvasTexture } from './street-arc.js?v=2026-12-25-23';
import { makeOrnamentTexture } from './moto-textures.js?v=2026-12-25-23';

/** Этаж реальных домов, м. */
const FLOOR_HEIGHT = 3.0;
/** Дома дальше этого расстояния от оси улицы детализацией не трогаем. */
const MAX_FACADE_DISTANCE = 75;
/** Слишком короткое ребро фасада — деталям негде поместиться. */
const MIN_FACADE_LENGTH = 4.5;
/** Шаг осей балконов панельной пятиэтажки, м. */
const BALCONY_STEP_5 = 3.2;
/** Шаг осей остеклённых лоджий девятиэтажки, м. */
const BALCONY_STEP_9 = 3.0;
/** Смещение центра балконной плиты от стены (плита 1.15 м «входит» в стену краем). */
const BALCONY_OUT = 0.55;
/** Ширина/глубина плит, м. */
const BALCONY_WIDTH_5 = 2.4;
const BALCONY_DEPTH_5 = 1.15;
const BALCONY_WIDTH_9 = 2.8;
const BALCONY_DEPTH_9 = 1.25;
/** Высота ограждения балкона, м. */
const RAIL_HEIGHT = 0.95;
/** Ширина декоративной полосы орнамента, м. */
const ORNAMENT_WIDTH = 1.9;
/** Половина текстуры орнамента по высоте в метрах (canvas 256×512 → 2:1). */
const ORNAMENT_TILE_HEIGHT = ORNAMENT_WIDTH * 2;
/** Зазор между полосой орнамента и осью балкона/лоджии, м. */
const ORNAMENT_CLEARANCE = 2.35;
/** Размер таблички номера дома, м. */
const PLAQUE_WIDTH = 0.7;
const PLAQUE_HEIGHT = 0.35;
/** Один слот атласа табличек. */
const PLAQUE_CELL_W = 128;
const PLAQUE_CELL_H = 64;
const PLAQUE_COLS = 8;
/** Флаги теней: крупные элементы отбрасывают тень, мелочь и стекло — нет. */
const CAST_SHADOW_KEYS = new Set(['concrete', 'metal', 'frame']);
/** Ключи материалов с вершинным цветом (цвет стены конкретного дома). */
const VERTEX_COLOR_KEYS = new Set(['concrete', 'frame']);
const STREET_RE = /моторостроител/i;

/* -------------------------------------------------------------------------- */
/*  Мелкие помощники                                                            */
/* -------------------------------------------------------------------------- */

function normalizeAddress(value) {
  return String(value ?? '').toLowerCase().replaceAll('ё', 'е').trim();
}

/** Этажность дома: f из OSM, иначе h/3, иначе тип из конфига. */
function resolveFloors(building, kind) {
  const floors = Number(building?.f);
  if (Number.isFinite(floors) && floors > 0) return Math.max(1, Math.min(10, Math.round(floors)));
  const height = Number(building?.h);
  if (Number.isFinite(height) && height > 0) return Math.max(1, Math.min(10, Math.round(height / FLOOR_HEIGHT)));
  if (kind === 'panel9') return 9;
  if (kind === 'panel5') return 5;
  return 2;
}

/** Конфиг: принимаем и весь motorostroiteley.json, и уже готовую карту адресов. */
function resolveBuildingStyles(config) {
  const styles = new Map();
  if (!config || typeof config !== 'object') return styles;
  const source = config.buildings && typeof config.buildings === 'object' ? config.buildings : config;
  for (const [address, style] of Object.entries(source)) {
    if (!style || typeof style !== 'object' || Array.isArray(style)) continue;
    if (!style.kind && !style.wall) continue;
    styles.set(normalizeAddress(address), style);
  }
  return styles;
}

function lighten(color, amount) {
  return color.clone().lerp(new THREE.Color(0xffffff), Math.max(0, Math.min(1, amount)));
}

/** Ряд осей (балконов/лоджий) симметрично относительно центра фасада. */
function axisPositions(length, step, margin) {
  const usable = length - margin * 2;
  if (!(usable > 0) || usable < step * 0.7) return [];
  const count = Math.max(1, Math.min(40, Math.floor(usable / step) + 1));
  const spacing = count > 1 ? Math.min(step, usable / (count - 1)) : 0;
  const positions = [];
  for (let i = 0; i < count; i += 1) positions.push(-((count - 1) / 2) * spacing + i * spacing);
  return positions;
}

/** Убирает оси, наезжающие на декоративные полосы орнамента. */
function filterAround(positions, obstacles, clearance) {
  return positions.filter((value) => obstacles.every((obstacle) => Math.abs(value - obstacle) >= clearance));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Ребро фасада, обращённое к улице. Обычно это ребро из streetFacing, но у сложных
 * пятен ближайшим оказывается короткий срез (угол, выступ) — тогда берём самое
 * длинное наружное ребро у улицы. Так длинные фасады получают все детали, а не 2 м.
 */
function pickFacade(building, chain, facing) {
  if (!facing || !facing.edge || !Array.isArray(building?.p)) return null;
  if (facing.edge.length >= 6) return facing;

  const polygon = building.p;
  const center = facing.center || [facing.edge.mx, facing.edge.mz];
  let best = null;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 8) continue;
    const mx = (a[0] + b[0]) / 2;
    const mz = (a[1] + b[1]) / 2;
    const projected = chain.project(mx, mz);
    if (!Number.isFinite(projected.distance)) continue;
    if (projected.distance > Math.min(85, facing.distance + 45)) continue;
    let nx = -(b[1] - a[1]) / length;
    let nz = (b[0] - a[0]) / length;
    if ((mx - center[0]) * nx + (mz - center[1]) * nz < 0) { nx = -nx; nz = -nz; }
    const axis = chain.at(projected.s);
    if (nx * (axis[0] - mx) + nz * (axis[1] - mz) <= 0) continue;
    const score = length - projected.distance * 0.25;
    if (!best || score > best.score) {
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
  if (best && best.edge.length >= 6) return best;
  return facing.edge.length >= MIN_FACADE_LENGTH ? facing : null;
}

/* -------------------------------------------------------------------------- */
/*  Геометрия в системе фасада                                                  */
/* -------------------------------------------------------------------------- */

const PLACE_ROTATION = new THREE.Matrix4();
const PLACE_ROLL = new THREE.Matrix4();

/**
 * Ставит геометрию в точку фасада: местные координаты (вдоль, высота, наружу),
 * затем поворот на угол фасада и перенос к ребру стены.
 */
function place(geometry, facade, along = 0, y = 0, out = 0, roll = 0) {
  if (roll) {
    PLACE_ROLL.makeRotationY(roll);
    geometry.applyMatrix4(PLACE_ROLL);
  }
  geometry.translate(along, y, out);
  PLACE_ROTATION.makeRotationY(facade.angle);
  geometry.applyMatrix4(PLACE_ROTATION);
  geometry.translate(facade.anchorX, 0, facade.anchorZ);
  return geometry;
}

function addBox(sink, facade, key, width, height, depth, along, y, out, color, roll = 0) {
  const geometry = place(new THREE.BoxGeometry(width, height, depth), facade, along, y, out, roll);
  sink.push(key, geometry, color);
}

function addPlane(sink, facade, key, width, height, along, y, out, color, roll = 0) {
  const geometry = place(new THREE.PlaneGeometry(width, height), facade, along, y, out, roll);
  sink.push(key, geometry, color);
}

function addCylinder(sink, facade, key, radius, height, segments, along, y, out, color) {
  const geometry = place(new THREE.CylinderGeometry(radius, radius, height, segments), facade, along, y, out);
  sink.push(key, geometry, color);
}

/* -------------------------------------------------------------------------- */
/*  Балконы и лоджии                                                            */
/* -------------------------------------------------------------------------- */

/** Балкон панельной пятиэтажки: плита + сплошное бетонное ограждение + поручень. */
function addPanelBalcony(ctx, along, floor) {
  const floorY = ctx.baseY + (floor - 1) * FLOOR_HEIGHT;
  const { sink, facade } = ctx;
  // плита: центр в 0.55 м от стены, наружный край — 1.125 м
  addBox(sink, facade, 'concrete', BALCONY_WIDTH_5, 0.12, BALCONY_DEPTH_5, along, floorY + 0.06, BALCONY_OUT, ctx.colors.slab);
  // три стенки ограждения (сплошная панель светлого бетона) + металлический поручень
  const railY = floorY + 0.12 + RAIL_HEIGHT / 2;
  addBox(sink, facade, 'concrete', BALCONY_WIDTH_5 - 0.1, RAIL_HEIGHT, 0.07, along, railY, 1.09, ctx.colors.rail);
  for (const side of [-1, 1]) {
    addBox(sink, facade, 'concrete', 0.08, RAIL_HEIGHT, 1.1, along + side * 1.16, railY, BALCONY_OUT, ctx.colors.rail);
  }
  addBox(sink, facade, 'metal', BALCONY_WIDTH_5 - 0.1, 0.05, 0.1, along, floorY + 0.12 + RAIL_HEIGHT + 0.025, 1.09, null);
}

/** Остеклённая лоджия девятиэтажки: плита, светлая рама, голубоватое стекло. */
function addGlazedLoggia(ctx, along, floor) {
  const floorY = ctx.baseY + (floor - 1) * FLOOR_HEIGHT;
  const { sink, facade } = ctx;
  const frontOut = 1.13;
  const glassY = floorY + 1.5;
  addBox(sink, facade, 'concrete', BALCONY_WIDTH_9, 0.12, BALCONY_DEPTH_9, along, floorY + 0.06, BALCONY_OUT, ctx.colors.slab);
  // рама: нижняя/верхняя обвязка и две стойки по краям
  addBox(sink, facade, 'frame', BALCONY_WIDTH_9, 0.1, 0.1, along, floorY + 0.18, frontOut, ctx.colors.frame);
  addBox(sink, facade, 'frame', BALCONY_WIDTH_9, 0.1, 0.1, along, floorY + 2.82, frontOut, ctx.colors.frame);
  addBox(sink, facade, 'frame', 0.08, 2.64, 0.08, along - 1.36, glassY, frontOut, ctx.colors.frame);
  addBox(sink, facade, 'frame', 0.08, 2.64, 0.08, along + 1.36, glassY, frontOut, ctx.colors.frame);
  // стекло: фасад + два боковых (повёрнуты на 90°)
  addPlane(sink, facade, 'glass', BALCONY_WIDTH_9 - 0.18, 2.52, along, glassY, frontOut + 0.01, null);
  addPlane(sink, facade, 'glass', BALCONY_DEPTH_9 - 0.15, 2.52, along - 1.33, glassY, BALCONY_OUT + 0.02, null, -Math.PI / 2);
  addPlane(sink, facade, 'glass', BALCONY_DEPTH_9 - 0.15, 2.52, along + 1.33, glassY, BALCONY_OUT + 0.02, null, Math.PI / 2);
}

/* -------------------------------------------------------------------------- */
/*  Входы, витрины, таблички                                                    */
/* -------------------------------------------------------------------------- */

/** Вход панельного дома: тёмный проём, козырёк на двух стойках, крыльцо, две ступени. */
function addEntrance(ctx, along) {
  const { sink, facade } = ctx;
  const baseY = ctx.baseY;
  const porchTop = 0.24;
  // обрамление + дверь (порог на уровне крыльца)
  addBox(sink, facade, 'concrete', 1.4, 2.3, 0.06, along, baseY + porchTop + 1.15, 0.03, ctx.colors.trim);
  addBox(sink, facade, 'door', 1.1, 2.1, 0.1, along, baseY + porchTop + 1.05, 0.06, null);
  // козырёк
  addBox(sink, facade, 'concrete', 2.6, 0.14, 1.4, along, baseY + 2.7, 0.7, ctx.colors.slab);
  for (const side of [-1, 1]) {
    addBox(sink, facade, 'metal', 0.07, 2.39, 0.07, along + side * 1.12, baseY + porchTop + 2.39 / 2, 0.9, null);
  }
  // крыльцо и ступени
  addBox(sink, facade, 'concrete', 2.0, porchTop, 1.1, along, baseY + porchTop / 2, 0.55, ctx.colors.slab);
  addBox(sink, facade, 'concrete', 1.9, 0.15, 0.42, along, baseY + 0.075, 1.25, ctx.colors.slab);
  addBox(sink, facade, 'concrete', 1.8, 0.07, 0.4, along, baseY + 0.035, 1.57, ctx.colors.slab);
}

/** Одна витрина магазина: тёмное стекло 3.4×1.9 м на уровне 0.9–2.8 м, рама и цоколь. */
function addStorefrontPanel(ctx, along, width = 3.4) {
  const { sink, facade } = ctx;
  const baseY = ctx.baseY;
  const out = 0.07;
  const half = width / 2;
  addBox(sink, facade, 'concrete', width + 0.1, 0.9, 0.24, along, baseY + 0.45, out + 0.04, ctx.colors.slab);
  addPlane(sink, facade, 'shopglass', width, 1.9, along, baseY + 1.85, out, null);
  addBox(sink, facade, 'door', width + 0.1, 0.14, 0.1, along, baseY + 2.87, out, null);
  addBox(sink, facade, 'door', width + 0.1, 0.16, 0.14, along, baseY + 0.86, out, null);
  addBox(sink, facade, 'door', 0.08, 2.0, 0.1, along - half - 0.03, baseY + 1.86, out, null);
  addBox(sink, facade, 'door', 0.08, 2.0, 0.1, along + half + 0.03, baseY + 1.86, out, null);
}

/** Магазинный дом: витрины по сторонам от центрального входа с дверью. */
function addStorefronts(ctx) {
  const { sink, facade } = ctx;
  const baseY = ctx.baseY;
  const half = ctx.length / 2;
  // дверь по центру на невысокой ступени, выше неё — табличка номера
  addBox(sink, facade, 'concrete', 1.4, 2.2, 0.06, 0, baseY + 1.26, 0.03, ctx.colors.trim);
  addBox(sink, facade, 'door', 1.1, 2.0, 0.1, 0, baseY + 1.16, 0.06, null);
  addBox(sink, facade, 'concrete', 1.5, 0.16, 0.4, 0, baseY + 0.08, 0.55, ctx.colors.slab);
  // витрины занимают остаток фасада по обе стороны от двери
  const available = half - 0.85;
  if (available > 1.6) {
    let count = Math.max(1, Math.floor((available + 0.4) / 3.8));
    count = Math.min(count, 6);
    const width = Math.min(3.4, (available - 0.4 * (count - 1)) / count);
    const step = width + 0.4;
    for (const side of [-1, 1]) {
      for (let i = 0; i < count; i += 1) {
        const center = 0.8 + width / 2 + i * step;
        if (center + width / 2 <= half - 0.04) addStorefrontPanel(ctx, side * center, width);
      }
    }
  }
  return 0;
}

/* -------------------------------------------------------------------------- */
/*  Орнамент, таблички, трубы, антенны                                          */
/* -------------------------------------------------------------------------- */

/** Кэш материала орнамента: текстура рисуется один раз на цвет. */
function ornamentKeyFor(sink, colorHex) {
  const key = `ornament:${String(colorHex)}`;
  if (sink.materials.has(key)) return key;
  let texture = null;
  try {
    texture = makeOrnamentTexture(colorHex);
  } catch (error) {
    texture = null;
  }
  if (!texture) return null;
  sink.materials.set(key, new THREE.MeshStandardMaterial({
    map: texture,
    transparent: true,
    alphaTest: 0.05,
    roughness: 0.78,
    metalness: 0.03,
    side: THREE.FrontSide,
  }));
  return key;
}

/** Вертикальная полоса панельного орнамента (оранжевые ромбы/зигзаги на 9-этажке). */
function addOrnamentStrip(ctx, style, along) {
  const height = ctx.floors * FLOOR_HEIGHT - 2;
  if (!(height > 2)) return;
  const key = ornamentKeyFor(ctx.sink, style.ornament);
  if (!key) return;
  const geometry = new THREE.PlaneGeometry(ORNAMENT_WIDTH, height);
  const uv = geometry.attributes.uv;
  if (uv) {
    // текстура 2:1 (canvas 256×512) тайлится по вертикали: не растягиваем ромбы на 25 м
    const repeats = Math.max(1, Math.round(height / ORNAMENT_TILE_HEIGHT));
    for (let i = 0; i < uv.count; i += 1) uv.setY(i, uv.getY(i) * repeats);
    uv.needsUpdate = true;
  }
  const bottom = ctx.baseY + 1.6;
  ctx.sink.push(key, place(geometry, ctx.facade, along, bottom + height / 2, 0.08), null);
}

/** Canvas-атлас белых табличек с номером дома и синей окантовкой. */
function makePlaqueAtlas(addresses) {
  if (typeof document === 'undefined') return null;
  const rows = Math.max(1, Math.ceil(addresses.length / PLAQUE_COLS));
  const canvas = document.createElement('canvas');
  canvas.width = PLAQUE_COLS * PLAQUE_CELL_W;
  canvas.height = rows * PLAQUE_CELL_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#f4f3ee';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  addresses.forEach((address, index) => {
    const col = index % PLAQUE_COLS;
    const row = Math.floor(index / PLAQUE_COLS);
    const x = col * PLAQUE_CELL_W;
    const y = row * PLAQUE_CELL_H;
    ctx.fillStyle = '#fbfaf5';
    ctx.fillRect(x + 2, y + 2, PLAQUE_CELL_W - 4, PLAQUE_CELL_H - 4);
    ctx.strokeStyle = '#1f4a8a';
    ctx.lineWidth = 5;
    ctx.strokeRect(x + 7, y + 7, PLAQUE_CELL_W - 14, PLAQUE_CELL_H - 14);
    const text = String(address || '').trim() || '—';
    let size = 34;
    ctx.font = `700 ${size}px Arial, sans-serif`;
    while (ctx.measureText(text).width > PLAQUE_CELL_W - 26 && size > 16) {
      size -= 2;
      ctx.font = `700 ${size}px Arial, sans-serif`;
    }
    ctx.fillStyle = '#1f4a8a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + PLAQUE_CELL_W / 2, y + PLAQUE_CELL_H / 2 + 1);
  });
  return { texture: canvasTexture(canvas), rows, columns: PLAQUE_COLS };
}

function applyPlaqueUv(geometry, atlas, index) {
  const uv = geometry.attributes.uv;
  if (!uv) return;
  const col = index % atlas.columns;
  const row = Math.floor(index / atlas.columns);
  const insetU = 0.02;
  const insetV = 0.04;
  const u0 = (col + insetU) / atlas.columns;
  const u1 = (col + 1 - insetU) / atlas.columns;
  const v1 = 1 - (row + insetV) / atlas.rows;
  const v0 = 1 - (row + 1 - insetV) / atlas.rows;
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  }
  uv.needsUpdate = true;
}

function addPlaque(ctx, along, y) {
  if (!ctx.plaqueAtlas) return;
  const clamped = clamp(along, -ctx.length / 2 + 0.45, ctx.length / 2 - 0.45);
  const geometry = new THREE.PlaneGeometry(PLAQUE_WIDTH, PLAQUE_HEIGHT);
  applyPlaqueUv(geometry, ctx.plaqueAtlas, ctx.plaqueIndex);
  ctx.sink.push('plaque', place(geometry, ctx.facade, clamped, y, 0.09), null);
}

/** Водосточные трубы по краям уличного фасада панельных домов. */
function addDrainpipes(ctx) {
  const height = Math.max(1.5, ctx.floors * FLOOR_HEIGHT - 0.35);
  const bottom = ctx.baseY + 0.03;
  for (const side of [-1, 1]) {
    const along = side * (ctx.length / 2 - 0.45);
    addCylinder(ctx.sink, ctx.facade, 'metal', 0.08, height, 6, along, bottom + height / 2, 0.13, null);
    addBox(ctx.sink, ctx.facade, 'metal', 0.16, 0.16, 0.3, along, bottom + height - 0.08, 0.22, null);
  }
}

/** Антенны и вентиляция на плоской крыше пары девятиэтажек. */
function addRoofAntennas(ctx) {
  const roofY = ctx.baseY + ctx.floors * FLOOR_HEIGHT;
  const base = Math.min(8, Math.max(2.5, ctx.length * 0.16));
  const scale = ctx.length > 30 ? 1 : 0.8;
  const spots = [
    { along: -base, height: 2.3 * scale },
    { along: base * 0.15, height: 1.7 * scale },
    { along: base * 0.8, height: 1.25 * scale },
  ];
  for (const spot of spots) {
    addCylinder(ctx.sink, ctx.facade, 'metal', 0.035, spot.height, 5, spot.along, roofY + 0.15 + spot.height / 2, -1.1, null);
  }
  addBox(ctx.sink, ctx.facade, 'metal', 1.5, 0.05, 0.05, -base, roofY + 0.15 + 2.3 * scale, -1.1, null);
  addBox(ctx.sink, ctx.facade, 'concrete', 0.8, 0.55, 0.8, base * 0.45, roofY + 0.29, -2.4, ctx.colors.slab);
}

/* -------------------------------------------------------------------------- */
/*  Сборка группы                                                               */
/* -------------------------------------------------------------------------- */

function createSink() {
  return {
    buckets: new Map(),
    materials: new Map(),
    push(key, geometry, color) {
      if (!geometry) return;
      let bucket = this.buckets.get(key);
      if (!bucket) {
        bucket = { geometries: [], colors: [], vertexColors: VERTEX_COLOR_KEYS.has(key) };
        this.buckets.set(key, bucket);
      }
      bucket.geometries.push(geometry);
      bucket.colors.push(color || null);
    },
  };
}

function createBaseMaterials(sink) {
  sink.materials.set('concrete', new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 0.9, metalness: 0.02,
  }));
  sink.materials.set('metal', new THREE.MeshStandardMaterial({
    color: 0x7d8388, roughness: 0.5, metalness: 0.5,
  }));
  sink.materials.set('frame', new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 0.62, metalness: 0.08,
  }));
  sink.materials.set('glass', new THREE.MeshStandardMaterial({
    color: 0x9db7c4, transparent: true, opacity: 0.35, roughness: 0.14, metalness: 0.25, depthWrite: false,
  }));
  sink.materials.set('shopglass', new THREE.MeshStandardMaterial({
    color: 0x27343c, transparent: true, opacity: 0.55, roughness: 0.2, metalness: 0.4, depthWrite: false,
  }));
  sink.materials.set('door', new THREE.MeshStandardMaterial({
    color: 0x2f353a, roughness: 0.65, metalness: 0.12,
  }));
}

/** Сливает накопленные геометрии по материалам и добавляет в группу готовые меши. */
function commitSink(sink, group) {
  let drawCalls = 0;
  let triangles = 0;
  for (const [key, bucket] of sink.buckets) {
    const material = sink.materials.get(key);
    if (!material || bucket.geometries.length === 0) continue;
    const merged = mergeGeometries(bucket.geometries);
    if (!merged || !merged.attributes.position) continue;
    if (bucket.vertexColors) {
      const count = merged.attributes.position.count;
      const colors = new Float32Array(count * 3);
      let offset = 0;
      for (let i = 0; i < bucket.geometries.length; i += 1) {
        const geometryCount = bucket.geometries[i].attributes.position.count;
        const color = bucket.colors[i] || new THREE.Color(0xffffff);
        for (let vertex = 0; vertex < geometryCount; vertex += 1) {
          const target = (offset + vertex) * 3;
          colors[target] = color.r;
          colors[target + 1] = color.g;
          colors[target + 2] = color.b;
        }
        offset += geometryCount;
      }
      merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = `moto-${key.replace(':', '-')}`;
    mesh.castShadow = CAST_SHADOW_KEYS.has(key);
    mesh.receiveShadow = false;
    group.add(mesh);
    drawCalls += 1;
    triangles += merged.index ? merged.index.count / 3 : merged.attributes.position.count / 3;
  }
  return { drawCalls, triangles: Math.round(triangles) };
}

/**
 * Строит детализацию домов улицы.
 * @returns {THREE.Group}
 */
export function buildMotoBuildings({ buildings = [], pads = [], chain, terrain, config } = {}) {
  const group = new THREE.Group();
  group.name = 'moto-buildings';
  if (!chain || !Array.isArray(buildings) || buildings.length === 0) return group;
  const styles = resolveBuildingStyles(config);
  if (styles.size === 0) return group;

  const padByBuilding = new Map();
  for (const pad of Array.isArray(pads) ? pads : []) {
    if (pad && pad.building) padByBuilding.set(pad.building, pad);
  }
  const sampleHeight = (x, z) => (terrain && typeof terrain.sampleHeight === 'function' ? terrain.sampleHeight(x, z) : 0);

  // отбор реальных домов улицы, для которых есть параметры детализации
  const records = [];
  const usedBuildings = new Set();
  const styleFitsFloors = (style, floors) => {
    const kind = String(style?.kind || '').toLowerCase();
    if (kind === 'panel9') return floors >= 7;
    if (kind === 'panel5' || kind === 'brick5') return floors >= 4 && floors <= 6;
    if (kind.startsWith('shop')) return floors <= 3;
    return true;
  };
  for (const building of buildings) {
    if (!building || typeof building !== 'object') continue;
    if (!Array.isArray(building.p) || building.p.length < 3) continue;
    if (!STREET_RE.test(String(building.st || ''))) continue;
    const style = styles.get(normalizeAddress(building.hn));
    if (!style) continue;
    // у адресов-дублей (51, 63, 70) на панельном корпусе и хозблоке стиль выбирается по этажности
    if (!styleFitsFloors(style, resolveFloors(building, style.kind))) continue;
    const facing = streetFacing(building, chain);
    if (!facing || !Number.isFinite(facing.distance) || facing.distance >= MAX_FACADE_DISTANCE) continue;
    const facade = pickFacade(building, chain, facing);
    if (!facade || !facade.edge || facade.edge.length < MIN_FACADE_LENGTH) continue;
    usedBuildings.add(building);
    records.push({ building, style, facade });
  }

  // дополнительные корпуса без своего адреса в конфиге (например, 9-этажка 63
  // при 1-этажном рынке по тому же адресу): привязка по координатам
  for (const extra of Array.isArray(config?.extraBuildings) ? config.extraBuildings : []) {
    if (!Number.isFinite(extra?.x) || !Number.isFinite(extra?.z)) continue;
    let candidate = null;
    for (const building of buildings) {
      if (!building || !Array.isArray(building.p) || building.p.length < 3 || usedBuildings.has(building)) continue;
      const floors = resolveFloors(building, extra.kind);
      if (!styleFitsFloors(extra, floors)) continue;
      const cx = building.p.reduce((sum, point) => sum + point[0], 0) / building.p.length;
      const cz = building.p.reduce((sum, point) => sum + point[1], 0) / building.p.length;
      const distance = Math.hypot(cx - extra.x, cz - extra.z);
      const radius = Number(extra.radius) || 20;
      if (distance > radius) continue;
      if (!candidate || distance < candidate.distance) candidate = { building, distance };
    }
    if (!candidate) continue;
    const facing = streetFacing(candidate.building, chain);
    if (!facing || facing.distance >= MAX_FACADE_DISTANCE) continue;
    const facade = pickFacade(candidate.building, chain, facing);
    if (!facade || !facade.edge || facade.edge.length < MIN_FACADE_LENGTH) continue;
    usedBuildings.add(candidate.building);
    records.push({ building: candidate.building, style: extra, facade });
  }
  if (records.length === 0) return group;

  const sink = createSink();
  createBaseMaterials(sink);
  const plaqueAtlas = makePlaqueAtlas(records.map((record) => record.building.hn));
  if (plaqueAtlas) {
    sink.materials.set('plaque', new THREE.MeshStandardMaterial({
      map: plaqueAtlas.texture, roughness: 0.55, metalness: 0.04,
    }));
  }

  let antennasLeft = 2;
  let processed = 0;

  records.forEach((record, index) => {
    const { building, style, facade } = record;
    const kind = String(style.kind || '').toLowerCase();
    const floors = resolveFloors(building, kind);
    const pad = padByBuilding.get(building);
    const center = facade.center || [facade.edge.mx, facade.edge.mz];
    const baseY = pad && Number.isFinite(pad.padY) ? pad.padY : sampleHeight(center[0], center[1]);
    if (!Number.isFinite(baseY)) return;

    const anchor = facadePoint(facade.edge, 0, 0);
    const wallColor = new THREE.Color(hexColor(style.wall, 0xd8d1c2));
    const isShop = kind === 'shop1' || kind === 'shop2' || kind.includes('shop');
    const isPanel5 = kind === 'panel5';
    const isPanel9 = kind === 'panel9';
    const glazed = isPanel9 || (isShop && Boolean(style.balconies));
    const ctx = {
      sink,
      facade: {
        anchorX: anchor.x,
        anchorZ: anchor.z,
        angle: Number.isFinite(facade.edge.angle) ? facade.edge.angle : Math.atan2(facade.edge.nx, facade.edge.nz),
      },
      baseY,
      floors,
      length: facade.edge.length,
      colors: {
        slab: lighten(wallColor, 0.52),
        rail: lighten(wallColor, 0.64),
        frame: lighten(wallColor, 0.8),
        trim: lighten(wallColor, 0.7),
      },
      plaqueAtlas,
      plaqueIndex: index,
    };

    const house = normalizeAddress(building.hn);
    if(['54а','56а'].includes(house)){
      addPlaque(ctx,ctx.length/2-.65,baseY+2.35);
      addDrainpipes(ctx);
      processed++;
      return;
    }
    // The address elevation already includes the glazed bays and courtyard entries.
    if (['46','51','49','48'].includes(house) && floors>=5) {
      addPlaque(ctx,ctx.length/2-1,baseY+2.35);
      addDrainpipes(ctx);
      processed++;
      return;
    }
    if (['53а','55','57а','59'].includes(house)) {
      const points=building.p;
      const area=points.reduce((sum,[x,z],i)=>{
        const [u,v]=points[(i+1)%points.length];
        return sum+x*v-z*u;
      },0);
      points.forEach(([x,z],i)=>{
        const [u,v]=points[(i+1)%points.length];
        const length=Math.hypot(u-x,v-z);
        if(length<3) return;
        const face={anchorX:(x+u)/2,anchorZ:(z+v)/2,
          angle:Math.atan2(v-z,x-u)+(area<0?Math.PI:0)};
        const strip=(y,h,color,out=.055)=>addBox(sink,face,'frame',length,h,.12,0,baseY+y,out,new THREE.Color(color));
        if(house==='53а'){
          strip(3.12,.54,'#ac5638');
          strip(5.82,.38,'#b85c39');
          strip(5.54,.12,'#e1d3bb');
          strip(.32,.54,'#775f53');
        } else if(house==='55' && length>15){
          strip(14.64,.6,'#dac8a9');
          const count=Math.floor(length/.84);
          for(let j=0;j<count;j++){
            const along=(j+.5-count/2)*.84;
            addBox(sink,face,'frame',.34,.34,.07,along,baseY+14.64,.15,new THREE.Color('#b55331'),Math.PI/4);
            addBox(sink,face,'frame',.13,.13,.04,along,baseY+14.64,.2,new THREE.Color('#eddcc5'),Math.PI/4);
          }
        } else if(house==='57а'){
          strip(5.84,.32,'#d7cdb5');
          strip(3.02,.52,'#e24919',.14);
          strip(.32,.56,'#908775');
        } else if(house==='59'){
          strip(.36,.68,'#59634a');
        }
      });
    }
    if (kind === 'brick5') {
      // Match the six window bays per repeat in the address elevation.
      const count = 6 * Math.max(1, Math.round(ctx.length / 18));
      const bay = ctx.length / count;
      const box = (w,h,d,x,y,z,color) => addBox(sink,ctx.facade,'frame',w,h,d,x,baseY+y,z,new THREE.Color(color));
      box(ctx.length,.16,.36,0,15,.12,'#665448');
      for (let i=0;i<count;i++) {
        const x = (i+.5)*bay-ctx.length/2;
        if (i%6===2) {
          const yellow=style.reference===615;
          box(yellow?3.15:2.35,.16,1.58,x,2.58,.74,yellow?'#827873':'#49433e');
          if(yellow){
            for(const sign of [-1,1]) box(.14,2.35,.32,x+sign*1.38,1.23,1.21,'#eee4d0');
            box(3.16,.22,.11,x,2.52,1.55,'#decbae');
          }
          for (let j=0;j<3;j++) box(2.1,.105,1.4-j*.35,x,.052+j*.105,.7-j*.175,'#a49d90');
          for (const sign of [-1,1]) {
            for(const z of [.33,1.21]) box(.05,.96,.05,x+sign*.97,.61,z,'#646568');
            box(.055,.055,1.42,x+sign*.97,1.1,.72,'#707273');
          }
        }
        if (style.reference===615 ? ![0,1,4].includes(i%6) : i%3!==1) continue;
        const width=bay*.95;
        for(let level=1;level<floors;level++) {
          const y=level*3;
          box(width,.14,1.04,x,y+.08,.49,'#b4aea1');
          const variant=(i*7+level*5+style.reference)%9;
          if(variant===0) { addPanelBalcony(ctx,x,level+1); continue; }
          const frame=variant===3?'#765844':'#e2dfd5';
          const panels=style.reference===615
            ? ['#d3b572','#e3d6c1','#b5b4ac','#a99276','#eeeae2','#c9aa72']
            : ['#a3a29a','#c8c8bd','#a7b2b7','#766054','#dddcd6','#9a9d97'];
          const panel=panels[variant%6];
          box(width,.9,.09,x,y+.58,.99,panel);
          box(width,.095,.99,x,y+2.84,.49,'#b2aea6');
          for(const side of [-1,1]) box(.075,2.71,1,x+side*width*.49,y+1.49,.5,panel);
          addPlane(sink,ctx.facade,'glass',width,1.78,x,baseY+y+1.92,1.01);
          for(let j=0;j<=4;j++) box(.045,1.82,.06,x+width*(j/4-.5),y+1.92,1.045,frame);
          for(const h of [1.04,2.36,2.8]) box(width,.052,.065,x,y+h,1.046,frame);
        }
      }
      addDrainpipes(ctx);
      addPlaque(ctx,(2.5-count/2)*bay+1.3,baseY+2.1);
      processed++;
      return;
    }
    if (isShop && style.signBand && style.kind==='shop2') {
      addBox(sink,ctx.facade,'frame',ctx.length,.28,.7,0,baseY+2.98,.32,new THREE.Color(style.signBand));
    }
    // 1. оси балконов / лоджий
    let balconyPositions = glazed
      ? axisPositions(ctx.length, BALCONY_STEP_9, 1.25)
      : (isPanel5 ? axisPositions(ctx.length, BALCONY_STEP_5, 1.25) : []);

    // 2. орнамент: 2 полосы по краям секций (1/4 и 3/4 фасада); балконы уступают полосам
    let ornamentPositions = [];
    if (style.ornament && floors >= 5 && ctx.length >= 10) {
      const quarter = [-ctx.length / 4, ctx.length / 4];
      const filtered = filterAround(balconyPositions, quarter, ORNAMENT_CLEARANCE);
      if (filtered.length >= Math.min(2, balconyPositions.length)) {
        ornamentPositions = quarter;
        balconyPositions = filtered;
      } else {
        const edges = [-(ctx.length / 2 - 1.0), ctx.length / 2 - 1.0];
        const edgeFiltered = filterAround(balconyPositions, edges, ORNAMENT_CLEARANCE);
        if (edgeFiltered.length >= Math.min(2, balconyPositions.length)) {
          ornamentPositions = edges;
          balconyPositions = edgeFiltered;
        }
      }
    }

    // 3. вход: витрины у магазинов, козырёк с крыльцом у панельных домов
    if (isShop) {
      const doorAlong = addStorefronts(ctx);
      addPlaque(ctx, doorAlong, baseY + 2.55);
    } else {
      const entrances = ctx.length >= 26 ? [-ctx.length * 0.18, ctx.length * 0.18] : [0];
      for (const along of entrances) addEntrance(ctx, along);
      addPlaque(ctx, entrances[0] + 0.98, baseY + 2.4);
    }

    // 4. балконы или остеклённые лоджии
    if (glazed) {
      for (const along of balconyPositions) {
        for (let floor = 2; floor <= floors; floor += 1) addGlazedLoggia(ctx, along, floor);
      }
    } else if (isPanel5) {
      for (const along of balconyPositions) {
        for (let floor = 2; floor <= floors; floor += 1) addPanelBalcony(ctx, along, floor);
      }
    }

    // 5. панельный орнамент девятиэтажек
    if (ornamentPositions.length) {
      for (const along of ornamentPositions) addOrnamentStrip(ctx, style, along);
    }

    // 6. водосточные трубы и антенны
    if (isPanel5 || isPanel9) addDrainpipes(ctx);
    if (isPanel9 && floors >= 9 && antennasLeft > 0) {
      addRoofAntennas(ctx);
      antennasLeft -= 1;
    }

    processed += 1;
  });

  const stats = commitSink(sink, group);
  group.userData = { buildings: processed, drawCalls: stats.drawCalls, triangles: stats.triangles };
  return group;
}
