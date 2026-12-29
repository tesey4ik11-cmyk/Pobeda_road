import { southProfile,commercialSide,southSigns } from './moto-south.js?v=2026-12-29-28';
import { elevation } from './elevation.js?v=2026-12-29-28';
import { dominantFacadeEdge, isBlankFacadeEdge, facadeBayCount } from './facade-layout.js?v=2026-12-29-28';
import { spatialMesh, spatialInstances } from '../graphics/spatial-batches.js?v=2026-12-29-28';
import { isVictoryAvenue } from './avenue-layout.js?v=2026-12-29-28';
/** Здания города: фото-фасады с нарисованными окнами, входы, крыши, коллайдеры. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { polygonBounds, polygonCentroid, pointInPolygon } from '../core/utils.js?v=2026-12-29-28';

/** Единая высота этажа, м. Этажность берём из данных (f), иначе round(h / 3). */
export const FLOOR_HEIGHT = 3.0;
/** Горизонтальный период текстуры фасада, м: окна и двери стоят ровным шагом. */
const FACADE_TILE = 6.0;
/** Тёмный цоколь внизу первого этажа, м (нарисован в текстуре полосы ground). */
const PLINTH_HEIGHT = 0.8;
/** Насколько низ стены уходит ниже минимальной отметки рельефа под домом, м. */
const BASE_SINK = 0.45;
/** «Юбка» фундамента ниже цоколя: закрывает щели на склонах, м. */
const FOUNDATION_DEPTH = 1.0;
/**
 * Профили крыш.
 * historic — крутая двускатная/вальмовая крыша исторических домов;
 * low — пологий «магазинный» скат для советских/каменных кварталов (без «избы»).
 */
const ROOF_HISTORIC = { pitch: 0.34, minHeight: 1.0, maxHeight: 2.9, eaveMin: 0.5, eaveMax: 0.7 };
const ROOF_LOW = { pitch: 0.16, minHeight: 0.7, maxHeight: 1.6, eaveMin: 0.42, eaveMax: 0.58 };
/** Плоская крыша с парапетом — для домов от 4 этажей и советских 3-этажек. */
const PARAPET_HEIGHT = 0.7;
const PARAPET_THICKNESS = 0.2;
/** Затемнение вершинного цвета фундамента (в долях яркости стены). */
const FOUNDATION_TINT = 0.55;
/** Радиус тени/карниза между этажами в текстуре, м. */
const TOP_LINE_HEIGHT = 0.09;

/* ---------- зонирование застройки ---------- */

/** Контрольная точка Борисоглебской стороны (мини-вокзал на пр. 50-летия Победы). */
const BORISO_ANCHOR = [-963.8, 500.4];
/** Старые деревянные улицы (по панорамам — историческая малоэтажная застройка). */
const WOOD_STREETS = [
  'соборная', 'луначарского', 'шитова', 'донская', 'благовещенская', 'романовская',
  'ярославская', 'волжская набережная', 'крестовоздвиженская', '2-я овражья',
  'первомайская', 'покровская', 'купоросный', 'осипенко',
];

const WINDOW_STYLES = {
  brick: {
    base: '#8f5b45',
    plinth: '#4a4038',
    frame: '#efe4cf',
    glassTop: '#aec7d2',
    glassBottom: '#5f7d89',
    sill: '#d8cbb4',
    doorColor: '#4a3526',
    doorFrame: '#d9cbb2',
    arch: true,
    /** окна первого/верхних этажей, м */
    window: { width: 1.15, sill: 1.0, height: 1.3 },
  },
  panel: {
    base: '#a5a29a',
    plinth: '#55534e',
    frame: '#e6e3da',
    glassTop: '#b9ced8',
    glassBottom: '#6f8d99',
    sill: '#a8a59c',
    doorColor: '#3a4046',
    doorFrame: '#c9c6bc',
    balcony: true,
    window: { width: 1.5, sill: 0.85, height: 1.45 },
  },
  plaster: {
    base: '#cfc0a4',
    plinth: '#5a5145',
    frame: '#f2ead8',
    glassTop: '#b3c9d2',
    glassBottom: '#6b8794',
    sill: '#c9b99e',
    doorColor: '#5a4030',
    doorFrame: '#e3d6bd',
    window: { width: 1.35, sill: 0.9, height: 1.5 },
  },
  metal: {
    base: '#8a8f92',
    plinth: '#4f5152',
    frame: '#b9bcbc',
    glassTop: '#a9bdc6',
    glassBottom: '#63797f',
    sill: '#8f9392',
    doorColor: '#4a4f52',
    doorFrame: '#a7aaab',
    industrial: true,
    window: { width: 1.9, sill: 0.8, height: 1.4 },
  },
  wood: {
    base: '#8d6a4b',
    plinth: '#43352a',
    frame: '#f6eddb',
    glassTop: '#a9c0c9',
    glassBottom: '#5c7681',
    sill: '#c9ae8c',
    doorColor: '#4f3826',
    doorFrame: '#e8dcc4',
    carved: true,
    window: { width: 1.25, sill: 0.95, height: 1.45 },
  },
};

/** Детерминированный псевдослучайный «шум» для разброса крыш и материалов. */
function noise01(x, z, salt = 0) {
  const value = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return value - Math.floor(value);
}

function loadImage(url) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

/**
 * Рисует один тайл фасада: 6 м по ширине и ровно 1 этаж (3 м) по высоте.
 * При целом числе тайлов окна не обрезаются сверху, а карниз/цоколь стоят на месте.
 */
