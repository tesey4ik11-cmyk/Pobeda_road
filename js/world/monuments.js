import { resurrectionCathedral } from './resurrection.js?v=2026-12-25-11';
/** Процедурные памятники, мемориальные доски, соборы и цветы. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { MONUMENT_PALETTE as P } from '../core/config.js?v=2026-12-25-11';

const grain = new Uint8Array(256*256*4);
let seed = 193;
for (let i=0;i<grain.length;i+=4) {
  seed = (Math.imul(seed,1664525)+1013904223)>>>0;
  const v = (seed>>>24)<24 ? 65 : 158+((seed>>>12)&63)*1.5;
  grain.set([v,v,v,255],i);
}
const granite = new THREE.DataTexture(grain,256,256);
granite.generateMipmaps=true;
granite.minFilter=THREE.LinearMipmapLinearFilter;
granite.magFilter=THREE.LinearFilter;
function withPhotoStone(material, repeatX = 2, repeatY = 2, tint = null) {
    const texture=granite.clone();
    texture.needsUpdate=true;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.colorSpace = THREE.SRGBColorSpace;
    material.map = texture;
    material.bumpMap = texture;
    material.bumpScale = 0.002;
    texture.anisotropy = 4;
    if (tint) material.color.setHex(tint);
    material.needsUpdate = true;
  return material;
}

const stone = withPhotoStone(new THREE.MeshStandardMaterial({ color: 0x9a968a, roughness: 0.8, metalness: 0.05 }), 2, 2);
const stoneDark = withPhotoStone(new THREE.MeshStandardMaterial({ color: 0x6f6b62, roughness: 0.85 }), 3, 3, 0x8a877e);
const stoneLight = withPhotoStone(new THREE.MeshStandardMaterial({ color: 0xb8b1a2, roughness: 0.82 }), 2, 2, 0xc4bdae);
const bronze = new THREE.MeshStandardMaterial({ color: 0x8a6b42, roughness: 0.45, metalness: 0.75 });
const bronzeLight = new THREE.MeshStandardMaterial({ color: 0xa17f52, roughness: 0.4, metalness: 0.8 });
for (const metal of [bronze,bronzeLight]) {
  metal.metalness=.34;
  metal.roughness=.57;
  metal.bumpMap=stone.map;
  metal.bumpScale=.0006;
}
const gold = new THREE.MeshStandardMaterial({ color: 0xe0c27e, roughness: 0.2, metalness: 0.95 });
const redStone = new THREE.MeshStandardMaterial({ color: 0x9b3a34, roughness: 0.7 });
const darkMetal = new THREE.MeshStandardMaterial({ color: 0x3b3f3b, roughness: 0.55, metalness: 0.65 });
const bark = new THREE.MeshStandardMaterial({ color: 0x4c5b3a, roughness: 0.95 });
const leaf = new THREE.MeshStandardMaterial({ color: 0x4f6b45, roughness: 0.9, flatShading: true });
const wreathGreen = new THREE.MeshStandardMaterial({ color: 0x3f5a34, roughness: 0.85, flatShading: true });

const textureCache = new Map();

/** Текстура бронзовой таблички с текстом. */
export function makePlaqueTexture(lines, width = 512, height = 320) {
  const key = `${lines.join('|')}|${width}x${height}`;
  if (textureCache.has(key)) return textureCache.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, '#6b5330');
  gradient.addColorStop(0.5, '#8a6d3f');
  gradient.addColorStop(1, '#5d4728');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(35,25,12,.8)';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, width - 16, height - 16);
  ctx.strokeStyle = '#d7b778';
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 16, width - 32, height - 32);
  for (const x of [28, width - 28]) for (const y of [28, height - 28]) {
    const bolt = ctx.createRadialGradient(x-2,y-2,1,x,y,7);
    bolt.addColorStop(0,'#fff0c1');
    bolt.addColorStop(1,'#302416');
    ctx.fillStyle = bolt;
    ctx.beginPath();
    ctx.arc(x,y,7,0,Math.PI*2);
    ctx.fill();
  }
  ctx.fillStyle = '#160f08';
  ctx.shadowColor = '#e2bc79';
  ctx.shadowOffsetY = 1;
  ctx.textAlign = 'center';
  const lineHeight = Math.min(58, (height - 70) / Math.max(1, lines.length));
  const startY = height / 2 - (lineHeight * (lines.length - 1)) / 2;
  lines.forEach((line, index) => {
    const big = index === 0;
    ctx.font = `${big ? 700 : 500} ${big ? Math.min(52, lineHeight * 0.82) : Math.min(34, lineHeight * 0.62)}px Georgia, serif`;
    ctx.fillText(line, width / 2, startY + index * lineHeight + lineHeight * 0.32, width - 76);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  textureCache.set(key, texture);
  return texture;
}

function plaqueMesh(lines, width, height, textureSize = [512, 320]) {
  const material = new THREE.MeshStandardMaterial({
    map: makePlaqueTexture(lines, textureSize[0], textureSize[1]),
    roughness: 0.5,
    metalness: 0.12,
    emissiveMap: makePlaqueTexture(lines, textureSize[0], textureSize[1]),
    emissive: 0x888888,
  });
  return new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.08), material);
}

/** Пятиконечная звезда. */
function starShape(outer = 0.5, inner = 0.21) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function starMesh(size = 1, depth = 0.16, material = redStone) {
  const geometry = new THREE.ExtrudeGeometry(starShape(size, size * 0.42), { depth, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  return new THREE.Mesh(geometry, material);
}

function addFlame(group) {
  const flameGeometry = new THREE.LatheGeometry(
    [[.11,0],[.26,.12],[.21,.32],[.09,.55],[.05,.72],[0,.94]].map(([r,y])=>new THREE.Vector2(r,y)),12);
  const points=flameGeometry.attributes.position;
  for(let i=0;i<points.count;i++){
    const y=points.getY(i);
    points.setX(i,points.getX(i)+Math.sin(y*7)*y*.12);
  }
  const flameMaterial = new THREE.MeshBasicMaterial({
    color: 0xff7a26,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const flame = new THREE.Mesh(flameGeometry, flameMaterial);
  for(let i=0;i<5;i++){
    const tongue=new THREE.Mesh(flameGeometry,flameMaterial);
    const a=i*Math.PI*.4;
    tongue.position.set(.16*Math.cos(a),0,.16*Math.sin(a));
    tongue.scale.set(.42,.46+.19*Math.sin(i*4),.42);
    tongue.rotation.y=a;
    flame.add(tongue);
  }
  const inner = new THREE.Mesh(
    flameGeometry,
    new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  );
  inner.scale.set(.66,.62,.66);
  flame.add(inner);
  const light = new THREE.PointLight(0xff9a3c, 1.6, 12, 2);
  light.position.y = .42;
  flame.add(light);
  group.add(flame);
  group.userData.flames = group.userData.flames || [];
  group.userData.flames.push({ flame, inner, light, base: 1 });
}

function antiTankGun(scale = 1) {
  const gun = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({color:0x51663c,roughness:.63,metalness:.18});
  const plinth = new THREE.MeshStandardMaterial({color:0x242729,roughness:.38,bumpMap:stone.map,bumpScale:.001});
  const slab = new THREE.BoxGeometry(2.94,.48,5.1);
  const vertices = slab.attributes.position;
  for(let i=0;i<vertices.count;i++){
    if(vertices.getY(i)>0) vertices.setXYZ(i,vertices.getX(i)*.89,.24,vertices.getZ(i)*.92);
  }
  slab.computeVertexNormals();
  const base = new THREE.Mesh(slab,plinth);
  base.position.set(0,-.24,.58);
  gun.add(base);
  // станина и колёса
  const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.42, 2.3), darkMetal);
  carriage.position.y = 0.62;
  const shield = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.95, 0.09), darkMetal);
  shield.position.set(0, 1.02, -0.45);
  shield.rotation.x = -0.16;
  const shieldLip = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.14, 0.28), darkMetal);
  shieldLip.position.set(0, 1.5, -0.5);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.104, 0.069, 5.2, 20), paint);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 1.1, -2.65);
  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.34, 10), darkMetal);
  muzzle.rotation.x = Math.PI / 2;
  muzzle.position.set(0, 1.1, -5.3);
  const bore = new THREE.Mesh(new THREE.CircleGeometry(.078,20),new THREE.MeshBasicMaterial({color:0x080908}));
  bore.rotation.y=Math.PI;
  bore.position.set(0,1.1,-5.471);
  gun.add(bore);
  const wheelGeometry = new THREE.CylinderGeometry(0.48, 0.48, 0.25, 14);
  const tyreMaterial = new THREE.MeshStandardMaterial({ color: 0x22241f, roughness: 0.92 });
  const rimMaterial = new THREE.MeshStandardMaterial({ color: 0x6b5a42, roughness: 0.6, metalness: 0.4 });
  const wheels = [];
  for (const side of [-1, 1]) {
    const tyre = new THREE.Mesh(wheelGeometry, tyreMaterial);
    tyre.rotation.z = Math.PI / 2;
    tyre.position.set(side * .91, .48, .15);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.28, 8), rimMaterial);
    rim.rotation.z = Math.PI / 2;
    rim.position.copy(tyre.position);
    rim.material=paint;
    const lip = new THREE.Mesh(new THREE.TorusGeometry(.24,.035,8,24),paint);
    lip.rotation.y=Math.PI/2;
    lip.position.set(side*1.04,.48,.15);
    const trail = new THREE.Mesh(new THREE.BoxGeometry(.17,.18,2.52),paint);
    trail.position.set(side*.58,.32,1.54);
    trail.rotation.set(.19,side*.26,0);
    gun.add(lip,trail);
    gun.add(tyre, rim);
    wheels.push(tyre);
  }
  const legs = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.13, 0.24), darkMetal);
  legs.position.set(0, 0.18, 1.05);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.5), darkMetal);
  handle.position.set(0.55, 0.85, 0.85);
  for(const part of [carriage,shield,shieldLip,muzzle,handle]) part.material=paint;
  gun.add(carriage, shield, shieldLip, barrel, muzzle, handle);
  gun.scale.setScalar(scale);
  return gun;
}

