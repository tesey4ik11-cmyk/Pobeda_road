/**
 * Процедурные canvas-текстуры для детализации улицы Моторостроителей (Тутаев).
 *
 * Модуль рисует все поверхности и праздничное оформление сам, без внешних
 * изображений и скриншотов: мощение бульвара, плитку площади, асфальт, газон,
 * панельный орнамент, вывески, баннер арки, флажки и гирлянды.
 *
 * Все текстуры детерминированы (mulberry32 с фиксированными seed), поэтому
 * одинаковы при каждом вызове и не зависят от порядка вызовов.
 * Тайлящиеся поверхности (мощение, площадь, асфальт, газон, орнамент, гирлянда)
 * рисуются так, чтобы швы сетки совпадали с границами canvas и картинка
 * повторялась без видимых стыков.
 */
import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';

const TAU = Math.PI * 2;
const ANISOTROPY = 4;
const FONT_STACK = '"Arial", "Helvetica Neue", "Segoe UI", sans-serif';

/* -------------------------------------------------------------------------- */
/*  Детерминированный псевдослучайный генератор                                */
/* -------------------------------------------------------------------------- */

/** mulberry32 — копия из js/core/utils.js, чтобы модуль не тянул лишних импортов. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomRange(rng, min, max) {
  return min + (max - min) * rng();
}

function pick(rng, values) {
  const index = Math.min(values.length - 1, Math.floor(rng() * values.length));
  return values[index];
}

/* -------------------------------------------------------------------------- */
/*  Цвета                                                                      */
/* -------------------------------------------------------------------------- */

function clampByte(value) {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

/**
 * Приводит произвольное значение к hex-цвету: поддерживает '#abc', '#aabbcc',
 * '#aabbccdd' (альфа отбрасывается) и числа вида 0x243040.
 * Если значение не похоже на цвет — возвращает fallback.
 */
function normalizeColor(value, fallback = '#000000') {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `#${(value & 0xffffff).toString(16).padStart(6, '0')}`;
  }
  const match = /^#?([0-9a-fA-F]{3,8})$/.exec(String(value ?? '').trim());
  if (!match) return fallback;
  let clean = match[1];
  if (clean.length === 3) {
    clean = clean.split('').map((char) => char + char).join('');
  } else if (clean.length === 8) {
    clean = clean.slice(0, 6);
  }
  if (clean.length !== 6) return fallback;
  return `#${clean.toLowerCase()}`;
}

function hexToRgb(hex) {
  const clean = normalizeColor(hex).slice(1);
  const value = Number.parseInt(clean, 16);
  if (!Number.isFinite(value)) return { r: 0, g: 0, b: 0 };
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

function rgbToHex(r, g, b) {
  const part = (value) => clampByte(value).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

/** Осветление (amount > 0) или затемнение (amount < 0) hex-цвета, amount в [-1, 1]. */
function shade(hex, amount) {
  const { r, g, b } = hexToRgb(hex);
  const target = amount >= 0 ? 255 : 0;
  const t = Math.min(1, Math.abs(amount));
  return rgbToHex(
    r + (target - r) * t,
    g + (target - g) * t,
    b + (target - b) * t,
  );
}

function rgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/* -------------------------------------------------------------------------- */
/*  Canvas и текстуры                                                          */
/* -------------------------------------------------------------------------- */

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  return { canvas, ctx };
}

/**
 * Общая обёртка над CanvasTexture: sRGB, анизотропия, режим wrap.
 * repeatX/repeatY = true — бесшовный тайлинг по этой оси.
 */
function makeTexture(canvas, options = {}) {
  const { repeatX = true, repeatY = true, name = '' } = options;
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = name;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = ANISOTROPY;
  texture.wrapS = repeatX ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.wrapT = repeatY ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Рисует фигуру «с заворотом»: если фигура попадает на край canvas, её копия
 * появляется с противоположной стороны, из-за чего текстура остаётся бесшовной.
 * margin — максимальный радиус фигуры (для отсечения заведомо далёких копий).
 * ВАЖНО: все случайные параметры нужно вычислять снаружи draw(), иначе копии
 * получатся разными.
 */
function drawWrapped(ctx, width, height, x, y, draw, margin = 160) {
  for (let ox = -1; ox <= 1; ox += 1) {
    const px = x + ox * width;
    if (px < -margin || px > width + margin) continue;
    for (let oy = -1; oy <= 1; oy += 1) {
      const py = y + oy * height;
      if (py < -margin || py > height + margin) continue;
      ctx.save();
      ctx.translate(px, py);
      draw();
      ctx.restore();
    }
  }
}

/** Мягкие пятна (радиальные градиенты) с заворотом через края canvas. */
function addBlotches(ctx, width, height, rng, options) {
  const {
    count,
    minRadius,
    maxRadius,
    colors,
    alphaMin = 0.12,
    alphaMax = 0.3,
  } = options;
  for (let i = 0; i < count; i += 1) {
    const x = randomRange(rng, 0, width);
    const y = randomRange(rng, 0, height);
    const radius = randomRange(rng, minRadius, maxRadius);
    const color = pick(rng, colors);
    const alpha = randomRange(rng, alphaMin, alphaMax);
    drawWrapped(ctx, width, height, x, y, () => {
      const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
      gradient.addColorStop(0, rgba(color, alpha));
      gradient.addColorStop(0.65, rgba(color, alpha * 0.55));
      gradient.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, TAU);
      ctx.fill();
    }, maxRadius);
  }
}

/** Мелкое зерно по уже нарисованному canvas (шум по RGB, альфа не меняется). */
function addGrain(ctx, width, height, rng, strength) {
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const delta = (rng() - 0.5) * 2 * strength;
    data[i] = clampByte(data[i] + delta);
    data[i + 1] = clampByte(data[i + 1] + delta);
    data[i + 2] = clampByte(data[i + 2] + delta);
  }
  ctx.putImageData(image, 0, 0);
}

/* -------------------------------------------------------------------------- */
/*  1. Пешеходная часть бульвара Моторостроителей                              */
/* -------------------------------------------------------------------------- */

