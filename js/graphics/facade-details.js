import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';

function reflectionMap() {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const sky = ctx.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, '#527da5'); sky.addColorStop(.42, '#b8ced8');
  sky.addColorStop(.51, '#d3d5ca'); sky.addColorStop(.58, '#7b8173');
  sky.addColorStop(1, '#464a3d');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, 512, 256);
  let seed = 894;
  const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  for (let x = 0; x < 512;) {
    const w = 5 + rand() * 18, h = 3 + rand() * 18;
    ctx.fillStyle = rand() < .5 ? '#71786d' : '#85877b';
    ctx.fillRect(x, 132 - h, w, h + 5); x += w;
  }
  const texture = new T.CanvasTexture(canvas);
  texture.mapping = T.EquirectangularReflectionMapping;
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

// Windows follow the same bay coordinates as the elevation texture.
export class FacadeDetails {
  constructor(edges, limit = 2400) {
    this.group = new T.Group(); this.group.name = 'near-facade-details';
    this.cells = new Map(); this.cellSize = 60; this.limit = limit;
    this.lastX = Infinity; this.lastZ = Infinity;
    for (const edge of edges) {
      const { a, b } = edge;
      const x0 = Math.floor(Math.min(a[0], b[0]) / this.cellSize), x1 = Math.floor(Math.max(a[0], b[0]) / this.cellSize);
      const z0 = Math.floor(Math.min(a[1], b[1]) / this.cellSize), z1 = Math.floor(Math.max(a[1], b[1]) / this.cellSize);
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const key = `${x}:${z}`;
        if (!this.cells.has(key)) this.cells.set(key, []);
        this.cells.get(key).push(edge);
      }
    }
    const frameMat = new T.MeshStandardMaterial({ roughness: .78 });
    const glassMat = new T.MeshStandardMaterial({
      color: 0xffffff, metalness: .28, roughness: .21, envMap: reflectionMap(), envMapIntensity: .75,
    });
    this.frames = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), frameMat, limit * 9);
    this.glass = new T.InstancedMesh(new T.PlaneGeometry(1, 1), glassMat, limit);
    this.frames.count = this.glass.count = 0;
    this.frames.frustumCulled = this.glass.frustumCulled = false;
    this.frames.receiveShadow = this.glass.receiveShadow = true;
    this.group.add(this.frames, this.glass);
    this.dummy = new T.Object3D(); this.color = new T.Color();
  }

  update(px, pz) {
    if (Math.hypot(px - this.lastX, pz - this.lastZ) < 10) return;
    this.lastX = px; this.lastZ = pz;
    const radius = 65, cell = this.cellSize, nearby = new Set();
    for (let x = Math.floor((px - radius) / cell); x <= Math.floor((px + radius) / cell); x++)
      for (let z = Math.floor((pz - radius) / cell); z <= Math.floor((pz + radius) / cell); z++)
        for (const edge of this.cells.get(`${x}:${z}`) || []) nearby.add(edge);
    const windows = [];
    for (const edge of nearby) {
      const { a, b, floors, baseY, repeats, profile } = edge;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 2.4) continue;
      const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
      const wood = profile.material === 'wood', bays = edge.bays || (wood ? 4 : 6), bay = len / (repeats * bays);
      if (bay < .45) continue;
      for (let col = 0; col < repeats * bays; col++) {
        const u = (col + .5) * bay, x = a[0] + dx * u, z = a[1] + dz * u;
        const dist = (x - px) ** 2 + (z - pz) ** 2;
        if (dist > radius * radius) continue;
        const c = col % bays;
        for (let row = 0; row < floors; row++) {
          const bottom = row === floors - 1, shop = bottom && profile.shop;
          const balcony = profile.loggia && !bottom && (c === 1 || c === 4);
          if (balcony || (bottom && c === 2 && !profile.school && (shop || !profile.noDoor))) continue;
          const wide = shop, width = wide ? 100 : wood ? 40 : 54, height = wide ? 66 : wood ? 59 : 54;
          const top = shop ? 28 : 21;
          const y = baseY + (floors - row - (top + height / 2) / 112) * 3;
          windows.push({ x, y, z, dx, dz, w: bay * width / 112, h: 3 * height / 112,
            dist, divisions: shop ? 5 : wood ? 2 : 3, frame: profile.classic && profile.trim || (wood ? '#e5dfcd' : '#d6d3c7'), shade: (col + row * 3) % 4 });
        }
      }
    }
    windows.sort((a, b) => a.dist - b.dist);
    let fi = 0, gi = 0;
    const obj = this.dummy, color = this.color;
    for (const win of windows.slice(0, this.limit)) {
      const { x, y, z, dx, dz, w, h } = win;
      const nx = -dz, nz = dx, angle = -Math.atan2(dz, dx), t = Math.min(.065, w * .1);
      const put = (mesh, i, u, v, depth, sx, sy, sz, tint) => {
        obj.position.set(x + dx * u + nx * depth, y + v, z + dz * u + nz * depth);
        obj.rotation.set(0, angle, 0); obj.scale.set(sx, sy, sz); obj.updateMatrix();
        mesh.setMatrixAt(i, obj.matrix); mesh.setColorAt(i, color.set(tint));
      };
      put(this.glass, gi++, 0, 0, .037, w, h, 1, ['#637e8a', '#536c77', '#788b91', '#536269'][win.shade]);
      put(this.frames, fi++, -w / 2, 0, .07, t, h + t, .1, win.frame);
      put(this.frames, fi++, w / 2, 0, .07, t, h + t, .1, win.frame);
      put(this.frames, fi++, 0, h / 2, .07, w + t, t, .1, win.frame);
      put(this.frames, fi++, 0, -h / 2, .10, w + .16, t * 1.4, .22, win.frame);
      for(let k=1;k<win.divisions;k++) {
        put(this.frames, fi++, w*(k/win.divisions-.5), 0, .065, t*.65, h, .07, win.frame);
      }
      if (w > .65) put(this.frames, fi++, 0, h * .22, .065, w, t * .55, .07, win.frame);
    }
    this.frames.count = fi; this.glass.count = gi;
    this.frames.instanceMatrix.needsUpdate = this.glass.instanceMatrix.needsUpdate = true;
    if (this.frames.instanceColor) this.frames.instanceColor.needsUpdate = true;
    if (this.glass.instanceColor) this.glass.instanceColor.needsUpdate = true;
  }
}