function wreath(size = 0.6) {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(size, size * 0.26, 6, 14), wreathGreen);
  ring.rotation.x = Math.PI / 2;
  group.add(ring);
  const fruit = new THREE.MeshStandardMaterial({ color: 0x9b3a34, roughness: 0.7 });
  for (let i = 0; i < 7; i += 1) {
    const angle = (i / 7) * Math.PI * 2;
    const berry = new THREE.Mesh(new THREE.SphereGeometry(size * 0.13, 6, 5), fruit);
    berry.position.set(Math.cos(angle) * size, size * 0.12, Math.sin(angle) * size);
    group.add(berry);
  }
  return group;
}

const sculptSphere = new THREE.SphereGeometry(1, 24, 16);
function bustGroup(admiral = false) {
  const group = new THREE.Group();
  function form(x,y,z,w,h,d,mat=bronze,tilt=0) {
    const mesh = new THREE.Mesh(sculptSphere,mat);
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    mesh.rotation.z = tilt;
    group.add(mesh);
    return mesh;
  }
  const torso = [[.47,1.07],[.5,1.21],[.61,1.4],[.63,1.55],[.58,1.64],[.48,1.69],[.23,1.78],[.16,1.81]];
  const chest = new THREE.Mesh(new THREE.LatheGeometry(torso.map(([x,y])=>new THREE.Vector2(x,y)),40),bronze);
  chest.scale.z=.72;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.28, 10), bronze);
  neck.position.y = 1.9;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 14), bronzeLight);
  head.scale.set(0.92, 1.08, 0.95);
  head.position.y = 2.22;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.33, 0.2, 14), bronze);
  cap.position.y = 2.46;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.24), bronze);
  visor.position.set(0, 2.4, 0.24);
  group.add(chest, neck, head);
  form(0,2.067,.153,.213,.183,.156,bronzeLight);
  form(0,2.18,.315,.044,.111,.056,bronzeLight).rotation.x=-.26;
  form(0,2.109,.35,.056,.037,.045,bronzeLight);
  form(0,2.036,.307,.093,.012,.017,darkMetal);
  form(0,2.012,.302,.084,.019,.022,bronzeLight);
  for (const s of [-1,1]) {
    form(s*.302,2.18,0,.048,.095,.051,bronzeLight);
    form(s*.138,2.144,.247,.111,.086,.05,bronzeLight);
    form(s*.111,2.234,.301,.073,.026,.018,darkMetal);
    form(s*.111,2.228,.31,.046,.017,.013,bronze);
    form(s*.119,2.276,.304,.102,.03,.032,bronzeLight,s*.1);
    form(s*.155,1.62,.386,.076,.187,.041,bronzeLight,-s*.65).rotation.x=-.48;
    for (let i=0;i<3;i++) form(s*.085,1.24+i*.101,[.37,.411,.446][i],.023,.023,.022,bronzeLight);
    if (admiral) {
      form(s*.248,2.34,-.062,.113,.202,.232);
      form(s*.51,1.745,0,.198,.064,.26,bronzeLight,-s*.28);
      for(let i=0;i<6;i++) form(s*(.408+i*.045),1.66-i*.012,.211,.024,.112,.032,bronzeLight);
    }
  }
  if (admiral) form(0,2.473,-.075,.305,.132,.303);
  else group.add(cap, visor);
  return group;
}