/**
 * Бульвар: в центре — крупные серые плиты, по краям — полосы красно-коричневой
 * кирпичной брусчатки вперевязку, между плитами и брусчаткой — тонкая
 * гранитная окантовка. У самых кромок текстуры — узкие гранитные пояса:
 * бульвар в игре выкладывается зеркально от оси, поэтому эти пояса образуют
 * аккуратную гранитную линию по центру, а брусчатка выходит к бордюрам.
 * Текстура бесшовна по обеим осям (сетка и брусчатка выровнены по границам).
 */
export function makePromenadeTexture() {
  const SIZE = 1024;
  const rng = mulberry32(0x5eed10);
  const { canvas, ctx } = makeCanvas(SIZE, SIZE);

  const joint = '#8c877d';
  const slabTones = ['#b7b2a6', '#a8a399', '#b0aba0', '#b4afa3'];
  const brickTones = ['#9a6a52', '#a8755a', '#8a5a44', '#96634c', '#a06d55'];

  const outerLeft = { x: 0, w: 36 };
  const outerRight = { x: SIZE - 36, w: 36 };
  const brickLeft = { x: 36, w: 160 };
  const brickRight = { x: 828, w: 160 };
  const edgeLeft = { x: 196, w: 24 };
  const edgeRight = { x: 804, w: 24 };
  const center = { x: 220, w: 584 };

  // швы как общий фон: они проступают в промежутках между плитками
  ctx.fillStyle = joint;
  ctx.fillRect(0, 0, SIZE, SIZE);

  /* --- гранит: окантовка плит и узкие пояса по кромкам текстуры --- */
  const graniteStrips = [outerLeft, edgeLeft, edgeRight, outerRight];
  for (const strip of graniteStrips) {
    ctx.fillStyle = '#8f8c83';
    ctx.fillRect(strip.x, 0, strip.w, SIZE);
    for (let row = 0; row < 8; row += 1) {
      const y = row * 128;
      ctx.fillStyle = shade('#928f86', randomRange(rng, -0.1, 0.1));
      ctx.fillRect(strip.x + 2, y + 2, strip.w - 4, 124);
      // объём блока: светлая кромка сверху, тень снизу
      ctx.fillStyle = 'rgba(244, 242, 236, 0.12)';
      ctx.fillRect(strip.x + 2, y + 2, strip.w - 4, 3);
      ctx.fillStyle = 'rgba(52, 50, 45, 0.20)';
      ctx.fillRect(strip.x + 2, y + 121, strip.w - 4, 5);
      // лёгкий скол на стыке гранитных блоков
      if (rng() < 0.45) {
        const chip = randomRange(rng, 3, 7);
        ctx.fillStyle = 'rgba(60, 57, 51, 0.22)';
        ctx.fillRect(strip.x + strip.w - chip - 3, y + randomRange(rng, 6, 112), chip, randomRange(rng, 3, 7));
      }
    }
  }

  // Rectangular pavers between the two edge bands, panorama 618.
  ctx.fillStyle = joint;
  ctx.fillRect(center.x, 0, center.w, SIZE);
  const cols = 24;
  const rows = 40;
  const slabW = center.w / cols;
  const slabH = SIZE / rows;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const x = center.x + col * slabW;
      const y = row * slabH;
      const tone = shade(pick(rng, slabTones), randomRange(rng, -0.07, 0.07));
      ctx.fillStyle = tone;
      ctx.fillRect(x + .65, y + .65, slabW - 1.3, slabH - 1.3);

      // мягкий перепад освещения по плите (верх светлее, низ темнее)
      const gradient = ctx.createLinearGradient(x, y, x + slabW, y + slabH);
      gradient.addColorStop(0, 'rgba(255, 253, 246, 0.10)');
      gradient.addColorStop(0.5, 'rgba(255, 253, 246, 0.0)');
      gradient.addColorStop(1, 'rgba(48, 46, 40, 0.12)');
      ctx.fillStyle = gradient;
      ctx.fillRect(x + 2, y + 2, slabW - 4, slabH - 4);

      // износ: водяные разводы, потёртости, въевшаяся пыль
      const blotches = rng()<.12 ? 1 : 0;
      for (let i = 0; i < blotches; i += 1) {
        const bx = x + randomRange(rng, 12, slabW - 12);
        const by = y + randomRange(rng, 12, slabH - 12);
        const radius = randomRange(rng, 14, 52);
        const dark = rng() < 0.6;
        const color = dark ? '#4a473f' : '#e6e2d6';
        const alpha = randomRange(rng, 0.03, dark ? 0.1 : 0.08);
        drawWrapped(ctx, SIZE, SIZE, bx, by, () => {
          const patch = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
          patch.addColorStop(0, rgba(color, alpha));
          patch.addColorStop(1, rgba(color, 0));
          ctx.fillStyle = patch;
          ctx.beginPath();
          ctx.arc(0, 0, radius, 0, TAU);
          ctx.fill();
        }, radius);
      }

      // сколы/затенение у шва
      ctx.strokeStyle = 'rgba(66, 63, 56, 0.16)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 3, y + 3, slabW - 6, slabH - 6);
    }
  }

  /* --- полосы кирпичной брусчатки вперевязку по краям --- */
  const brickH = 32;
  const brickW = 80;
  for (const band of [brickLeft, brickRight]) {
    ctx.fillStyle = '#6d4a39';
    ctx.fillRect(band.x, 0, band.w, SIZE);
    const rowsCount = SIZE / brickH; // 32 ряда — чётное число, стык бесшовный
    for (let row = 0; row < rowsCount; row += 1) {
      const y = row * brickH;
      const offset = row % 2 === 0 ? 0 : brickW / 2;
      for (let bx = band.x - brickW + offset; bx < band.x + band.w; bx += brickW) {
        const x0 = Math.max(band.x, bx);
        const x1 = Math.min(band.x + band.w, bx + brickW);
        const width = x1 - x0;
        if (width < 6) continue;
        const tone = shade(pick(rng, brickTones), randomRange(rng, -0.09, 0.09));
        ctx.fillStyle = tone;
        ctx.fillRect(x0 + 1.5, y + 1.5, width - 3, brickH - 3);
        // блик сверху и тень снизу — брусчатка выглядит объёмной, но не «пластиковой»
        ctx.fillStyle = 'rgba(255, 250, 240, 0.09)';
        ctx.fillRect(x0 + 1.5, y + 1.5, width - 3, 3);
        ctx.fillStyle = 'rgba(43, 32, 26, 0.18)';
        ctx.fillRect(x0 + 1.5, y + brickH - 5.5, width - 3, 4);
        if (rng() < 0.25) {
          ctx.fillStyle = 'rgba(56, 40, 30, 0.22)';
          ctx.fillRect(x0 + randomRange(rng, 2, Math.max(3, width - 8)), y + 1.5, 3, brickH - 3);
        }
      }
    }
  }

  // пыль и мелкий мусор в швах, лёгкое общее загрязнение
  for (let i = 0; i < 220; i += 1) {
    const x = randomRange(rng, 0, SIZE);
    const y = randomRange(rng, 0, SIZE);
    const radius = randomRange(rng, 0.6, 2.2);
    const light = rng() < 0.5;
    ctx.fillStyle = light ? 'rgba(214, 208, 192, 0.30)' : 'rgba(58, 54, 46, 0.24)';
    drawWrapped(ctx, SIZE, SIZE, x, y, () => {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, TAU);
      ctx.fill();
    }, 4);
  }

  addGrain(ctx, SIZE, SIZE, rng, 7);
  return makeTexture(canvas, { name: 'moto-promenade' });
}

