/** Игрок: ходьба/бег, коллизии, камера от третьего лица, шаги. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { createHumanoid } from './characters.js?v=2026-12-29-31';
import { CHARACTERS, PLAYER, WORLD } from '../core/config.js?v=2026-12-29-31';
import { clamp, damp, normalizeAngle } from '../core/utils.js?v=2026-12-29-31';
import { cameraClearFraction } from './camera-collision.js?v=2026-12-29-31';

export class Player {
  constructor({ world, input, characterId = 'm', onStep }) {
    this.world = world;
    this.input = input;
    this.onStep = onStep;
    this.characterId = characterId;
    this.speedRatio = 0;
    this.camYaw = 0;
    this.camPitch = 0.16;
    this.stepAccumulator = 0;
    this.speedMultiplier = 1;
    this.cameraMode = 'third';
    this.velocityY = 0;
    this.moveVelocity = { x: 0, z: 0 };
    this.cameraArm = 1;
    this.onGround = true;
    this.unstickCooldown = 0;
    this.walkPhase = 0;
    this.position = new THREE.Vector3(0, 0, 0);
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.25, 780);
    this.cameraTarget = new THREE.Vector3();
    this.build(characterId);
  }

  build(characterId) {
    if (this.humanoid) {
      this.humanoid.group.removeFromParent();
      this.humanoid.group.traverse((child) => {
        if (child.isMesh && child.geometry) child.geometry.dispose();
      });
    }
    const config = CHARACTERS[characterId] || CHARACTERS.m;
    this.characterId = config.id;
    this.humanoid = createHumanoid(config);
    this.humanoid.setSeason(this.world.season||'summer');
    this.world.playerHumanoid=this.humanoid;
    this.humanoid.group.name = 'player';
    this.humanoid.group.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = false;
      }
    });
    // модель игрока должна быть в сцене, иначе третье лицо «без персонажа»
    this.world?.scene?.add(this.humanoid.group);
    this.humanoid.group.visible = this.cameraMode !== 'first';
  }

  spawn(x, z, yaw = 0) {
    this.introView=0;
    this.moveVelocity.x = this.moveVelocity.z = 0;
    this.velocityY = 0;
    this.cameraArm = 1;
    const ground = this.world.sampleHeight(x, z);
    this.position.set(x, ground, z);
    this.humanoid.group.position.copy(this.position);
    this.humanoid.group.rotation.y = yaw;
    this.camYaw = yaw;
    this.camPitch = 0.16;
    this.updateCamera(0, true);
  }

  get yaw() {
    return this.humanoid.group.rotation.y;
  }

  update(dt) {
    if(this.input.mouseDelta.x || this.input.mouseDelta.y) this.introView=0;
    this.updateLook(dt);
    const input = this.input;

    const axis = (key) => input.axis ? input.axis(key) : Number(input.isDown(key));
    const forwardInput = axis('forward') - axis('back');
    const rightInput = axis('right') - axis('left');
    let moveX = 0;
    let moveZ = 0;
    if (forwardInput !== 0 || rightInput !== 0) {
      const sin = Math.sin(this.camYaw);
      const cos = Math.cos(this.camYaw);
      // вперёд = (-sin, -cos), вправо = (cos, -sin)
      moveX = -sin * forwardInput + cos * rightInput;
      moveZ = -cos * forwardInput - sin * rightInput;
      const length = Math.max(1, Math.hypot(moveX, moveZ));
      moveX /= length;
      moveZ /= length;
    }

    const running = input.isDown('run') && (forwardInput !== 0 || rightInput !== 0);
    const config = CHARACTERS[this.characterId] || CHARACTERS.m;
    const speed = (running ? config.runSpeed : config.speed) * this.speedMultiplier;
    const moving = moveX !== 0 || moveZ !== 0;
    if(moving || this.introView<1) this.introView=Math.max(0,this.introView-dt*1.8);
    this.speedRatio = damp(this.speedRatio, moving ? (running ? 1 : 0.62) : 0, 9, dt);
    const swimming = this.world.isWaterAt(this.position.x, this.position.z);
    const effectiveSpeed = swimming ? speed * 0.55 : speed;

    const velocity = this.moveVelocity;
    const response = 1 - Math.exp(-(moving ? 11 : 15) * dt);
    velocity.x += (moveX * effectiveSpeed - velocity.x) * response;
    velocity.z += (moveZ * effectiveSpeed - velocity.z) * response;
    const travelSpeed = Math.hypot(velocity.x, velocity.z);
    if (travelSpeed > .035) {
      const nextX = this.position.x + velocity.x * dt;
      const nextZ = this.position.z + velocity.z * dt;
      let [resolvedX, resolvedZ] = this.world.resolveCollision(nextX, nextZ, PLAYER.radius);
      if(this.world.vehiclePhysics) {
        [resolvedX,resolvedZ]=this.world.vehiclePhysics.walkClear(resolvedX,resolvedZ,this.position.y);
        [resolvedX,resolvedZ]=this.world.resolveCollision(resolvedX,resolvedZ,PLAYER.radius);
      }
      this.position.x = resolvedX; this.position.z = resolvedZ;
      if (Math.abs(resolvedX - nextX) > .02) velocity.x = 0;
      if (Math.abs(resolvedZ - nextZ) > .02) velocity.z = 0;
      const targetYaw = this.cameraMode === 'first' ? this.camYaw : Math.atan2(-velocity.x, -velocity.z);
      const currentYaw = this.humanoid.group.rotation.y;
      this.humanoid.group.rotation.y = currentYaw + normalizeAngle(targetYaw - currentYaw) * Math.min(1, dt * 12);
      this.stepAccumulator += travelSpeed * dt;
      if (this.stepAccumulator >= WORLD.stepDistance) {
        this.stepAccumulator = 0;
        this.onStep?.(running);
      }
    } else {
      velocity.x = velocity.z = 0;
      this.stepAccumulator = 0;
    }

    let ground = this.world.sampleHeight(this.position.x, this.position.z);
    if (swimming) ground = this.world.waterLevel + 0.02;
    // прыжок: помогает выбраться из мелких препятствий и текстур
    if (this.input.isDown('jump') && this.onGround && !swimming) {
      this.velocityY = 5.4;
      this.onGround = false;
    }
    this.velocityY -= (swimming ? 0 : 15) * dt;
    this.position.y += this.velocityY * dt;
    if (this.position.y <= ground + 0.02) {
      this.position.y = Math.max(this.position.y, ground);
      this.velocityY = 0;
      this.onGround = true;
    } else {
      this.onGround = false;
    }
    // авто-выталкивание, если оказались внутри здания/под рельефом
    if (this.world.isPointBlocked(this.position.x, this.position.z, PLAYER.radius) || this.position.y < ground - 2.2) {
      const [freeX, freeZ] = this.world.findFreePoint(this.position.x, this.position.z, PLAYER.radius);
      this.position.set(freeX, this.world.sampleHeight(freeX, freeZ), freeZ);
      this.velocityY = 0;
      this.onGround = true;
    }
    // R — вернуться к точке старта, если всё равно застряли
    if (this.input.isDown('unstuck') && (this.unstickCooldown || 0) <= 0) {
      const spawn = this.world.spawnPoint();
      this.position.set(spawn.x, this.world.sampleHeight(spawn.x, spawn.z), spawn.z);
      this.unstickCooldown = 2;
    }
    this.unstickCooldown = Math.max(0, (this.unstickCooldown || 0) - dt);
    this.humanoid.group.position.copy(this.position);
    this.humanoid.update(dt, this.speedRatio, Math.sqrt(this.speedMultiplier/1.5));
    this.updateCamera(dt, false);
  }

  /** Только обзор мышью (используется на пароме). */
  updateLook(dt) {
    const input = this.input;
    if (input.mouseDelta.x !== 0 || input.mouseDelta.y !== 0) {
      this.camYaw -= input.mouseDelta.x * PLAYER.mouseSensitivity;
      this.camPitch = clamp(this.camPitch + input.mouseDelta.y * PLAYER.mouseSensitivity, PLAYER.cameraMinPitch, PLAYER.cameraMaxPitch);
      input.mouseDelta.x = 0;
      input.mouseDelta.y = 0;
    }
    this.camYaw = normalizeAngle(this.camYaw);
  }

  /** Переключить вид: 'third' — сзади как в GTA, 'first' — от глаз. */
  toggleView() {
    this.cameraMode = this.cameraMode === 'third' ? 'first' : 'third';
    if (this.humanoid) this.humanoid.group.visible = this.cameraMode === 'third';
    this.updateCamera(0, true);
    return this.cameraMode;
  }

  updateCamera(dt, snap = false) {
    if (this.cameraMode === 'first') {
      const eyeY = this.position.y + 1.68;
      const cosPitch = Math.cos(this.camPitch);
      const forwardX = -Math.sin(this.camYaw) * cosPitch;
      const forwardZ = -Math.cos(this.camYaw) * cosPitch;
      const forwardY = Math.sin(this.camPitch);
      const cameraX = this.position.x + forwardX * 0.12;
      const cameraY = eyeY + forwardY * 0.12;
      const cameraZ = this.position.z + forwardZ * 0.12;
      if (snap) this.camera.position.set(cameraX, cameraY, cameraZ);
      else {
        const smooth = Math.min(1, dt * 20);
        this.camera.position.x += (cameraX - this.camera.position.x) * smooth;
        this.camera.position.y += (cameraY - this.camera.position.y) * smooth;
        this.camera.position.z += (cameraZ - this.camera.position.z) * smooth;
      }
      this.cameraTarget.set(cameraX + forwardX * 12, cameraY + forwardY * 12, cameraZ + forwardZ * 12);
      this.camera.lookAt(this.cameraTarget);
      return;
    }
    const distance = PLAYER.cameraDistance;
    const horizontal = Math.cos(this.camPitch) * distance;
    const vertical = Math.sin(this.camPitch) * distance;
    const behindX = Math.sin(this.camYaw) * horizontal;
    const behindZ = Math.cos(this.camYaw) * horizontal;
    const targetX = this.position.x;
    const targetY = this.position.y + PLAYER.cameraHeight;
    const targetZ = this.position.z;
    let cameraX = targetX + behindX;
    let cameraZ = targetZ + behindZ;
    const terrainY = this.world.sampleHeight(cameraX, cameraZ) + 0.6;
    let cameraY = Math.max(targetY + vertical, terrainY + 0.4)-this.introView*.82;
    const target = { x: targetX, y: targetY, z: targetZ };
    const desired = { x: cameraX, y: cameraY, z: cameraZ };
    const clear = cameraClearFraction(this.world.colliderGrid, target, desired);
    this.cameraArm = snap || clear < this.cameraArm ? clear : damp(this.cameraArm, clear, 5, dt);
    cameraX = targetX + (cameraX - targetX) * this.cameraArm;
    cameraY = targetY + (cameraY - targetY) * this.cameraArm;
    cameraZ = targetZ + (cameraZ - targetZ) * this.cameraArm;
    if (snap) {
      this.camera.position.set(cameraX, cameraY, cameraZ);
    } else {
      const smooth = Math.min(1, dt * 14);
      this.camera.position.x += (cameraX - this.camera.position.x) * smooth;
      this.camera.position.y += (cameraY - this.camera.position.y) * smooth;
      this.camera.position.z += (cameraZ - this.camera.position.z) * smooth;
    }
    // Keep interpolation from carrying the camera through a wall.
    const finalClear = cameraClearFraction(this.world.colliderGrid, target, this.camera.position);
    if (finalClear < 1) {
      this.camera.position.x = targetX + (this.camera.position.x - targetX) * finalClear;
      this.camera.position.y = targetY + (this.camera.position.y - targetY) * finalClear;
      this.camera.position.z = targetZ + (this.camera.position.z - targetZ) * finalClear;
    }
    this.cameraTarget.set(targetX, targetY + 0.15 + this.introView*.93, targetZ);
    this.camera.lookAt(this.cameraTarget);
  }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Позиция «перед игроком» для спавна/эффектов. */
  forwardPoint(distance = 1) {
    const yaw = this.humanoid.group.rotation.y;
    return {
      x: this.position.x + Math.sin(yaw) * distance,
      z: this.position.z - Math.cos(yaw) * distance,
    };
  }
}