/** Рисует фасад собора: пилястры, арки, карниз, окна. */
function paintCathedralFacade(widthMeters, heightMeters, { front = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  // основа: тёплая штукатурка с лёгкой фактурой
  ctx.fillStyle = '#efe6d2';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < 1600; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(190,175,145,0.18)' : 'rgba(255,250,235,0.16)';
    ctx.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 2, 2);
  }
  // цоколь
  ctx.fillStyle = '#d8cdb6';
  ctx.fillRect(0, canvas.height - 58, canvas.width, 58);
  ctx.fillStyle = 'rgba(80,70,52,0.35)';
  ctx.fillRect(0, canvas.height - 60, canvas.width, 5);
  // карниз и поясок
  ctx.fillStyle = '#f7f0e0';
  ctx.fillRect(0, 0, canvas.width, 30);
  ctx.fillStyle = 'rgba(120,105,80,0.4)';
  ctx.fillRect(0, 30, canvas.width, 4);
  ctx.fillStyle = '#f2ead8';
  ctx.fillRect(0, canvas.height * 0.42, canvas.width, 14);
  ctx.fillStyle = 'rgba(120,105,80,0.35)';
  ctx.fillRect(0, canvas.height * 0.42 + 14, canvas.width, 3);
  // пилястры
  const pilasterCount = front ? 2 : 4;
  for (let i = 0; i <= pilasterCount; i += 1) {
    const x = (i / pilasterCount) * (canvas.width - 46) + 16;
    ctx.fillStyle = '#f7f0e0';
    ctx.fillRect(x, 34, 30, canvas.height - 96);
    ctx.fillStyle = 'rgba(140,125,95,0.28)';
    ctx.fillRect(x + 26, 34, 4, canvas.height - 96);
  }
  // окна
  const drawArchWindow = (x, y, w, h) => {
    ctx.fillStyle = '#c9bda4';
    ctx.fillRect(x - 6, y - 6, w + 12, h + 12);
    ctx.fillStyle = '#5e7b87';
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + w / 2);
    ctx.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(220,235,240,0.35)';
    ctx.beginPath();
    ctx.moveTo(x + 6, y + h);
    ctx.lineTo(x + 6, y + w / 2);
    ctx.arc(x + w / 2, y + w / 2, w / 2 - 6, Math.PI, Math.PI * 1.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#8fa5ad';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y + 2);
    ctx.lineTo(x + w / 2, y + h);
    ctx.moveTo(x + 4, y + h * 0.62);
    ctx.lineTo(x + w - 4, y + h * 0.62);
    ctx.stroke();
  };
  if (front) {
    // вход-портал
    const portalW = 150;
    const portalX = canvas.width / 2 - portalW / 2;
    const portalY = canvas.height * 0.55;
    ctx.fillStyle = '#c9bda4';
    ctx.fillRect(portalX - 14, portalY - 14, portalW + 28, canvas.height - portalY);
    ctx.fillStyle = '#4a3a2a';
    ctx.beginPath();
    ctx.moveTo(portalX, canvas.height - 58);
    ctx.lineTo(portalX, portalY + portalW / 2);
    ctx.arc(portalX + portalW / 2, portalY + portalW / 2, portalW / 2, Math.PI, 0);
    ctx.lineTo(portalX + portalW, canvas.height - 58);
    ctx.closePath();
    ctx.fill();
    drawArchWindow(portalX - 200, portalY + 30, 90, 190);
    drawArchWindow(portalX + portalW + 110, portalY + 30, 90, 190);
  } else {
    const count = 5;
    for (let i = 0; i < count; i += 1) {
      const x = 90 + i * ((canvas.width - 180) / (count - 1)) - 45;
      drawArchWindow(x, canvas.height * 0.5, 90, 190);
    }
  }
  // архивольты над окнами (аркатура)
  ctx.strokeStyle = 'rgba(255,248,230,0.65)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 8; i += 1) {
    const x = 60 + i * 120;
    ctx.beginPath();
    ctx.arc(x, canvas.height * 0.32, 34, Math.PI, 0);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Палитры церквей по фотографиям Wikimedia Commons. */
const CHURCH_STYLES = {
  voskresensky: {
    wall: 0xf1e7cf, trim: 0xfbf5e6, plasterTint: 0xf6efdf,
    roof: 0x2f5a3f, dome: 0x2f8a60, domeMetalness: 0.55, domeRoughness: 0.28,
    brick: 0x8a5a45, domes: 5, bellTower: true, detachedTower: true, brickPorch: true,
  },
  krestovozdvizhensky: {
    wall: 0xf2ecdf, trim: 0xfbf6ec, plasterTint: 0xf6f0e4,
    roof: 0x6a7c6e, dome: 0x9fb6bc, domeMetalness: 0.45, domeRoughness: 0.3,
    brick: 0x9a6a52, domes: 5, bellTower: false, detachedTower: false, brickPorch: false,
  },
  troitsky: {
    wall: 0xf0e4b8, trim: 0xfaf3dc, plasterTint: 0xf4ebcd,
    roof: 0x2f5a3f, dome: 0x2f7d4f, domeMetalness: 0.5, domeRoughness: 0.3,
    brick: 0x9a6a52, domes: 1, bellTower: true, detachedTower: false, brickPorch: false, tallTower: true,
  },
};

