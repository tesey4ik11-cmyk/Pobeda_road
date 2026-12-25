// Spatial queries against the same road widths used to draw the road mesh.
const FOOT = new Set(['footway', 'path', 'pedestrian']);

export function roadStyle(road, width) {
  if (FOOT.has(road.k)) return 'foot';
  if (road.carriageway && width >= 5.5) return 'divided';
  if (width >= 11 || String(road.l || '').toLowerCase().includes('проспект')) return 'avenue';
  if (width >= 6.5 && ['primary', 'secondary', 'tertiary'].includes(road.k)) return 'street';
  return 'lane';
}

export function roadOffset(style) {
  return style === 'foot' ? .15 : style === 'lane' ? .18 : style === 'street' ? .20 : .215;
}

export function segmentDistanceSquared(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2;
}

export class RoadSurfaceIndex {
  constructor(roads, widthOf, cell = 32) {
    this.cell = cell;
    this.cells = new Map();
    for (const road of roads || []) {
      if (!Array.isArray(road.p)) continue;
      const width = Math.max(2, widthOf(road));
      const style = roadStyle(road, width);
      for (let i = 1; i < road.p.length; i++) {
        const [ax, az] = road.p[i - 1], [bx, bz] = road.p[i];
        if (Math.hypot(bx - ax, bz - az) < .3) continue;
        const segment = { road, ax, az, bx, bz, radius: width / 2, style };
        this.insert(segment, Math.min(ax, bx) - width / 2, Math.min(az, bz) - width / 2,
          Math.max(ax, bx) + width / 2, Math.max(az, bz) + width / 2);
      }
    }
  }
  insert(value, minX, minZ, maxX, maxZ) {
    for (let x = Math.floor(minX / this.cell); x <= Math.floor(maxX / this.cell); x++) {
      for (let z = Math.floor(minZ / this.cell); z <= Math.floor(maxZ / this.cell); z++) {
        const key = x + ',' + z;
        if (!this.cells.has(key)) this.cells.set(key, []);
        this.cells.get(key).push(value);
      }
    }
  }
  hit(x, z, { margin = 0, ignore = null, drivable = false, matches = null } = {}) {
    let best = null;
    const r = Math.max(0, margin);
    for (let ix = Math.floor((x - r) / this.cell); ix <= Math.floor((x + r) / this.cell); ix++) {
      for (let iz = Math.floor((z - r) / this.cell); iz <= Math.floor((z + r) / this.cell); iz++) {
        for (const seg of this.cells.get(ix + ',' + iz) || []) {
          if (seg.road === ignore || (drivable && seg.style === 'foot') || (matches && !matches(seg.road))) continue;
          const d2 = segmentDistanceSquared(x, z, seg.ax, seg.az, seg.bx, seg.bz);
          if (d2 > (seg.radius + r) ** 2) continue;
          if (!best || roadOffset(seg.style) > roadOffset(best.style)) best = seg;
        }
      }
    }
    return best;
  }
}

function inTriangle(x, z, a, b, c) {
  const cross = (p, q) => (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]);
  const p = cross(a, b), q = cross(b, c), r = cross(c, a);
  return (p >= -1e-6 && q >= -1e-6 && r >= -1e-6) || (p <= 1e-6 && q <= 1e-6 && r <= 1e-6);
}

export class WalkSurfaceIndex {
  constructor(cell = 24) { this.cell = cell; this.cells = new Map(); }
  add(points, offset, level = null) {
    const xs = points.map(p => p[0]), zs = points.map(p => p[1]);
    const item = { points, offset, level };
    for (let x = Math.floor(Math.min(...xs) / this.cell); x <= Math.floor(Math.max(...xs) / this.cell); x++) {
      for (let z = Math.floor(Math.min(...zs) / this.cell); z <= Math.floor(Math.max(...zs) / this.cell); z++) {
        const key = x + ',' + z;
        if (!this.cells.has(key)) this.cells.set(key, []);
        this.cells.get(key).push(item);
      }
    }
  }
  offsetAt(x, z, ground = 0) {
    let offset = 0;
    const key = Math.floor(x / this.cell) + ',' + Math.floor(z / this.cell);
    for (const { points: p, offset: h, level } of this.cells.get(key) || []) {
      if (inTriangle(x, z, p[0], p[1], p[2]) || inTriangle(x, z, p[0], p[2], p[3])) offset = Math.max(offset, level == null ? h : level-ground);
    }
    return offset;
  }
}
