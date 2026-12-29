/** Экраны и модальные панели: старт, выбор героя, памятники, квесты, диалоги. */

import { escapeHtml } from '../core/utils.js?v=2026-12-29-31';

const SCREENS = {
  loading: 'screen-loading',
  start: 'screen-start',
  character: 'screen-character',
};

export class Screens {
  constructor({ state, world, quests, monuments, callbacks }) {
    this.state = state;
    this.world = world;
    this.quests = quests;
    this.monuments = monuments;
    this.callbacks = callbacks || {};
    this.selectedCharacter = null;
    this.monumentId = null;
    this.bindStatic();
    this.renderSpeed();
  }

  bindStatic() {
    const closeModal = (id) => {
      this.close(id);
      // Пауза не должна «залипать»: закрыли крестиком или тапом по фону — играем дальше.
      if (id === 'modal-pause') this.callbacks.onResume?.();
    };
    for (const button of document.querySelectorAll('[data-close]')) {
      button.addEventListener('click', () => closeModal(button.dataset.close));
    }
    for (const modal of document.querySelectorAll('.modal')) {
      modal.addEventListener('click', (event) => {
        if (event.target === modal) closeModal(modal.id);
      });
    }
    document.getElementById('btn-new')?.addEventListener('click', () => this.callbacks.onNewGame?.());
    document.getElementById('btn-continue')?.addEventListener('click', () => this.callbacks.onContinue?.());
    document.getElementById('btn-about')?.addEventListener('click', () => this.open('modal-about'));
    document.getElementById('btn-character-back')?.addEventListener('click', () => this.showScreen('start'));
    document.getElementById('btn-character-start')?.addEventListener('click', () => {
      if (this.selectedCharacter) this.callbacks.onCharacterChosen?.(this.selectedCharacter);
    });
    for (const card of document.querySelectorAll('.character-card')) {
      card.addEventListener('click', () => this.selectCharacter(card.dataset.character));
    }
    document.getElementById('btn-monument-close')?.addEventListener('click', () => this.close('modal-monument'));
    document.getElementById('btn-place-flowers')?.addEventListener('click', () => {
      if (this.monumentId) this.callbacks.onPlaceFlowers?.(this.monumentId);
    });
    document.getElementById('btn-resume')?.addEventListener('click', () => this.callbacks.onResume?.());
    document.getElementById('btn-pause-monuments')?.addEventListener('click', () => {
      closeModal('modal-pause');
      this.callbacks.onMonuments?.();
    });
    document.getElementById('btn-pause-help')?.addEventListener('click', () => {
      closeModal('modal-pause');
      this.callbacks.onHelp?.();
    });
    document.getElementById('btn-restart')?.addEventListener('click', () => this.callbacks.onRestart?.());
    for (const button of document.querySelectorAll('[data-speed]')) {
      button.addEventListener('click', () => this.callbacks.onSpeedChosen?.(button.dataset.speed));
    }
    document.getElementById('modal-about')?.addEventListener('click', () => {});
  }

