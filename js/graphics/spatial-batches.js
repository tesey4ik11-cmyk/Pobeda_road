import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';

// Share vertex buffers between spatially culled index buffers.
export function spatialMesh(mesh, cellSize = 480) {
  const source = mesh.geometry, p = source.getAttribute('position'), index = source.index;
  const count = index ? index.count : p.count;
  if (count < 6000) return mesh;
  const cells = new Map(), vertex = i => index ? index.getX(i) : i;
  for (let i = 0; i < count; i += 3) {
    const a = vertex(i), b = vertex(i + 1), c = vertex(i + 2);
    const x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3;
    const z = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
    const key = `${Math.floor(x / cellSize)}:${Math.floor(z / cellSize)}`;
    let cell = cells.get(key);
    if (!cell) { cell = { indices: [], box: new T.Box3() }; cells.set(key, cell); }
    cell.indices.push(a, b, c);
    for (const v of [a, b, c]) {
      cell.box.min.x = Math.min(cell.box.min.x, p.getX(v));
      cell.box.min.y = Math.min(cell.box.min.y, p.getY(v));
      cell.box.min.z = Math.min(cell.box.min.z, p.getZ(v));
      cell.box.max.x = Math.max(cell.box.max.x, p.getX(v));
      cell.box.max.y = Math.max(cell.box.max.y, p.getY(v));
      cell.box.max.z = Math.max(cell.box.max.z, p.getZ(v));
    }
  }
  if (cells.size < 2) return mesh;
  const group = new T.Group();
  group.name = mesh.name;
  group.userData = mesh.userData;
  group.position.copy(mesh.position); group.quaternion.copy(mesh.quaternion); group.scale.copy(mesh.scale);
  for (const [key, cell] of cells) {
    const geometry = new T.BufferGeometry();
    for (const name of Object.keys(source.attributes)) geometry.setAttribute(name, source.getAttribute(name));
    geometry.setIndex(cell.indices);
    geometry.boundingBox = cell.box;
    geometry.boundingSphere = cell.box.getBoundingSphere(new T.Sphere());
    const part = new T.Mesh(geometry, mesh.material);
    part.name = `${mesh.name}-${key}`;
    part.castShadow = mesh.castShadow;
    part.receiveShadow = mesh.receiveShadow;
    group.add(part);
  }
  return group;
}

export function spatialInstances(mesh, cellSize = 240) {
  if (mesh.count < 150) return mesh;
  const cells = new Map(), m = new T.Matrix4(), color = new T.Color();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    const key = `${Math.floor(m.elements[12] / cellSize)}:${Math.floor(m.elements[14] / cellSize)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(i);
  }
  if (cells.size < 2) return mesh;
  const group = new T.Group();
  group.name = mesh.name;
  group.position.copy(mesh.position); group.quaternion.copy(mesh.quaternion); group.scale.copy(mesh.scale);
  for (const [key, indices] of cells) {
    const part = new T.InstancedMesh(mesh.geometry, mesh.material, indices.length);
    part.name = `${mesh.name}-${key}`;
    part.castShadow = mesh.castShadow;
    part.receiveShadow = mesh.receiveShadow;
    indices.forEach((source, i) => {
      mesh.getMatrixAt(source, m);
      part.setMatrixAt(i, m);
      if (mesh.instanceColor) { mesh.getColorAt(source, color); part.setColorAt(i, color); }
    });
    part.computeBoundingSphere();
    group.add(part);
  }
  return group;
}

// Only static, ordinary groups are traversed. Custom groups such as vehicle
// fleets retain their instance indices and update methods.
export function spatializeStatic(group, cellSize = 240) {
  for (const child of [...group.children]) {
    if (child.isMesh) {
      const replacement = child.isInstancedMesh ? spatialInstances(child, cellSize) : spatialMesh(child, cellSize);
      if (replacement !== child) { group.remove(child); group.add(replacement); }
    } else if (child.constructor === T.Group) spatializeStatic(child, cellSize);
  }
  return group;
}