/* -------------------------------------------------------------------------- */
/*  2. Плитка площади у перекрёстка                                             */
/* -------------------------------------------------------------------------- */

/**
 * Площадь: те же серые плиты, но крупнее (шахматный рисунок тонов) и с
 * декоративным радиальным ромбовидным орнаментом внутри каждой плиты.
 * Бесшовна по обеим осям.
 */
export function makePlazaTexture() {
  const SIZE = 1024;
  const rng = mulberry32(0x91a2b3);
  const { canvas, ctx } = makeCanvas(SIZE, SIZE);

  const joint = '#8c877d';
  const slabTones = ['#b7b2a6', '#a8a399', '#b2ada2', '#a9a499'];

  ctx.fillStyle = joint;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const cells = 4; // 256 px на плиту
  const cell = SIZE / cells;
  for (let row = 0; row < cells; row += 1) {
    for (let col = 0; col < cells; col += 1) {
      const x = col * cell;
      const y = row * cell;
      const base = (row + col) % 2 === 0 ? '#b7b2a6' : '#a8a399';
      ctx.fillStyle = shade(base, randomRange(rng, -0.06, 0.06));
      ctx.fillRect(x + 3, y + 3, cell - 6, cell - 6);

      // лёгкая радиальная подсветка плиты от центра
      const cx = x + cell / 2;
      const cy = y + cell / 2;
      const glow = ctx.createRadialGradient(cx, cy, 6, cx, cy, cell * 0.6);
      glow.addColorStop(0, 'rgba(250, 248, 240, 0.08)');
      glow.addColorStop(1, 'rgba(52, 50, 44, 0.10)');
      ctx.fillStyle = glow;
      ctx.fillRect(x + 3, y + 3, cell - 6, cell - 6);

      // радиальный рисунок: вписанные ромбы-кольца
      for (let ring = 0; ring < 3; ring += 1) {
        const half = 74 - ring * 22;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(Math.PI / 4);
        ctx.strokeStyle = ring % 2 === 0 ? 'rgba(62, 59, 52, 0.17)' : 'rgba(250, 248, 240, 0.11)';
        ctx.lineWidth = ring === 0 ? 4 : 2.5;
        ctx.strokeRect(-half, -half, half * 2, half * 2);
        ctx.restore();
      }

      // износ/разводы
      const blotches = 2 + Math.floor(rng() * 2);
      for (let i = 0; i < blotches; i += 1) {
        const bx = x + randomRange(rng, 16, cell - 16);
        const by = y + randomRange(rng, 16, cell - 16);
        const radius = randomRange(rng, 20, 64);
        const color = rng() < 0.6 ? '#48453d' : '#e4e0d4';
        const alpha = randomRange(rng, 0.03, 0.09);
        drawWrapped(ctx, SIZE, SIZE, bx, by, () => {
          const patch = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
          patch.addColorStop(0, rgba(color, alpha));
          patch.addColorStop(1, rgba(color, 0));
          ctx.fillStyle = patch;
          ctx.beginPath();
          ctx.arc(0, 0, radius, 0, TAU);
          ctx.fill();
        }, radius);
      }

      // затенение у шва
      ctx.strokeStyle = 'rgba(66, 63, 56, 0.18)';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x + 4, y + 4, cell - 8, cell - 8);

      // сколы на кромках
      if (rng() < 0.5) {
        ctx.fillStyle = 'rgba(60, 57, 51, 0.20)';
        ctx.beginPath();
        const chipX = x + randomRange(rng, 8, cell - 20);
        ctx.moveTo(chipX, y + 3);
        ctx.lineTo(chipX + randomRange(rng, 8, 18), y + 3);
        ctx.lineTo(chipX + randomRange(rng, -4, 12), y + 3 + randomRange(rng, 5, 12));
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // мелкая пыль
  for (let i = 0; i < 260; i += 1) {
    const x = randomRange(rng, 0, SIZE);
    const y = randomRange(rng, 0, SIZE);
    const radius = randomRange(rng, 0.6, 2.4);
    const light = rng() < 0.5;
    ctx.fillStyle = light ? 'rgba(216, 210, 194, 0.30)' : 'rgba(58, 54, 46, 0.24)';
    drawWrapped(ctx, SIZE, SIZE, x, y, () => {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, TAU);
      ctx.fill();
    }, 4);
  }

  addGrain(ctx, SIZE, SIZE, rng, 6);
  return makeTexture(canvas, { name: 'moto-plaza' });
}

/* -------------------------------------------------------------------------- */
/*  3. Асфальт                                                                 */
/* -------------------------------------------------------------------------- */

/** Серый асфальт с мелким шумом, пятнами износа, заплатками и слабой колеёй. */
export function makeAsphaltTexture() {
  const SIZE = 512;
  const rng = mulberry32(0x1a5f00d);
  const { canvas, ctx } = makeCanvas(SIZE, SIZE);

  ctx.fillStyle = '#565a5e';
  ctx.fillRect(0, 0, SIZE, SIZE);

  // крупные неровности тона — старый, разношенный асфальт
  addBlotches(ctx, SIZE, SIZE, rng, {
    count: 30,
    minRadius: 22,
    maxRadius: 92,
    colors: ['#4b4e52', '#5f6368', '#515458', '#606367', '#494c50'],
    alphaMin: 0.10,
    alphaMax: 0.26,
  });

  // полоса ремонта: чуть более тёмная заплатка с обводкой по шву
  {
    const patchX = randomRange(rng, 40, 300);
    const patchY = randomRange(rng, 60, 380);
    const patchW = randomRange(rng, 110, 190);
    const patchH = randomRange(rng, 60, 120);
    const patchTone = shade('#4e5155', randomRange(rng, -0.08, 0.08));
    drawWrapped(ctx, SIZE, SIZE, patchX, patchY, () => {
      ctx.fillStyle = patchTone;
      ctx.fillRect(0, 0, patchW, patchH);
      ctx.strokeStyle = 'rgba(30, 31, 33, 0.30)';
      ctx.lineWidth = 3;
      ctx.strokeRect(0, 0, patchW, patchH);
    }, patchW + patchH);
  }

  // слабая колея (две полосы движения) — мягкие тёмные полосы вдоль дороги.
  // Координаты подобраны так, чтобы при зеркальной раскладке полос вдоль оси
  // проезжей части получались четыре колеи — по две на каждую полосу.
  for (const cx of [SIZE * 0.22, SIZE * 0.42]) {
    const gradient = ctx.createLinearGradient(cx - 46, 0, cx + 46, 0);
    gradient.addColorStop(0, 'rgba(40, 42, 44, 0)');
    gradient.addColorStop(0.5, 'rgba(40, 42, 44, 0.15)');
    gradient.addColorStop(1, 'rgba(40, 42, 44, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(cx - 46, 0, 92, SIZE);
    // светлый гребень между колеями
    const ridge = ctx.createLinearGradient(cx - 18, 0, cx + 18, 0);
    ridge.addColorStop(0, 'rgba(190, 194, 198, 0)');
    ridge.addColorStop(0.5, 'rgba(190, 194, 198, 0.07)');
    ridge.addColorStop(1, 'rgba(190, 194, 198, 0)');
    ctx.fillStyle = ridge;
    ctx.fillRect(cx - 18, 0, 36, SIZE);
  }

  // трещины
  for (let i = 0; i < 8; i += 1) {
    const startX = randomRange(rng, 0, SIZE);
    const startY = randomRange(rng, 0, SIZE);
    const segments = 4 + Math.floor(rng() * 5);
    const points = [];
    let px = 0;
    let py = 0;
    for (let s = 0; s < segments; s += 1) {
      px += randomRange(rng, -16, 26);
      py += randomRange(rng, -26, 30);
      points.push([px, py]);
    }
    const crackAlpha = randomRange(rng, 0.16, 0.32);
    const crackWidth = randomRange(rng, 1, 2.2);
    drawWrapped(ctx, SIZE, SIZE, startX, startY, () => {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (const point of points) ctx.lineTo(point[0], point[1]);
      ctx.strokeStyle = `rgba(32, 33, 35, ${crackAlpha})`;
      ctx.lineWidth = crackWidth;
      ctx.lineCap = 'round';
      ctx.stroke();
    }, 120);
  }

  // мелкая крошка: светлые и тёмные вкрапления
  for (let i = 0; i < 900; i += 1) {
    const x = randomRange(rng, 0, SIZE);
    const y = randomRange(rng, 0, SIZE);
    const radius = randomRange(rng, 0.5, 1.9);
    const tone = rng();
    const fill = tone < 0.42
      ? 'rgba(128, 132, 136, 0.35)'
      : tone < 0.8
        ? 'rgba(38, 40, 42, 0.35)'
        : 'rgba(170, 173, 176, 0.28)';
    ctx.fillStyle = fill;
    drawWrapped(ctx, SIZE, SIZE, x, y, () => {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, TAU);
      ctx.fill();
    }, 4);
  }

  addGrain(ctx, SIZE, SIZE, rng, 13);
  return makeTexture(canvas, { name: 'moto-asphalt' });
}

/* -------------------------------------------------------------------------- */
/*  4. Весенний газон                                                          */
/* -------------------------------------------------------------------------- */

/** Приглушённый весенний газон: пятна травы, тёмные проплешины, отдельные травинки. */
export function makeGrassTexture() {
  const SIZE = 512;
  const rng = mulberry32(0x6a2f11);
  const { canvas, ctx } = makeCanvas(SIZE, SIZE);

  ctx.fillStyle = '#6f8043';
  ctx.fillRect(0, 0, SIZE, SIZE);

  // неоднородность травяного покрова
  addBlotches(ctx, SIZE, SIZE, rng, {
    count: 36,
    minRadius: 28,
    maxRadius: 110,
    colors: ['#7d8f4c', '#5f7038', '#798a48', '#65763c'],
    alphaMin: 0.16,
    alphaMax: 0.38,
  });

  // проплешины и вытоптанные места (весна, земля ещё видна)
  addBlotches(ctx, SIZE, SIZE, rng, {
    count: 9,
    minRadius: 10,
    maxRadius: 42,
    colors: ['#6b5b3e', '#5c4d34', '#75664a'],
    alphaMin: 0.28,
    alphaMax: 0.55,
  });

  // отдельные травинки: короткие штрихи со слегка наклонённым направлением
  const blades = ['#7f9150', '#677a3c', '#8a9a58', '#5c6e35', '#93a262', '#6d8043'];
  for (let i = 0; i < 2400; i += 1) {
    const x = randomRange(rng, 0, SIZE);
    const y = randomRange(rng, 0, SIZE);
    const length = randomRange(rng, 2.5, 8);
    const angle = -Math.PI / 2 + randomRange(rng, -0.8, 0.8);
    const color = pick(rng, blades);
    const alpha = randomRange(rng, 0.3, 0.7);
    const lineWidth = randomRange(rng, 0.7, 1.5);
    const endX = Math.cos(angle) * length;
    const endY = Math.sin(angle) * length;
    const bendX = Math.cos(angle + 0.25) * length * 0.45;
    const bendY = Math.sin(angle + 0.25) * length * 0.45;
    drawWrapped(ctx, SIZE, SIZE, x, y, () => {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(bendX, bendY, endX, endY);
      ctx.strokeStyle = rgba(color, alpha);
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'round';
      ctx.stroke();
    }, 12);
  }

  // редкая прошлогодняя подстилка
  for (let i = 0; i < 220; i += 1) {
    const x = randomRange(rng, 0, SIZE);
    const y = randomRange(rng, 0, SIZE);
    const length = randomRange(rng, 3, 9);
    const angle = randomRange(rng, 0, TAU);
    const endX = Math.cos(angle) * length;
    const endY = Math.sin(angle) * length;
    ctx.strokeStyle = `rgba(120, 104, 64, ${randomRange(rng, 0.18, 0.36)})`;
    drawWrapped(ctx, SIZE, SIZE, x, y, () => {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(endX, endY);
      ctx.lineWidth = 1;
      ctx.stroke();
    }, 12);
  }

  addGrain(ctx, SIZE, SIZE, rng, 5);
  return makeTexture(canvas, { name: 'moto-grass' });
}

/* -------------------------------------------------------------------------- */
/*  5. Панельный орнамент                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Вертикальная полоса орнамента советской панельной девятиэтажки: цепочка
 * ромбов и зигзаги по краям. Фон прозрачный, рисунок — colorHex,
 * тайлится по вертикали.
 */
export function makeOrnamentTexture(colorHex = '#c06a34') {
  const W = 256;
  const H = 512;
  const period = 128; // 4 повтора на высоту — стык бесшовный
  const rng = mulberry32(0x0a11a2);
  const { canvas, ctx } = makeCanvas(W, H);

  const base = normalizeColor(colorHex, '#c06a34');
  const dark = shade(base, -0.38);
  const light = shade(base, 0.32);
  const centerX = W / 2;

  /* --- крайние вертикальные рёбра полосы --- */
  ctx.fillStyle = rgba(base, 0.72);
  ctx.fillRect(18, 0, 10, H);
  ctx.fillRect(W - 28, 0, 10, H);
  ctx.fillStyle = rgba(dark, 0.35);
  ctx.fillRect(18, 0, 3, H);
  ctx.fillRect(W - 28, 0, 3, H);

  /* --- боковые зигзаги («ёлочка») --- */
  const drawZigzag = (fromX, toX) => {
    ctx.beginPath();
    const step = 32;
    let toggle = false;
    for (let y = 0; y <= H; y += step) {
      const x = toggle ? toX : fromX;
      if (y === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      toggle = !toggle;
    }
    ctx.strokeStyle = rgba(base, 0.95);
    ctx.lineWidth = 9;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = rgba(light, 0.35);
    ctx.lineWidth = 2.5;
    ctx.stroke();
  };
  drawZigzag(44, 76);
  drawZigzag(W - 44, W - 76);

  /* --- центральная цепочка ромбов --- */
  for (let i = 0; i < H / period; i += 1) {
    const cy = i * period + period / 2;
    const halfW = 44;
    const halfH = 52;
    const diamond = (hw, hh) => {
      ctx.beginPath();
      ctx.moveTo(centerX, cy - hh);
      ctx.lineTo(centerX + hw, cy);
      ctx.lineTo(centerX, cy + hh);
      ctx.lineTo(centerX - hw, cy);
      ctx.closePath();
    };

    // тень-рельеф (смещённая тёмная копия)
    diamond(halfW, halfH);
    ctx.save();
    ctx.translate(2.5, 3.5);
    ctx.strokeStyle = rgba(dark, 0.32);
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.restore();

    // основной контур ромба
    diamond(halfW, halfH);
    ctx.strokeStyle = base;
    ctx.lineWidth = 12;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // светлая фаска по внутренней кромке
    diamond(halfW - 7, halfH - 7);
    ctx.strokeStyle = rgba(light, 0.45);
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // ядро ромба
    diamond(15, 18);
    ctx.fillStyle = base;
    ctx.fill();

    // короткие перемычки к рёбрам полосы
    ctx.fillStyle = rgba(base, 0.8);
    ctx.fillRect(38, cy - 4, 34, 8);
    ctx.fillRect(W - 72, cy - 4, 34, 8);

    // горизонтальный шов между панелями
    if (i > 0) {
      ctx.fillStyle = rgba(dark, 0.22);
      ctx.fillRect(0, i * period - 1.5, W, 3);
    }
  }

  // лёгкая неоднородность бетона/краски (детерминированная, без «пластика»)
  for (let i = 0; i < 260; i += 1) {
    const x = randomRange(rng, 0, W);
    const y = randomRange(rng, 0, H);
    const radius = randomRange(rng, 0.5, 2.4);
    ctx.fillStyle = rng() < 0.5 ? rgba(light, 0.18) : rgba(dark, 0.16);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
  }

  return makeTexture(canvas, {
    repeatX: false,
    repeatY: true,
    name: 'moto-ornament',
  });
}

/* -------------------------------------------------------------------------- */
/*  6. Вывеска магазина                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Вывеска магазина: фон bg, крупный жирный текст fg, тонкая окантовка,
 * лёгкая тень. Кегль подбирается автоматически под ширину поля.
 */
export function makeSignTexture(text = '', bg = '#243040', fg = '#f4efe2') {
  const W = 1024;
  const H = 256;
  const rng = mulberry32(0x51fade);
  const { canvas, ctx } = makeCanvas(W, H);

  const background = normalizeColor(bg, '#243040');
  const foreground = normalizeColor(fg, '#f4efe2');

  ctx.fillStyle = background;
  ctx.fillRect(0, 0, W, H);

  // объём: светлее сверху, темнее снизу
  const gradient = ctx.createLinearGradient(0, 0, 0, H);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 0.10)');
  gradient.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0.18)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);

  // окантовка в цвет текста
  ctx.strokeStyle = rgba(foreground, 0.55);
  ctx.lineWidth = 5;
  ctx.strokeRect(11, 11, W - 22, H - 22);
  ctx.strokeStyle = rgba(foreground, 0.20);
  ctx.lineWidth = 2;
  ctx.strokeRect(23, 23, W - 46, H - 46);

  const content = String(text ?? '').trim();
  if (content) {
    const maxWidth = W - 140;
    let size = 148;
    ctx.font = `700 ${size}px ${FONT_STACK}`;
    while (size > 34 && ctx.measureText(content).width > maxWidth) {
      size -= 4;
      ctx.font = `700 ${size}px ${FONT_STACK}`;
    }
    const measured = Math.max(1, ctx.measureText(content).width);
    const scaleX = measured > maxWidth ? maxWidth / measured : 1;

    ctx.save();
    ctx.translate(W / 2, H / 2 + 6);
    if (scaleX < 1) ctx.scale(scaleX, 1);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // мягкая тень под буквами
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fillText(content, 3, 5);
    // тонкий тёмный контур для читаемости на любом фоне
    ctx.lineWidth = Math.max(2, size * 0.035);
    ctx.strokeStyle = rgba(shade(background, -0.45), 0.6);
    ctx.strokeText(content, 0, 0);
    ctx.fillStyle = foreground;
    ctx.fillText(content, 0, 0);
    ctx.restore();
  }

  // лёгкий износ углов и пыль на вывеске
  for (let i = 0; i < 80; i += 1) {
    const x = randomRange(rng, 0, W);
    const y = randomRange(rng, 0, H);
    ctx.fillStyle = rng() < 0.5
      ? `rgba(255, 255, 255, ${randomRange(rng, 0.02, 0.06)})`
      : `rgba(0, 0, 0, ${randomRange(rng, 0.02, 0.06)})`;
    ctx.fillRect(x, y, randomRange(rng, 1, 3), randomRange(rng, 1, 3));
  }

  return makeTexture(canvas, {
    repeatX: false,
    repeatY: false,
    name: 'moto-sign',
  });
}

