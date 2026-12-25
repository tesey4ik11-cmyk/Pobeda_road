/** Детали дорог: лужи, люки, выбоины, заплатки. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { mulberry32 } from '../core/utils.js?v=2026-12-25-12';

export function buildRoadDetails({ roads = [], terrain, isOnRoad } = {}) {
  const group = new THREE.Group();
  group.name = 'road-details';
  if (!terrain || !Array.isArray(roads) || roads.length === 0) return group;
  const random = mulberry32(777);

  const manholes = [];
  const potholes = [];
  const puddles = [];
  const patches = [];

  for (const road of roads) {
    if (['footway','path','pedestrian'].includes(road.k)) continue;
    const points = road.p || [];
    if (points.length < 2) continue;
    let distance = 0;
    for (let i = 0; i < points.length - 1; i += 1) {
      const a = points[i];
      const b = points[i + 1];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 6) continue;
      const steps = Math.max(1, Math.floor(length / 24));
      for (let step = 0; step < steps; step += 1) {
        const t = (step + random() * 0.7) / steps;
        const x = a[0] + (b[0] - a[0]) * t + (random() - 0.5) * 2.2;
        const z = a[1] + (b[1] - a[1]) * t + (random() - 0.5) * 2.2;
        if (isOnRoad && !isOnRoad(x, z)) continue;
        const roadY = terrain.roadSurfaceAt?.(x, z);
        const y = (Number.isFinite(roadY) ? roadY : terrain.meshHeightAt(x, z) + .2) + .02;
        const roll = random();
        if (roll < 0.16) manholes.push({ x, y, z, size: 0.34 + random() * 0.08 });
        else if (roll < 0.46) potholes.push({ x, y, z, size: 0.32 + random() * 0.5, rotation: random() * Math.PI });
        else if (roll < 0.58) patches.push({ x, y, z, size: 0.9 + random() * 1.8, rotation: random() * Math.PI });
        else if (roll < 0.64) puddles.push({ x, y: y + 0.01, z, size: 0.8 + random() * 1.6, rotation: random() * Math.PI });
      }
      distance += length;
    }
  }

  const addInstanced = (items, geometry, material, yOffset = 0) => {
    if (items.length === 0) return;
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    items.forEach((item, index) => {
      position.set(item.x, item.y + yOffset, item.z);
      quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, item.rotation || 0, 'XYZ'));
      scale.set(item.size, item.size, 1);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(index, matrix);
    });
    mesh.count = items.length;
    group.add(mesh);
  };

  addInstanced(manholes, new THREE.CircleGeometry(1, 14), new THREE.MeshStandardMaterial({ color: 0x2f2f2c, roughness: 0.8, metalness: 0.4 }));
  addInstanced(potholes, new THREE.CircleGeometry(1, 7), new THREE.MeshStandardMaterial({ color: 0x45443f, roughness: 1 }), 0.002);
  addInstanced(patches, new THREE.PlaneGeometry(2, 2), new THREE.MeshStandardMaterial({ color: 0x595852, roughness: 0.97 }), 0.001);
  addInstanced(
    puddles,
    new THREE.CircleGeometry(1, 10),
    new THREE.MeshStandardMaterial({ color: 0x53646a, roughness: 0.15, metalness: 0.25, transparent: true, opacity: 0.62 }),
    0.004,
  );

  return group;
}