function cathedralGroup({ length = 30, width = 16, height = 13, domes = 5, bellTower = true }, style = {}) {
  const palette = {
    wall: 0xf0e6d2, trim: 0xf7f0e0, plasterTint: 0xf6efdf,
    roof: 0x4a6b52, dome: 0xd4af37, domeMetalness: 0.75, domeRoughness: 0.22,
    brick: 0x8a5a45, ...style,
  };
  const group = new THREE.Group();
  const wallMaterial = new THREE.MeshStandardMaterial({ color: palette.wall, roughness: 0.9 });
  const trim = new THREE.MeshStandardMaterial({ color: palette.trim, roughness: 0.86 });
  const roofMaterial = new THREE.MeshStandardMaterial({ color: palette.roof, roughness: 0.85 });
  const brickMaterial = new THREE.MeshStandardMaterial({ color: palette.brick, roughness: 0.92 });
  const domeMaterial = new THREE.MeshStandardMaterial({
    color: palette.dome,
    roughness: palette.domeRoughness,
    metalness: palette.domeMetalness,
  });
  const windowMaterial = new THREE.MeshStandardMaterial({ color: 0x63818d, roughness: 0.3, metalness: 0.15, emissive: 0x101c22, emissiveIntensity: 0.5 });
  const textureLoader = new THREE.TextureLoader();
  textureLoader.load('assets/textures/photo_plaster.jpg', (texture) => {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(4, 2);
    texture.colorSpace = THREE.SRGBColorSpace;
    wallMaterial.map = texture;
    wallMaterial.color.set(palette.wall);
    wallMaterial.needsUpdate = true;
  }, undefined, () => {});
  textureLoader.load('assets/textures/roof.jpg', (texture) => {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(6, 4);
    texture.colorSpace = THREE.SRGBColorSpace;
    roofMaterial.map = texture;
    roofMaterial.color.set(palette.roof);
    roofMaterial.needsUpdate = true;
  }, undefined, () => {});

  const base = new THREE.Mesh(new THREE.BoxGeometry(width + 1.8, 1.2, length + 1.8), trim);
  base.position.y = 0.6;
  const sideTexture = paintCathedralFacade(length, height, { front: false });
  const frontTexture = paintCathedralFacade(width, height, { front: true });
  const sideMaterial = new THREE.MeshStandardMaterial({ map: sideTexture, roughness: 0.88, metalness: 0.02 });
  const frontMaterial = new THREE.MeshStandardMaterial({ map: frontTexture, roughness: 0.88, metalness: 0.02 });
  const plainMaterial = new THREE.MeshStandardMaterial({ color: 0xefe6d2, roughness: 0.9 });
  const bodyMaterials = [sideMaterial, sideMaterial, plainMaterial, plainMaterial, frontMaterial, frontMaterial];
  const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, length), bodyMaterials);
  body.position.y = height / 2 + 0.7;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(base, body);

  // угловые лопатки и карниз
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.9, height, 0.9), trim);
      pilaster.position.set(sx * width * 0.45, height / 2 + 0.7, sz * length * 0.45);
      group.add(pilaster);
    }
  }
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(width + 0.9, 0.55, length + 0.9), trim);
  cornice.position.y = height + 0.55;
  const belt = new THREE.Mesh(new THREE.BoxGeometry(width + 0.4, 0.28, length + 0.4), trim);
  belt.position.y = height * 0.62;
  group.add(cornice, belt);

  // двускатная крыша
  const roofHeight = width * 0.42;
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-width / 2 - 0.6, 0);
  roofShape.lineTo(width / 2 + 0.6, 0);
  roofShape.lineTo(0, roofHeight);
  roofShape.closePath();
  const roofGeometry = new THREE.ExtrudeGeometry(roofShape, { depth: length + 1.2, bevelEnabled: false });
  roofGeometry.translate(0, height + 0.7, -(length + 1.2) / 2);
  const roof = new THREE.Mesh(roofGeometry, roofMaterial);
  roof.castShadow = true;
  group.add(roof);

  // арочные окна: два ряда
  const windowFrame = trim;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i += 1) {
      const z = -length * 0.3 + i * (length * 0.2);
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.55, 3.1, 0.14), windowMaterial);
      win.position.set(side * (width / 2 + 0.02), height * 0.52, z);
      win.rotation.y = Math.PI / 2;
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.14, 12, 1, false, 0, Math.PI), windowMaterial);
      arch.rotation.z = Math.PI / 2;
      arch.position.set(side * (width / 2 + 0.02), height * 0.52 + 1.4, z);
      arch.rotation.y = Math.PI / 2;
      const trimFrame = new THREE.Mesh(new THREE.BoxGeometry(2.0, 3.65, 0.12), windowFrame);
      trimFrame.position.set(side * (width / 2 + 0.04), height * 0.52, z);
      trimFrame.rotation.y = Math.PI / 2;
      group.add(trimFrame, win, arch);
    }
  }
  // западный фасад: вход и окна
  const porch = new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.4, 1.6), trim);
  porch.position.set(0, 2.2, length / 2 + 0.7);
  const porchRoof = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 1.8, 12, 1, false, 0, Math.PI), roofMaterial);
  porchRoof.rotation.z = Math.PI / 2;
  porchRoof.rotation.y = Math.PI / 2;
  porchRoof.position.set(0, 4.4, length / 2 + 0.7);
  const door = new THREE.Mesh(new THREE.BoxGeometry(2, 3.2, 0.2), roofMaterial);
  door.position.set(0, 1.75, length / 2 + 1.5);
  group.add(porch, porchRoof, door);
  for (let i = 0; i < 2; i += 1) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.3, 0.14), windowMaterial);
    win.position.set(-3.4 + i * 6.8, height * 0.52, length / 2 + 0.04);
    group.add(win);
  }

  // апсида (полуцилиндр) с восточной стороны
  const apse = new THREE.Mesh(new THREE.CylinderGeometry(width * 0.42, width * 0.45, height * 0.75, 16, 1, true, 0, Math.PI), wallMaterial);
  apse.rotation.y = -Math.PI / 2;
  apse.position.set(0, height * 0.38 + 0.7, -length / 2 - 0.2);
  apse.material.side = THREE.DoubleSide;
  const apseRoof = new THREE.Mesh(new THREE.ConeGeometry(width * 0.46, width * 0.3, 16, 1, true, 0, Math.PI), roofMaterial);
  apseRoof.rotation.y = -Math.PI / 2;
  apseRoof.position.set(0, height * 0.75 + 0.7, -length / 2 - 0.2);
  group.add(apse, apseRoof);

  // барабаны и купола
  const domeY = height + 0.7 + roofHeight;
  const positions = domes >= 5
    ? [-length * 0.34, -length * 0.18, 0, length * 0.18, length * 0.34]
    : domes >= 3
      ? [-length * 0.22, 0, length * 0.22]
      : [0];
  positions.forEach((z, index) => {
    const central = index === Math.floor(positions.length / 2);
    const scale = central ? 1.7 : 1.1;
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.15 * scale, 1.3 * scale, 1.3 * scale, 14), trim);
    drum.position.set(0, domeY + 0.65 * scale, z);
    // узкие окна-бойницы в барабане
    for (let slot = 0; slot < 8; slot += 1) {
      const angle = (slot / 8) * Math.PI * 2;
      const slotMesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.7, 0.1), windowMaterial);
      slotMesh.position.set(Math.sin(angle) * 1.18 * scale, domeY + 0.7 * scale, z + Math.cos(angle) * 1.18 * scale);
      slotMesh.rotation.y = angle;
      group.add(slotMesh);
    }
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.42 * scale, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), domeMaterial);
    dome.position.set(0, domeY + 1.25 * scale, z);
    const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * scale, 0.1 * scale, 0.5 * scale, 6), gold);
    finial.position.set(0, domeY + 2.45 * scale, z);
    const cross = crossMesh(0.8 * scale);
    cross.position.set(0, domeY + 2.75 * scale, z);
    group.add(drum, dome, finial, cross);
  });

  if (palette.brickPorch) {
    // краснокирпичное крыльцо-галерея, как на фотографии Воскресенского собора
    const gallery = new THREE.Mesh(new THREE.BoxGeometry(width * 1.25, 3.2, 6.5), brickMaterial);
    gallery.position.set(0, 2.3, -length / 2 - 2.6);
    const galleryRoof = new THREE.Mesh(new THREE.BoxGeometry(width * 1.3, 0.35, 7), roofMaterial);
    galleryRoof.position.set(0, 4.1, -length / 2 - 2.6);
    group.add(gallery, galleryRoof);
  }
  if (palette.detachedTower) {
    // отдельно стоящая белая звонница с зелёным шатром (Воскресенский собор)
    const towerX = width * 1.15;
    const towerZ = length * 0.95;
    const towerHeight = height + 10;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(3.6, towerHeight, 3.6), wallMaterial);
    tower.position.set(towerX, towerHeight / 2, towerZ);
    const towerTrim = new THREE.Mesh(new THREE.BoxGeometry(3.95, 0.3, 3.95), trim);
    towerTrim.position.set(towerX, towerHeight * 0.62, towerZ);
    for (let side = 0; side < 4; side += 1) {
      const angle = (side / 4) * Math.PI * 2;
      const arch = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 0.16), windowMaterial);
      arch.position.set(towerX + Math.sin(angle) * 1.82, towerHeight - 1.8, towerZ + Math.cos(angle) * 1.82);
      arch.rotation.y = angle;
      group.add(arch);
    }
    const tent = new THREE.Mesh(new THREE.ConeGeometry(2.9, 6, 8), roofMaterial);
    tent.position.set(towerX, towerHeight + 3.4, towerZ);
    const tentDome = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), domeMaterial);
    tentDome.position.set(towerX, towerHeight + 6.4, towerZ);
    const tentCross = crossMesh(0.7);
    tentCross.position.set(towerX, towerHeight + 7.2, towerZ);
    group.add(tower, towerTrim, tent, tentDome, tentCross);
  }
  if (bellTower) {
    const towerHeight = height + 9;
    const towerX = width * 0.18;
    const towerZ = length * 0.5 - 2.2;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(4.2, towerHeight, 4.2), wallMaterial);
    tower.position.set(towerX, towerHeight / 2, towerZ);
    tower.castShadow = true;
    const towerBelt = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.35, 4.6), trim);
    towerBelt.position.set(towerX, towerHeight * 0.58, towerZ);
    // арочные проёмы звона с четырёх сторон
    for (let side = 0; side < 4; side += 1) {
      const angle = (side / 4) * Math.PI * 2;
      const arch = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.4, 0.16), windowMaterial);
      arch.position.set(towerX + Math.sin(angle) * 2.12, towerHeight - 1.9, towerZ + Math.cos(angle) * 2.12);
      arch.rotation.y = angle;
      group.add(arch);
    }
    const tent = new THREE.Mesh(new THREE.ConeGeometry(3.4, 6.5, 8), roofMaterial);
    tent.position.set(towerX, towerHeight + 3.6, towerZ);
    const tentDome = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), domeMaterial);
    tentDome.position.set(towerX, towerHeight + 7.1, towerZ);
    const towerCross = crossMesh(0.7);
    towerCross.position.set(towerX, towerHeight + 8.2, towerZ);
    group.add(tower, towerBelt, tent, tentDome, towerCross);
  }
  return group;
}

function crossMesh(scale = 1) {
  const material = gold;
  const group = new THREE.Group();
  const vertical = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 0.12), material);
  const horizontal = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.12, 0.12), material);
  horizontal.position.y = 0.28;
  const lower = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.1), material);
  lower.position.y = -0.32;
  lower.rotation.z = -0.35;
  group.add(vertical, horizontal, lower);
  group.scale.setScalar(scale);
  return group;
}

