/** Состояние игры, прогресс и сохранение. */

import { SAVE_KEY, SPEED } from './config.js?v=2026-12-29-31';
import {initialCareer,restoreCareer} from '../systems/career.js?v=2026-12-29-31';
import {initialEnvironment,restoreEnvironment} from '../systems/environment.js?v=2026-12-29-31';
import {initialEconomy,restoreEconomy} from '../systems/economy.js?v=2026-12-29-31';

/** Приводит сохранённые настройки к допустимому виду (старые сейвы → значения по умолчанию). */
function normalizeSettings(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const speed = Object.prototype.hasOwnProperty.call(SPEED.multipliers, source.speed) ? source.speed : SPEED.default;
  return { speed };
}

export class GameState {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.listeners = new Set();
    this.reset();
  }

  reset() {
    this.character = null;
    this.target = null;
    this.route = null;
    this.career = initialCareer();
    this.environment = initialEnvironment();
    this.economy = initialEconomy();
    this.visited = new Set();
    this.flowers = 0;
    this.medals = [];
    this.placed = {};
    this.quests = {};
    this.items = {};
    this.chapter = 1;
    this.player = { x: 0, z: 0, yaw: 0 };
    this.sound = true;
    this.settings = normalizeSettings();
    this.playTime = 0;
    this.startedAt = Date.now();
  }

  on(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(type, payload = {}) {
    for (const listener of this.listeners) listener(type, payload, this);
  }

  setCharacter(id) {
    this.character = id;
    this.emit('character', { id });
  }

  setTarget(id) {
    if (this.target === id) return;
    this.target = id;
    this.emit('target', { id });
  }

  markVisited(id) {
    const isNew = !this.visited.has(id);
    this.visited.add(id);
    this.emit('visited', { id, isNew });
    return isNew;
  }

  addFlowers(count) {
    this.flowers = Math.max(0, this.flowers + count);
    this.emit('flowers', { count: this.flowers });
  }

  takeFlower() {
    if (this.flowers <= 0) return false;
    this.flowers -= 1;
    this.emit('flowers', { count: this.flowers });
    return true;
  }

  addMedal(name) {
    if (!this.medals.includes(name)) {
      this.medals.push(name);
      this.emit('medal', { name });
    }
  }

  addItem(id) {
    this.items[id] = (this.items[id] || 0) + 1;
    this.emit('item', { id, count: this.items[id] });
  }

  hasItem(id) {
    return (this.items[id] || 0) > 0;
  }

  takeItem(id) {
    if(!this.hasItem(id))return false;
    this.items[id]--;this.emit('item',{id,count:this.items[id]});return true;
  }

  placeFlowers(monumentId) {
    this.placed[monumentId] = (this.placed[monumentId] || 0) + 1;
    this.emit('place-flowers', { id: monumentId, count: this.placed[monumentId] });
  }

  get questList() {
    return Object.entries(this.quests).map(([id, value]) => ({ id, ...value }));
  }

  questStatus(id) {
    return this.quests[id]?.status || 'none';
  }

  startQuest(quest) {
    if (this.quests[quest.id]) return false;
    this.quests[quest.id] = {
      status: 'active',
      steps: {},
      startedAt: Date.now(),
    };
    this.emit('quest-start', { quest });
    return true;
  }

  completeStep(questId, stepId) {
    const quest = this.quests[questId];
    if (!quest || quest.status !== 'active' || quest.steps[stepId]) return false;
    quest.steps[stepId] = true;
    this.emit('quest-step', { questId, stepId });
    return true;
  }

  completeQuest(questId) {
    const quest = this.quests[questId];
    if (!quest || quest.status === 'done') return false;
    quest.status = 'done';
    quest.completedAt = Date.now();
    this.emit('quest-done', { questId });
    return true;
  }

  isQuestDone(questId) {
    return this.questStatus(questId) === 'done';
  }

  toJSON() {
    return {
      version: 1,
      character: this.character,
      target: this.target,
      route: this.route,
      career: this.career,
      environment: this.environment,
      economy: this.economy,
      visited: [...this.visited],
      flowers: this.flowers,
      medals: this.medals,
      placed: this.placed,
      quests: this.quests,
      items: this.items,
      chapter: this.chapter,
      player: this.player,
      sound: this.sound,
      settings: this.settings,
      playTime: this.playTime,
      savedAt: Date.now(),
    };
  }

  applyJSON(raw) {
    if (!raw || typeof raw !== 'object') return false;
    this.character = typeof raw.character === 'string' ? raw.character : null;
    this.target = typeof raw.target === 'string' ? raw.target : null;
    this.career=restoreCareer(raw.career);
    this.environment=restoreEnvironment(raw.environment);
    this.economy=restoreEconomy(raw.economy);
    this.route = Number.isFinite(raw.route?.x)&&Number.isFinite(raw.route?.z)?
      {x:raw.route.x,z:raw.route.z,name:typeof raw.route.name==='string'?raw.route.name.slice(0,160):''}:null;
    this.visited = new Set(Array.isArray(raw.visited) ? raw.visited.filter((id) => typeof id === 'string') : []);
    this.flowers = Number.isFinite(raw.flowers) ? Math.max(0, Math.floor(raw.flowers)) : 0;
    this.medals = Array.isArray(raw.medals) ? raw.medals.filter((name) => typeof name === 'string') : [];
    this.placed = raw.placed && typeof raw.placed === 'object' ? { ...raw.placed } : {};
    this.quests = raw.quests && typeof raw.quests === 'object' ? { ...raw.quests } : {};
    this.items = raw.items && typeof raw.items === 'object' ? { ...raw.items } : {};
    this.chapter = Number.isFinite(raw.chapter) ? raw.chapter : 1;
    this.player = {
      x: Number.isFinite(raw.player?.x) ? raw.player.x : 0,
      z: Number.isFinite(raw.player?.z) ? raw.player.z : 0,
      yaw: Number.isFinite(raw.player?.yaw) ? raw.player.yaw : 0,
    };
    this.sound = raw.sound !== false;
    this.settings = normalizeSettings(raw.settings);
    this.playTime = Number.isFinite(raw.playTime) ? raw.playTime : 0;
    this.emit('restore', {});
    return true;
  }

  save() {
    try {
      this.storage.setItem(SAVE_KEY, JSON.stringify(this.toJSON()));
      return true;
    } catch (error) {
      console.warn('Не удалось сохранить прогресс:', error);
      return false;
    }
  }

  load() {
    try {
      const raw = this.storage.getItem(SAVE_KEY);
      if (!raw) return false;
      return this.applyJSON(JSON.parse(raw));
    } catch (error) {
      console.warn('Не удалось загрузить прогресс:', error);
      return false;
    }
  }

  hasSave() {
    try {
      return Boolean(this.storage.getItem(SAVE_KEY));
    } catch {
      return false;
    }
  }

  clearSave() {
    try {
      this.storage.removeItem(SAVE_KEY);
    } catch {
      /* ignore */
    }
  }
}
