import { pointInPolygon } from '../core/utils.js?v=2026-12-29-28';

function nearFootprint(x, z, polygon, radius) {
  if (pointInPolygon(x, z, polygon)) return true;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, az] = polygon[j], [bx, bz] = polygon[i];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    if ((x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2 < radius * radius) return true;
  }
  return false;
}

// Sweep a small camera sphere toward its desired position.
export function cameraClearFraction(grid, from, to, radius = .22) {
  if (!grid) return 1;
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const length = Math.hypot(dx, dy, dz);
  if (length < .001) return 1;
  const colliders = grid.query((from.x + to.x) / 2, (from.z + to.z) / 2, length / 2 + radius + 1);
  if (!colliders.length) return 1;
  const blocked = (t) => {
    const x = from.x + dx * t, y = from.y + dy * t, z = from.z + dz * t;
    for (const c of colliders) {
      const b = c.bounds;
      if (x < b.minX - radius || x > b.maxX + radius || z < b.minZ - radius || z > b.maxZ + radius) continue;
      if (y + radius < c.padY - 1 || y - radius > (c.topY ?? c.padY + c.floors * 3 + 2.9)) continue;
      if (nearFootprint(x, z, c.polygon, radius)) return true;
    }
    return false;
  };
  const steps = Math.ceil(length / .14);
  for (let i = 0; i <= steps; i++) {
    if (!blocked(i / steps)) continue;
    let lo = Math.max(0, (i - 1) / steps), hi = i / steps;
    for (let j = 0; j < 5; j++) {
      const mid = (lo + hi) / 2;
      if (blocked(mid)) hi = mid;
      else lo = mid;
    }
    return Math.max(0, lo - .08 / length);
  }
  return 1;
}