/* -------------------------------------------------------------------------- */
/*  7. Баннер арки                                                             */
/* -------------------------------------------------------------------------- */

/** Звезда (для праздничного оформления баннера). */
function drawStar(ctx, cx, cy, outer, color) {
  const inner = outer * 0.45;
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/** Георгиевская лента: диагональные чёрно-оранжевые полосы в заданном прямоугольнике. */
function drawGeorgeRibbon(ctx, x, y, width, height) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();

  ctx.fillStyle = '#d8811f';
  ctx.fillRect(x, y, width, height);

  const stripe = 30;
  const colors = ['#1c1b19', '#d8811f', '#1c1b19', '#d8811f', '#1c1b19'];
  ctx.save();
  ctx.translate(x + width / 2, y + height / 2);
  ctx.rotate(-Math.PI / 4);
  const span = (width + height) * 1.4;
  let index = 0;
  for (let offset = -span; offset < span; offset += stripe) {
    ctx.fillStyle = colors[index % colors.length];
    index += 1;
    ctx.fillRect(offset, -span, stripe, span * 2);
  }
  ctx.restore();

  // объём: затемнение к внешним краям ленты
  const edge = ctx.createLinearGradient(x, 0, x + width, 0);
  edge.addColorStop(0, 'rgba(22, 8, 8, 0.38)');
  edge.addColorStop(0.3, 'rgba(22, 8, 8, 0)');
  edge.addColorStop(0.7, 'rgba(22, 8, 8, 0)');
  edge.addColorStop(1, 'rgba(22, 8, 8, 0.38)');
  ctx.fillStyle = edge;
  ctx.fillRect(x, y, width, height);
  ctx.restore();

  // золотые разделительные линии
  ctx.strokeStyle = '#d9b45a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + width, y);
  ctx.lineTo(x + width, y + height);
  if (x > 0) {
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + height);
  }
  ctx.stroke();
}