function paintFacade(baseImage, style, { ground = false, shop = false } = {}) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const sx = size / FACADE_TILE; // пикселей на метр по горизонтали
  const sy = size / FLOOR_HEIGHT; // пикселей на метр по вертикали
  const X = (meters) => meters * sx;
  const Y = (meters) => size - meters * sy; // Y(0) — низ тайла (пол), Y(3) — верх
  /** Прямоугольник в метрах от пола: x, низ, ширина, высота. */
  const box = (x, bottom, width, height, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(X(x), Y(bottom + height), X(width), height * sy);
  };
  const win = style.window;

  if (baseImage) {
    ctx.drawImage(baseImage, 0, 0, size, size);
  } else {
    ctx.fillStyle = style.base;
    ctx.fillRect(0, 0, size, size);
  }
  // лёгкая патина: тень у пола и под карнизом
  const gradient = ctx.createLinearGradient(0, 0, 0, size);
  gradient.addColorStop(0, 'rgba(0,0,0,0.16)');
  gradient.addColorStop(0.22, 'rgba(0,0,0,0)');
  gradient.addColorStop(0.8, 'rgba(0,0,0,0)');
  gradient.addColorStop(1, 'rgba(0,0,0,0.2)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  /** Окно: центр по X в метрах, ширина/высота в метрах, низ (подоконник) в метрах. */
  const drawWindow = (center, width, sill, height, allowBalcony = true) => {
    const left = X(center - width / 2);
    const top = Y(sill + height);
    const wpx = width * sx;
    const hpx = height * sy;
    const frame = style.carved ? 0.1 * sx : 0.065 * sx;

    // тень проёма
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fillRect(left - frame - 4, top - frame - 4, wpx + 2 * frame + 8, hpx + 2 * frame + 8);
    // рама
    ctx.fillStyle = style.frame;
    ctx.fillRect(left - frame, top - frame, wpx + 2 * frame, hpx + 2 * frame);
    // стекло
    const glass = ctx.createLinearGradient(left, top, left + wpx, top + hpx);
    glass.addColorStop(0, style.glassTop);
    glass.addColorStop(1, style.glassBottom);
    ctx.fillStyle = glass;
    ctx.fillRect(left, top, wpx, hpx);
    // блик неба
    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    ctx.beginPath();
    ctx.moveTo(left + wpx * 0.06, top + hpx * 0.08);
    ctx.lineTo(left + wpx * 0.52, top + hpx * 0.08);
    ctx.lineTo(left + wpx * 0.28, top + hpx * 0.92);
    ctx.lineTo(left + wpx * 0.06, top + hpx * 0.92);
    ctx.closePath();
    ctx.fill();
    // переплёт
    ctx.fillStyle = style.frame;
    ctx.fillRect(left + wpx / 2 - 2, top, 4, hpx);
    ctx.fillRect(left, top + hpx * 0.45 - 2, wpx, 4);
    // подоконник
    ctx.fillStyle = style.sill;
    ctx.fillRect(left - frame - 5, top + hpx + frame, wpx + 2 * frame + 10, 0.05 * sy);

    if (style.arch) {
      const frameMeters = frame / sx;
      // арка не должна обрезаться верхней кромкой тайла
      const fitted = Math.min(width / 2 + frameMeters, FLOOR_HEIGHT * 0.92 - (sill + height + frameMeters));
      const radius = Math.max(0, fitted) * sx;
      // наличник арки
      ctx.fillStyle = style.frame;
      ctx.beginPath();
      ctx.arc(left + wpx / 2, top - frame, radius, Math.PI, 0);
      ctx.fill();
      // стекло арки
      ctx.fillStyle = style.glassTop;
      ctx.beginPath();
      ctx.arc(left + wpx / 2, top - frame, Math.max(0, radius - 0.07 * sx), Math.PI, 0);
      ctx.fill();
    }
    if (style.carved) {
      // белый наличник с резным очельем
      ctx.strokeStyle = 'rgba(250,244,230,0.85)';
      ctx.lineWidth = 3;
      ctx.strokeRect(left - frame - 6, top - frame - 6, wpx + 2 * frame + 12, hpx + 2 * frame + 12);
      ctx.fillStyle = style.frame;
      ctx.beginPath();
      ctx.moveTo(left - frame - 10, top - frame - 10);
      ctx.lineTo(left + wpx / 2, top - frame - 0.26 * sy);
      ctx.lineTo(left + wpx + frame + 10, top - frame - 10);
      ctx.closePath();
      ctx.fill();
      // «серьги» по бокам наличника
      ctx.fillRect(left - frame - 10, top - frame - 10, 6, hpx * 0.42);
      ctx.fillRect(left + wpx + frame + 4, top - frame - 10, 6, hpx * 0.42);
    }
    if (style.industrial) {
      ctx.strokeStyle = 'rgba(70,74,76,0.7)';
      ctx.lineWidth = 3;
      for (let bar = 14; bar < wpx; bar += 18) {
        ctx.beginPath();
        ctx.moveTo(left + bar, top);
        ctx.lineTo(left + bar, top + hpx);
        ctx.stroke();
      }
    }
    if (style.balcony && allowBalcony) {
      // балкон под окном (панельные дома)
      const railY = top + hpx;
      ctx.fillStyle = 'rgba(90,95,95,0.55)';
      ctx.fillRect(left - 0.16 * sx, railY + 0.05 * sy, wpx + 0.32 * sx, 0.42 * sy);
      ctx.fillStyle = '#cfccc2';
      ctx.fillRect(left - 0.2 * sx, railY + 0.03 * sy, wpx + 0.4 * sx, 0.06 * sy);
      ctx.fillStyle = '#d8d4ca';
      ctx.fillRect(left - 0.2 * sx, railY + 0.45 * sy, wpx + 0.4 * sx, 0.05 * sy);
    }
  };

  if (ground && shop) {
    // первый этаж-магазин: широкие витрины, вывеска, вход с улицы
    box(0, 0, FACADE_TILE, PLINTH_HEIGHT, style.plinth);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let stone = 0.16; stone < PLINTH_HEIGHT; stone += 0.26) {
      ctx.fillRect(0, Y(stone), size, 1.5);
    }
    box(0.25, 2.55, FACADE_TILE - 0.5, 0.34, '#232a26');
    box(0.3, 2.58, FACADE_TILE - 0.6, 0.06, 'rgba(201,168,106,0.75)');
    const shopWidth = 1.85;
    const shopHeight = 1.55;
    const shopSill = PLINTH_HEIGHT + 0.35;
    for (const center of [FACADE_TILE * 0.24, FACADE_TILE * 0.76]) {
      const left = X(center - shopWidth / 2);
      const top = Y(shopSill + shopHeight);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(left - 5, top - 5, shopWidth * sx + 10, shopHeight * sy + 10);
      ctx.fillStyle = '#d8d2c2';
      ctx.fillRect(left - 2, top - 2, shopWidth * sx + 4, shopHeight * sy + 4);
      const glass = ctx.createLinearGradient(left, top, left + shopWidth * sx, top + shopHeight * sy);
      glass.addColorStop(0, 'rgba(170,196,208,0.95)');
      glass.addColorStop(1, 'rgba(70,96,108,0.95)');
      ctx.fillStyle = glass;
      ctx.fillRect(left, top, shopWidth * sx, shopHeight * sy);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.moveTo(left + 6, top + 8);
      ctx.lineTo(left + shopWidth * sx * 0.55, top + 8);
      ctx.lineTo(left + shopWidth * sx * 0.3, top + shopHeight * sy - 8);
      ctx.lineTo(left + 6, top + shopHeight * sy - 8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,60,55,0.7)';
      ctx.lineWidth = 3;
      ctx.strokeRect(left, top, shopWidth * sx, shopHeight * sy);
      ctx.fillStyle = 'rgba(120,90,60,0.5)';
      for (let item = 0; item < 4; item += 1) {
        ctx.fillRect(left + 12 + item * (shopWidth * sx / 4.4), top + shopHeight * sy - 40, 16, 26);
      }
    }
    const shopDoorWidth = 1.1;
    const shopDoorHeight = 2.15;
    const shopDoorCenter = FACADE_TILE / 2;
    box(shopDoorCenter - shopDoorWidth / 2 - 0.1, PLINTH_HEIGHT - 0.05, shopDoorWidth + 0.2, shopDoorHeight + 0.15, '#3a3a35');
    box(shopDoorCenter - shopDoorWidth / 2, PLINTH_HEIGHT, shopDoorWidth, shopDoorHeight, '#4d5457');
    const shopDoorLeft = X(shopDoorCenter - shopDoorWidth / 2);
    const shopDoorTop = Y(PLINTH_HEIGHT + shopDoorHeight);
    ctx.fillStyle = 'rgba(170,196,208,0.8)';
    ctx.fillRect(shopDoorLeft + 8, shopDoorTop + 10, shopDoorWidth * sx - 16, shopDoorHeight * sy * 0.55);
    ctx.strokeStyle = 'rgba(220,214,200,0.8)';
    ctx.lineWidth = 3;
    ctx.strokeRect(shopDoorLeft, shopDoorTop, shopDoorWidth * sx, shopDoorHeight * sy);
  } else if (ground) {
    // тёмный цоколь по всей ширине тайла
    box(0, 0, FACADE_TILE, PLINTH_HEIGHT, style.plinth);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let stone = 0.16; stone < PLINTH_HEIGHT; stone += 0.26) {
      ctx.fillRect(0, Y(stone), size, 1.5);
    }
    box(0, PLINTH_HEIGHT - 0.05, FACADE_TILE, 0.05, 'rgba(220,210,190,0.35)');

    const doorWidth = 1.15;
    const doorHeight = 1.9;
    const doorCenter = FACADE_TILE / 2;
    // ступени перед входом
    box(doorCenter - doorWidth / 2 - 0.3, 0.42, doorWidth + 0.6, 0.2, '#8f897d');
    box(doorCenter - doorWidth / 2 - 0.2, 0.6, doorWidth + 0.4, 0.2, '#a19b8e');
    // дверная коробка
    box(doorCenter - doorWidth / 2 - 0.1, PLINTH_HEIGHT - 0.05, doorWidth + 0.2, doorHeight + 0.15, style.doorFrame);
    // полотно двери
    box(doorCenter - doorWidth / 2, PLINTH_HEIGHT, doorWidth, doorHeight, style.doorColor);
    // филёнки и стекло
    const doorLeft = X(doorCenter - doorWidth / 2);
    const doorTop = Y(PLINTH_HEIGHT + doorHeight);
    const doorWpx = doorWidth * sx;
    const doorHpx = doorHeight * sy;
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 3;
    ctx.strokeRect(doorLeft + 8, doorTop + 10, doorWpx - 16, doorHpx * 0.32);
    ctx.strokeRect(doorLeft + 8, doorTop + doorHpx * 0.48, doorWpx - 16, doorHpx * 0.44);
    ctx.fillStyle = 'rgba(150,180,195,0.55)';
    ctx.fillRect(doorLeft + 10, doorTop + 14, doorWpx - 20, doorHpx * 0.16);
    // козырёк над входом
    ctx.fillStyle = 'rgba(48,42,34,0.92)';
    ctx.beginPath();
    ctx.moveTo(X(doorCenter - doorWidth / 2 - 0.3), Y(2.99));
    ctx.lineTo(X(doorCenter + doorWidth / 2 + 0.3), Y(2.99));
    ctx.lineTo(X(doorCenter + doorWidth / 2 + 0.18), Y(2.78));
    ctx.lineTo(X(doorCenter - doorWidth / 2 - 0.18), Y(2.78));
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,235,200,0.2)';
    ctx.fillRect(X(doorCenter - doorWidth / 2 - 0.28), Y(2.99), X(doorWidth + 0.56), 3);

    // окна первого этажа по бокам от входа — в тех же осях, что и наверху
    const groundWidth = Math.min(win.width, 1.3);
    for (const center of [FACADE_TILE * 0.25, FACADE_TILE * 0.75]) {
      drawWindow(center, groundWidth, Math.max(win.sill, PLINTH_HEIGHT + 0.25), win.height, false);
    }
  } else {
    // верхние этажи: два окна на тайл
    for (const center of [FACADE_TILE * 0.25, FACADE_TILE * 0.75]) {
      drawWindow(center, win.width, win.sill, win.height);
    }
  }

  // межэтажная линия / тень под карнизом
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fillRect(0, 0, size, Math.max(2, TOP_LINE_HEIGHT * sy));
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(0, TOP_LINE_HEIGHT * sy, size, Math.max(1, 0.015 * sy));
  return canvas;
}

/** Готовит материалы фасадов и первых этажей (фото + рисунок). */
export async function createFacadeMaterials(renderer, texturesRoot = 'assets/textures') {
  const photoFiles = {
    brick: 'photo_brick_red.jpg',
    panel: 'photo_panel.jpg',
    plaster: 'photo_plaster.jpg',
    metal: 'photo_panel.jpg',
    wood: 'photo_wood.jpg',
  };
  const fallbackFiles = {
    brick: 'building_brick.jpg',
    panel: 'building_panel.jpg',
    plaster: 'building_plaster.jpg',
    metal: 'building_metal.jpg',
    wood: 'building_plaster.jpg',
  };
  const materials = { upper: {}, ground: {}, shop: {} };
  const make = (rendererRef, image, style, options) => {
    const canvas = paintFacade(image, style, options);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(8, rendererRef.capabilities.getMaxAnisotropy());
    texture.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({
      map: texture,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.03,
    });
  };
  for (const key of Object.keys(WINDOW_STYLES)) {
    let image = await loadImage(`${texturesRoot}/${photoFiles[key]}`);
    if (!image) image = await loadImage(`${texturesRoot}/${fallbackFiles[key]}`);
    const style = WINDOW_STYLES[key];
    materials.upper[key] = make(renderer, image, style, {});
    materials.ground[key] = make(renderer, image, style, { ground: true });
    materials.shop[key] = make(renderer, image, style, { ground: true, shop: true });
  }
  const roofImage = await loadImage(`${texturesRoot}/roof.jpg`);
  let roofMaterial;
  if (roofImage) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    canvas.getContext('2d').drawImage(roofImage, 0, 0, 256, 256);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    roofMaterial = new THREE.MeshStandardMaterial({
      map: texture,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.04,
      side: THREE.DoubleSide,
      // мягкая подсветка: скаты в тени не должны читаться как чёрные пятна
      emissive: new THREE.Color(0x3a322b),
      emissiveIntensity: 0.9,
    });
  } else {
    roofMaterial = new THREE.MeshStandardMaterial({
      color: 0x4a4038,
      roughness: 0.95,
      side: THREE.DoubleSide,
      emissive: new THREE.Color(0x3a322b),
      emissiveIntensity: 0.6,
    });
  }
  return { materials, roofMaterial };
}

