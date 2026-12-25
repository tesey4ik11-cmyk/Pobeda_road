/** Информационные стенды с фотографиями объектов. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';

function loadImage(url) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

function makeBoardTexture(photo, title, subtitle) {
  const width = 768;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#151812';
  ctx.fillRect(0, 0, width, height);
  const photoAreaHeight = 372;
  if (photo) {
    const ratio = Math.max(width / photo.width, photoAreaHeight / photo.height);
    const w = photo.width * ratio;
    const h = photo.height * ratio;
    ctx.drawImage(photo, (width - w) / 2, (photoAreaHeight - h) / 2, w, h);
  } else {
    ctx.fillStyle = '#2a2f24';
    ctx.fillRect(0, 0, width, photoAreaHeight);
  }
  ctx.fillStyle = 'rgba(12,14,10,0.92)';
  ctx.fillRect(0, photoAreaHeight, width, height - photoAreaHeight);
  ctx.fillStyle = '#e9dfc9';
  ctx.font = '600 34px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(title, 24, photoAreaHeight + 46);
  ctx.fillStyle = '#b9b19c';
  ctx.font = '400 22px "Segoe UI", Arial, sans-serif';
  ctx.fillText(subtitle, 24, photoAreaHeight + 80);
  ctx.strokeStyle = '#c9a86a';
  ctx.lineWidth = 5;
  ctx.strokeRect(2.5, 2.5, width - 5, height - 5);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Стенды с фотографиями у памятников и на пристани.
 * @param {Array} monuments мировые памятники
 * @param {object} photos карта id -> {file, caption, credit}
 * @param {object} ferry данные переправы {pierA, pierB}
 * @param {object} ctx контекст мира { sampleHeight, isPointBlocked, findFreePoint, bounds, waterLevel }
 */
export async function buildInfoStands(monuments, photos = {}, ferry = null, ctx = {}) {
  const group = new THREE.Group();
  group.name = 'info-stands';
  const metal = new THREE.MeshStandardMaterial({ color: 0x3b4145, roughness: 0.6, metalness: 0.5 });
  const frameMaterial = new THREE.MeshStandardMaterial({ color: 0x2b302f, roughness: 0.8 });

  const sampleHeight = ctx.sampleHeight || (() => 0);
  const isBlocked = ctx.isPointBlocked || (() => false);
  const bounds = ctx.bounds || null;

  /** Возвращает точку рядом, не врезающуюся в здания и не выходящую за границы. */
  const resolveStand = (x, z) => {
    let rx = x;
    let rz = z;
    if (bounds) {
      rx = Math.max(bounds.minX + 4, Math.min(bounds.maxX - 4, rx));
      rz = Math.max(bounds.minZ + 4, Math.min(bounds.maxZ - 4, rz));
    }
    if (isBlocked(rx, rz, 0.9)) {
      // ищем свободное место вокруг, отодвигаясь от памятника
      for (let ring = 1; ring <= 8 && isBlocked(rx, rz, 0.9); ring += 1) {
        for (let step = 0; step < 12; step += 1) {
          const angle = (step / 12) * Math.PI * 2;
          const px = x + Math.cos(angle) * ring * 2;
          const pz = z + Math.sin(angle) * ring * 2;
          if (bounds && (px < bounds.minX + 4 || px > bounds.maxX - 4 || pz < bounds.minZ + 4 || pz > bounds.maxZ - 4)) continue;
          if (!isBlocked(px, pz, 0.9)) {
            rx = px;
            rz = pz;
            break;
          }
        }
      }
    }
    return [rx, rz];
  };

  const entries = [];
  for (const monument of monuments) {
    const photo = photos[monument.id];
    if (!photo) continue;
    const angle = -0.8;
    const distanceByModel = { cathedral: 24, complex: 16, obelisk: 8, 'eternal-flame': 9, bust: 7, cemetery: 9, plaque: 7 };
    const distance = distanceByModel[monument.def.model] || 8;
    const rawX = monument.position.x + Math.cos(angle) * distance;
    const rawZ = monument.position.z + Math.sin(angle) * distance;
    const [x, z] = resolveStand(rawX, rawZ);
    const y = sampleHeight(x, z);
    entries.push({
      x,
      z,
      y,
      rotation: Math.PI + angle,
      title: monument.def.name,
      subtitle: `${monument.def.address || ''} · фото: ${photo.credit || 'Wikimedia Commons'}`,
      photo,
    });
  }
  if (ferry && photos.pereprava) {
    const pier = ferry.pierA || ferry.pierB;
    if (pier) {
      // стенд ставим на причал, чуть в сторону от сходней, на высоту настила
      const deckY = Number.isFinite(pier.y) ? pier.y : (Number.isFinite(ctx.waterLevel) ? ctx.waterLevel + 1.2 : sampleHeight(pier.x, pier.z));
      const angle = Number.isFinite(pier.angle) ? pier.angle : 0;
      const sideX = Math.cos(angle) * 2.4;
      const sideZ = Math.sin(angle) * 2.4;
      const [x, z] = resolveStand(pier.x - sideZ, pier.z + sideX);
      entries.push({
        x,
        z,
        y: deckY,
        rotation: angle,
        title: 'Переправа через Волгу',
        subtitle: 'Паромная переправа · фото: Wikimedia Commons',
        photo: photos.pereprava,
      });
    }
  }
  for (const entry of entries) {
    const image = await loadImage(`assets/photos/poi/${entry.photo.file}`);
    const texture = makeBoardTexture(image, entry.title, entry.subtitle);
    const board = new THREE.Group();
    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.75, 0.08), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.7 }));
    panel.position.y = 1.75;
    panel.castShadow = true;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.85, 0.05), frameMaterial);
    back.position.set(0, 1.75, -0.05);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.7, 6), metal);
      post.position.set(side * 1.05, 0.85, -0.08);
      board.add(post);
    }
    board.add(panel, back);
    board.position.set(entry.x, entry.y, entry.z);
    board.rotation.y = entry.rotation;
    group.add(board);
  }
  return group;
}