/**
 * Красный праздничный баннер арки «С ДНЁМ ВЕЛИКОЙ ПОБЕДЫ!»:
 * красное поле, золотые буквы, георгиевские ленты по краям, золотая рамка.
 */
export function makeBannerTexture(text = 'С ДНЁМ ВЕЛИКОЙ ПОБЕДЫ!') {
  const W = 2048;
  const H = 256;
  const rng = mulberry32(0x9d3a47);
  const { canvas, ctx } = makeCanvas(W, H);

  const red = '#a8232b';
  const gold = '#e8c86a';

  ctx.fillStyle = red;
  ctx.fillRect(0, 0, W, H);

  // фактура ткани: мягкие вертикальные складки
  const baseGradient = ctx.createLinearGradient(0, 0, 0, H);
  baseGradient.addColorStop(0, 'rgba(255, 255, 255, 0.10)');
  baseGradient.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
  baseGradient.addColorStop(1, 'rgba(0, 0, 0, 0.20)');
  ctx.fillStyle = baseGradient;
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 46; i += 1) {
    const x = randomRange(rng, 0, W);
    const width = randomRange(rng, 1, 5);
    ctx.fillStyle = rng() < 0.5
      ? `rgba(255, 240, 220, ${randomRange(rng, 0.02, 0.05)})`
      : `rgba(40, 6, 8, ${randomRange(rng, 0.02, 0.06)})`;
    ctx.fillRect(x, 0, width, H);
  }

  // георгиевские ленты по краям
  const ribbonWidth = 180;
  drawGeorgeRibbon(ctx, 0, 0, ribbonWidth, H);
  drawGeorgeRibbon(ctx, W - ribbonWidth, 0, ribbonWidth, H);

  // золотая рамка
  ctx.strokeStyle = gold;
  ctx.lineWidth = 6;
  ctx.strokeRect(7, 7, W - 14, H - 14);
  ctx.strokeStyle = rgba(gold, 0.45);
  ctx.lineWidth = 2;
  ctx.strokeRect(19, 19, W - 38, H - 38);

  // звёзды между лентами и текстом
  drawStar(ctx, ribbonWidth + 70, H / 2, 24, gold);
  drawStar(ctx, W - ribbonWidth - 70, H / 2, 24, gold);

  const content = String(text ?? '').trim();
  if (content) {
    const maxWidth = W - 2 * (ribbonWidth + 160);
    let size = 150;
    ctx.font = `800 ${size}px "Arial Black", ${FONT_STACK}`;
    while (size > 40 && ctx.measureText(content).width > maxWidth) {
      size -= 4;
      ctx.font = `800 ${size}px "Arial Black", ${FONT_STACK}`;
    }
    const measured = Math.max(1, ctx.measureText(content).width);
    const scaleX = measured > maxWidth ? maxWidth / measured : 1;

    ctx.save();
    ctx.translate(W / 2, H / 2 + 4);
    if (scaleX < 1) ctx.scale(scaleX, 1);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = 'rgba(52, 8, 10, 0.55)';
    ctx.fillText(content, 4, 6);

    ctx.lineWidth = Math.max(2, size * 0.03);
    ctx.strokeStyle = 'rgba(90, 22, 20, 0.55)';
    ctx.strokeText(content, 0, 0);

    const goldGradient = ctx.createLinearGradient(0, -H * 0.28, 0, H * 0.3);
    goldGradient.addColorStop(0, '#f8e5ad');
    goldGradient.addColorStop(0.45, '#e8c86a');
    goldGradient.addColorStop(1, '#c39b46');
    ctx.fillStyle = goldGradient;
    ctx.fillText(content, 0, 0);
    ctx.restore();
  }

  // тканевое зерно
  addGrain(ctx, W, H, rng, 5);
  return makeTexture(canvas, {
    repeatX: false,
    repeatY: false,
    name: 'moto-banner',
  });
}