function obeliskGroup(monument) {
  const group = new THREE.Group();
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(7, 0.45, 5.2), stoneDark);
  step1.position.y = 0.22;
  const step2 = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.5, 3.6), stone);
  step2.position.y = 0.7;
  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.3, 1.7), stoneDark);
  pedestal.position.y = 2.05;
  const pedestalCap = new THREE.Mesh(new THREE.BoxGeometry(2, 0.2, 2), stoneLight);
  pedestalCap.position.y = 3.3;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.95, 7.2, 4), stone);
  shaft.rotation.y = Math.PI / 4;
  shaft.position.y = 6.95;
  const star = starMesh(0.95, 0.22, redStone);
  star.position.y = 10.6;
  star.rotation.z = Math.PI;
  star.rotation.x = Math.PI;
  const repressed = monument?.id === 'repressed-memorial';
  const plaque = plaqueMesh(repressed ? ['ЖЕРТВАМ', 'ПОЛИТИЧЕСКИХ РЕПРЕССИЙ'] :
    ['1941 — 1945', 'ЗЕМЛЯКАМ-ТУТАЕВЦАМ', 'ПОГИБШИМ В ВОЙНЕ'], 1.5, 0.95);
  plaque.position.set(0, 2.15, 0.87);
  group.add(step1, step2, pedestal, pedestalCap, shaft, plaque);
  if (repressed) return group;
  group.add(star);
  // вечный огонь «Огонь Памяти» рядом
  const flameBase = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 0.4, 5), redStone);
  flameBase.position.set(4.6, 0.2, 0.8);
  const flameGroup = new THREE.Group();
  flameGroup.position.set(4.6, 0.45, 0.8);
  addFlame(flameGroup);
  group.add(flameBase, flameGroup);
  // венок у подножия
  const wreathGroup = wreath(0.65);
  wreathGroup.position.set(-2.6, 0.55, 1.6);
  wreathGroup.rotation.x = 0.25;
  group.add(wreathGroup);
  return group;
}

function eternalFlameGroup(monument) {
  const group = new THREE.Group();
  const platform = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 5.8, 0.45, 5), stone);
  platform.position.y = 0.22;
  const star = starMesh(2.4, 0.35, redStone);
  star.position.y = 0.6;
  star.rotation.z = Math.PI;
  const flameGroup = new THREE.Group();
  flameGroup.position.y = 0.95;
  addFlame(flameGroup);
  flameGroup.userData.flames[0].base = 1.5;
  const plaque = plaqueMesh(['ВЕЧНЫЙ ОГОНЬ', 'ПАМЯТЬ ЗЕМЛЯКАМ', '1941 — 1945'], 1.9, 1.2);
  plaque.position.set(0, 1.4, 5.1);
  plaque.rotation.y = Math.PI;
  group.add(platform, star, flameGroup, plaque);
  return group;
}

function complexGroup(monument) {
  const group = new THREE.Group();
  const platform = new THREE.Mesh(new THREE.BoxGeometry(24, 0.45, 15), stone);
  platform.position.y = 0.22;
  const platformTop = new THREE.Mesh(new THREE.BoxGeometry(23.2, 0.12, 14.2), stone);
  platformTop.position.y = 0.5;
  const wall = new THREE.Mesh(new THREE.BoxGeometry(14, 2.7, 0.6), stone);
  wall.position.set(0, 1.85, -5.2);
  const wallCap = new THREE.Mesh(new THREE.BoxGeometry(14.6, 0.26, 0.95), stoneLight);
  wallCap.position.set(0, 3.32, -5.2);
  const inscription = plaqueMesh(['ВЕЧНАЯ ПАМЯТЬ', 'ЗЕМЛЯКАМ-ТУТАЕВЦАМ,', 'ПОГИБШИМ В 1941—1945'], 4.6, 1.55, [768, 320]);
  inscription.position.set(0, 2.05, -4.86);
  const flameBase = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.1, 0.5, 5), redStone);
  flameBase.position.set(0, 0.62, 0.9);
  const flameStar = starMesh(2, 0.3, redStone);
  flameStar.position.set(0, 0.88, 0.9);
  const flameGroup = new THREE.Group();
  flameGroup.position.set(0, 1.2, 0.9);
  addFlame(flameGroup);
  flameGroup.userData.flames[0].base = 1.4;
  flameGroup.scale.setScalar(1.05);
  const gunLeft = antiTankGun(1.0);
  gunLeft.position.set(-8.4, 1.04, 1.4);
  gunLeft.rotation.y = .3;
  const gunRight = antiTankGun(1.0);
  gunRight.position.set(8.4, 1.04, 1.4);
  gunRight.rotation.y = -.3;
  group.add(platform, platformTop, wall, wallCap, inscription, flameBase, flameStar, flameGroup, gunLeft, gunRight);
  // аллея героев: стелы с именами и звёздами
  const names = ['ТОЛБУХИН', 'ЕГОРОВ', 'ЗИНОВЬЕВ', 'СТАРОСТИН', 'БЕРЕНДЕЕВ'];
  names.forEach((name, index) => {
    const stele = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.8, 0.32), stoneDark);
    stele.position.set(-8.5 + index * 4.25, 1.45, 5.6);
    const plate = plaqueMesh([name], 1.05, 0.42, [384, 160]);
    plate.position.set(-8.5 + index * 4.25, 1.85, 5.78);
    const badge = starMesh(0.2, 0.06, gold);
    badge.rotation.x = Math.PI/2;
    badge.position.set(-8.5 + index * 4.25, 2.2, 5.83);
    group.add(stele, plate, badge);
  });
  // венки у огня
  const wreathLeft = wreath(0.55);
  wreathLeft.position.set(-3.1, 0.75, 1.9);
  wreathLeft.rotation.x = 0.3;
  const wreathRight = wreath(0.55);
  wreathRight.position.set(3.1, 0.75, 1.9);
  wreathRight.rotation.x = -0.3;
  group.add(wreathLeft, wreathRight);
  // фонари на платформе
  for (const side of [-1, 1]) {
    const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.4, 6), darkMetal);
    lampPost.position.set(side * 10.6, 1.2, 4.2);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffb861, emissiveIntensity: 1.2 }));
    lamp.position.set(side * 10.6, 2.5, 4.2);
    group.add(lampPost, lamp);
  }
  if (monument.id === 'yubileynaya') {
    // по фото: чёрный мраморный постамент Вечного огня с золотой звездой и шарами
    const marble = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.35, metalness: 0.25 });
    flameStar.material=gold;
    group.remove(flameBase);
    const platformMarble = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.3, 3.5), marble);
    platformMarble.position.set(0, 0.72, 0.9);
    group.add(platformMarble);
    for (const dx of [-2.05, 2.05]) {
      for (const dz of [-1.5, 1.5]) {
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), gold);
        ball.position.set(dx, 0.97, 0.9 + dz);
        group.add(ball);
      }
    }
    // бюст маршала Ф.И. Толбухина на чёрном постаменте
    const bustPedestal = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.9, 1.05), marble);
    bustPedestal.position.set(0, 1.45, -3.6);
    const bustBase = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.22, 1.2), stoneLight);
    bustBase.position.set(0, 0.56, -3.6);
    const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.42, 0.52), bronze);
    shoulders.position.set(0, 2.55, -3.6);
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.4, 8), bronze);
    chest.position.set(0, 2.3, -3.6);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), bronze);
    head.position.set(0, 2.92, -3.5);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), bronze);
    cap.position.set(0, 2.97, -3.5);
    cap.scale.set(1, 0.7, 1.05);
    const bustPlaque = plaqueMesh(['МАРШАЛ СОВЕТСКОГО СОЮЗА', 'ТОЛБУХИН', 'ФЁДОР ИВАНОВИЧ'], 1.05, 0.85);
    bustPlaque.position.set(0, 1.62, -3.06);
    const marshal = bustGroup();
    marshal.scale.setScalar(.91);
    marshal.position.set(0,1.43,-3.6);
    for (const side of [-1,1]) {
      const shoulderBoard = new THREE.Mesh(new THREE.BoxGeometry(.29,.038,.15),bronzeLight);
      shoulderBoard.position.set(side*.39,1.735,0);
      shoulderBoard.rotation.z=-side*.29;
      marshal.add(shoulderBoard);
    }
    group.add(bustPedestal, bustBase, marshal, bustPlaque);
    // ели за мемориалом, как на фото
    for (const [dx, dz, scale] of [[-7.2, -7.4, 0.9], [-3.9, -8.6, 1.05], [4.2, -8.4, 1.0], [7.6, -7.0, 0.85]]) {
      const spruce = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.6, 6), bark);
      trunk.position.y = 0.8;
      spruce.add(trunk);
      for (let layer = 0; layer < 4; layer += 1) {
        const radius = 1.55 - layer * 0.3;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(radius, 1.7, 8), leaf);
        cone.position.y = 1.7 + layer * 1.05;
        spruce.add(cone);
      }
      spruce.position.set(dx, 0.5, dz);
      spruce.scale.setScalar(scale);
      group.add(spruce);
    }
  }
  return group;
}

