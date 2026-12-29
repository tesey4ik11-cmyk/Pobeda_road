/** Горожане: прогулка вокруг якорной точки, реакции на игрока. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { createHumanoid, createNameLabel } from './characters.js?v=2026-12-29-31';
import { dist2, normalizeAngle, mulberry32 } from '../core/utils.js?v=2026-12-29-31';

export class NPC {
  constructor(definition, { world, position, index = 0 }) {
    this.def = definition;
    this.world = world;
    this.id = definition.id;
    this.name = definition.name;
    this.role = definition.role;
    this.anchor = { x: position.x, z: position.z };
    this.random = mulberry32(index * 7919 + 13);
    this.humanoid = createHumanoid({
      gender: definition.look?.gender,
      coat: definition.look?.coat,
      hair: definition.look?.hair,
      hat: definition.look?.hat,
      scale: 0.96 + this.random() * 0.1,
    });
    this.humanoid.setSeason(world.season||'summer');
    this.humanoid.group.name = `npc-${this.id}`;
    this.humanoid.group.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
      }
    });
    this.label = definition.name ? createNameLabel(definition.name) : null;
    if (this.label) {
      this.label.position.y = 2.35;
      this.humanoid.group.add(this.label);
    }
    this.questMarker = definition.ambient ? null : createQuestMarker();
    if (this.questMarker) {
      this.questMarker.position.y = 3.05;
      this.questMarker.visible = false;
      this.humanoid.group.add(this.questMarker);
    }
    const ground = world.sampleHeight(this.anchor.x, this.anchor.z);
    this.humanoid.group.position.set(this.anchor.x, ground, this.anchor.z);
    this.target = { x: this.anchor.x, z: this.anchor.z };
    this.state = 'idle';
    this.timer = 1 + this.random() * 4;
    this.speedRatio = 0;
    this.facing = 0;
    this.talking = false;
  }

  get group() {
    return this.humanoid.group;
  }

  get position() {
    return this.humanoid.group.position;
  }

  /** Точка взаимодействия чуть впереди NPC. */
  interactionPoint() {
    return { x: this.position.x, y: this.position.y, z: this.position.z };
  }

  update(dt, playerPosition) {
    const dx = playerPosition.x - this.position.x;
    const dz = playerPosition.z - this.position.z;
    const playerNearSq = dx * dx + dz * dz;
    const talking = this.talking || playerNearSq < 12;
    this.speedRatio = Math.max(0, this.speedRatio - dt * 3);

    if (this.talking || playerNearSq < 6.5) {
      // поворачиваемся к игроку
      const targetYaw = Math.atan2(-dx, -dz);
      this.humanoid.group.rotation.y += normalizeAngle(targetYaw - this.humanoid.group.rotation.y) * Math.min(1, dt * 6);
      this.humanoid.update(dt, 0);
      return;
    }

    this.timer -= dt;
    if (this.timer <= 0) {
      if (this.state === 'idle') {
        // выбираем новую точку недалеко от якоря
        for (let attempt = 0; attempt < 8; attempt += 1) {
          const angle = this.random() * Math.PI * 2;
          const radius = 2 + this.random() * 9;
          const x = this.anchor.x + Math.cos(angle) * radius;
          const z = this.anchor.z + Math.sin(angle) * radius;
          if (this.world.isWalkable(x, z) && !(this.world.isOnRoad && this.world.isOnRoad(x, z))) {
            this.target = { x, z };
            this.state = 'walk';
            this.timer = 2.5 + this.random() * 4;
            break;
          }
        }
        if (this.state !== 'walk') {
          this.timer = 2;
        }
      } else {
        this.state = 'idle';
        this.timer = 2 + this.random() * 5;
      }
    }

    if (this.state === 'walk') {
      const tx = this.target.x - this.position.x;
      const tz = this.target.z - this.position.z;
      const distance = Math.hypot(tx, tz);
      if (distance < 0.8) {
        this.state = 'idle';
        this.timer = 2 + this.random() * 5;
      } else {
        const speed = 1.15;
        const step = Math.min(distance, speed * dt);
        const nx = this.position.x + (tx / distance) * step;
        const nz = this.position.z + (tz / distance) * step;
        let [rx, rz] = this.world.resolveCollision(nx, nz, 0.35);
        if(this.world.vehiclePhysics) [rx,rz]=this.world.vehiclePhysics.walkClear(rx,rz,this.position.y);
        if (!this.world.isWaterAt(rx, rz)) {
          this.position.x = rx;
          this.position.z = rz;
        }
        const targetYaw = Math.atan2(-tx, -tz);
        this.humanoid.group.rotation.y += normalizeAngle(targetYaw - this.humanoid.group.rotation.y) * Math.min(1, dt * 6);
        this.speedRatio = 0.5;
      }
      const ground = this.world.sampleHeight(this.position.x, this.position.z);
      this.position.y += (ground - this.position.y) * Math.min(1, dt * 10);
    }

    this.humanoid.update(dt, this.speedRatio);
  }

  setTalking(value) {
    this.talking = value;
  }
}

/** Вспомогательное: собрать всех NPC по якорям памятников. */
export function spawnNPCs(definitions, { world, anchors }) {
  const npcs = [];
  definitions.forEach((definition, index) => {
    const anchor = anchors[definition.anchor] || anchors.spawn || { x: 0, z: 0 };
    // расставляем вокруг якоря, чтобы не стояли в одной точке
    const angle = index * 2.399963;
    const radius = 13 + (index % 5) * 2.6;
    let x = anchor.x + Math.cos(angle) * radius;
    let z = anchor.z + Math.sin(angle) * radius;
    if (!world.isWalkable(x, z)) {
      x = anchor.x + 2.5;
      z = anchor.z + 2.5;
    }
    const npc = new NPC(definition, { world, position: { x, z }, index });
    npcs.push(npc);
  });
  return npcs;
}

export function npcDistanceSq(npc, position) {
  return dist2(npc.position.x, npc.position.z, position.x, position.z);
}

/** Восклицательный знак над NPC с доступным заданием. */
function createQuestMarker() {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 96, 96);
  ctx.beginPath();
  ctx.arc(48, 48, 34, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20,22,16,.92)';
  ctx.fill();
  ctx.strokeStyle = '#e8c985';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#ffe1a1';
  ctx.font = '700 52px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', 48, 50);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(0.7, 0.7, 1);
  return sprite;
}

export const npcVector = new THREE.Vector3();