/* -------------------------------------------------------------------------- */
/*  8. Флажок на фонарь                                                        */
/* -------------------------------------------------------------------------- */

/** Маленький красный флажок с белым орнаментом (ромбы, полосы, шевроны). */
export function makeStreetFlagTexture() {
  const W = 256;
  const H = 512;
  const rng = mulberry32(0x7fa551);
  const { canvas, ctx } = makeCanvas(W, H);

  // основа: ткань с мягким вертикальным градиентом
  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#b62c31');
  base.addColorStop(0.55, '#b0242a');
  base.addColorStop(1, '#9a1e24');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  // тканевое переплетение
  for (let i = 0; i < 18; i += 1) {
    const x = randomRange(rng, 0, W);
    const y = randomRange(rng, 0, H);
    const length = randomRange(rng, 20, 80);
    ctx.strokeStyle = rng() < 0.5
      ? `rgba(255, 255, 255, ${randomRange(rng, 0.02, 0.05)})`
      : `rgba(30, 0, 4, ${randomRange(rng, 0.03, 0.07)})`;
    ctx.lineWidth = randomRange(rng, 1, 3);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + randomRange(rng, -6, 6), y + length);
    ctx.stroke();
  }

  // белая рамка и полосы
  const white = 'rgba(240, 235, 224, 0.94)';
  ctx.strokeStyle = white;
  ctx.lineWidth = 6;
  ctx.strokeRect(16, 16, W - 32, H - 32);
  ctx.fillStyle = white;
  ctx.fillRect(32, 48, W - 64, 8);
  ctx.fillRect(32, H - 56, W - 64, 8);

  // центральный ромб контуром + ядро
  const diamond = (cx, cy, hw, hh) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy - hh);
    ctx.lineTo(cx + hw, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx - hw, cy);
    ctx.closePath();
  };

  diamond(W / 2, 196, 70, 86);
  ctx.strokeStyle = white;
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 2;
  diamond(W / 2, 196, 56, 72);
  ctx.stroke();
  diamond(W / 2, 196, 22, 28);
  ctx.fillStyle = white;
  ctx.fill();

  // шевроны-«ёлочка» ниже ромба
  ctx.strokeStyle = white;
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  for (let i = 0; i < 3; i += 1) {
    const y = 336 + i * 34;
    ctx.beginPath();
    ctx.moveTo(52, y);
    ctx.lineTo(W / 2, y + 26);
    ctx.lineTo(W - 52, y);
    ctx.stroke();
  }

  // маленький ромб внизу
  diamond(W / 2, 470, 14, 18);
  ctx.fillStyle = white;
  ctx.fill();

  // тень складки у левого края (флажок на фонаре развевается)
  const fold = ctx.createLinearGradient(0, 0, 60, 0);
  fold.addColorStop(0, 'rgba(20, 0, 4, 0.28)');
  fold.addColorStop(1, 'rgba(20, 0, 4, 0)');
  ctx.fillStyle = fold;
  ctx.fillRect(0, 0, 60, H);

  addGrain(ctx, W, H, rng, 5);
  return makeTexture(canvas, {
    repeatX: false,
    repeatY: false,
    name: 'moto-street-flag',
  });
}