function bustMonumentGroup(monument) {
  const group = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.3, 2.5), stoneDark);
  base.position.y = 0.15;
  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.9, 1.45), stone);
  pedestal.position.y = 1.25;
  const pedestalCap = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.18, 1.7), stoneLight);
  pedestalCap.position.y = 2.28;
  const bust = bustGroup(monument?.id === 'ushakov-bust');
  const tutaev = monument?.id === 'tutaev-monument';
  if (tutaev) {
    const marble = new THREE.MeshStandardMaterial({
      color:0xfff9ee, roughness:.74, bumpMap:stone.map, bumpScale:.0004,
    });
    bust.traverse(part=>{ if(part.isMesh) part.material=marble; });
    pedestal.material = stoneLight;
    for (let row=1;row<=3;row++) {
      const joint = new THREE.Mesh(new THREE.BoxGeometry(1.454,.014,1.454),stoneDark);
      joint.position.y=.36+row*.43;
      group.add(joint);
    }
  }
  bust.scale.setScalar(1.25);
  bust.position.y = 1.03;
  const plaque = plaqueMesh(monument?.id === 'tutaev-monument' ?
    ['ТУТАЕВ', 'ИЛЬЯ ПАВЛОВИЧ'] : ['АДМИРАЛ Ф. Ф. УШАКОВ', 'ФЛОТОВОДЕЦ'], 1.15, 0.75);
  plaque.position.set(0, 1.35, 0.74);
  const flowers = new THREE.Group();
  flowers.position.set(0, 0.36, 1.15);
  group.add(base, pedestal, pedestalCap, bust, plaque, flowers);
  for (const [width,y,h,mat] of [[1.94,.345,.09,stoneLight],[1.68,.44,.1,stoneDark],[1.56,2.135,.07,stoneDark],[1.48,2.39,.05,stoneDark]]) {
    const ledge = new THREE.Mesh(new THREE.BoxGeometry(width,h,width),mat);
    ledge.position.y=y;
    group.add(ledge);
  }
  return group;
}

function memorialWallGroup(monument) {
  const group = new THREE.Group();
  const platform = new THREE.Mesh(new THREE.BoxGeometry(8, 0.35, 4), stoneDark);
  platform.position.y = 0.17;
  const wall = new THREE.Mesh(new THREE.BoxGeometry(6.6, 2.6, 0.5), stone);
  wall.position.set(0, 1.3, -1.3);
  const plaque = plaqueMesh(monument?.id === 'bratskaya-4927' ?
    ['ВОИНАМ, УМЕРШИМ ОТ РАН', 'В ЭВАКОГОСПИТАЛЕ № 4927', '1941 — 1945'] :
    ['ЛЕНИНГРАДЦАМ-БЛОКАДНИКАМ', 'УМЕРШИМ В ТУТАЕВЕ', '1941 — 1945'], 3, 1.5, [640, 320]);
  plaque.position.set(0, 1.55, -1.02);
  const flowers = new THREE.Group();
  flowers.position.set(0, 0.38, 0.6);
  group.add(platform, wall, plaque);
  for (let i=-2;i<=2;i++) {
    const coping = new THREE.Mesh(new THREE.BoxGeometry(1.35,.105,.68),stoneLight);
    coping.position.set(i*1.36,2.65,-1.3);
    group.add(coping);
  }
  for (const s of [-1,1]) {
    const garland = wreath(.52);
    garland.rotation.x = Math.PI/2;
    garland.position.set(s*2.39,1.51,-.93);
    group.add(garland);
  }
  return group;
}

/** Бронзовая доска на стене здания. */
export function buildPlaque(monument, wall) {
  const group = new THREE.Group();
  const plaque = plaqueMesh([monument?.name || 'МЕМОРИАЛЬНАЯ ДОСКА', monument?.address || ''], 1.9, 1.15, [640, 380]);
  plaque.position.set(0, 0, 0);
  group.add(plaque);
  if (wall) {
    group.rotation.y = wall.angle;
  }
  return group;
}

function cathedralMonument(def) {
  const group = new THREE.Group();
  const style = CHURCH_STYLES[def.id] || {};
  const options = {
    length: style.tallTower ? 24 : 30,
    width: style.tallTower ? 14 : 17,
    height: style.tallTower ? 11 : 13,
    domes: style.domes || 5,
    bellTower: style.bellTower !== false,
  };
  if (def.id === 'voskresensky') return resurrectionCathedral();
  if (def.id === 'krestovozdvizhensky') {
    options.length = 34;
    options.width = 18;
    options.height = 15;
    options.domes = 5;
    options.bellTower = false;
  }
  const church = cathedralGroup(options, style);
  group.add(church);
  return group;
}

/** Фигура бронзового солдата для памятника-статуи (Парк Победы). */
function soldierStatue(material = bronze) {
  const group = new THREE.Group();
  const boot = new THREE.MeshStandardMaterial({ color: 0x4a3d2c, roughness: 0.8, metalness: 0.3 });
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.95, 7), material);
    leg.position.set(side * 0.19, 0.48, side * 0.02);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.42), boot);
    foot.position.set(side * 0.19, 0.06, 0.06);
    group.add(leg, foot);
  }
  // шинель-плащ: торс и «юбка» плаща
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 1.05, 8), material);
  torso.position.y = 1.46;
  const cape = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.95, 8, 1, true), material);
  cape.position.y = 1.15;
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.09, 8), boot);
  belt.position.y = 1.16;
  // руки: правая держит автомат
  const armRight = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.75, 6), material);
  armRight.position.set(0.4, 1.5, 0.05);
  armRight.rotation.z = 0.5;
  const armLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.7, 6), material);
  armLeft.position.set(-0.4, 1.42, 0.02);
  armLeft.rotation.z = -0.28;
  const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.05, 0.07), darkMetal);
  rifle.position.set(0.52, 1.35, 0.1);
  rifle.rotation.z = -0.32;
  const rifleStock = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.26, 0.12), boot);
  rifleStock.position.set(0.66, 0.92, 0.1);
  // голова и каска
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.16, 6), material);
  neck.position.y = 2.05;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8), material);
  head.position.y = 2.22;
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.52), material);
  helmet.position.y = 2.27;
  helmet.scale.set(1, 0.85, 1.05);
  group.add(torso, cape, belt, armRight, armLeft, rifle, rifleStock, neck, head, helmet);
  return group;
}