/** Знаковая площадь полигона [[x, z], ...] (положительная — против часовой в 2D). */
function signedArea(polygon) {
  let sum = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

/**
 * Смещает контур наружу (distance > 0) или внутрь (distance < 0) с фаской углов.
 * Возвращает новый контур [[x, z], ...] либо null, если получилось вырождено.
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
  // проверка адекватности: контур не должен «вывернуться»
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

/** Главная ось полигона (направление конька) через ковариацию вершин. */
function principalAxis(polygon) {
  const [cx, cz] = polygonCentroid(polygon);
  let sxx = 0;
  let szz = 0;
  let sxz = 0;
  for (const [x, z] of polygon) {
    const dx = x - cx;
    const dz = z - cz;
    sxx += dx * dx;
    szz += dz * dz;
    sxz += dx * dz;
  }
  const angle = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  return [Math.cos(angle), Math.sin(angle)];
}

/** Кладёт в буфер четырёхугольник крыши (плоская грань + мировая UV-развёртка). */
function pushRoofQuad(data, corners, uvs, color) {
  const [p0, p1, p2, p3] = corners;
  const ux = p1[0] - p0[0];
  const uy = p1[1] - p0[1];
  const uz = p1[2] - p0[2];
  const vx = p2[0] - p0[0];
  const vy = p2[1] - p0[1];
  const vz = p2[2] - p0[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const length = Math.hypot(nx, ny, nz);
  if (length < 1e-6) return;
  nx /= length;
  ny /= length;
  nz /= length;
  const base = data.position.length / 3;
  for (let i = 0; i < 4; i += 1) {
    data.position.push(corners[i][0], corners[i][1], corners[i][2]);
    data.normal.push(nx, ny, nz);
    data.uv.push(uvs[i][0], uvs[i][1]);
    data.color.push(color[0], color[1], color[2]);
  }
  data.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/**
 * Скатная (вальмовая/двускатная) крыша: карнизное кольцо с выносом и конёк вдоль
 * главной оси дома. Карниз приподнят над стеной, конёк сжат к центроиду.
 */
function addPitchedRoof(data, polygon, topY, tint, profile = ROOF_HISTORIC, eave = 0.6) {
  const ring = offsetRing(polygon, eave);
  if (!ring) return false;
  const [cx, cz] = polygonCentroid(polygon);
  const axis = principalAxis(polygon);
  let tMin = Infinity;
  let tMax = -Infinity;
  let wMin = Infinity;
  let wMax = -Infinity;
  for (const [x, z] of ring) {
    const dx = x - cx;
    const dz = z - cz;
    const along = dx * axis[0] + dz * axis[1];
    const across = -dx * axis[1] + dz * axis[0];
    if (along < tMin) tMin = along;
    if (along > tMax) tMax = along;
    if (across < wMin) wMin = across;
    if (across > wMax) wMax = across;
  }
  const lengthSpan = tMax - tMin;
  const widthSpan = wMax - wMin;
  if (lengthSpan < 0.8 || widthSpan < 0.6) return false;
  const roofHeight = Math.min(
    profile.maxHeight,
    Math.max(profile.minHeight, widthSpan * profile.pitch),
  );
  const ridgeInset = lengthSpan * 0.22;
  const ridgeStart = tMin + ridgeInset;
  const ridgeEnd = tMax - ridgeInset;
  const eaveY = topY + 0.05;
  const ridgeY = eaveY + roofHeight;
  const apexes = ring.map(([x, z]) => {
    const dx = x - cx;
    const dz = z - cz;
    let along = dx * axis[0] + dz * axis[1];
    if (along < ridgeStart) along = ridgeStart;
    else if (along > ridgeEnd) along = ridgeEnd;
    return [cx + axis[0] * along, ridgeY, cz + axis[1] * along];
  });
  const tile = 5.0; // м на тайл текстуры кровли
  let perimeter = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (length < 0.03) continue;
    const dirX = dx / length;
    const dirZ = dz / length;
    const eaveA = [a[0], eaveY, a[1]];
    const eaveB = [b[0], eaveY, b[1]];
    const apexA = apexes[i];
    const apexB = apexes[(i + 1) % ring.length];
    const u0 = perimeter / tile;
    const u1 = (perimeter + length) / tile;
    const uA = u0 + ((apexA[0] - a[0]) * dirX + (apexA[2] - a[1]) * dirZ) / tile;
    const uB = u0 + ((apexB[0] - a[0]) * dirX + (apexB[2] - a[1]) * dirZ) / tile;
    const vRidge = roofHeight / 2.4;
    pushRoofQuad(
      data,
      [eaveA, eaveB, apexB, apexA],
      [[u0, 0], [u1, 0], [uB, vRidge], [uA, vRidge]],
      [tint[0], tint[1], tint[2]],
    );
    // лобовая доска карниза: небольшая вертикальная полоса по свесу
    const fasciaBottom = eaveY - 0.26;
    const fasciaTint = [tint[0] * 0.62, tint[1] * 0.62, tint[2] * 0.62];
    pushRoofQuad(
      data,
      [
        [a[0], fasciaBottom, a[1]],
        [b[0], fasciaBottom, b[1]],
        [b[0], eaveY + 0.02, b[1]],
        [a[0], eaveY + 0.02, a[1]],
      ],
      [[u0, 0.26 / tile], [u1, 0.26 / tile], [u1, 0], [u0, 0]],
      fasciaTint,
    );
    // подшивка свеса (потолок карниза) — чтобы снизу не было чёрной плоскости
    const soffit = [Math.min(1.5, tint[0] * 1.3), Math.min(1.5, tint[1] * 1.22), Math.min(1.5, tint[2] * 1.05)];
    const wallA = [polygon[i][0], topY, polygon[i][1]];
    const wallB = [polygon[(i + 1) % polygon.length][0], topY, polygon[(i + 1) % polygon.length][1]];
    pushRoofQuad(
      data,
      [wallA, wallB, eaveB, eaveA],
      [[u0, -eave / tile], [u1, -eave / tile], [u1, 0], [u0, 0]],
      soffit,
    );
    perimeter += length;
  }
  return true;
}

/** Плоская крыша с тонким парапетом по периметру (дома 4+ этажей). */
function addFlatRoof(data, polygon, topY, tint) {
  const inner = offsetRing(polygon, -PARAPET_THICKNESS);
  const parapetTop = topY + PARAPET_HEIGHT;
  const tile = 5.0;
  const bodyTint = [tint[0] * 0.9, tint[1] * 0.9, tint[2] * 0.9];
  const capTint = tint;
  let perimeter = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (length < 0.03) continue;
    const nx = -dz / length;
    const nz = dx / length;
    const u0 = perimeter / tile;
    const u1 = (perimeter + length) / tile;
    // наружная стенка парапета
    pushRoofQuad(
      data,
      [
        [a[0], topY, a[1]],
        [b[0], topY, b[1]],
        [b[0], parapetTop, b[1]],
        [a[0], parapetTop, a[1]],
      ],
      [[u0, 0], [u1, 0], [u1, PARAPET_HEIGHT / tile], [u0, PARAPET_HEIGHT / tile]],
      bodyTint,
    );
    if (inner) {
      const ai = inner[i];
      const bi = inner[(i + 1) % polygon.length];
      // верхняя полка парапета
      pushRoofQuad(
        data,
        [
          [a[0], parapetTop, a[1]],
          [b[0], parapetTop, b[1]],
          [bi[0], parapetTop, bi[1]],
          [ai[0], parapetTop, ai[1]],
        ],
        [[u0, 0], [u1, 0], [u1, PARAPET_THICKNESS / tile], [u0, PARAPET_THICKNESS / tile]],
        capTint,
      );
      // внутренняя стенка парапета
      pushRoofQuad(
        data,
        [
          [bi[0], topY + 0.05, bi[1]],
          [ai[0], topY + 0.05, ai[1]],
          [ai[0], parapetTop, ai[1]],
          [bi[0], parapetTop, bi[1]],
        ],
        [[u1, 0.05 / tile], [u0, 0.05 / tile], [u0, PARAPET_HEIGHT / tile], [u1, PARAPET_HEIGHT / tile]],
        bodyTint,
      );
    } else {
      // тонкая плоская полка-парапет без внутреннего контура
      pushRoofQuad(
        data,
        [
          [a[0], parapetTop, a[1]],
          [b[0], parapetTop, b[1]],
          [b[0] - nx * PARAPET_THICKNESS, parapetTop, b[1] - nz * PARAPET_THICKNESS],
          [a[0] - nx * PARAPET_THICKNESS, parapetTop, a[1] - nz * PARAPET_THICKNESS],
        ],
        [[u0, 0], [u1, 0], [u1, PARAPET_THICKNESS / tile], [u0, PARAPET_THICKNESS / tile]],
        capTint,
      );
    }
    perimeter += length;
  }
  // плоское перекрытие: триангуляция по контуру (для П-образных школ веер из центра даёт дыры)
  const contour = polygon.map(([x, z]) => new THREE.Vector2(x, z));
  let faces = [];
  try {
    faces = THREE.ShapeUtils.triangulateShape(contour, []);
  } catch (error) {
    faces = [];
  }
  const capBase = data.position.length / 3;
  for (const [x, z] of polygon) {
    data.position.push(x, topY + 0.03, z);
    data.normal.push(0, 1, 0);
    data.uv.push(x / tile, z / tile);
    data.color.push(capTint[0] * 0.85, capTint[1] * 0.85, capTint[2] * 0.85);
  }
  if (faces.length > 0) {
    for (const triangle of faces) {
      data.index.push(capBase + triangle[0], capBase + triangle[2], capBase + triangle[1]);
    }
  } else {
    for (let i = 0; i < polygon.length; i += 1) {
      data.index.push(capBase, capBase + ((i + 1) % polygon.length), capBase + i);
    }
  }
  return true;
}

/** Этажность дома: f из данных, иначе round(h / FLOOR_HEIGHT); 1..10. */
function resolveFloors(building) {
  const floors = Number(building?.f);
  if (Number.isFinite(floors) && floors > 0) return Math.max(1, Math.min(10, Math.round(floors)));
  const height = Number(building?.h);
  if (Number.isFinite(height) && height > 0) {
    return Math.max(1, Math.min(10, Math.round(height / FLOOR_HEIGHT)));
  }
  return 1;
}

const HISTORIC_STREETS = [
  'соборная', 'луначарского', 'шитова', 'донская', 'благовещенская', 'крестовоздвиженская',
  'романовская', 'волжская', 'ушакова', 'ленина', 'панина', 'покровская', 'троицкая',
  'казанская', 'ярославская', 'революционная', 'советская', 'толбухина', 'калашникова',
];
const MODERN_STREETS = [
  '50-летия победы', 'проспект', 'юбилейная', 'комсомольская', 'менделеева',
  'строителей', 'свободы', 'мира', 'дружбы',
];

function streetLower(building) {
  return String(building?.st || '').toLowerCase().replaceAll('ё', 'е');
}

function streetMatches(street, list) {
  if (!street) return false;
  return list.some((item) => street.includes(item));
}

/** Индекс воды для быстрой оценки расстояния до берега. */
function buildWaterIndex(polygons) {
  const index = [];
  for (const polygon of polygons || []) {
    if (!Array.isArray(polygon) || polygon.length < 3) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [x, z] of polygon) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    if ((maxX - minX) * (maxZ - minZ) < 4000) continue;
    index.push({ polygon, minX, maxX, minZ, maxZ });
  }
  return index;
}

