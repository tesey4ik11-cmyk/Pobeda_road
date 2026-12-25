/** HUD: компас-стрелка, счётчики, подсказка, мини-карта, тосты. */

import { bearing, formatDistance, clamp } from '../core/utils.js?v=2026-12-25-7';

export class HUD {
  constructor({ state, world, quests, callbacks }) {
    this.state = state;
    this.world = world;
    this.quests = quests;
    this.callbacks = callbacks;
    this.el = {
      root: document.getElementById('game-ui'),
      arrow: document.getElementById('compass-arrow'),
      target: document.getElementById('compass-target'),
      distance: document.getElementById('compass-distance'),
      flowers: document.getElementById('count-flowers'),
      medals: document.getElementById('count-medals'),
      visited: document.getElementById('count-visited'),
      ticket: document.getElementById('count-ticket'),
      ticketCounter: document.getElementById('counter-ticket'),
      prompt: document.getElementById('interaction-prompt'),
      action: document.getElementById('btn-action'),
      promptText: document.getElementById('prompt-text'),
      questTracker: document.getElementById('quest-tracker-text'),
      minimap: document.getElementById('minimap'),
      touch: document.getElementById('touch-controls'),
      hint: document.getElementById('hud-hint'),
    };
    this.minimapContext = this.el.minimap ? this.el.minimap.getContext('2d') : null;
    this.minimapScale = 1;
    this.mapImage = null;
    this.toastContainer = document.getElementById('toasts');
    this.touchMode = false;
    this.mobileHintShown = false;
    this.buttonBindings = [];
    this.bindButtons();
    this.prepareMinimap();
    this.updateCounters();
    this.updateQuestHint();
    this.renderSound();
    this.touchQuery = matchMedia('(pointer: coarse)');
    this.hoverQuery = matchMedia('(hover: hover)');
    const detectTouch = () => this.touchQuery.matches || (navigator.maxTouchPoints > 0 && !this.hoverQuery.matches);
    this.setTouchMode(detectTouch());
    this.touchQuery.addEventListener?.('change', () => this.setTouchMode(detectTouch()));
    this.hoverQuery.addEventListener?.('change', () => this.setTouchMode(detectTouch()));
  }

  /** Клик/тап: click срабатывает и от касания, если элемент не перекрыт. */
  bindButtons() {
    const bind = (id, callback) => {
      const element = document.getElementById(id);
      if (!element) return;
      const handler = (event) => {
        event.preventDefault();
        event.stopPropagation();
        callback();
        navigator.vibrate?.(8);
      };
      element.addEventListener('click', handler);
      this.buttonBindings.push(() => element.removeEventListener('click', handler));
    };
    bind('btn-monuments', () => this.callbacks.onMonuments?.());
    bind('btn-quests', () => this.callbacks.onQuests?.());
    bind('btn-help', () => this.callbacks.onHelp?.());
    bind('btn-sound', () => {
      this.callbacks.onSound?.();
      this.renderSound();
    });
    bind('btn-view', () => this.callbacks.onView?.());
    bind('btn-pause', () => this.callbacks.onPause?.());
    bind('btn-action', () => this.callbacks.onAction?.());
  }

  /** Иконка и подпись кнопки звука отражают текущее состояние. */
  renderSound() {
    const button = document.getElementById('btn-sound');
    if (!button) return;
    const enabled = this.state?.sound !== false;
    button.textContent = enabled ? '♪' : '♪';
    button.classList.toggle('is-muted', !enabled);
    button.setAttribute('aria-label', enabled ? 'Выключить звук' : 'Включить звук');
    button.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    button.title = enabled ? 'Звук включён (K)' : 'Звук выключен (K)';
  }

  setTouchMode(enabled) {
    this.touchMode = Boolean(enabled);
    document.body.classList.toggle('is-touch', Boolean(enabled));
    if (!this.el.touch) return;
    this.el.touch.classList.toggle('hidden', !enabled);
    if (!enabled) return;
    this.el.hint?.classList.add('hidden');
  }

  show() {
    this.el.root?.classList.remove('hidden');
    if (this.touchMode && !this.mobileHintShown) {
      this.mobileHintShown = true;
      setTimeout(() => {
        this.toast('Телефон: джойстик слева · свайп справа — обзор · E — действие', 5200);
      }, 2200);
    }
  }