function statueGroup(monument) {
  const group = new THREE.Group();
  const step = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.3, 3.6), stoneDark);
  step.position.y = 0.15;
  const lower = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.35, 2.45), stoneDark);
  lower.position.y = 0.98;
  const upper = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.45, 1.65), stone);
  upper.position.y = 2.85;
  const cap = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 1.85), stoneLight);
  cap.position.y = 4.12;
  const plaque = plaqueMesh(['ЗЕМЛЯКАМ-ТУТАЕВЦАМ', 'ПОГИБШИМ В ВОВ', '1941 — 1945'], 1.35, 0.7);
  plaque.position.set(0, 2.9, 0.86);
  const statue = soldierStatue();
  statue.position.y = 4.2;
  statue.rotation.y = Math.PI;
  // звезда у подножия
  const starBase = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 1.4), stoneDark);
  starBase.position.set(0, 0.42, 2.1);
  const star = starMesh(0.5, 0.12, redStone);
  star.position.set(0, 0.56, 2.1);
  const wreathGroup = wreath(0.4);
  wreathGroup.position.set(-1.5, 0.5, 1.7);
  wreathGroup.rotation.x = 0.3;
  group.add(step, lower, upper, cap, plaque, statue, starBase, star, wreathGroup);
  void monument;
  return group;
}

/** Текстура стелы с белым рельефом воина и золотыми надписями. */
function makeSteleTexture() {
  const width = 512;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#4c2a27';
  ctx.fillRect(0, 0, width, height);
  // крест
  ctx.fillStyle = '#d9b96a';
  ctx.fillRect(width / 2 - 10, 40, 20, 90);
  ctx.fillRect(width / 2 - 38, 62, 76, 18);
  // белый рельеф воина
  ctx.fillStyle = '#efeae0';
  ctx.beginPath();
  ctx.arc(width / 2, 300, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(width / 2 - 48, 334, 96, 150);
  ctx.beginPath();
  ctx.moveTo(width / 2 - 48, 334);
  ctx.lineTo(width / 2 - 120, 470);
  ctx.lineTo(width / 2 - 80, 486);
  ctx.lineTo(width / 2 - 26, 400);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(width / 2 - 34, 484);
  ctx.lineTo(width / 2 - 60, 700);
  ctx.lineTo(width / 2 - 22, 700);
  ctx.lineTo(width / 2 - 8, 540);
  ctx.lineTo(width / 2 + 8, 700);
  ctx.lineTo(width / 2 + 40, 700);
  ctx.lineTo(width / 2 + 26, 484);
  ctx.closePath();
  ctx.fill();
  // золотые надписи
  ctx.fillStyle = '#d9b96a';
  ctx.font = '700 24px Georgia, serif';
  ctx.textAlign = 'center';
  const left = ['ВОИНАМ', 'ИНТЕРНАЦИОНАЛИСТАМ', 'СТОЯЩИМ', 'НА ПЕРЕДОВЫХ', 'РУБЕЖАХ', 'ОХРАНЯЯ', 'МИР И', 'ОТЕЧЕСТВО'];
  left.forEach((line, index) => ctx.fillText(line, 128, 360 + index * 32));
  ctx.font = '700 22px Georgia, serif';
  ctx.textAlign = 'left';
  const right = ['ГССОВ', 'Группа советских', 'войск в Афганистане', '1945-1994 гг.', 'ГСВГ', 'Группа советских войск', 'в Германии 1945-1994 гг.', 'ЗГВ', 'Западная группа войск', '1945-1994 гг.'];
  right.forEach((line, index) => ctx.fillText(line, 300, 360 + index * 30));
  ctx.textAlign = 'center';
  ctx.font = '700 30px Georgia, serif';
  ctx.fillText('1945—1994', width / 2, 760);
  ctx.font = '500 19px Georgia, serif';
  const bottom = ['Мы, россияне, и пусть запомнит враг,', 'что лишь тогда встаём мы на колени,', 'когда целуем российский флаг.'];
  bottom.forEach((line, index) => ctx.fillText(line, width / 2, 860 + index * 26));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function steleGroup(monument) {
  const group = new THREE.Group();
  const darkRedStone = new THREE.MeshStandardMaterial({ color: 0x5a2f2c, roughness: 0.45, metalness: 0.2 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.32, 1.5), stoneDark);
  base.position.y = 0.16;
  // полотнище-стела: трапеция с острым верхом
  const shape = new THREE.Shape();
  shape.moveTo(-1.32, 0);
  shape.lineTo(1.32, 0);
  shape.lineTo(1.16, 3.0);
  shape.lineTo(0.62, 4.15);
  shape.lineTo(0, 4.75);
  shape.lineTo(-0.62, 4.15);
  shape.lineTo(-1.16, 3.0);
  shape.closePath();
  const slab = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.32, bevelEnabled: false }),
    darkRedStone,
  );
  slab.position.set(0, 0.32, -0.16);
  const relief = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 3.9),
    new THREE.MeshStandardMaterial({ map: makeSteleTexture(), roughness: 0.5, metalness: 0.15 }),
  );
  relief.position.set(0, 2.42, 0.19);
  const backPlate = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.7, 0.1), darkRedStone);
  backPlate.position.set(0, 0.75, -0.28);
  const wreathGroup = wreath(0.45);
  wreathGroup.position.set(-1.35, 0.55, 0.55);
  wreathGroup.rotation.x = 0.35;
  group.add(base, slab, relief, backPlate, wreathGroup);
  void monument;
  return group;
}

/** Памятный знак школы: каменная стена с четырьмя металлическими досками. */
function makeNamesTexture(columns) {
  const width = 512;
  const height = 384;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, '#6d7276');
  gradient.addColorStop(0.5, '#8b9194');
  gradient.addColorStop(1, '#5e6366');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#2f3437';
  ctx.font = '500 15px Arial, sans-serif';
  columns.forEach((column, columnIndex) => {
    column.forEach((line, lineIndex) => {
      ctx.fillText(line, 16 + columnIndex * 170, 34 + lineIndex * 23);
    });
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function signWallGroup(monument) {
  const group = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.4, 1.1), stoneDark);
  base.position.y = 0.2;
  const wall = new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.5, 0.45), stone);
  wall.position.y = 1.65;
  const cap = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.14, 0.6), stoneLight);
  cap.position.y = 2.95;
  const namesA = ['Архипов К.П.', 'Архипов В.П.', 'Алахов Н.К.', 'Балков Б.А.', 'Беляков А.Д.', 'Берсенев Ю.П.', 'Богородский Л.А.', 'Валяев В.М.', 'Валяев Г.М.', 'Витт А.И.', 'Галочкин Н.И.', 'Гатчин М.И.'];
  const namesB = ['Молчанов А.Ф.', 'Морозов Н.Д.', 'Новиков А.В.', 'Новиков Р.В.', 'Павлов И.А.', 'Панов Д.А.', 'Прохоров В.М.', 'Прохоров С.В.', 'Родин В.М.', 'Салова К.Н.', 'Селиванова Е.В.', 'Смирнов А.П.'];
  const namesC = ['Дешевой Г.А.', 'Доброва В.Н.', 'Доброткин Н.', 'Егоров Ф.Ф.', 'Ерохин Р.Н.', 'Зотов Н.А.', 'Кренделев А.П.', 'Копров М.И.', 'Коротков А.В.', 'Корешков Б.Ф.', 'Кочалов Д.А.', 'Кузнецов А.В.'];
  const namesD = ['Смирнов А.', 'Сидоров Н.Д.', 'Сапожников В.С.', 'Ступников В.С.', 'Тараканов И.Н.', 'Угрюмов В.В.', 'Флягин Б.А.', 'Фомкинский Р.С.', 'Хохлов Ю.А.', 'Хайданов М.К.', 'Чарушкин И.А.', 'Шатков И.В.'];
  const plates = [
    { x: -0.88, y: 2.28, texture: makeNamesTexture([namesA, namesB]) },
    { x: 0.9, y: 2.28, texture: makeNamesTexture([namesC, namesD]) },
  ];
  for (const plate of plates) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 1.0, 0.06),
      new THREE.MeshStandardMaterial({ map: plate.texture, roughness: 0.45, metalness: 0.55 }),
    );
    mesh.position.set(plate.x, plate.y, 0.24);
    group.add(mesh);
  }
  const flowers = new THREE.Group();
  for (let i = 0; i < 9; i += 1) {
    const color = i % 3 === 0 ? 0xb03a3a : i % 3 === 1 ? 0xd9c05a : 0xe7e3d8;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.06, 5, 4), new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
    head.position.set(-1.6 + i * 0.4, 0.52, 0.85);
    flowers.add(head);
  }
  group.add(base, wall, cap, flowers);
  void monument;
  return group;
}