function distanceToSegment(px, pz, ax, az, bx, bz) {
  const abx = bx - ax;
  const abz = bz - az;
  const lengthSq = abx * abx + abz * abz;
  const t = lengthSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lengthSq)) : 0;
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

function nearWater(x, z, waterIndex, limit) {
  for (const item of waterIndex) {
    if (x < item.minX - limit || x > item.maxX + limit || z < item.minZ - limit || z > item.maxZ + limit) continue;
    const polygon = item.polygon;
    for (let i = 0; i < polygon.length; i += 1) {
      const a = polygon[i];
      const b = polygon[(i + 1) % polygon.length];
      if (distanceToSegment(x, z, a[0], a[1], b[0], b[1]) < limit) return true;
    }
  }
  return false;
}

/** Современный (советский/торговый) квартал: не историческая изба. */
function isModernBuilding(building, cx, cz, spawn) {
  const street = streetLower(building);
  if (streetMatches(street, MODERN_STREETS)) return true;
  if (cx < -420 && cz > 60) return true;
  if (spawn && Number.isFinite(spawn.x) && Number.isFinite(spawn.z)) {
    if (Math.hypot(cx - spawn.x, cz - spawn.z) < 260) return true;
  }
  return false;
}

/* ---------- посадка домов на рельеф ---------- */

/** Шаг выборки высот под пятном дома, м. */
const PAD_SAMPLE_STEP = 4;
/** Сетка точек внутри контура: 3×3 … 5×5. */
const PAD_GRID_MIN = 3;
const PAD_GRID_MAX = 5;

