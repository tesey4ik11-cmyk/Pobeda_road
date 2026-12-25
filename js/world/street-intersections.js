// Find crossings on a street centreline, including separate carriageways.
export function streetCrossings(chain, roads, matches, margin = 1.5) {
  const hits = [];
  if (!chain) return hits;
  for (const road of roads || []) {
    if (!matches(road) || !Array.isArray(road.p)) continue;
    for (let i = 0; i < chain.points.length - 1; i++) {
      const a = chain.points[i], b = chain.points[i + 1];
      const ax = b[0] - a[0], az = b[1] - a[1], al = Math.hypot(ax, az);
      if (al < .01) continue;
      for (let j = 0; j < road.p.length - 1; j++) {
        const c = road.p[j], d = road.p[j + 1];
        const bx = d[0] - c[0], bz = d[1] - c[1], bl = Math.hypot(bx, bz);
        const cross = ax * bz - az * bx;
        if (bl < .01 || Math.abs(cross) < .02 * al * bl) continue;
        const dx = c[0] - a[0], dz = c[1] - a[1];
        const t = (dx * bz - dz * bx) / cross;
        const u = (dx * az - dz * ax) / cross;
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        const s = chain.cum[i] + t * al;
        const reach = (Math.max(2, Number(road.w) || 6.5) / 2 + margin) / (Math.abs(cross) / (al * bl));
        hits.push({ from: Math.max(0, s - reach), to: Math.min(chain.total, s + reach), s });
      }
    }
  }
  hits.sort((a, b) => a.from - b.from);
  const merged = [];
  for (const hit of hits) {
    const last = merged.at(-1);
    if (last && hit.from <= last.to + 5) last.to = Math.max(last.to, hit.to);
    else merged.push({ from: hit.from, to: hit.to });
  }
  return merged;
}

export function subtractCrossings(from, to, crossings) {
  const parts = [];
  let cursor = from;
  for (const gap of crossings) {
    if (gap.to <= cursor || gap.from >= to) continue;
    if (gap.from > cursor) parts.push([cursor, Math.min(to, gap.from)]);
    cursor = Math.max(cursor, gap.to);
  }
  if (cursor < to) parts.push([cursor, to]);
  return parts;
}