/** Обелиск воинам-афганцам: изогнутая кирпичная стела с птицей и плитой. */
function afghanGroup(monument) {
  const group = new THREE.Group();
  const brick = new THREE.MeshStandardMaterial({ color: 0x9a6a52, roughness: 0.85 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.3, 1.5), stoneDark);
  base.position.y = 0.15;
  // изогнутая кирпичная колонна из сегментов со смещением
  let y = 0.3;
  for (let i = 0; i < 9; i += 1) {
    const size = 0.62 - i * 0.028;
    const segment = new THREE.Mesh(new THREE.BoxGeometry(size, 0.5, size), brick);
    segment.position.set(Math.sin(i * 0.55) * 0.22, y + 0.25, Math.cos(i * 0.4) * 0.1);
    segment.rotation.y = i * 0.28;
    segment.rotation.z = Math.sin(i * 0.5) * 0.05;
    group.add(segment);
    y += 0.49;
  }
  // металлическая птица на вершине
  const birdMaterial = new THREE.MeshStandardMaterial({ color: 0x3c4044, roughness: 0.4, metalness: 0.7 });
  const bird = new THREE.Group();
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.42, 6), birdMaterial);
  body.rotation.z = Math.PI / 2;
  const wingA = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.5, 4), birdMaterial);
  wingA.rotation.z = 0.9;
  wingA.position.set(-0.1, 0.12, 0);
  const wingB = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.5, 4), birdMaterial);
  wingB.rotation.z = -0.9;
  wingB.position.set(-0.1, -0.12, 0);
  bird.add(body, wingA, wingB);
  bird.position.set(0.15, y + 0.3, 0);
  bird.rotation.y = 0.5;
  // изогнутая кирпичная стена с металлической решёткой
  for (let i = 0; i < 5; i += 1) {
    const angle = -0.9 + i * 0.42;
    const bx = Math.sin(angle) * 2.4;
    const bz = -Math.cos(angle) * 2.4 - 0.6;
    const wallSegment = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.5, 0.32), brick);
    wallSegment.position.set(bx, 0.85, bz);
    wallSegment.rotation.y = -angle;
    group.add(wallSegment);
    const lattice = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.2, 0.05), darkMetal);
    lattice.position.set(bx, 1.55, bz - 0.02);
    lattice.rotation.y = -angle;
    group.add(lattice);
  }
  // плита с текстом
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(1.35, 1.05, 0.14),
    new THREE.MeshStandardMaterial({
      map: makePlaqueTexture(['ЗЕМЛЯКАМ', 'ПОГИБШИМ', 'В АФГАНИСТАНЕ', 'И ГОРЯЧИХ ТОЧКАХ'], 384, 320),
      roughness: 0.6, metalness: 0.2, color: 0xd8d2c4,
    }),
  );
  plate.position.set(-1.55, 0.85, 1.2);
  plate.rotation.y = 0.35;
  // цветы у подножия
  const flowers = new THREE.Group();
  const flowerColors = [0xd9822b, 0xe2b13c, 0xb04a3a, 0x8a6ab0];
  for (let i = 0; i < 22; i += 1) {
    const angle = (i / 22) * Math.PI * 2;
    const radius = 1.0 + (i % 4) * 0.22;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 5, 4),
      new THREE.MeshStandardMaterial({ color: flowerColors[i % flowerColors.length], roughness: 0.7 }),
    );
    head.position.set(Math.cos(angle) * radius, 0.42, Math.sin(angle) * radius);
    flowers.add(head);
  }
  group.add(base, bird, plate, flowers);
  void monument;
  return group;
}

/**
 * Собирает модель памятника.
 * @returns {{group: THREE.Group, surrounded: number}}
 */
export function buildMonument(def, position, options = {}) {
  const group = new THREE.Group();
  let model;
  switch (def.model) {
    case 'eternal-flame':
      model = eternalFlameGroup(def);
      break;
    case 'statue':
      model = statueGroup(def);
      break;
    case 'stele':
      model = steleGroup(def);
      break;
    case 'sign-wall':
      model = signWallGroup(def);
      break;
    case 'afghan':
      model = afghanGroup(def);
      break;
    case 'bust':
      model = bustMonumentGroup(def);
      break;
    case 'complex':
      model = complexGroup(def);
      break;
    case 'plaque':
      model = buildPlaque(def, options.wall);
      break;
    case 'cemetery':
      model = memorialWallGroup(def);
      break;
    case 'cathedral':
      model = cathedralMonument(def);
      break;
    case 'obelisk':
    default:
      model = obeliskGroup(def);
      break;
  }
  group.add(model);
  const flames=[];
  model.traverse(part=>{ if(part.userData.flames) flames.push(...part.userData.flames); });
  if(flames.length) group.userData.flames=flames;
  group.position.set(position.x, options.groundY || 0, position.z);
  if (options.rotation) group.rotation.y = options.rotation;
  group.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  group.userData.def = def;
  group.userData.animated = [];
  return { group, model };
}

/** Букет цветов (используется и в инвентаре, и при возложении). */
export function buildBouquet(seed = 1) {
  const group = new THREE.Group();
  const random = (() => {
    let a = seed * 9301 + 49297;
    return () => {
      a = (a * 9301 + 49297) % 233280;
      return a / 233280;
    };
  })();
  const palette = [0xb03a3a, 0xd9c05a, 0xe7e3d8, 0x9a4f8c, 0xc76d7a];
  for (let i = 0; i < 9; i += 1) {
    const angle = random() * Math.PI * 2;
    const radius = 0.08 + random() * 0.24;
    const height = 0.5 + random() * 0.55;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, height, 5), bark);
    stem.position.set(Math.cos(angle) * radius, height / 2, Math.sin(angle) * radius);
    stem.rotation.z = (random() - 0.5) * 0.35;
    stem.rotation.x = (random() - 0.5) * 0.35;
    const petalMaterial = new THREE.MeshStandardMaterial({ color: palette[i % palette.length], roughness: 0.8 });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.075 + random() * 0.03, 7, 5), petalMaterial);
    head.scale.set(1, 0.72, 1);
    head.position.set(stem.position.x, height + 0.02, stem.position.z);
    const leafMesh = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 4), leaf);
    leafMesh.position.set(stem.position.x + 0.05, height * 0.55, stem.position.z);
    leafMesh.rotation.z = 1.1;
    group.add(stem, head, leafMesh);
  }
  return group;
}

/** Возлагает букет у памятника (сохраняется в сцене). */
export function addBouquetAt(group, index = 0, radius = 1.6) {
  const bouquet = buildBouquet(index + 7);
  const angle = index * 2.399963;
  bouquet.position.set(Math.cos(angle) * radius, 0.03, Math.sin(angle) * radius);
  bouquet.rotation.y = angle * 1.7;
  group.add(bouquet);
  return bouquet;
}
