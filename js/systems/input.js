/** Управление: клавиатура, мышь с pointer lock, тач-джойстик и свайп-обзор. */

import { KEYMAP } from '../core/config.js?v=2026-12-29-31';

/** Чувствительность свайпа: полный свайп по ширине телефона ≈ 130–150°. */
const TOUCH_LOOK_X = 2.4;
const TOUCH_LOOK_Y = 1.9;
const STICK_RADIUS = 46;
const STICK_DEAD_ZONE = 0.14;

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.drivePointers = new Map();
    this.mouseDelta = { x: 0, y: 0 };
    this.locked = false;
    this.canLock = false;
    this.touch = { x: 0, y: 0, active: false };
    this.touchLook = { id: null, lastX: 0, lastY: 0 };
    this.onAction = null;
    this.enabled = true;
    this.bindings = [];
    this.touchMode = false;
    this.bind();
  }

  bind() {
    const onKeyDown = (event) => {
      if (!this.enabled) return;
      if (event.repeat) return;
      this.keys.add(event.code);
      for (const [action, codes] of Object.entries(KEYMAP)) {
        if (codes.includes(event.code)) {
          if (action === 'pause' || action === 'map' || action === 'career' || action === 'monuments' || action === 'quests' || action === 'help' || action === 'sound' || action === 'interact') {
            event.preventDefault();
          }
          this.onAction?.(action);
        }
      }
    };
    const onKeyUp = (event) => {
      this.keys.delete(event.code);
    };
    const onMouseMove = (event) => {
      if (!this.locked) return;
      this.mouseDelta.x += event.movementX || 0;
      this.mouseDelta.y += event.movementY || 0;
    };
    const onPointerLockChange = () => {
      this.locked = document.pointerLockElement === this.canvas;
    };
    const onClick = () => {
      // На телефоне pointer lock не нужен и только мешает: обзор идёт свайпом.
      if (this.canLock && !this.locked && !this.isTouch()) this.canvas.requestPointerLock?.();
    };
    const onContextMenu = (event) => event.preventDefault();
    const onBlur = () => {
      this.keys.clear();
      this.resetTouch();
    };
    const onVisibility = () => {
      if (document.hidden) {
        this.releasePointer();
        this.resetTouch();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    this.canvas.addEventListener('click', onClick);
    this.canvas.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    this.bindings.push(
      () => window.removeEventListener('keydown', onKeyDown),
      () => window.removeEventListener('keyup', onKeyUp),
      () => window.removeEventListener('mousemove', onMouseMove),
      () => document.removeEventListener('pointerlockchange', onPointerLockChange),
      () => this.canvas.removeEventListener('click', onClick),
      () => this.canvas.removeEventListener('contextmenu', onContextMenu),
      () => window.removeEventListener('blur', onBlur),
      () => document.removeEventListener('visibilitychange', onVisibility),
    );
    this.bindTouch();
  }

  /** Телефон/планшет: грубый указатель либо тач без hover. */
  isTouch() {
    if (this.touchMode) return true;
    if (matchMedia('(pointer: coarse)').matches) return true;
    return navigator.maxTouchPoints > 0 && matchMedia('(hover: none)').matches;
  }

  setTouchMode(enabled) {
    this.touchMode = Boolean(enabled);
  }

  setDriving(active) {
    this.resetTouch();
    this.driving = active;
    document.body.classList.toggle('is-driving', active);
  }

  resetTouch() {
    this.stickId = null;
    for (const button of this.drivePointers.values()) button.classList.remove('held');
    this.drivePointers.clear();
    this.touch.active = false;
    this.touch.x = 0;
    this.touch.y = 0;
    this.touchLook.id = null;
    const knob = document.getElementById('touch-stick-knob');
    if (knob) knob.style.transform = 'translate(0px, 0px)';
    document.getElementById('touch-stick')?.classList.remove('is-active');
  }

  bindTouch() {
    const stick = document.getElementById('touch-stick');
    const knob = document.getElementById('touch-stick-knob');
    const action = document.getElementById('touch-action');
    if (!stick || !knob) return;

    this.stickId = null;
    const release = event => {
      const button = this.drivePointers.get(event.pointerId);
      if (!button) return;
      this.drivePointers.delete(event.pointerId);
      if (![...this.drivePointers.values()].includes(button)) button.classList.remove('held');
    };
    for (const button of document.querySelectorAll('[data-drive]')) {
      const press = event => {
        if (!this.enabled || !this.driving || event.button !== 0) return;
        event.preventDefault();
        this.drivePointers.set(event.pointerId, button);
        button.classList.add('held');
        button.setPointerCapture?.(event.pointerId);
      };
      button.addEventListener('pointerdown', press);
      button.addEventListener('lostpointercapture', release);
      this.bindings.push(() => {
        button.removeEventListener('pointerdown', press);
        button.removeEventListener('lostpointercapture', release);
      });
    }
    for (const type of ['pointerup', 'pointercancel']) {
      window.addEventListener(type, release, true);
      this.bindings.push(() => window.removeEventListener(type, release, true));
    }
    let center = { x: 0, y: 0 };

    const paintStick = (dx, dy) => {
      const length = Math.hypot(dx, dy);
      const scale = length > STICK_RADIUS ? STICK_RADIUS / length : 1;
      knob.style.transform = `translate(${dx * scale}px, ${dy * scale}px)`;
    };

    const applyStick = (clientX, clientY) => {
      let dx = clientX - center.x;
      let dy = clientY - center.y;
      const length = Math.hypot(dx, dy);
      const scale = length > STICK_RADIUS ? STICK_RADIUS / length : 1;
      dx *= scale;
      dy *= scale;
      let nx = dx / STICK_RADIUS;
      let ny = dy / STICK_RADIUS;
      if (Math.hypot(nx, ny) < STICK_DEAD_ZONE) {
        nx = 0;
        ny = 0;
      }
      this.touch.x = nx;
      this.touch.y = ny;
      paintStick(dx, dy);
    };

    const stickStart = (event) => {
      if (this.driving || this.stickId !== null) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      this.stickId = event.pointerId;
      const rect = stick.getBoundingClientRect();
      center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      this.touch.active = true;
      stick.classList.add('is-active');
      try {
        stick.setPointerCapture(event.pointerId);
      } catch {
        /* старые WebView не умеют capture — не критично */
      }
      applyStick(event.clientX, event.clientY);
      event.preventDefault();
    };
    const stickMove = (event) => {
      if (event.pointerId !== this.stickId) return;
      applyStick(event.clientX, event.clientY);
      event.preventDefault();
    };
    const stickEnd = (event) => {
      if (event.pointerId !== this.stickId) return;
      this.stickId = null;
      this.touch.active = false;
      this.touch.x = 0;
      this.touch.y = 0;
      stick.classList.remove('is-active');
      knob.style.transform = 'translate(0px, 0px)';
    };

    stick.addEventListener('pointerdown', stickStart);
    stick.addEventListener('pointermove', stickMove);
    stick.addEventListener('pointerup', stickEnd);
    stick.addEventListener('pointercancel', stickEnd);
    stick.addEventListener('lostpointercapture', stickEnd);

    const isUiTarget = (target) => {
      if (!(target instanceof Element)) return false;
      return Boolean(target.closest(
        'button, a, input, select, textarea, .hud-btn, .hud-actions, .touch-stick, .touch-action, .modal, .screen, .toasts, #minimap, [data-close]',
      ));
    };
    const lookStart = (event) => {
      if (!this.enabled) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (this.touchLook.id !== null) return;
      if (isUiTarget(event.target)) return;
      this.touchLook.id = event.pointerId;
      this.touchLook.lastX = event.clientX;
      this.touchLook.lastY = event.clientY;
    };
    const lookMove = (event) => {
      if (this.touchLook.id !== event.pointerId) return;
      if (!this.enabled) {
        this.touchLook.id = null;
        return;
      }
      const dx = event.clientX - this.touchLook.lastX;
      const dy = event.clientY - this.touchLook.lastY;
      this.touchLook.lastX = event.clientX;
      this.touchLook.lastY = event.clientY;
      if (Math.abs(dx) > 160 || Math.abs(dy) > 160) return;
      this.mouseDelta.x += dx * TOUCH_LOOK_X;
      this.mouseDelta.y += dy * TOUCH_LOOK_Y;
    };
    const lookEnd = (event) => {
      if (this.touchLook.id !== event.pointerId) return;
      this.touchLook.id = null;
    };

    document.addEventListener('pointerdown', lookStart, { passive: true });
    window.addEventListener('pointermove', lookMove, { passive: true });
    window.addEventListener('pointerup', lookEnd, { passive: true });
    window.addEventListener('pointercancel', lookEnd, { passive: true });
    this.canvas.addEventListener('pointerdown', lookStart);
    window.addEventListener('pointermove', lookMove, { passive: true });
    window.addEventListener('pointerup', lookEnd);
    window.addEventListener('pointercancel', lookEnd);

    // Резерв для очень старых iOS/Android без Pointer Events.
    if (!window.PointerEvent) {
      let touchId = null;
      const touchLookStart = (event) => {
        if (!this.enabled) return;
        const item = event.changedTouches[0];
        if (!item || touchId !== null) return;
        touchId = item.identifier;
        this.touchLook.id = touchId;
        this.touchLook.lastX = item.clientX;
        this.touchLook.lastY = item.clientY;
        event.preventDefault();
      };
      const touchLookMove = (event) => {
        if (touchId === null) return;
        const item = [...event.changedTouches].find((touch) => touch.identifier === touchId);
        if (!item) return;
        this.mouseDelta.x += (item.clientX - this.touchLook.lastX) * TOUCH_LOOK_X;
        this.mouseDelta.y += (item.clientY - this.touchLook.lastY) * TOUCH_LOOK_Y;
        this.touchLook.lastX = item.clientX;
        this.touchLook.lastY = item.clientY;
        event.preventDefault();
      };
      const touchLookEnd = (event) => {
        if (touchId === null) return;
        if (![...event.changedTouches].some((touch) => touch.identifier === touchId)) return;
        touchId = null;
        this.touchLook.id = null;
      };
      document.addEventListener('touchstart', touchLookStart, { passive: false });
      document.addEventListener('touchmove', touchLookMove, { passive: false });
      document.addEventListener('touchend', touchLookEnd);
      document.addEventListener('touchcancel', touchLookEnd);
      this.bindings.push(
        () => this.canvas.removeEventListener('touchstart', touchLookStart),
        () => this.canvas.removeEventListener('touchmove', touchLookMove),
        () => this.canvas.removeEventListener('touchend', touchLookEnd),
        () => this.canvas.removeEventListener('touchcancel', touchLookEnd),
      );
    }

    if (action) {
      const onActionClick = (event) => {
        event.preventDefault();
        this.onAction?.('interact');
      };
      action.addEventListener('click', onActionClick);
      this.bindings.push(() => action.removeEventListener('click', onActionClick));
    }
    this.bindings.push(
      () => {
        stick.removeEventListener('pointerdown', stickStart);
        stick.removeEventListener('pointermove', stickMove);
        stick.removeEventListener('pointerup', stickEnd);
        stick.removeEventListener('pointercancel', stickEnd);
        stick.removeEventListener('lostpointercapture', stickEnd);
      },
      () => {
        document.removeEventListener('pointerdown', lookStart);
        window.removeEventListener('pointermove', lookMove);
        window.removeEventListener('pointerup', lookEnd);
        window.removeEventListener('pointercancel', lookEnd);
      },
    );
  }

  axis(action) {
    const codes = KEYMAP[action] || [];
    if (codes.some(code => this.keys.has(code))) return 1;
    const value = { forward: -this.touch.y, back: this.touch.y, left: -this.touch.x, right: this.touch.x }[action] || 0;
    return Math.max(0, value);
  }

  isDown(action) {
    const codes = KEYMAP[action];
    if (codes) {
      for (const code of codes) {
        if (this.keys.has(code)) return true;
      }
    }
    if (this.driving) {
      for (const button of this.drivePointers.values()) if (button.dataset.drive === action) return true;
      return false;
    }
    if (action === 'forward') return this.touch.y < -0.35;
    if (action === 'back') return this.touch.y > 0.35;
    if (action === 'left') return this.touch.x < -0.35;
    if (action === 'right') return this.touch.x > 0.35;
    if (action === 'run') return Math.hypot(this.touch.x, this.touch.y) > 0.85;
    return false;
  }

  releasePointer() {
    if (document.pointerLockElement) document.exitPointerLock?.();
  }

  dispose() {
    for (const dispose of this.bindings) dispose();
    this.bindings = [];
  }
}