  /** Подсвечивает выбранную скорость героя в паузе. */
  renderSpeed() {
    const speed = this.state?.settings?.speed || 'normal';
    document.getElementById('walk-rate').textContent = ({slow:'4,5 м/с',normal:'7,5 м/с',fast:'15 м/с'})[speed];
    for (const button of document.querySelectorAll('[data-speed]')) {
      const active = button.dataset.speed === speed;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  showScreen(name) {
    for (const [key, id] of Object.entries(SCREENS)) {
      const element = document.getElementById(id);
      if (!element) continue;
      element.classList.toggle('screen--on', key === name);
    }
    if (name === 'game') {
      for (const element of document.querySelectorAll('.screen')) element.classList.remove('screen--on');
    }
  }

  setLoading(progress, text) {
    const fill = document.getElementById('loading-fill');
    const label = document.getElementById('loading-text');
    if (fill) fill.style.width = `${Math.round(progress * 100)}%`;
    if (label && text) label.textContent = text;
  }

  setContinueEnabled(enabled) {
    const button = document.getElementById('btn-continue');
    if (button) button.disabled = !enabled;
  }

  open(id) {
    if (id === 'modal-pause') this.renderSpeed();
    document.getElementById(id)?.classList.add('is-open');
  }

  close(id) {
    document.getElementById(id)?.classList.remove('is-open');
  }

  closeAll() {
    for (const modal of document.querySelectorAll('.modal')) modal.classList.remove('is-open');
  }

  isOpen(id) {
    return document.getElementById(id)?.classList.contains('is-open') || false;
  }

  anyOpen() {
    return [...document.querySelectorAll('.modal')].some((modal) => modal.classList.contains('is-open'));
  }

  selectCharacter(id) {
    this.selectedCharacter = id;
    for (const card of document.querySelectorAll('.character-card')) {
      card.classList.toggle('is-selected', card.dataset.character === id);
    }
    const start = document.getElementById('btn-character-start');
    if (start) start.disabled = false;
  }

  /** Список памятников, сгруппированный по главам. */
  renderMonuments() {
    const grid = document.getElementById('monuments-grid');
    if (!grid) return;
    grid.innerHTML = '';
    const byId = new Map(this.monuments.map((item) => [item.id, item]));
    const sections = [];
    if (Array.isArray(this.chapters) && this.chapters.length > 0) {
      const used = new Set();
      for (const chapter of this.chapters) {
        const items = (chapter.monuments || []).map((id) => byId.get(id)).filter(Boolean);
        items.forEach((item) => used.add(item.id));
        sections.push({ chapter, items });
      }
      const rest = this.monuments.filter((item) => !used.has(item.id));
      if (rest.length > 0) sections.push({ chapter: null, items: rest });
    } else {
      sections.push({ chapter: null, items: this.monuments });
    }
    for (const { chapter, items } of sections) {
      if (items.length === 0) continue;
      if (chapter) {
        const heading = document.createElement('div');
        heading.className = 'monuments-chapter';
        heading.innerHTML = `<h3>Глава ${chapter.number}. ${escapeHtml(chapter.title)}</h3><p>${escapeHtml(chapter.intro || '')}</p>`;
        grid.appendChild(heading);
      }
      const row = document.createElement('div');
      row.className = 'monuments-row';
      for (const def of items) {
        const monument = this.world?.getMonument(def.id);
        const visited = this.state.visited.has(def.id);
        const isTarget = this.state.target === def.id;
        const card = document.createElement('div');
        card.className = `monument-card${visited ? ' is-visited' : ''}${isTarget ? ' is-target' : ''}`;
        card.innerHTML = `
          <div class="monument-name">${escapeHtml(def.name)}</div>
          <div class="monument-address">${escapeHtml(def.address || '')}</div>
          <div class="monument-tagline">${escapeHtml(def.tagline || '')}</div>
          <div class="monument-status">${visited ? '✓ осмотрено' : monument ? 'не осмотрено' : 'за пределами прогулки'}</div>
          <div class="monument-actions">
            <button class="btn btn--gold" data-action="target">${isTarget ? 'Цель' : 'В путь'}</button>
            <button class="btn btn--ghost" data-action="details">Подробнее</button>
          </div>`;
        card.querySelector('[data-action="target"]')?.addEventListener('click', (event) => {
          event.stopPropagation();
          this.callbacks.onSelectTarget?.(def.id);
        });
        card.querySelector('[data-action="details"]')?.addEventListener('click', (event) => {
          event.stopPropagation();
          this.showMonument(def.id);
        });
        card.addEventListener('click', () => this.showMonument(def.id));
        row.appendChild(card);
      }
      grid.appendChild(row);
    }
    if (this.monuments.length === 0) {
      grid.innerHTML = '<p class="muted">Список памятников пока пуст — проверьте данные игры.</p>';
    }
  }

  /** Подробная карточка памятника. */
  showMonument(id) {
    const def = this.monuments.find((item) => item.id === id);
    if (!def) return;
    this.monumentId = id;
    document.getElementById('monument-title').textContent = def.name;
    document.getElementById('monument-address').textContent = def.address || '';
    document.getElementById('monument-tagline').textContent = def.tagline || '';
    const gallery = Array.isArray(def.photos) && def.photos.length > 0
      ? def.photos
      : this.photos?.[id] ? [this.photos[id]] : [];
    let photoHtml = gallery
      .map((photo) => `<figure class="monument-photo"><img src="assets/photos/poi/${photo.file}" alt="${escapeHtml(photo.caption)}" loading="lazy"><figcaption>${escapeHtml(photo.caption)} · фото: ${escapeHtml(photo.credit || 'Wikimedia Commons')}</figcaption></figure>`)
      .join('');
    if (gallery.length > 1) photoHtml = `<div class="monument-gallery">${photoHtml}</div>`;
    const photoHolder = document.getElementById('monument-photo-holder');
    if (photoHolder) photoHolder.innerHTML = photoHtml;
    const description = document.getElementById('monument-description');
    if (description) {
      const paragraphs = Array.isArray(def.description) ? def.description : [def.description || ''];
      const history = Array.isArray(def.history) ? def.history : [];
      description.innerHTML = paragraphs
        .filter(Boolean)
        .map((text) => `<p>${escapeHtml(text)}</p>`)
        .join('')
        + (history.length
          ? `<h4 class="monument-subtitle">История</h4>${history.filter(Boolean).map((text) => `<p>${escapeHtml(text)}</p>`).join('')}`
          : '');
    }
    const facts = document.getElementById('monument-facts');
    if (facts) {
      const entries = [
        ...(Array.isArray(def.facts) ? def.facts : []),
        ...(Array.isArray(def.factsExtra) ? def.factsExtra : []),
      ];
      facts.innerHTML = entries
        .map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`)
        .join('');
      facts.style.display = entries.length ? '' : 'none';
    }
    const source = document.getElementById('monument-source');
    if (source) {
      source.innerHTML = def.source
        ? `Источник: ${escapeHtml(def.source)}${def.sourceUrl ? ` — <a href="${escapeHtml(def.sourceUrl)}" target="_blank" rel="noreferrer">открыть</a>` : ''}`
        : '';
    }
    const flowersButton = document.getElementById('btn-place-flowers');
    if (flowersButton) {
      const placed = this.state.placed[id] || 0;
      const hasFlowers = this.state.flowers > 0;
      flowersButton.disabled = !hasFlowers;
      flowersButton.textContent = hasFlowers
        ? `Возложить цветы (${this.state.flowers})`
        : placed > 0
          ? 'Цветы уже возложены'
          : 'Нет цветов — найдите продавщицу';
    }
    this.open('modal-monument');
  }

  /** Список квестов. */
  renderQuests() {
    const list = document.getElementById('quests-list');
    if (!list) return;
    const items = this.quests.list();
    const order = { active: 0, done: 1, none: 2 };
    items.sort((a, b) => order[a.status] - order[b.status]);
    list.innerHTML = items
      .map(({ quest, status, steps }) => {
        const statusText = status === 'done' ? 'выполнен' : status === 'active' ? 'в работе' : 'не начат';
        const className = status === 'done' ? 'is-done' : status === 'active' ? 'is-active' : '';
        const stepList = steps
          .map(({ step, done }) => `<li class="${done ? 'done' : ''}"><span class="mark">${done ? '✓' : '•'}</span>${escapeHtml(step.text)}</li>`)
          .join('');
        const reward = status === 'done' ? `<div class="quest-reward">Награда: ${escapeHtml(quest.reward?.medal || '«За память»')}</div>` : '';
        return `<div class="quest-item ${className}">
          <div class="quest-title"><span>${escapeHtml(quest.title)}</span><span class="muted small">${statusText}</span></div>
          <div class="quest-desc">${escapeHtml(quest.description || '')}</div>
          <ul class="quest-steps">${stepList}</ul>
          ${reward}
        </div>`;
      })
      .join('');
    if (items.length === 0) list.innerHTML = '<p class="muted">Квесты появятся после разговоров с горожанами.</p>';
  }

  /** Диалог NPC. */
  showDialogue({ name, role, text, options }) {
    document.getElementById('dialogue-name').textContent = name || '';
    document.getElementById('dialogue-role').textContent = role || '';
    document.getElementById('dialogue-text').textContent = text || '';
    const portrait = document.getElementById('dialogue-portrait');
    if (portrait) portrait.textContent = (name || '?').slice(0, 1).toUpperCase();
    const actions = document.getElementById('dialogue-actions');
    if (!actions) return;
    actions.innerHTML = '';
    for (const option of options || [{ label: 'Далее' }]) {
      const button = document.createElement('button');
      button.className = option.primary ? 'btn btn--gold' : 'btn btn--ghost';
      button.textContent = option.label;
      button.addEventListener('click', () => {
        if (typeof option.onClick === 'function') option.onClick();
      });
      actions.appendChild(button);
    }
    this.open('modal-dialogue');
  }

  hideDialogue() {
    this.close('modal-dialogue');
  }
}