/** Медиана набора высот (средний уровень пятна, а не край). */
function medianValue(values) {
  if (!values || values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/** Высота рельефа под домом: сырой heightmap, без площадок (иначе площадка считалась бы сама из себя). */
function terrainHeight(terrain, x, z) {
  if (!terrain) return 0;
  if (typeof terrain.rawHeight === 'function') return terrain.rawHeight(x, z);
  return terrain.sampleHeight(x, z);
}

/**
 * Площадка под домом: медиана высот по контуру (шаг ~4 м) и по сетке внутри контура.
 * Дом садится на средний уровень своего пятна: на самой низкой точке вход уходил
 * в гору, на самой высокой — дом висел над склоном.
 * @returns {{polygon:Array, bounds:object, padY:number, min:number, max:number, slope:number, samples:number}}
 */
export function computeBuildingPad(terrain, polygon) {
  const heights = [];
  // контур: точки через ~4 м, углы входят всегда
  for (let i = 0; i < polygon.length; i += 1) {
    const [ax, az] = polygon[i];
    const [bx, bz] = polygon[(i + 1) % polygon.length];
    const edgeLength = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(2, Math.ceil(edgeLength / PAD_SAMPLE_STEP));
    for (let s = 0; s < steps; s += 1) {
      const t = s / steps;
      heights.push(terrainHeight(terrain, ax + (bx - ax) * t, az + (bz - az) * t));
    }
  }
  // сетка внутри контура: 3×3 … 5×5 точек
  const bounds = polygonBounds(polygon);
  const spanX = bounds.maxX - bounds.minX;
  const spanZ = bounds.maxZ - bounds.minZ;
  const nx = Math.max(PAD_GRID_MIN, Math.min(PAD_GRID_MAX, Math.round(spanX / PAD_SAMPLE_STEP)));
  const nz = Math.max(PAD_GRID_MIN, Math.min(PAD_GRID_MAX, Math.round(spanZ / PAD_SAMPLE_STEP)));
  for (let ix = 0; ix < nx; ix += 1) {
    for (let iz = 0; iz < nz; iz += 1) {
      const x = bounds.minX + ((ix + 0.5) / nx) * spanX;
      const z = bounds.minZ + ((iz + 0.5) / nz) * spanZ;
      if (pointInPolygon(x, z, polygon)) heights.push(terrainHeight(terrain, x, z));
    }
  }
  let min = Infinity;
  let max = -Infinity;
  for (const value of heights) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  if (!Number.isFinite(min)) min = 0;
  if (!Number.isFinite(max)) max = min;
  return {
    polygon,
    bounds,
    padY: medianValue(heights),
    min,
    max,
    slope: max - min,
    samples: heights.length,
  };
}

/** Площадки для всех домов города (считаются до постройки меша рельефа). */
export function buildBuildingPads({ data, terrain, excludePoints = [] }) {
  const pads = [];
  for (const building of data?.buildings || []) {
    const polygon = building.p;
    if (!Array.isArray(polygon) || polygon.length < 3) continue;
    const [cx, cz] = polygonCentroid(polygon);
    let excluded = false;
    for (const point of excludePoints) {
      const dx = cx - point.x;
      const dz = cz - point.z;
      if (dx * dx + dz * dz < point.r * point.r) {
        excluded = true;
        break;
      }
    }
    if (excluded) continue;
    pads.push({ building, ...computeBuildingPad(terrain, polygon) });
  }
  return pads;
}

function normalizeStreetKey(value) {
  return String(value || '').replace(/^улица (?:П\. )?Шитова$/i,'Петра Шитова')
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/^(улица|проспект|переулок|площадь|бульвар|шоссе)\s+/, '')
    .replace(/\s+(улица|проспект|переулок|площадь|бульвар|шоссе)$/, '')
    .trim();
}

function hexToColor(hex) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!match) return null;
  const value = parseInt(match[1], 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

/** Палитры фасадов по типам застройки (цвета исторического центра и советских кварталов). */
const FACADE_PALETTES = {
  historic: [
    [0.82, 0.68, 0.42], // охра
    [0.88, 0.82, 0.66], // кремовый
    [0.70, 0.75, 0.58], // шалфей
    [0.74, 0.50, 0.36], // терракота
    [0.62, 0.72, 0.75], // пыльно-голубой
    [0.66, 0.40, 0.32], // кирпич
    [0.92, 0.88, 0.78], // белая штукатурка
    [0.78, 0.74, 0.62], // тёплый серый
  ],
  soviet: [
    [0.80, 0.77, 0.68], // бежевый
    [0.68, 0.68, 0.65], // серый
    [0.84, 0.77, 0.58], // палево-жёлтый
    [0.72, 0.48, 0.36], // красный кирпич
    [0.86, 0.84, 0.76], // светлая панель
  ],
  wood: [
    [0.56, 0.44, 0.30], // тёмное дерево
    [0.46, 0.56, 0.60], // серо-голубая покраска
    [0.48, 0.54, 0.40], // зелёная покраска
    [0.62, 0.38, 0.30], // красноватое дерево
    [0.52, 0.40, 0.32],
  ],
};

function facadeColor(materialKey, modern, historic, cx, cz, street, facades = null) {
  // реальные цвета улиц из data/facades.json (снятые с панорам/фотографий)
  const palettes = facades?.streetPalettes;
  if (palettes && street) {
    const normalized = street.replaceAll('ё', 'е');
    for (const [key, list] of Object.entries(palettes)) {
      if (normalized.includes(key.replaceAll('ё', 'е')) && Array.isArray(list) && list.length > 0 && noise01(cx, cz, 9) < 0.75) {
        const hex = list[Math.floor(noise01(cx, cz, 7) * list.length) % list.length];
        const match = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
        if (match) {
          const value = parseInt(match[1], 16);
          return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
        }
      }
    }
  }
  const list = materialKey === 'wood'
    ? FACADE_PALETTES.wood
    : modern || materialKey === 'panel' || materialKey === 'metal'
      ? FACADE_PALETTES.soviet
      : FACADE_PALETTES.historic;
  const streetHash = street ? street.length * 31 + street.charCodeAt(0) : 0;
  const index = Math.floor(Math.abs(streetHash + noise01(cx, cz, 5) * 1000)) % list.length;
  const base = list[index];
  const variation = 0.94 + noise01(cx, cz, 6) * 0.12;
  return [base[0] * variation, base[1] * variation, base[2] * variation];
}

/** Объединяет геометрию города. */
export function buildCityBuildings({ data, terrain, excludePoints = [], facade, waterPolygons = [], spawn = null, pads = null, shopCenters = [], facades = null }) {
  const avenueSegments=[];
  for(const road of data.roads||[])if(isVictoryAvenue(road))for(let i=1;i<(road.p?.length||0);i++) {
    const a=road.p[i-1],b=road.p[i];avenueSegments.push([a,b]);
  }
  const nearestAvenue=(x,z)=>{
    let best=null,dd=Infinity;
    for(const [a,b] of avenueSegments) {
      const dx=b[0]-a[0],dz=b[1]-a[1];
      const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
      const q=[a[0]+t*dx,a[1]+t*dz],d=(q[0]-x)**2+(q[1]-z)**2;
      if(d<dd){dd=d;best=q;}
    }
    return best?{point:best,distance:Math.sqrt(dd)}:null;
  };
  const buckets = new Map();
  const relief = [], southLabels=[];
  const entries = {};
  const facadeEdges = [];
  const cornicePositions = [];
  const corniceNormals = [];
  const corniceIndices = [];
  const defaultRoofs = { position: [], normal: [], uv: [], color: [], index: [] };
  const sheetRoofs = { position: [], normal: [], uv: [], color: [], index: [] };
  const colliders = [];
  const padByBuilding = new Map();
  if (Array.isArray(pads)) for (const pad of pads) if (pad?.building) padByBuilding.set(pad.building, pad);
  const usedPads = [];
  const roofTints = [
    [1.0, 0.94, 0.88], // рыже-коричневая
    [1.0, 0.8, 0.72], // красная
    [0.84, 0.87, 0.9], // серая
    [0.72, 0.74, 0.76], // тёмно-серая
    [0.84, 0.92, 0.82], // зеленоватая
    [0.95, 0.88, 0.7], // соломенная
  ];
  let buildingCount = 0;
  let woodCount = 0;
  let shopCount = 0;
  let pitchedCount = 0;
  let flatCount = 0;

  const waterIndex = buildWaterIndex(waterPolygons);

  // для адресных override-ов выбираем самое крупное здание с этим адресом
  const overrideChosen = new Map();
  const keyOf = (building) => `${normalizeStreetKey(building.st)}|${String(building.hn || '').toLowerCase()}`;
  for (const candidate of data.buildings || []) {
    if (!Array.isArray(candidate.p) || candidate.p.length < 3) continue;
    const key = keyOf(candidate);
    if (!key.endsWith('|')) {
      const area = Math.abs(signedArea(candidate.p));
      const current = overrideChosen.get(key);
      if (!current || area > current.area) overrideChosen.set(key, { area, polygon: candidate.p });
    }
  }

  const getBucket = (band, key) => {
    const name = `${band}:${key}`;
    let bucket = buckets.get(name);
    if (!bucket) {
      bucket = { position: [], normal: [], uv: [], color: [], index: [] };
      buckets.set(name, bucket);
    }
    return bucket;
  };

  /** Стена/фундамент: четырёхугольник от низа до верха с наружной нормалью. */
  const pushWall = (bucket, a, b, yBottom, yTop, u0, u1, vBottom, vTop, color) => {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (length < 0.03) return;
    // для контуров из city.json (обход по часовой в 2D) наружная нормаль — это (-dz, dx)
    const nx = -dz / length;
    const nz = dx / length;
    const base = bucket.position.length / 3;
    bucket.position.push(
      a[0], yBottom, a[1],
      b[0], yBottom, b[1],
      b[0], yTop, b[1],
      a[0], yTop, a[1],
    );
    bucket.normal.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
    bucket.uv.push(u0, vBottom, u1, vBottom, u1, vTop, u0, vTop);
    for (let i = 0; i < 4; i += 1) bucket.color.push(color[0], color[1], color[2]);
    bucket.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  for (const [buildingIndex, building] of (data.buildings || []).entries()) {
    if (building.veniamin) continue;
    const polygon = building.p;
    if (!Array.isArray(polygon) || polygon.length < 3) continue;
    const bounds = polygonBounds(polygon);
    const [cx, cz] = polygonCentroid(polygon);
    let excluded = false;
    for (const point of excludePoints) {
      const dx = cx - point.x;
      const dz = cz - point.z;
      if (dx * dx + dz * dz < point.r * point.r) {
        excluded = true;
        break;
      }
    }
    if (excluded) continue;

    // посадка: ровная площадка = медиана высот под пятном (та же формула, что у рельефа).
    // Основание стен = padY: дом не утопает в гору и не висит на пьедестале.
    const pad = padByBuilding.get(building) || computeBuildingPad(terrain, polygon);
    const baseY = pad.padY;
    const padMin = Number.isFinite(pad.min) ? pad.min : baseY;
    const padMax = Number.isFinite(pad.max) ? pad.max : baseY;
    usedPads.push(pad);

    // единая этажность: высота дома = f * FLOOR_HEIGHT
    const south=southProfile(buildingIndex,building);
    const floors = south?.f ?? resolveFloors(building);
    const height = south?.h ?? floors * FLOOR_HEIGHT;
    const topY = baseY + height;

    // материал: дерево — только историческая малоэтажная застройка у Волги и старых улиц,
    // а кварталы у 50-летия Победы и советские улицы — кирпич/панель/штукатурка (магазины, конторы)
    let materialKey = building.m;
    if (!WINDOW_STYLES[materialKey]) materialKey = 'brick';
    const modern = isModernBuilding(building, cx, cz, spawn);
    const historic = !modern && (streetMatches(streetLower(building), HISTORIC_STREETS) || nearWater(cx, cz, waterIndex, 340));
    const woodRoll = noise01(cx, cz, 1) * 100;
    if (historic && floors <= 3 && (materialKey === 'brick' || materialKey === 'plaster') && woodRoll < 46) {
      materialKey = 'wood';
      woodCount += 1;
    }
    const nearCenter = shopCenters.some((point) => point && Math.hypot(point.x - cx, point.z - cz) < 300);
    // историческая застройка центра: часть кирпичных домов — оштукатуренные, чтобы работали цвета
    if (!modern && floors <= 3 && materialKey === 'brick' && noise01(cx, cz, 11) < 0.45) {
      materialKey = 'plaster';
    }

    const overrideKey = `${normalizeStreetKey(building.st)}|${String(building.hn || '').toLowerCase()}`;
    const avenue=overrideKey.startsWith('50-летия победы|') || (nearestAvenue(cx,cz)?.distance??Infinity)<48;
    const chosen = overrideChosen.get(overrideKey);
    const address = facades?.buildings?.[overrideKey];
    const addressOverride = address?.byFloor?.[floors] ?? (chosen?.polygon === polygon ? address : null);
    let coordinateOverride = null;
    if (!addressOverride && Array.isArray(facades?.coordinateOverrides)) {
      let bestDistance = Infinity;
      for (const item of facades.coordinateOverrides) {
        if (!item || !Number.isFinite(item.x) || !Number.isFinite(item.z)) continue;
        const distance = Math.hypot(item.x - cx, item.z - cz);
        const radius = Number(item.radius) || 14;
        if (distance <= radius && distance < bestDistance) {
          bestDistance = distance;
          coordinateOverride = item;
        }
      }
    }
    const courtyardProfile=facades?.courtyardBuildings?.[buildingIndex];
    const existingOverride=addressOverride || coordinateOverride;
    const override=south || (courtyardProfile ? {...courtyardProfile,...(existingOverride || {})} : existingOverride);
    if (override?.material && WINDOW_STYLES[override.material]) {
      materialKey = override.material;
    }
    // витрины первого этажа: адресно включаются для пятиэтажек с магазинами (панорамы)
    const shopGround = typeof override?.shop === 'boolean'
      ? override.shop
      : (floors <= 3 && materialKey !== 'wood' && (modern || nearCenter) && !overrideKey.startsWith('соборная|') && !avenue);
    if (shopGround) shopCount += 1;
    const colorValue = hexToColor(override?.wall) || facadeColor(materialKey, modern, historic, cx, cz, streetLower(building), facades);

    // полосы фасада: ground — ровно один этаж, upper — целое число этажей
    const bands = [
      { band: shopGround ? 'shop' : 'ground', from: baseY, to: baseY + FLOOR_HEIGHT, vTop: 1 },
    ];
    if (floors > 1) {
      bands.push({ band: 'upper', from: baseY + FLOOR_HEIGHT, to: topY, vTop: floors - 1 });
    }

    // рёбра контура и развёртка: целое число тайлов по периметру,
    // чтобы окна и двери не разрезались на углах дома
    const edges = [];
    let perimeterTotal = 0;
    for (let i = 0; i < polygon.length; i += 1) {
      const a = polygon[i];
      const b = polygon[(i + 1) % polygon.length];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      edges.push({ a, b, length, from: perimeterTotal });
      perimeterTotal += length;
    }
    const surveyed = Boolean(override?.frame);
    const courtyardDetail = Boolean(override?.detail);
    const sobornaya=overrideKey.startsWith('соборная|');
    const boulevard=overrideKey.startsWith('моторостроителей|');
    const standard = !surveyed && (south?.commercial || courtyardDetail || sobornaya || boulevard || avenue || floors >= 4 || (materialKey === 'brick' && floors <= 3));
    if (surveyed || standard) {
      const baseProfile = surveyed ? override : {
        frame: 41 + floors, material: materialKey, wall: '#d8d6cf',
        shop: shopGround, loggia: floors >= 5,
        ...(courtyardDetail ? {...override, wall:'#d8d6cf'} : {}),
      };
      const key = south ? "south-"+buildingIndex : surveyed ? (addressOverride ? overrideKey : 'point-'+override.frame) + "-f" + floors : [materialKey, floors, Number(shopGround)].join('-');
      const dominant = dominantFacadeEdge(edges);
      const outward = signedArea(polygon)>0 ? -1 : 1;
      for (const edge of edges) {
        if (edge.length < .05) continue;
        const index=edges.indexOf(edge);
        if(south?.commercial){
          commercialSide(south,index,edge,outward,baseY,relief,southLabels);
          continue;
        }
        const count=baseProfile.entryEdges?.[index];
        const profile=baseProfile.entryEdges ? {...baseProfile, noDoor:!count,
          shop:baseProfile.shopEdges?.includes(index) ?? false} : baseProfile;
        const tower = profile.mosaicEdges?.includes(index);
        const mural = profile.muralEdges?.includes(index);
        const end = mural || tower || (!count && isBlankFacadeEdge(edge, dominant, profile.loggia) && !(profile.turrets && edge.length>1.55));
        const bays = end ? 1 : facadeBayCount(edge.length, materialKey === 'wood');
        const side = profile.entryEdges ? (count ? '-entry' : profile.shop ? '-retail' : '-wall') : '';
        const bucket = getBucket(surveyed ? 'pano' : 'typical', key + side + (mural ? '-mural' : tower ? '-tower' : end ? '-end' : '-b' + bays));
        bucket.profile ??= elevation(mural ? {...profile, mural:true} : tower ? {...profile, mosaic:true} : profile, floors, end, bays);
        bucket.profile.material.vertexColors = true;
        const repeats = count || (mural || tower ? 1 : Math.max(1, Math.round(edge.length / bucket.profile.period)));
        const tint = surveyed ? [1,1,1] : colorValue;
        pushWall(bucket, edge.a, edge.b, baseY, topY, 0, repeats, 0, 1, tint);
        if (!end && (!profile.school || courtyardDetail)) facadeEdges.push({
          a: edge.a, b: edge.b, baseY, floors, repeats, profile, bays,
        });
        if ((!surveyed && !courtyardDetail && !sobornaya && !boulevard && !avenue) || end || (profile.school && !courtyardDetail)) continue;
        const dx = (edge.b[0]-edge.a[0])/edge.length;
        const dz = (edge.b[1]-edge.a[1])/edge.length;
        const at = (u, depth) => [edge.a[0]+dx*u-dz*depth*outward,edge.a[1]+dz*u+dx*depth*outward];
        function slab(u, depth, y, width, height, thickness, color) {
          const [x,z] = at(u,depth);
          const matrix = new THREE.Matrix4().makeRotationY(-Math.atan2(dz,dx));
          matrix.scale(new THREE.Vector3(width,height,thickness)).setPosition(x,y,z);
          relief.push({matrix,color});
        }
        if(profile.school && courtyardDetail) {
          const L=edge.length;
          slab(L/2,.055,baseY+.22,L,.44,.12,'#81786a');
          for(let floor=1;floor<floors;floor++)
            slab(L/2,.045,baseY+floor*FLOOR_HEIGHT,L,.16,.12,'#b4a58c');
          slab(L/2,.09,topY-.12,L+.08,.25,.23,'#a49d90');
          // Add an entrance canopy only where the source has an entrance node.
          if(count) {
            const u=L/2;
            slab(u,.12,baseY+1.15,1.55,2.30,.20,'#514b43');
            slab(u,.24,baseY+1.18,1.34,2.12,.10,'#455c65');
            slab(u,.30,baseY+1.18,.06,2.15,.06,'#c1bdb1');
            slab(u,.58,baseY+2.55,2.5,.15,1.35,'#68716c');
            slab(u,.47,baseY+.08,2,.16,1.05,'#a8a195');
          }
          continue;
        }
        // The low commercial buildings at the Motorostroiteley corner, visible in panorama 613.
        if((overrideKey==='50-летия победы|9а' || overrideKey==='50-летия победы|7а') && edge.length>8) {
          const L=edge.length,orange=overrideKey.endsWith('|9а');
          const wall=orange?'#ae7042':'#aa7558',dark='#343b3c',frame='#535b5c';
          slab(L/2,.055,baseY+1.5,L,3,.12,wall);
          slab(L/2,.10,baseY+.22,L,.44,.20,'#60594d');
          slab(L/2,.12,baseY+2.88,L+.05,.19,.24,dark);
          for(let y=.51;y<2.8;y+=.28)slab(L/2,.12,baseY+y,L,.014,.025,orange?'#99603a':'#91634d');
          const n=Math.max(2,Math.floor((L-1)/3.35)),step=(L-1)/n;
          for(let k=0;k<n;k++) {
            const u=.5+(k+.5)*step,w=step*(orange?.70:.78);
            slab(u,.15,baseY+1.51,w+.16,2.18,.18,dark);
            slab(u,.25,baseY+1.54,w,1.96,.07,k%3===0?'#557586':'#466574');
            slab(u,.29,baseY+2.22,w,.56,.035,'#73909b');
            for(const f of [-.5,0,.5])slab(u+f*w,.32,baseY+1.56,.055,2.04,.075,frame);
            slab(u,.32,baseY+1.96,w,.045,.075,frame);
            slab(u,.30,baseY+.52,w+.18,.08,.28,'#77736a');
            if(k%5===2) {
              slab(u,.34,baseY+1.31,1.08,2.20,.12,frame);
              slab(u,.42,baseY+1.32,.90,2.04,.075,'#365362');
              slab(u+.29,.48,baseY+1.24,.035,.40,.07,'#b7b9b1');
              slab(u,.42,baseY+.09,1.5,.18,.83,'#999184');
            }
          }
          if(!orange && floors>1)for(let k=0;k<n;k++) {
            const u=.5+(k+.5)*step;
            slab(u,.08,baseY+3.99,1.65,.10,.24,'#c6b8a2');
          }
          continue;
        }
        // Pavilion siding, window grilles and shop cladding visible on Yandex panoramas.
        if(overrideKey==='моторостроителей|54а' && floors===1 && edge.length>3){
          const c=edge.length/2, L=edge.length;
          slab(c,.035,baseY+1.5,L,3,.08,'#e1e4dc');
          for(let y=.38;y<2.95;y+=.19)slab(c,.045,baseY+y,L,.024,.065,'#b7c8b9');
          slab(c,.08,baseY+.2,L,.4,.15,'#94b49c');
          slab(c,.12,baseY+2.92,L+.1,.18,.24,'#dbe1d6');
          if(index===2){
            for(const sign of [-1,1]){
              const u=c+sign*L*.29, w=Math.min(1.65,L*.24);
              slab(u,.13,baseY+1.43,w+.22,1.94,.18,'#d2d6cf');
              slab(u,.24,baseY+1.43,w,1.7,.08,'#325268');
              for(let j=0;j<5;j++)slab(u+(j-2)*w/5,.31,baseY+1.43,.026,1.75,.035,'#5d6360');
            }
            slab(c,.13,baseY+1.17,1.25,2.34,.19,'#e1e4dc');
            slab(c,.24,baseY+1.22,1.03,2.17,.09,'#385a66');
            slab(c,.31,baseY+1.22,.07,2.17,.07,'#e0e0d6');
            slab(c,.39,baseY+.07,1.6,.14,.8,'#aba79a');
            for(let i=0;i<8;i++)slab(c,.09,baseY+3.03+i*.105,2.35-i*.27,.11,.21,'#e1e4dc');
            slab(c,.23,baseY+3.43,.13,.55,.09,'#b23354');
            slab(c,.24,baseY+3.43,.5,.13,.09,'#b23354');
          }
          continue;
        }
        if(overrideKey==='моторостроителей|63' && floors===1 && [0,3].includes(index) && edge.length>8){
          const c=edge.length/2,L=edge.length;
          slab(c,.08,baseY+1.5,L,3,.16,'#d4d0c7');
          slab(c,.10,baseY+.2,L,.4,.18,'#8e8781');
          for(let u=1.5;u<L-1;u+=3){
            slab(u,.17,baseY+1.4,2.77,2.12,.13,'#525e63');
            slab(u,.26,baseY+1.4,2.59,1.94,.07,'#3b6073');
            for(const dx of [-.86,0,.86])slab(u+dx,.31,baseY+1.4,.045,2,.065,'#d8dcda');
            slab(u,.32,baseY+2.03,2.64,.045,.065,'#d8dcda');
          }
          for(const u of [L*.19,L*.5,L*.81]){
            slab(u,.34,baseY+1.17,1.48,2.34,.12,'#bac2c1');
            slab(u,.42,baseY+1.17,1.31,2.18,.08,'#304d60');
            slab(u,.47,baseY+1.17,.052,2.18,.05,'#c7cecb');
            slab(u+.25,.50,baseY+1.1,.035,.43,.075,'#bac2c1');
            slab(u,.46,baseY+.06,1.7,.12,.6,'#a9a69d');
          }
          for(let k=0;k<8;k++){
            const t=k/7, y=3.23-.63*t*t;
            slab(c,.18+1.3*t,baseY+y,L,.105,.23,k===7?'#b41332':'#d51e43');
          }
          slab(c,.16,baseY+3.43,L,.31,.23,'#d51e43');
          continue;
        }
        if(overrideKey==='моторостроителей|56а' && floors===1 && edge.length>3){
          const c=edge.length/2,L=edge.length;
          slab(c,.035,baseY+1.5,L,3,.08,'#d4d7d4');
          slab(c,.07,baseY+2.62,L,.78,.18,'#ce162b');
          slab(c,.08,baseY+3.03,L,.1,.2,'#981d28');
          slab(c,.08,baseY+.19,L,.38,.16,'#53585b');
          for(let u=1.2;u<L;u+=2.35)slab(u,.06,baseY+1.1,.035,1.83,.1,'#929b9d');
          if(index===0){
            for(let u=1.15;u<L-1;u+=2.3){
              if(Math.abs(u-c)<3.1)continue;
              slab(u,.13,baseY+1.23,2.18,2.13,.14,'#757d80');
              slab(u,.22,baseY+1.23,2.02,1.97,.08,'#38596b');
              slab(u,.28,baseY+1.23,.045,2.02,.08,'#d5d9d4');
            }
            slab(c,.14,baseY+1.22,3.8,2.32,.19,'#666d70');
            slab(c,.25,baseY+1.22,3.55,2.12,.1,'#315269');
            for(const u of [c-1.76,c-.58,c+.58,c+1.76])slab(u,.32,baseY+1.22,.06,2.16,.08,'#d5d9d4');
            slab(c,.7,baseY+2.43,4.5,.15,1.45,'#9b9e9b');
          }
          continue;
        }
        // Street fronts on panorama frames 617 and 686. Reuse the relief instance batch.
        const zodiac=overrideKey==='моторостроителей|53б' && index===0;
        const furniture=overrideKey==='моторостроителей|57а' && index===2;
        if ((zodiac||furniture) && floors===2 && edge.length>28) {
          const front=(x,y,w,h,color,out=.31,d=.055)=>
            slab(edge.length/2+x,out,baseY+y,w,h,d,color);
          const stone=zodiac?'#c9b9a7':'#dacfb8',metal='#d2d7d2',dark='#333d46';
          front(0,3,edge.length,6,stone,.15,.23);
          front(0,.24,edge.length,.48,'#897d71');
          front(0,6,edge.length+.15,.14,dark,.31,.36);
          const panels=Math.round(edge.length/1.2);
          for(let k=1;k<panels;k++)
            front(edge.length*(k/panels-.5),3,.025,5.94,'#a89f90',.273,.012);
          function glazing(x,y,w,h,n){
            front(x,y,w+.18,h+.16,dark,.36,.1);
            for(let k=0;k<n;k++){
              const u=x+w*((k+.5)/n-.5);
              front(u,y,w/n-.047,h,k%3===0?'#456680':'#36566e',.43);
              front(u,y+h*.32,w/n-.047,h*.36,k%2?'#7092a9':'#64879e',.465,.025);
            }
            for(let k=0;k<=n;k++) front(x+w*(k/n-.5),y,.055,h+.08,metal,.49);
            for(const dy of [-.5,.14,.5])front(x,y+dy*h,w+.09,.055,metal,.49);
            front(x,y-h/2-.06,w+.25,.085,'#a7a9a4',.47,.24);
          }
          if(zodiac){
            for(const side of [-1,1]){
              glazing(side*10.5,4.39,6.4,1.58,5);
              glazing(side*10.5,1.68,6.4,1.94,5);
              for(const x of [1.4,4.25])glazing(side*x,4.55,.91,.53,2);
              front(side*2.7,6.22,.075,.56,dark,.38);
            }
            glazing(0,1.69,10,2.04,8);
            front(0,2.78,10.6,.135,dark,.72,1.04);
            for(let k=0;k<4;k++){
              const h=.14*(4-k);
              front(0,h/2,edge.length-.5,h,'#ab9e8d',.72+.33*k,.34);
              front(0,h,edge.length-.49,.025,'#d7cdbc',.72+.33*k,.35);
            }
          } else {
            front(0,3.04,edge.length,.92,'#de491d',.38,.22);
            front(0,2.55,edge.length,.085,dark,.42,.3);
            glazing(0,4.35,edge.length-1.6,1.45,32);
            for(const x of [-10.4,0,10.4])glazing(x,1.48,8.85,1.88,8);
            for(const x of [-5.2,5.2])front(x,1.3,1.12,2.58,'#b53521');
          }
          const floor=zodiac?.56:.05;
          for(const side of [-1,1]){
            front(side*.604,floor+1.05,1.2,2.1,metal,.545);
            front(side*.604,floor+1.08,1.08,1.9,'#274457',.578,.028);
            front(side*.12,floor+1,.04,.45,'#e6dfcd',.625,.05);
          }
          continue;
        }
        const bay = edge.length/(repeats*bays);
        if (sobornaya && profile.classic) {
          for(let f=1;f<floors;f++) {
            slab(edge.length/2,.095,baseY+3*f,edge.length,.19,.24,'#dfd2c2');
            slab(edge.length/2,.06,baseY+3*f-.17,edge.length,.08,.19,'#9b7259');
          }
          for(let j=0;j<=repeats*bays;j++){
            slab(j*bay,.08,baseY+height/2,.2,height,.21,'#a45234');
            slab(j*bay,.11,topY-.39,.36,.19,.26,'#dec7a9');
          }
        }
        if ((sobornaya || boulevard || avenue) && edge.length>4) {
          slab(edge.length/2,.095,topY-.13,edge.length,.18,.27,sobornaya?'#dfd6bf':'#8c8881');
          if(sobornaya) slab(edge.length/2,.08,topY-.36,edge.length,.09,.19,'#b3a78f');
          for(const pos of [.22,edge.length-.22]){
            slab(pos,.105,baseY+height/2,.095,height-.42,.105,'#878681');
            for(let f=0;f<floors;f++) slab(pos,.12,baseY+.6+f*3,.13,.06,.14,'#555654');
          }
        }
        const nearFront=avenue?nearestAvenue((edge.a[0]+edge.b[0])/2,(edge.a[1]+edge.b[1])/2):null;
        const avenueFront=nearFront && nearFront.distance<60 &&
          ((nearFront.point[0]-(edge.a[0]+edge.b[0])/2)*(-dz*outward)+
           (nearFront.point[1]-(edge.a[1]+edge.b[1])/2)*(dx*outward))>0;
        if(avenue && profile.shop && edge.length>5 && (avenueFront || edge===dominant)) {
          const L=edge.length,fascia=profile.trim||'#677c75';
          slab(L/2,.07,baseY+2.73,L,.48,.15,fascia);
          slab(L/2,.08,baseY+.20,L,.40,.16,profile.plinth||'#69665e');
          const n=Math.max(2,Math.floor(L/3.2)),step=L/n;
          for(let k=0;k<n;k++) {
            const u=(k+.5)*step,w=step-.22;
            slab(u,.12,baseY+1.46,w+.10,2.14,.16,'#505856');
            slab(u,.22,baseY+1.46,w,1.98,.075,k%3===0?'#63808a':'#506b75');
            for(const f of [-.5,0,.5])slab(u+f*w,.27,baseY+1.46,.045,2.02,.08,'#b8beb9');
            slab(u,.28,baseY+1.98,w,.045,.08,'#b8beb9');
            if(k%4===2) {
              slab(u,.32,baseY+1.30,1.10,2.28,.12,'#515a59');
              slab(u,.40,baseY+1.32,.93,2.09,.07,'#3e5b65');
              slab(u+.32,.45,baseY+1.24,.035,.40,.065,'#c6c6ba');
              slab(u,.38,baseY+.07,1.45,.14,.72,'#98968b');
            }
          }
        }
        for (let j=0; j<repeats*bays; j++) {
          const col = j%bays, u = bay*(j+.5);
          if(avenueFront && edge.length>4.5) {
            for(let f=0;f<floors;f++) {
              const shop=f===0&&profile.shop,balcony=profile.loggia&&f>0&&col%3===1;
              if(shop || (f===0&&col===2&&!profile.noDoor))continue;
              const w=bay*(balcony||profile.ribbonWindows?.89:.48);
              const h=balcony||profile.ribbonWindows?1.77:1.45;
              const y=baseY+3*f+(balcony?1.86:1.71),depth=balcony?.78:.065;
              const frame=profile.trim||'#dddcd2';
              slab(u,depth,y-h/2-.055,w+.18,.105,.23,frame);
              slab(u,depth,y+h/2+.025,w+.11,.065,.13,frame);
              for(const side of [-1,1])slab(u+side*w/2,depth,y,.045,h,.105,frame);
              slab(u,depth+.025,y,.035,h,.10,frame);
              if(balcony) {
                slab(u,.86,baseY+3*f+.94,w+.14,.075,.09,'#92938a');
                for(const k of [-.4,0,.4])slab(u+k*w,.87,baseY+3*f+.55,.034,.75,.055,'#777c78');
              }
            }
          }
          if (sobornaya && !profile.shop && materialKey!=='wood') {
            for(let f=0;f<floors;f++) if(f || col!==2){
              slab(u,.08,baseY+3*f+.91,bay*.58,.085,.2,'#ddd6c9');
              slab(u,.07,baseY+3*f+2.55,bay*.63,.115,.17,'#e5dece');
            }
          }
          if (profile.loggia && (surveyed || !['56','58'].includes(building.hn)) && (col===1 || col===4)) {
            const left=j*bay, right=left+bay;
            pushWall(bucket,at(left,.72),at(right,.72),baseY+3,topY,j/bays,(j+1)/bays,1/floors,1,tint);
            for (const sign of [-1,1]) slab(u+sign*bay*.5,.36,baseY+(height+3)/2,.095,height-3,.77,profile.wall);
            for (let f=1; f<=floors; f++) slab(u,.39,baseY+3*f,bay+.19,.13,.86,'#aaa9a1');
          }
          if (floors===9 && (boulevard || overrideKey.startsWith('дементьева|')) && col===2 && !profile.shop && !profile.noDoor) {
            const width=Math.min(2.42,bay*.94);
            slab(u,.65,baseY+2.55,width,.18,1.43,'#a49e91');
            slab(u,1.38,baseY+2.5,width,.14,.065,'#555b5b');
            for(const side of [-1,1]){
              slab(u+side*width*.43,.46,baseY+1.24,.13,2.48,.94,'#b8b2a7');
              slab(u+side*.61,.12,baseY+1.17,.085,2.24,.18,'#454a49');
            }
            slab(u,.15,baseY+1.18,1.1,2.18,.12,profile.plinth||'#454843');
            slab(u,.22,baseY+1.62,.76,.71,.055,'#28414b');
            slab(u+.39,.265,baseY+1.03,.047,.29,.05,'#c7c0ab');
            slab(u,.24,baseY+2.34,.4,.11,.21,'#e1ddc2');
            slab(u,.65,baseY+.06,width,.12,1.45,'#9b968b');
          } else if (!profile.school && (profile.shop || (col===2 && !profile.noDoor))) {
            slab(u,.33,baseY+2.55,bay,.115,.72,profile.trim||'#666764');
          }
          if(count && col===2) entries[overrideKey]=(entries[overrideKey]||0)+1;
          if (materialKey==='wood') for(let f=0;f<floors;f++) {
            if(f || col!==2) slab(u,.075,baseY+3*f+.75,bay*.52,.085,.18,profile.trim||'#dbd9cd');
          }
        }
      }
    }
    const tileCount = Math.max(1, Math.round(perimeterTotal / FACADE_TILE));
    const uTile = perimeterTotal / tileCount;

    for (const band of surveyed || standard ? [] : bands) {
      const bucket = getBucket(band.band, materialKey);
      for (const edge of edges) {
        if (edge.length < 0.05) continue;
        const u0 = 0;
        const u1 = Math.max(1, Math.round(edge.length / uTile));
        pushWall(bucket, edge.a, edge.b, band.from, band.to, u0, u1, 0, band.vTop, colorValue);
      }
    }

    // «юбка» фундамента ниже цоколя: площадка ровная, но на стыке террас
    // земля может быть чуть ниже — юбка закрывает щель под стеной
    // цоколь — светлый камень, а не чёрная полоса
    const foundationColor = [0.58, 0.56, 0.51];
    const groundBucket = getBucket('ground', materialKey);
    for (const edge of edges) {
      if (edge.length < 0.05) continue;
      const u0 = edge.from / uTile;
      const u1 = (edge.from + edge.length) / uTile;
      pushWall(
        groundBucket,
        edge.a,
        edge.b,
        baseY - FOUNDATION_DEPTH,
        baseY,
        u0,
        u1,
        (PLINTH_HEIGHT / FLOOR_HEIGHT) * 0.9,
        0,
        foundationColor,
      );
    }

    // карнизная полоса: тонкий светлый пояс под крышей, читается как реальный карниз
    for (const edge of edges) {
      if (edge.length < 1.2) continue;
      const dx = edge.b[0] - edge.a[0];
      const dz = edge.b[1] - edge.a[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      const off = 0.1;
      const ax = edge.a[0] + nx * off;
      const az = edge.a[1] + nz * off;
      const bx = edge.b[0] + nx * off;
      const bz = edge.b[1] + nz * off;
      const y0 = topY - 0.3;
      const y1 = topY;
      const baseIndex = cornicePositions.length / 3;
      cornicePositions.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az);
      for (let k = 0; k < 4; k += 1) corniceNormals.push(nx, 0, nz);
      corniceIndices.push(baseIndex, baseIndex + 1, baseIndex + 2, baseIndex, baseIndex + 2, baseIndex + 3);
    }

    // крыша: скатная для 1–3 этажей, плоская с парапетом — для 4+
    const sheet = (sobornaya || boulevard) && floors<=3 && override?.roof && override.roof!=='#555550';
    const roofData = sheet ? sheetRoofs : defaultRoofs;
    const roofTint = sheet ? new THREE.Color(override.roof).toArray() :
      hexToColor(override?.roof) || roofTints[Math.floor(noise01(cx, cz, 3) * roofTints.length) % roofTints.length];
    const footprintArea = Math.abs(signedArea(polygon));
    const complexRoof = polygon.length > 10 || footprintArea > 900;
    if (override?.hippedWing) {
      addPitchedRoof(roofData,override.hippedWing,topY+.04,roofTint,ROOF_HISTORIC,.25);
      for (const [x,z] of override.turrets || []) {
        const ring=(i,r,h)=>[x+r*Math.cos(i*Math.PI/4),topY+h,z-r*Math.sin(i*Math.PI/4)];
        for(let i=0;i<8;i++){
          const quad=(r,h,R,H)=>pushRoofQuad(roofData,
            [ring(i,r,h),ring(i+1,r,h),ring(i+1,R,H),ring(i,R,H)],
            [[0,0],[1,0],[1,1],[0,1]],roofTint);
          quad(3.12,0,3.12,.28);
          quad(3.12,.28,.09,3.45);
        }
        relief.push({matrix:new THREE.Matrix4().makeScale(.085,1.05,.085).setPosition(x,topY+3.89,z),color:'#3e4547'});
      }
    }
    if (floors <= 3 && !complexRoof && !override?.flat) {
      const profile = materialKey === 'wood' || historic ? ROOF_HISTORIC : ROOF_LOW;
      const eave = profile.eaveMin + noise01(cx, cz, 4) * (profile.eaveMax - profile.eaveMin);
      if (addPitchedRoof(roofData, polygon, topY, roofTint, profile, eave)) pitchedCount += 1;
      else addFlatRoof(roofData, polygon, topY, roofTint);
    } else {
      addFlatRoof(roofData, polygon, topY, roofTint);
      flatCount += 1;
    }

    // padY — основание стен (для проверок посадки), padMin/padMax — разброс рельефа под пятном
    colliders.push({ polygon, bounds, padY: baseY, padMin, padMax, floors });
    buildingCount += 1;
  }

  const group = new THREE.Group();
  if(southLabels.length)group.add(southSigns(southLabels));
  if (relief.length) {
    const details = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({roughness:.83}), relief.length);
    details.name = 'panorama-balconies-and-eaves';
    details.castShadow = details.receiveShadow = true;
    relief.forEach(({matrix,color},i)=>{
      details.setMatrixAt(i,matrix);
      details.setColorAt(i,new THREE.Color(color));
    });
    group.add(spatialInstances(details));
  }
  group.name = 'buildings';
  group.userData.entries=entries;
  if (cornicePositions.length > 0) {
    const corniceGeometry = new THREE.BufferGeometry();
    corniceGeometry.setAttribute('position', new THREE.Float32BufferAttribute(cornicePositions, 3));
    corniceGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(corniceNormals, 3));
    corniceGeometry.setIndex(corniceIndices);
    const corniceMaterial = new THREE.MeshStandardMaterial({ color: 0xe9e2d2, roughness: 0.92, metalness: 0.02 });
    const cornices = new THREE.Mesh(corniceGeometry, corniceMaterial);
    cornices.name = 'cornices';
    cornices.castShadow = false;
    cornices.receiveShadow = true;
    group.add(spatialMesh(cornices));
  }
  let triangles = 0;
  for (const [name, bucket] of buckets.entries()) {
    if (bucket.position.length === 0) continue;
    const [band, key] = name.split(':');
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(bucket.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(bucket.normal, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(bucket.uv, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(bucket.color, 3));
    geometry.setIndex(bucket.index);
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, bucket.profile?.material ?? facade.materials[band][key]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = `buildings-${band}-${key}`;
    group.add(spatialMesh(mesh));
    triangles += bucket.index.length / 3;
  }
  for (const roofData of [defaultRoofs,sheetRoofs]) {
    if (!roofData.position.length) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(roofData.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(roofData.normal, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(roofData.uv, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(roofData.color, 3));
    geometry.setIndex(roofData.index);
    geometry.computeBoundingSphere();
    let material=facade.roofMaterial;
    if(roofData===sheetRoofs){
      const canvas=document.createElement('canvas');
      canvas.width=256; canvas.height=32;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#eeeeee';ctx.fillRect(0,0,256,32);
      for(let x=0;x<256;x+=32){
        ctx.fillStyle='#999999';ctx.fillRect(x,0,2,32);
        ctx.fillStyle='#ffffff';ctx.fillRect(x+2,0,2,32);
      }
      const map=new THREE.CanvasTexture(canvas);
      map.wrapS=map.wrapT=THREE.RepeatWrapping;
      map.anisotropy=4;
      material=new THREE.MeshStandardMaterial({map,vertexColors:true,side:THREE.DoubleSide,
        roughness:.62,metalness:.09,bumpMap:map,bumpScale:.012});
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'roofs';
    group.add(spatialMesh(mesh));
    triangles += roofData.index.length / 3;
  }
  return {
    group,
    colliders,
    facadeEdges,
    pads: usedPads,
    stats: {
      buildings: buildingCount,
      wood: woodCount,
      shops: shopCount,
      pitchedRoofs: pitchedCount,
      flatRoofs: flatCount,
      pads: usedPads.length,
      triangles,
    },
  };
}

/** Сетка коллайдеров для быстрого поиска зданий рядом. */
export class ColliderGrid {
  constructor(colliders, cellSize = 22) {
    this.cellSize = cellSize;
    this.cells = new Map();
    for (const collider of colliders) {
      const { minX, maxX, minZ, maxZ } = collider.bounds;
      const x0 = Math.floor(minX / cellSize);
      const x1 = Math.floor(maxX / cellSize);
      const z0 = Math.floor(minZ / cellSize);
      const z1 = Math.floor(maxZ / cellSize);
      for (let x = x0; x <= x1; x += 1) {
        for (let z = z0; z <= z1; z += 1) {
          const key = `${x}:${z}`;
          let list = this.cells.get(key);
          if (!list) {
            list = [];
            this.cells.set(key, list);
          }
          list.push(collider);
        }
      }
    }
  }

  query(x, z, radius) {
    const result = [];
    const x0 = Math.floor((x - radius) / this.cellSize);
    const x1 = Math.floor((x + radius) / this.cellSize);
    const z0 = Math.floor((z - radius) / this.cellSize);
    const z1 = Math.floor((z + radius) / this.cellSize);
    const seen = new Set();
    for (let cx = x0; cx <= x1; cx += 1) {
      for (let cz = z0; cz <= z1; cz += 1) {
        const list = this.cells.get(`${cx}:${cz}`);
        if (!list) continue;
        for (const collider of list) {
          if (seen.has(collider)) continue;
          seen.add(collider);
          result.push(collider);
        }
      }
    }
    return result;
  }
}