/* -------------------------------------------------------------------------- */
/*  9. Знак ограничения высоты                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Белый круг со знаком ограничения высоты: красная окантовка, чёрные цифры,
 * треугольники сверху и снизу (как на знаке 3.13). Фон прозрачный.
 */
export function makeClearanceTexture(text = '4,0') {
  const SIZE = 256;
  const rng = mulberry32(0x2c0de1);
  const { canvas, ctx } = makeCanvas(SIZE, SIZE);

  const cx = SIZE / 2;
  const cy = SIZE / 2;
  const radius = 118;

  // белое поле знака
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, TAU);
  ctx.fillStyle = '#f4f1e8';
  ctx.fill();

  // тонкая тёмная кромка, чтобы знак не сливался со стеной
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 0.5, 0, TAU);
  ctx.strokeStyle = 'rgba(40, 40, 40, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // красная окантовка
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 13, 0, TAU);
  ctx.strokeStyle = '#b72a2c';
  ctx.lineWidth = 19;
  ctx.stroke();

  // лёгкий блик на эмали (сверху слева)
  const gloss = ctx.createRadialGradient(cx - 34, cy - 40, 6, cx - 34, cy - 40, 110);
  gloss.addColorStop(0, 'rgba(255, 255, 255, 0.25)');
  gloss.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 22, 0, TAU);
  ctx.fillStyle = gloss;
  ctx.fill();

  const content = String(text ?? '').trim() || '4,0';

  // цифры: автоподбор кегля под внутреннее поле круга
  let size = 96;
  ctx.font = `700 ${size}px "Arial Narrow", ${FONT_STACK}`;
  while (size > 34 && ctx.measureText(content).width > 118) {
    size -= 4;
    ctx.font = `700 ${size}px "Arial Narrow", ${FONT_STACK}`;
  }
  const measured = Math.max(1, ctx.measureText(content).width);
  const scaleX = measured > 118 ? 118 / measured : 1;

  ctx.save();
  ctx.translate(cx, cy + 4);
  if (scaleX < 1) ctx.scale(scaleX, 1);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1d1d1d';
  ctx.fillText(content, 0, 0);
  ctx.restore();

  // треугольники сверху и снизу, указывающие на цифры (знак 3.13)
  const triangle = (topY, direction) => {
    ctx.beginPath();
    if (direction > 0) {
      // острие вниз
      ctx.moveTo(cx - 22, topY);
      ctx.lineTo(cx + 22, topY);
      ctx.lineTo(cx, topY + 17);
    } else {
      // острие вверх
      ctx.moveTo(cx - 22, topY);
      ctx.lineTo(cx + 22, topY);
      ctx.lineTo(cx, topY - 17);
    }
    ctx.closePath();
    ctx.fillStyle = '#1d1d1d';
    ctx.fill();
  };
  triangle(cy - 74, 1);
  triangle(cy + 74, -1);

  // мелкая пыль/царапины на эмали
  for (let i = 0; i < 24; i += 1) {
    const angle = randomRange(rng, 0, TAU);
    const distance = randomRange(rng, 10, radius - 26);
    const x = cx + Math.cos(angle) * distance;
    const y = cy + Math.sin(angle) * distance;
    ctx.fillStyle = `rgba(70, 68, 62, ${randomRange(rng, 0.03, 0.09)})`;
    ctx.fillRect(x, y, randomRange(rng, 1, 3), randomRange(rng, 1, 2));
  }

  return makeTexture(canvas, {
    repeatX: false,
    repeatY: false,
    name: 'moto-clearance',
  });
}