  hide() {
    this.el.root?.classList.add('hidden');
  }

  updateCounters() {
    const state = this.state;
    if (this.el.flowers) this.el.flowers.textContent = String(state.flowers);
    if (this.el.medals) this.el.medals.textContent = String(state.medals.length);
    const ticketCount = this.state.items?.['ferry-ticket'] || 0;
    if (this.el.ticket) this.el.ticket.textContent = String(ticketCount);
    if (this.el.ticketCounter) this.el.ticketCounter.style.display = ticketCount > 0 ? '' : 'none';
    if (this.el.visited) {
      const total = this.world?.monuments?.length || 12;
      this.el.visited.textContent = `${state.visited.size}/${total}`;
    }
  }

  updateQuestHint() {
    if (!this.el.questTracker) return;
    const hint = this.quests.hint();
    if (hint) {
      this.el.questTracker.textContent = `«${hint.quest.title}»: ${hint.text}`;
    } else {
      this.el.questTracker.textContent = 'Выберите памятник в списке (M) и идите к нему';
    }
  }

  setPrompt(target) {
    if (!this.el.prompt) return;
    if (target) {
      this.el.prompt.classList.remove('hidden');
      this.el.action?.classList.remove('hidden');
      if (this.el.promptText) this.el.promptText.textContent = target.label;
    } else {
      this.el.prompt.classList.add('hidden');
      this.el.action?.classList.add('hidden');
    }
  }

  toast(text, duration = 3200) {
    if (!this.toastContainer) return;
    const node = document.createElement('div');
    node.className = 'toast';
    node.textContent = text;
    this.toastContainer.appendChild(node);
    setTimeout(() => node.remove(), duration);
    while (this.toastContainer.children.length > 3) {
      this.toastContainer.firstChild?.remove?.();
    }
  }

  updateCompass(player, targetMonument) {
    if (!targetMonument) {
      if (this.el.target) this.el.target.textContent = 'Цель не выбрана';
      if (this.el.distance) this.el.distance.textContent = 'выберите памятник (M)';
      if (this.el.arrow) this.el.arrow.style.transform = 'rotate(0deg)';
      return;
    }
    const position = player.position;
    const dx = targetMonument.position.x - position.x;
    const dz = targetMonument.position.z - position.z;
    const distance = Math.hypot(dx, dz);
    const worldBearing = Math.atan2(dx, -dz);
    const relative = worldBearing + player.camYaw;
    if (this.el.arrow) this.el.arrow.style.transform = `rotate(${relative}rad)`;
    if (this.el.target) this.el.target.textContent = targetMonument.def.name;
    if (this.el.distance) this.el.distance.textContent = formatDistance(distance);
  }

