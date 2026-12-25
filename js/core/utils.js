/** Общие математические и геометрические утилиты игры. */

export const TAU = Math.PI * 2;

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function clamp01(value) {
  return clamp(value, 0, 1);
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Кадронезависимое сглаживание: доля приближения за dt при скорости rate. */
export function damp(current, target, rate, dt) {
  return lerp(current, target, 1 - Math.exp(-rate * dt));
}

export function dist2(ax, az, bx, bz) {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz;
}

export function dist(ax, az, bx, bz) {
  return Math.sqrt(dist2(ax, az, bx, bz));
}

/** Угол поворота (радианы) от точки A к B; 0 — на север (-z), по часовой стрелке. */
export function bearing(ax, az, bx, bz) {
  return Math.atan2(bx - ax, -(bz - az));
}

export function normalizeAngle(angle) {
  let a = angle % TAU;
  if (a > Math.PI) a -= TAU;
  if (a < -Math.PI) a += TAU;
  return a;
}

export function angleTo(current, target, rate, dt) {
  return current + normalizeAngle(target - current) * clamp01(rate * dt);
}

export function formatDistance(meters) {
  if (meters < 1000) return `${Math.max(1, Math.round(meters))} м`;
  return `${(meters / 1000).toFixed(1)} км`;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/** Точка внутри полигона [[x,z], ...] (ray casting). */
export function pointInPolygon(x, z, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const xi = polygon[i][0];
    const zi = polygon[i][1];
    const xj = polygon[j][0];
    const zj = polygon[j][1];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function closestPointOnSegment(px, pz, ax, az, bx, bz) {
  const abx = bx - ax;
  const abz = bz - az;
  const lengthSq = abx * abx + abz * abz;
  const t = lengthSq > 0 ? clamp01(((px - ax) * abx + (pz - az) * abz) / lengthSq) : 0;
  return [ax + abx * t, az + abz * t];
}

/**
 * Выталкивание круга (px,pz,r) из полигона здания.
 * Возвращает [x, z] — скорректированную позицию, либо null если пересечения нет.
 */
export function pushOutOfPolygon(px, pz, radius, polygon) {
  let closestX = 0;
  let closestZ = 0;
  let bestDistSq = Infinity;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [cx, cz] = closestPointOnSegment(px, pz, polygon[j][0], polygon[j][1], polygon[i][0], polygon[i][1]);
    const d = dist2(px, pz, cx, cz);
    if (d < bestDistSq) {
      bestDistSq = d;
      closestX = cx;
      closestZ = cz;
    }
  }
  const inside = pointInPolygon(px, pz, polygon);
  if (!inside && bestDistSq >= radius * radius) return null;
  let nx = px - closestX;
  let nz = pz - closestZ;
  const len = Math.hypot(nx, nz);
  if (len < 1e-4) {
    nx = 1;
    nz = 0;
  } else {
    nx /= len;
    nz /= len;
  }
  if (inside) {
    // внутри здания — выталкиваем в ближайшую сторону на радиус + запас
    return [closestX + nx * (radius + 0.05), closestZ + nz * (radius + 0.05)];
  }
  return [closestX + nx * radius, closestZ + nz * radius];
}

export function polygonBounds(polygon) {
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
  return { minX, maxX, minZ, maxZ };
}

export function polygonCentroid(polygon) {
  let x = 0;
  let z = 0;
  for (const point of polygon) {
    x += point[0];
    z += point[1];
  }
  return [x / polygon.length, z / polygon.length];
}

/** Площадь полигона в м² (по формуле шнурков). */
export function polygonArea(polygon) {
  let sum = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const [x1, z1] = polygon[i];
    const [x2, z2] = polygon[(i + 1) % polygon.length];
    sum += x1 * z2 - x2 * z1;
  }
  return Math.abs(sum) / 2;
}

export function polygonsOverlapBounds(a, b, pad = 0) {
  return !(a.maxX + pad < b.minX || a.minX - pad > b.maxX || a.maxZ + pad < b.minZ || a.minZ - pad > b.maxZ);
}

export function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Перевод широты/долготы в мировые метры (как в экспорте city.json). */
export function geoToWorld(lat, lon, origin) {
  const metersPerDegLat = 110540;
  const metersPerDegLon = 111320 * Math.cos((origin.lat * Math.PI) / 180);
  return [(lon - origin.lon) * metersPerDegLon, -(lat - origin.lat) * metersPerDegLat];
}