/* -------------------------------------------------------------------------- */
/*  10. Гирлянда флажков                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Полоса праздничных флажков (красный/белый/синий) на шнуре для перетяжек
 * через улицу. Прозрачный фон, бесшовна по горизонтали.
 */
export function makeGarlandTexture() {
  const W = 1024;
  const H = 128;
  const rng = mulberry32(0x5f1a66);
  const { canvas, ctx } = makeCanvas(W, H);

  // 15 флажков: ширина полосы кратна трём цветам, поэтому рисунок
  // (красный → белый → синий) без разрыва продолжается при тайлинге.
  const flagsCount = 15;
  const period = W / flagsCount;
  const flagColors = [
    { base: '#a8232b', dark: '#7d151c', light: '#c2453f' }, // красный
    { base: '#ddd6c6', dark: '#b3ab97', light: '#f2ecdd' }, // белый (тёплый)
    { base: '#2f5178', dark: '#213b58', light: '#4a6f96' }, // синий
  ];

  // шнур
  ctx.strokeStyle = '#4a4034';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 16);
  ctx.lineTo(W, 16);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 245, 225, 0.10)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 13);
  ctx.lineTo(W, 13);
  ctx.stroke();

  const halfWidth = 29;
  const top = 16;
  const bottom = 104;
  for (let i = 0; i < flagsCount; i += 1) {
    const cx = i * period + period / 2;
    const palette = flagColors[i % flagColors.length];
    const skew = randomRange(rng, -4, 4);

    const fabric = ctx.createLinearGradient(0, top, 0, bottom);
    fabric.addColorStop(0, palette.light);
    fabric.addColorStop(0.5, palette.base);
    fabric.addColorStop(1, palette.dark);

    // полотнище
    ctx.beginPath();
    ctx.moveTo(cx - halfWidth, top);
    ctx.lineTo(cx + halfWidth, top);
    ctx.lineTo(cx + skew, bottom);
    ctx.closePath();
    ctx.fillStyle = fabric;
    ctx.fill();
    ctx.strokeStyle = rgba(palette.dark, 0.65);
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // блик по левой кромке
    ctx.beginPath();
    ctx.moveTo(cx - halfWidth + 3, top + 3);
    ctx.lineTo(cx - halfWidth + 11, top + 3);
    ctx.lineTo(cx + skew - 4, bottom - 10);
    ctx.lineTo(cx + skew - 11, bottom - 10);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.fill();

    // петля на шнуре
    ctx.fillStyle = '#4a4034';
    ctx.beginPath();
    ctx.arc(cx - halfWidth + 4, top, 3.2, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + halfWidth - 4, top, 3.2, 0, TAU);
    ctx.fill();
  }

  return makeTexture(canvas, {
    repeatX: true,
    repeatY: false,
    name: 'moto-garland',
  });
}