  prepareMinimap() {
    const canvas = this.el.minimap;
    if (!canvas) return;
    const world = this.world;
    const bounds = world?.bounds || { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 };
    const spanX = bounds.maxX - bounds.minX;
    const spanZ = bounds.maxZ - bounds.minZ;
    const span = Math.max(spanX, spanZ) * 1.06;
    this.mapSpan = span;
    this.mapOrigin = {
      x: (bounds.minX + bounds.maxX) / 2 - span / 2,
      z: (bounds.minZ + bounds.maxZ) / 2 - span / 2,
    };
    const resolution = 1024;
    this.mapResolution = resolution;
    const offscreen = document.createElement('canvas');
    offscreen.width = resolution;
    offscreen.height = resolution;
    const ctx = offscreen.getContext('2d');
    ctx.fillStyle = '#20241b';
    ctx.fillRect(0, 0, resolution, resolution);
    const project = (x, z) => [
      ((x - this.mapOrigin.x) / span) * resolution,
      ((z - this.mapOrigin.z) / span) * resolution,
    ];
    this.projectGlobal = project;
    const metersPerPixel = span / resolution;

    // зелёные зоны
    ctx.fillStyle = '#2c3a24';
    for (const item of world?.greenPolygons || []) {
      const polygon = item.p || item;
      if (!Array.isArray(polygon) || polygon.length < 3) continue;
      ctx.beginPath();
      polygon.forEach(([x, z], index) => {
        const [px, py] = project(x, z);
        if (index === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
    }
    // вода
    ctx.fillStyle = '#2f4550';
    for (const polygon of world?.waterPolygons || []) {
      ctx.beginPath();
      polygon.forEach(([x, z], index) => {
        const [px, py] = project(x, z);
        if (index === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
    }
    // дороги
    ctx.strokeStyle = '#565746';
    for (const road of world?.city?.roads || []) {
      if (!road.p || road.p.length < 2) continue;
      ctx.lineWidth = Math.max(1, (road.w || 4) / metersPerPixel * 0.35);
      ctx.beginPath();
      road.p.forEach(([x, z], index) => {
        const [px, py] = project(x, z);
        if (index === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
    // здания
    ctx.fillStyle = '#4a4d3c';
    for (const collider of world?.colliders || []) {
      const { minX, maxX, minZ, maxZ } = collider.bounds;
      const [x0, y0] = project(minX, minZ);
      const [x1, y1] = project(maxX, maxZ);
      const w = Math.max(2, x1 - x0);
      const h = Math.max(2, y1 - y0);
      ctx.fillRect(x0, y0, w, h);
    }
    this.mapImage = offscreen;
    this.viewMeters = 760;
  }

  drawMinimap(player, targetMonument) {
    const canvas = this.el.minimap;
    if (!canvas || !this.mapImage || !this.projectGlobal) return;
    const ctx = this.minimapContext;
    const size = canvas.width;
    const viewMeters = this.viewMeters || 760;
    const srcSize = (viewMeters / this.mapSpan) * this.mapResolution;
    const center = this.projectGlobal(player.position.x, player.position.z);
    const sx = center[0] - srcSize / 2;
    const sy = center[1] - srcSize / 2;
    const toScreen = (x, z) => {
      const [mx, my] = this.projectGlobal(x, z);
      return [((mx - sx) / srcSize) * size, ((my - sy) / srcSize) * size];
    };
    ctx.save();
    ctx.clearRect(0, 0, size, size);
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#161a12';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(this.mapImage, sx, sy, srcSize, srcSize, 0, 0, size, size);

    // памятники в поле зрения
    for (const monument of this.world.monuments) {
      const [px, py] = toScreen(monument.position.x, monument.position.z);
      if (px < 4 || py < 4 || px > size - 4 || py > size - 4) {
        if (monument.id === targetMonument?.id) {
          const angle = Math.atan2(py - size / 2, px - size / 2);
          const radius = size / 2 - 9;
          const ax = size / 2 + Math.cos(angle) * radius;
          const ay = size / 2 + Math.sin(angle) * radius;
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(angle);
          ctx.beginPath();
          ctx.moveTo(6, 0);
          ctx.lineTo(-4, 4);
          ctx.lineTo(-4, -4);
          ctx.closePath();
          ctx.fillStyle = '#ffe1a1';
          ctx.fill();
          ctx.restore();
        }
        continue;
      }
      const visited = this.state.visited.has(monument.id);
      ctx.beginPath();
      ctx.arc(px, py, visited ? 3.4 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = visited ? '#8fbf70' : '#c9a86a';
      ctx.fill();
      if (monument.id === targetMonument?.id) {
        ctx.beginPath();
        ctx.arc(px, py, 7, 0, Math.PI * 2);
        ctx.strokeStyle = '#ffe1a1';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    // причалы и паром
    if (this.world.ferryPiers) {
      for (const pier of this.world.ferryPiers) {
        const [px, py] = toScreen(pier.x, pier.z);
        if (px < 0 || py < 0 || px > size || py > size) continue;
        ctx.beginPath();
        ctx.arc(px, py, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#7fb5c4';
        ctx.fill();
      }
    }
    if (this.world.ferry) {
      const [fx, fy] = toScreen(this.world.ferry.group.position.x, this.world.ferry.group.position.z);
      if (fx >= 0 && fy >= 0 && fx <= size && fy <= size) {
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(this.world.ferry.angle);
        ctx.fillStyle = '#e8c985';
        ctx.fillRect(-3, -5, 6, 10);
        ctx.restore();
      }
    }
    // игрок
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.rotate(-player.camYaw);
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 4);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fillStyle = '#f4ecdc';
    ctx.fill();
    ctx.restore();
    ctx.restore();

    // рамка и север
    ctx.strokeStyle = 'rgba(201,168,106,.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(239,231,214,.75)';
    ctx.font = '600 11px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('С', size / 2, 14);
  }
}
