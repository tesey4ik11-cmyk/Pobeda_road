import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { spatialInstances } from '../graphics/spatial-batches.js?v=2026-12-28-26';

const Y = new T.Vector3(0, 1, 0);

export function powerProfile(voltage) {
  const high = voltage >= 100000;
  return high
    ? { levels: [[0, 3.25], [5, 2.45], [10, 1.65], [15, 1.05], [20, .74], [24, .45], [27.5, .12]],
        arms: [[16.1, 5.3], [20.6, 4.65], [24.7, 3.85]], insulator: 1.18, top: 28.1 }
    : { levels: [[0, 2.05], [4, 1.55], [8, 1.05], [12, .65], [15.8, .36], [18.5, .12]],
        arms: [[15.8, 3.1], [18.5, 0]], insulator: .85, top: 19 };
}

// Positions in the cross-section, shared by crossarms and cable endpoints.
export function cableAttachments(voltage) {
  const p = powerProfile(voltage);
  return voltage >= 100000
    ? p.arms.flatMap(([h, w]) => [[-w, h - p.insulator], [w, h - p.insulator]]).concat([[0, p.top]])
    : [[-p.arms[0][1], p.arms[0][0] - p.insulator],
      [p.arms[0][1], p.arms[0][0] - p.insulator], [0, p.arms[1][0] - p.insulator]];
}

export function cableHeight(a, b, t, span, voltage) {
  const sag = Math.min(voltage >= 100000 ? 8 : 5, span * (voltage >= 100000 ? .032 : .025));
  return a + (b - a) * t - 4 * sag * t * (1 - t);
}

export function buildPowerNetwork(data, terrain, colliders = []) {
  const group = new T.Group();
  group.name = 'Линии электропередачи у проспекта';
  const steel = [], concrete = [], insulators = [], wires = [];
  const supports = new Map();
  const v = (x, y, z) => new T.Vector3(x, y, z);
  function part(list, geometry, material, name, shadows = true) {
    if (!list.length) return;
    const mesh = new T.InstancedMesh(geometry, material, list.length);
    list.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.name = name;
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    group.add(spatialInstances(mesh));
  }
  function beam(list, a, b, r) {
    const d = b.clone().sub(a), length = d.length();
    if (length < .001) return;
    list.push(new T.Matrix4().compose(a.clone().add(b).multiplyScalar(.5),
      new T.Quaternion().setFromUnitVectors(Y, d.normalize()), v(r, length, r)));
  }
  function box(list, p, x, y, z, angle = 0) {
    list.push(new T.Matrix4().compose(p, new T.Quaternion().setFromAxisAngle(Y, angle), v(x, y, z)));
  }
  for (const s of data?.supports || []) {
    const [x, z] = s.p, ground = terrain.meshHeightAt(x, z);
    const length = Math.hypot(...s.axis) || 1, ax = s.axis[0] / length, az = s.axis[1] / length;
    const rx = -az, rz = ax, angle = Math.atan2(-rz, rx);
    const at = (u, h, w = 0) => v(x + rx * u + ax * w, ground + h, z + rz * u + az * w);
    supports.set(s.id, { at, ground, x, z });
    const p = powerProfile(s.voltage), high = s.voltage >= 100000;
    if (s.kind === 'concrete') {
      const top = high ? p.top : p.arms[1][0];
      box(concrete, at(0, .08), 1.15, .55, 1.15, angle);
      beam(concrete, at(0, .15), at(0, top), high ? .32 : .23);
      for (const [h, w] of p.arms) {
        if (!w) continue;
        beam(steel, at(-w, h), at(w, h), .10);
        for (const sign of [-1, 1]) beam(steel, at(0, h - 1.5), at(sign * w, h), .065);
      }
    } else {
      const corners = (h, w) => [at(-w, h, -w), at(w, h, -w), at(w, h, w), at(-w, h, w)];
      const base = p.levels[0][1];
      for (const a of [-base, base]) for (const b of [-base, base])
        box(concrete, at(a, .12, b), 1.08, .58, 1.08, angle);
      for (let i = 1; i < p.levels.length; i++) {
        const [h0, w0] = p.levels[i - 1], [h1, w1] = p.levels[i];
        const lo = corners(h0, w0), hi = corners(h1, w1);
        for (let j = 0; j < 4; j++) {
          const k = (j + 1) % 4;
          beam(steel, lo[j], hi[j], i < 3 ? .13 : .09);
          beam(steel, hi[j], hi[k], .065);
          beam(steel, lo[j], hi[k], .055);
          beam(steel, lo[k], hi[j], .055);
        }
      }
      for (const [h, w] of p.arms) {
        if (!w) continue;
        for (const sign of [-1, 1]) {
          const tip = at(sign * w, h);
          for (const depth of [-.42, .42]) {
            beam(steel, at(0, h, depth), tip, .075);
            beam(steel, at(0, h - 1.65, depth), tip, .065);
          }
        }
      }
      if (high) beam(steel, at(0, p.levels.at(-1)[0]), at(0, p.top), .055);
    }
    for (const [u, h] of cableAttachments(s.voltage)) {
      if (high && u === 0) continue;
      const top = h + p.insulator;
      beam(steel, at(u, h), at(u, top), .035);
      for (let j = 0; j < 6; j++)
        box(insulators, at(u, h + .14 + j * (p.insulator - .22) / 5), .24, .095, .24, angle);
    }
    // A compact collision footprint keeps vehicles clear of the foundations.
    const radius = s.kind === 'concrete' ? .65 : p.levels[0][1] + .55;
    const polygon = [[x - radius, z - radius], [x + radius, z - radius],
      [x + radius, z + radius], [x - radius, z + radius]];
    colliders.push({ polygon, bounds: { minX: x - radius, maxX: x + radius,
      minZ: z - radius, maxZ: z + radius }, padY: ground, topY: ground + 1, floors: 1 });
  }
  for (const span of data?.spans || []) {
    const a = supports.get(span.a), b = supports.get(span.b);
    if (!a || !b) continue;
    const length = Math.hypot(a.x - b.x, a.z - b.z);
    for (const [u, h] of cableAttachments(span.voltage)) {
      const start = a.at(u, h), end = b.at(u, h);
      let prev = start;
      const steps = Math.max(8, Math.ceil(length / 16));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, next = start.clone().lerp(end, t);
        next.y = cableHeight(start.y, end.y, t, length, span.voltage);
        beam(wires, prev, next, u === 0 && span.voltage >= 100000 ? .022 : .035);
        prev = next;
      }
    }
  }
  part(steel, new T.CylinderGeometry(1, 1, 1, 4), new T.MeshStandardMaterial({
    color: 0x8b9290, metalness: .58, roughness: .67 }), 'Стальные конструкции ЛЭП');
  part(concrete, new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({
    color: 0xaaa79c, roughness: .94 }), 'Фундаменты ЛЭП');
  part(insulators, new T.CylinderGeometry(.5, .5, 1, 8), new T.MeshStandardMaterial({
    color: 0x667d71, metalness: .17, roughness: .3 }), 'Изоляторы', false);
  part(wires, new T.CylinderGeometry(1, 1, 1, 5), new T.MeshStandardMaterial({
    color: 0x555b58, metalness: .7, roughness: .55 }), 'Провода ЛЭП', false);
  group.userData.supportCount = supports.size;
  return group;
}
