import { Homes } from './world/homes.js?v=2026-12-29-31';
import { RenderPipeline } from './graphics/pipeline.js?v=2026-12-29-31';
/** Точка входа: загрузка данных, мир, экраны, игровой цикл. */

import * as THREE from '../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { GameState } from './core/state.js?v=2026-12-29-31';
import { CHARACTERS, WORLD, PLAYER, VERSION, SPEED, speedMultiplier } from './core/config.js?v=2026-12-29-31';
import { formatDistance } from './core/utils.js?v=2026-12-29-31';
import { World } from './world/world.js?v=2026-12-29-31';
import { createFacadeMaterials } from './world/buildings.js?v=2026-12-29-31';
import { Driving } from './world/driving.js?v=2026-12-29-31';
import { Player } from './world/player.js?v=2026-12-29-31';
import { Input } from './systems/input.js?v=2026-12-29-31';
import { Interaction } from './systems/interaction.js?v=2026-12-29-31';
import { QuestSystem } from './systems/quests.js?v=2026-12-29-31';
import { AudioEngine } from './systems/audio.js?v=2026-12-29-31';
import { HUD } from './ui/hud.js?v=2026-12-29-31';
import { Screens } from './ui/screens.js?v=2026-12-29-31';
import { Navigator } from './systems/navigation.js?v=2026-12-29-31';
import { FullMap } from './ui/full-map.js?v=2026-12-29-31';
import { PHOTOS } from './content/photos.js?v=2026-12-29-31';
import {Career} from './systems/career.js?v=2026-12-29-31';
import {CareerMarkers} from './world/career-markers.js?v=2026-12-29-31';
import {CareerUI} from './ui/career.js?v=2026-12-29-31';
import {JOBS,ACTIONS} from './content/career.js?v=2026-12-29-31';
import {Atmosphere} from './graphics/atmosphere.js?v=2026-12-29-31';
import {worldClock,changeEnvironment} from './systems/environment.js?v=2026-12-29-31';
import {Economy} from './systems/economy.js?v=2026-12-29-31';
import {EconomyPlaces} from './world/economy-places.js?v=2026-12-29-31';
import {CityEconomyUI} from './ui/city-economy.js?v=2026-12-29-31';

const BUILD_TAG = (typeof window !== 'undefined' && window.__BUILD__) || '2026-12-29-31';

const hardReload = () => {
  const url = new URL(window.location.href);
  url.searchParams.set('v', String(Date.now()));
  window.location.replace(url.toString());
};

async function clearOldCaches() {
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.filter(key => key.startsWith('tutaev-walk-v')).map((key) => caches.delete(key)));
    }
  } catch { /* ignore */ }
  try {
    if (navigator.serviceWorker) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.filter(r => r.scope === new URL('./',location.href).href).map((registration) => registration.unregister()));
    }
  } catch { /* ignore */ }
}

const canvas = document.getElementById('game-canvas');

/** Данные — заглушка, если экспорт ещё не готов (используется для отладки). */
function fallbackCity() {
  const buildings = [];
  const roads = [];
  const trees = [];
  for (let gx = -10; gx <= 10; gx += 1) {
    for (let gz = -10; gz <= 10; gz += 1) {
      if ((gx + gz) % 2 === 0) continue;
      const x = gx * 46 + 8;
      const z = gz * 46 - 6;
      const w = 12 + ((gx * 7 + gz * 3) % 8);
      const d = 10 + ((gx * 5 + gz * 11) % 9);
      buildings.push({
        p: [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]],
        h: 6 + ((gx * 3 + gz * 5 + 20) % 5) * 3,
        f: 2,
        m: ['brick', 'panel', 'plaster'][Math.abs(gx + gz) % 3],
        r: Math.abs(gx * gz) % 5,
        st: 'улица Тестовая',
        hn: String(Math.abs(gx * 31 + gz)),
      });
    }
  }
  for (let i = -10; i <= 10; i += 1) {
    roads.push({ p: [[i * 46 - 230, -520], [i * 46 - 230, 520]], w: 6, k: 'residential' });
    roads.push({ p: [[-520, i * 46 - 230], [520, i * 46 - 230]], w: 6, k: 'residential' });
  }
  for (let i = 0; i < 220; i += 1) {
    const angle = (i * 2.399963) % (Math.PI * 2);
    const radius = 60 + (i % 40) * 11;
    trees.push([Math.cos(angle) * radius, Math.sin(angle) * radius, 0.8 + ((i * 13) % 10) / 20]);
  }
  return {
    origin: { lat: 57.87, lon: 39.53 },
    bounds: { minX: -520, maxX: 520, minZ: -520, maxZ: 520 },
    buildings,
    roads,
    water: [],
    greenery: [],
    trees,
  };
}

function fallbackPoi() {
  return {
    spawn: { x: 0, z: 20, rot: Math.PI },
    'park-pobedy': { x: 40, z: -40, rot: 0 },
    yubileynaya: { x: -80, z: 30, rot: 0 },
    krestovozdvizhensky: { x: 120, z: 120, rot: 0 },
    troitsky: { x: -160, z: 140, rot: 0 },
    'gospital-yaroslavskaya-93': { x: 70, z: 60, rot: 0 },
    'gospital-lunacharskogo-40a': { x: -40, z: -90, rot: 0 },
    leontievskoe: { x: 150, z: -120, rot: 0 },
    'shkola-2': { x: -120, z: -60, rot: 0 },
    tulma: { x: 20, z: 150, rot: 0 },
    shitov: { x: -60, z: 120, rot: 0 },
    egorov: { x: 100, z: -30, rot: 0 },
    voskresensky: { x: 60, z: 100, rot: 0 },
  };
}

const FALLBACK_MONUMENTS = [
  { id: 'park-pobedy', name: 'Парк Победы', model: 'obelisk', address: 'г. Тутаев, ул. Ушакова', tagline: 'Память землякам', description: ['Демонстрационный объект. Реальные описания загружаются из контента игры.'], facts: [], flowersText: 'Цветы ложатся к подножию обелиска.' },
  { id: 'yubileynaya', name: 'Юбилейная площадь', model: 'complex', address: 'г. Тутаев, пл. Юбилейная', tagline: 'Вечный огонь', description: ['Демонстрационный объект.'], facts: [], flowersText: 'Цветы у Вечного огня.' },
];

const FALLBACK_NPCS = [
  { id: 'npc-demo', name: 'Горожанин', role: 'прохожий', anchor: 'park-pobedy', look: { gender: 'm', coat: 0x445533 }, idle: ['Хороший день для прогулки.'], dialogue: [{ text: 'Здравствуйте! Осмотрите памятники — здесь многое помнят.' }] },
];

const FALLBACK_QUESTS = [];

async function loadJSON(path) {
  const response = await fetch(path, { cache: 'no-store' });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

async function loadContent() {
  let monuments = FALLBACK_MONUMENTS;
  let npcs = FALLBACK_NPCS;
  let quests = FALLBACK_QUESTS;
  let chapters = [];
  let ferryInfo = null;
  try {
    const module = await import('./content/monuments.js?v=2026-12-29-31');
    if (Array.isArray(module.MONUMENTS) && module.MONUMENTS.length > 0) monuments = module.MONUMENTS;
    if (Array.isArray(module.CHAPTERS)) chapters = module.CHAPTERS;
  } catch (error) {
    console.warn('Контент памятников не загружен:', error);
  }
  try {
    const module = await import('./content/npcs.js?v=2026-12-29-31');
    if (Array.isArray(module.NPCS) && module.NPCS.length > 0) npcs = module.NPCS;
    if (module.FERRY && typeof module.FERRY === 'object') ferryInfo = module.FERRY;
  } catch (error) {
    console.warn('Контент NPC не загружен:', error);
  }
  try {
    const module = await import('./content/quests.js?v=2026-12-29-31');
    if (Array.isArray(module.QUESTS) && module.QUESTS.length > 0) quests = module.QUESTS;
  } catch (error) {
    console.warn('Контент квестов не загружен:', error);
  }
  return { monuments, npcs, quests, chapters, ferryInfo };
}

class App {
  constructor() {
    this.clock = new THREE.Clock();
    this.started = false;
    this.paused = false;
    this.lastSave = 0;
    this.lastMinimap = 0;
    this.lastCounters = 0;
    this.debug = new URLSearchParams(location.search).has('debug');
    this.state = new GameState();
    this.audio = new AudioEngine();
    this.input = null;
    this.world = null;
    this.player = null;
    this.hud = null;
    this.screens = null;
    this.quests = null;
    this.interaction = null;
    this.dialogue = null;
    this.renderer = null;
    this.scene = null;
    this.data = {};
  }

  applyQuality(mode) {
    const quality = ['low', 'high', 'hd'].includes(mode) ? mode : 'high';
    this.quality = quality;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const deviceRatio = window.devicePixelRatio || 1;
    let pixelRatio = deviceRatio;
    let shadows = true;
    let shadowSize = 1024;
    if (quality === 'hd') {
      // HD реально повышает разрешение даже на мониторах с DPR 1
      pixelRatio = Math.min(1.75, deviceRatio * 1.35);
      shadowSize = 2048;
    } else if (quality === 'low') {
      pixelRatio = Math.min(.85, deviceRatio);
      shadows = false;
    } else {
      pixelRatio = Math.min(coarse ? 1.1 : 1.35, deviceRatio);
      shadowSize = coarse ? 1024 : 2048;
    }
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.shadowMap.enabled = shadows;
    let light = null;
    this.scene?.traverse((object) => {
      if (!light && object.isDirectionalLight) light = object;
    });
    if (light) {
      light.castShadow = shadows;
      light.shadow.mapSize.set(shadowSize, shadowSize);
      if (light.shadow.map) {
        light.shadow.map.dispose();
        light.shadow.map = null;
      }
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.pipeline?.setQuality(quality);
    this.resize();
    for (const button of document.querySelectorAll('[data-quality]')) {
      button.classList.toggle('is-active',button.dataset.quality === quality);
      button.setAttribute('aria-pressed', String(button.dataset.quality === quality));
    }
    try { localStorage.setItem('dw_quality', quality); } catch { /* приватный режим */ }
    this.hud?.toast?.(quality === 'hd' ? 'Графика: HD' : quality === 'low' ? 'Графика: низкая' : 'Графика: высокая');
    return quality;
  }

  async boot() {
    const buildLabel = document.getElementById('build-version');
    if (buildLabel) buildLabel.textContent = BUILD_TAG;
    document.getElementById('btn-force-update')?.addEventListener('click', async () => {
      try { localStorage.removeItem('dw_build_version'); } catch { /* ignore */ }
      await clearOldCaches();
      hardReload();
    });
    try {
      const stored = localStorage.getItem('dw_build_version');
      localStorage.setItem('dw_build_version', BUILD_TAG);
      if (stored && stored !== BUILD_TAG) {
        await clearOldCaches();
        hardReload();
        return;
      }
    } catch { /* приватный режим */ }
    this.screens = new Screens({
      state: this.state,
      world: null,
      quests: null,
      monuments: [],
      callbacks: {
        onNewGame: () => this.openCharacterSelect(),
        onContinue: () => this.continueGame(),
        onCharacterChosen: (id) => this.startGame(id),
        onSelectTarget: (id) => this.selectTarget(id),
        onPlaceFlowers: (id) => this.placeFlowers(id),
        onResume: () => this.resume(),
        onMonuments: () => this.openMonuments(),
        onHelp: () => this.screens.open('modal-help'),
        onRestart: () => this.restartGame(),
        onSpeedChosen: (value) => this.setSpeed(value),
      },
    });
    this.screens.setLoading(0.04, 'Загрузка данных города…');
    this.screens.showScreen('loading');

    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !matchMedia('(pointer: coarse)').matches, powerPreference: 'high-performance' });
    } catch (error) {
      this.screens.setLoading(1, 'WebGL 2.0 недоступен в этом браузере');
      console.error(error);
      return;
    }
    const coarsePointer = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    this.renderer.setPixelRatio(Math.min(coarsePointer ? .85 : 1.8, window.devicePixelRatio || 1));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.pipeline = new RenderPipeline(this.renderer);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9aa8ae);

    const content = await loadContent();
    this.monuments = content.monuments;
    this.npcDefs = content.npcs;
    this.questDefs = content.quests;
    this.chapters = content.chapters || [];
    this.ferryInfo = content.ferryInfo || null;
    this.monumentDefs = content.monuments;

    let city;
    let heightmap;
    let poi;
    try {
      this.screens.setLoading(0.1, 'Чтение геоданных Тутаева…');
      [city, heightmap, poi] = await Promise.all([
        loadJSON('data/city.json'),
        loadJSON('data/heightmap.json').catch(() => null),
        loadJSON('data/poi.json').catch(() => null),
      ]);
    } catch (error) {
      console.warn('Геоданные не найдены, включена демонстрационная карта:', error);
      city = fallbackCity();
      heightmap = null;
      poi = fallbackPoi();
      this.screens.setLoading(0.14, 'Демонстрационная карта (данные ещё не собраны)…');
    }
    this.data = { city, heightmap, poi };

    const facade = await createFacadeMaterials(this.renderer);
    this.screens.setLoading(0.2, 'Сборка мира…');
    this.world = new World({
      scene: this.scene,
      city,
      heightmap: heightmap || { width: 0, height: 0, heights: [] },
      poi: poi || {},
      monuments: this.monumentDefs,
      npcs: this.npcDefs,
      photos: PHOTOS,
      renderer: this.renderer,
    });
    this.world.setFacadeMaterials(facade);
    await this.world.build((progress, text) => this.screens.setLoading(0.2 + progress * 0.7, text));

    this.state = new GameState();
    this.state.load();
    this.atmosphere=new Atmosphere(this.world);
    this.atmosphere.update(this.state.environment,this.state.playTime,null);
    this.quests = new QuestSystem({
      state: this.state,
      quests: this.questDefs,
      onUpdate: () => this.onQuestUpdate(),
      onNotify: (type, quest) => this.onQuestNotify(type, quest),
    });
    this.screens.state = this.state;
    this.screens.world = this.world;
    this.screens.quests = this.quests;
    this.screens.monuments = this.monumentDefs;
    this.screens.chapters = this.chapters;
    this.screens.photos = PHOTOS;

    this.input = new Input(canvas);
    this.input.onAction = (action) => this.onAction(action);
    for (const button of document.querySelectorAll('[data-quality]')) {
      button.addEventListener('click', () => this.applyQuality(button.dataset.quality));
    }
    try {
      this.applyQuality(localStorage.getItem('dw_quality') || (coarsePointer ? 'low' : 'high'));
    } catch { /* до создания сцены применим позже */ }
    this.player = new Player({ world: this.world, input: this.input, characterId: this.state.character || 'm', onStep: (run) => this.audio.step(run) });
    this.applySpeedSetting(this.state.settings?.speed);
    this.audio.setEnabled(this.state.sound !== false);
    this.driving = new Driving(this.player, message => this.hud.toast(message));
    document.getElementById('btn-drive').onclick = () => this.onAction('drive');
    this.interaction = new Interaction({
      world: this.world,
      player: this.player,
      npcs: this.world.npcs,
      onPrompt: (target) => this.hud?.setPrompt(target),
    });
    this.navigation = new Navigator(this.world);
    this.career=new Career(this.state,event=>this.onCareerChange(event));
    this.careerMarkers=new CareerMarkers(this.world);
    this.careerUI=new CareerUI({career:this.career,screens:this.screens,callbacks:{
      start:(job,mode)=>{if(this.career.start(job,mode,this.state.playTime))this.careerUI.close();},
      cancel:()=>{this.career.cancel();this.careerUI.close();},
      buy:id=>{if(this.career.buy(id)){this.careerUI.render();this.audio.ui();}},
      route:()=>{this.routeToCareer();this.careerUI.close();},
      call:type=>{if(this.driving.callService(type))this.careerUI.close();},
      clean:i=>this.career.clean(i,this.state.playTime),
    }});
    this.economy=new Economy(this.state,()=>{this.hud?.updateCounters();this.save();});
    this.economyPlaces=new EconomyPlaces(this.world);
    this.economyPlaces.showProperty(this.state.economy.property?.id);
    this.cityUI=new CityEconomyUI(this);this.careerUI.cityUI=this.cityUI;
    this.hud = new HUD({
      state: this.state,
      world: this.world,
      quests: this.quests,
      navigation: this.navigation,
      callbacks: {
        onMap: () => this.openMap(),
        onClearRoute: () => this.clearRoute(),
        onMonuments: () => this.openMonuments(),
        onQuests: () => this.openQuests(),
        onCareer: () => this.openCareer(),
        onHelp: () => this.screens.open('modal-help'),
        onSound: () => this.toggleSound(),
        onView: () => this.toggleView(),
        onPause: () => this.pause(),
        onAction: () => this.onAction('interact'),
      },
    });
    this.fullMap = new FullMap({
      world:this.world,navigator:this.navigation,getPlayer:()=>this.player,
      getMode:()=>this.driving.active?'drive':'walk',
      onClose:()=>this.closeMap(),onChange:()=>this.refreshRouteHud(),
    });

    this.home = new Homes(this);
    if(!this.home.start81)document.querySelector('option[value="moto81"]')?.remove();
    else if(new URLSearchParams(location.search).get('start')==='moto81')document.getElementById('start-location').value='moto81';
    if(!this.home.start)document.querySelector('option[value="olya"]')?.remove();
    else if(new URLSearchParams(location.search).get('start')==='olya')document.getElementById('start-location').value='olya';
    const spawn = this.world.spawnPoint();
    this.player.spawn(spawn.x, spawn.z, spawn.yaw);
    this.state.player = { x: spawn.x, z: spawn.z, yaw: spawn.yaw };

    this.world.setTarget(this.state.target);
    this.hud.updateCounters();
    this.hud.updateQuestHint();
    this.resize();

    this.screens.setContinueEnabled(this.state.hasSave());
    this.screens.setLoading(1, 'Готово');
    this.screens.showScreen('start');
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('beforeunload', () => this.save());
    this.bindUi();
    this.loop();
    this.setupDebug();
  }

  bindUi() {
    document.getElementById('world-apply').onclick=()=>this.applyEnvironmentSettings();
    document.getElementById('modal-monuments')?.addEventListener('click', (event) => {
      if (event.target.id === 'modal-monuments') this.audio.ui();
    });
    for (const button of document.querySelectorAll('.btn, .hud-btn, .modal-close')) {
      button.addEventListener('click', () => this.audio.ui());
    }
  }

  openCharacterSelect() {
    this.audio.unlock();
    this.screens.showScreen('character');
  }

  startGame(characterId) {
    this.clearRoute();
    this.audio.unlock();
    this.state.setCharacter(characterId);
    this.player.build(characterId);
    this.applySpeedSetting(this.state.settings?.speed);
    const cathedral = this.world.getMonument('voskresensky');
    const startAtChurch = cathedral && document.getElementById('start-location').value==='cathedral';
    const startAtHome = this.home?.start && document.getElementById('start-location').value==='olya';
    const startAt81 = this.home?.start81 && document.getElementById('start-location').value==='moto81';
    const spawn = startAt81 ? this.home.start81 : startAtHome ? this.home.start : startAtChurch ? {x:cathedral.position.x-8,z:cathedral.position.z-45,yaw:Math.atan2(-8,-45),name:'Воскресенский собор'} : this.world.spawnPoint();
    this.player.spawn(spawn.x, spawn.z, spawn.yaw);
    if(startAtChurch) {
      this.player.introView=1;
      this.player.updateCamera(0,true);
    }
    this.state.player = { x: spawn.x, z: spawn.z, yaw: spawn.yaw };
    this.state.target = null;
    this.world.setTarget(null);
    this.applyProgressToWorld();
    this.enterGame();
    this.hud.toast(`Старт: ${spawn.name}`);
    this.hud.toast(this.input.isTouch() ? 'Для обзора проведите пальцем по экрану' : 'Добро пожаловать в Тутаев! Кликните по сцене для обзора мышью, M — список памятников.');
    if(startAt81)this.hud.toast('Войдите пешком в золотой круг у третьего подъезда');
    else if(startAtHome)this.hud.toast('Войдите пешком в золотой круг у первого подъезда');
    else this.showChapterIntro(this.state.chapter || 1);
  }

  continueGame() {
    this.audio.unlock();
    if (!this.state.character) {
      this.openCharacterSelect();
      return;
    }
    this.player.build(this.state.character);
    this.applySpeedSetting(this.state.settings?.speed);
    const x = Number.isFinite(this.state.player.x) ? this.state.player.x : 0;
    const z = Number.isFinite(this.state.player.z) ? this.state.player.z : 0;
    this.player.spawn(x, z, this.state.player.yaw || 0);
    const route=this.state.route,b=this.world.bounds;
    if(route&&route.x>=b.minX&&route.x<=b.maxX&&route.z>=b.minZ&&route.z<=b.maxZ)
      this.navigation.setDestination(route,this.player.position);
    this.state.target = this.state.target || null;
    this.world.setTarget(this.state.target);
    this.applyProgressToWorld();
    this.enterGame();
    this.hud.toast('Прогулка продолжается');
  }

  applyProgressToWorld() {
    for (const [id, count] of Object.entries(this.state.placed || {})) {
      for (let i = 0; i < Number(count); i += 1) this.world.addFlowers(id);
    }
    this.world.setTarget(this.state.target);
    this.hud.updateCounters();
    this.hud.updateQuestHint();
  }

  enterGame() {
    this.screens.showScreen('game');
    this.screens.closeAll();
    this.hud.show();
    this.paused = false;
    this.started = true;
    this.input.canLock = true;
    this.input.enabled = true;
    this.hud.updateCounters();
    this.hud.updateQuestHint();
    this.showCareerTarget();
    if(this.career.active&&!this.navigation.destination)this.routeToCareer();
    this.save();
  }

  restartGame() {
    this.home?.leave();
    if (this.driving.active) this.driving.parkCurrent();
    this.driving.meter.hidden = true;
    this.state.clearSave();
    this.driving?.resetSpecial();
    this.state.reset();
    this.careerMarkers?.show(null);
    this.economyPlaces?.showProperty(null);
    this.state.save();
    this.paused = false;
    this.started = false;
    this.screens.closeAll();
    this.hud.hide();
    this.screens.setContinueEnabled(false);
    this.openCharacterSelect();
  }

  selectTarget(monumentId) {
    const monument = this.world.getMonument(monumentId);
    this.state.setTarget(monumentId);
    this.world.setTarget(monumentId);
    this.screens.close('modal-monuments');
    if (monument) {
      const distance = this.player.position.distanceTo(new THREE.Vector3(monument.position.x, this.player.position.y, monument.position.z));
      this.hud.toast(`Цель: ${monument.def.name} · ${formatDistance(distance)} — идите по стрелке`);
      this.audio.ui();
      this.save();
    }
  }

  openMonuments() {
    this.releasePointer();
    this.screens.renderMonuments();
    this.screens.open('modal-monuments');
  }

  refreshRouteHud() {
    this.hud.updateNavigation(this.player);
    this.hud.drawMinimap(this.player,this.world.getMonument(this.state.target));
  }

  clearRoute() {
    this.navigation?.clear();
    if(this.hud&&this.player)this.refreshRouteHud();
    if(this.started)this.save();
  }

  openMap() {
    if(!this.started||this.paused||this.screens.anyOpen())return;
    this.input.resetTouch();this.input.keys.clear();this.releasePointer();
    this.screens.open('modal-map');this.fullMap.open();
  }

  closeMap() {
    this.fullMap.close();this.screens.close('modal-map');
    this.input.keys.clear();this.refreshRouteHud();this.save();
  }

  openQuests() {
    this.releasePointer();
    this.screens.renderQuests();
    this.screens.open('modal-quests');
  }

  openCareer(){
    if(!this.started||this.paused||this.screens.anyOpen()||this.riding||this.home?.inside)return;
    this.releasePointer();this.input.resetTouch();this.careerUI.open();
  }

  routeToPlace(id){
    const p=this.economyPlaces.places[id];if(!p){this.hud.toast('Место не найдено');return;}
    this.navigation.setDestination({x:p.x,z:p.z,name:p.address||p.name},this.player.position,this.driving.active?'drive':'walk');
    this.refreshRouteHud();this.careerUI.close();this.save();
  }

  showVenue(kind){
    if(!this.home?.city?.inside||this.home.city.kind!==kind)return;
    this.careerUI.venue(kind);
  }

  cityPrompt(){
    if(this.riding||this.home?.inside)return null;
    const id=this.economyPlaces?.near(this.player.position);if(!id)return null;
    const p=this.economyPlaces.places[id];return {type:'city',id,label:this.driving.active?'выйдите из машины':(p.name||'Моя квартира')};
  }

  interactCity(){
    const target=this.cityPrompt();if(!target)return false;
    if(this.driving.active){this.hud.toast('Остановитесь и нажмите F, чтобы выйти');return true;}
    if(target.id==='club'&&!this.economy.enterClub('club')){this.hud.toast('Недостаточно денег для входа в клуб');return true;}
    this.home.city.enter(target.id);return true;
  }

  callOwned(id){
    const car=this.economy.car(id);if(car&&this.driving.callOwned(id,car)){this.careerUI.close();this.save();}
  }

  showCareerTarget(){this.careerMarkers?.show(this.career.stage?.place,this.career.active?.job==='fire');}

  routeToCareer(){
    const p=this.careerMarkers?.point;if(!p)return;
    this.navigation.setDestination(p,this.player.position,this.driving.active?'drive':'walk');
    this.refreshRouteHud();
  }

  onCareerChange(event){
    const old=this.careerMarkers?.point;
    if(event.type==='start'||event.type==='stage'){
      this.showCareerTarget();this.routeToCareer();
      this.hud?.toast(event.type==='start'?'Заказ принят. Следуйте к отметке на карте.':'Следующая точка отмечена на карте.');
    }else if(event.type==='complete'||event.type==='cancel'){
      const dest=this.navigation?.destination;
      if(old&&dest&&Math.hypot(old.x-dest.x,old.z-dest.z)<1)this.navigation.clear();
      this.showCareerTarget();this.refreshRouteHud();
      if(event.type==='complete'){this.careerUI.result(event);this.audio.chime();}
    }
    this.hud?.updateCounters();this.hud?.updateQuestHint();this.save();
  }

  careerPrompt(){
    const p=this.careerMarkers?.point,stage=this.career?.stage;if(!p||!stage||this.riding||this.home?.inside)return null;
    const job=JOBS[this.career.active.job],d=Math.hypot(this.player.position.x-p.x,this.player.position.z-p.z);
    if(d>(job.vehicle?18:8))return null;
    if(job.vehicle&&(!this.driving.active||this.driving.current?.service!==job.vehicle))
      return {type:'career',label:'открыть заказ · нужна служебная машина'};
    if(this.driving.active&&Math.abs(this.driving.speed)>1.2)return {type:'career',label:'остановиться для действия'};
    if(!job.vehicle&&this.driving.active)return {type:'career',label:'выйти из машины для работы'};
    return {type:'career',label:ACTIONS[stage.action]};
  }

  interactCareer(){
    if(!this.careerPrompt())return false;
    const job=JOBS[this.career.active.job];
    if(job.vehicle&&(!this.driving.active||this.driving.current?.service!==job.vehicle)){
      this.openCareer();return true;
    }
    if(this.driving.active&&Math.abs(this.driving.speed)>1.2){this.hud.toast('Сначала остановитесь');return true;}
    if(!job.vehicle&&this.driving.active){this.hud.toast('Нажмите F, чтобы выйти');return true;}
    this.releasePointer();
    if(this.career.active.cells)this.careerUI.minigame();
    else this.career.advance(this.state.playTime);
    return true;
  }

  /** Переключение вида: от глаз / сзади (клавиша V и кнопка HUD). */
  toggleView() {
    if (!this.player || this.home?.inside) return;
    const mode = this.player.toggleView();
    if (this.driving.active) this.driving.update(0);
    this.hud?.toast(mode === 'first' ? 'Вид от глаз (V — сменить)' : 'Вид сзади (V — сменить)');
  }

  pause() {
    if (this.screens.anyOpen()) {
      this.screens.closeAll();
      this.resume();
      return;
    }
    this.input.resetTouch();
    this.paused = true;
    this.releasePointer();
    this.save();
    this.screens.open('modal-pause');
    this.renderEnvironmentSettings();
  }

  renderEnvironmentSettings(){
    const t=worldClock(this.state.environment,this.state.playTime),pad=n=>String(n).padStart(2,'0');
    document.getElementById('world-year').value=t.year;
    document.getElementById('world-season').value=t.season;
    document.getElementById('world-clock-mode').value=this.state.environment.clock;
    document.getElementById('world-hour').value=pad(Math.floor(t.hour))+':'+pad(Math.floor(t.hour%1*60));
  }

  applyEnvironmentSettings(){
    const value=id=>document.getElementById(id).value;
    const [h,m]=value('world-hour').split(':').map(Number);
    this.state.environment=changeEnvironment(this.state.environment,this.state.playTime,{
      year:value('world-year'),season:value('world-season'),clock:value('world-clock-mode'),hour:Number.isFinite(h)&&Number.isFinite(m)?h+m/60:undefined
    });
    this.atmosphere.lastUpdate=-Infinity;this.atmosphere.update(this.state.environment,this.state.playTime,this.player.position);
    this.save();this.hud.toast('Настройки мира сохранены');
  }

  resume() {
    this.paused = false;
    this.screens.close('modal-pause');
  }

  /** Применяет настройку скорости ('slow' | 'normal' | 'fast') к игроку. */
  applySpeedSetting(setting, notify = false) {
    const value = Object.prototype.hasOwnProperty.call(SPEED.multipliers, setting) ? setting : SPEED.default;
    this.state.settings = { ...(this.state.settings || {}), speed: value };
    if (this.player) this.player.speedMultiplier = speedMultiplier(value);
    this.screens?.renderSpeed?.();
    if (notify) this.hud?.toast(`Скорость героя: ${SPEED.labels[value]}`);
    return value;
  }

  /** Смена скорости из паузы: сохраняем в настройках и применяем сразу. */
  setSpeed(value) {
    const applied = this.applySpeedSetting(value, true);
    this.audio.ui();
    this.save();
    return applied;
  }

  toggleSound() {
    this.state.sound = this.state.sound === false;
    this.audio.setEnabled(this.state.sound);
    this.hud.toast(this.state.sound ? 'Звук включён' : 'Звук выключен');
    this.save();
  }

  onAction(action) {
    if (!this.started) return;
    if(action==='career'){this.openCareer();return;}
    if(action==='map'){
      if(this.screens.isOpen('modal-map'))this.closeMap();
      else this.openMap();
      return;
    }
    if (action === 'pause') {
      this.pause();
      return;
    }
    if (action === 'view') {
      this.toggleView();
      return;
    }
    if (this.screens.anyOpen()) {
      if (action === 'monuments' || action === 'quests' || action === 'help') this.screens.closeAll();
      return;
    }
    if (this.paused || this.riding) return;
    if(this.home?.inside){
      if(action==='interact')this.home.interact();
      if(action==='sound')this.toggleSound();
      return;
    }
    if (action === 'chooseCar') return this.driving.selectCar();
    if (action === 'drive') return this.driving.toggle();
    if(action==='interact'&&this.interactCareer())return;
    if(action==='interact'&&this.interactCity())return;
    if (action === 'interact' && !this.driving.active) this.handleInteract();
    else if (action === 'monuments') this.openMonuments();
    else if (action === 'quests') this.openQuests();
    else if (action === 'help') {
      this.releasePointer();
      this.screens.open('modal-help');
    } else if (action === 'sound') this.toggleSound();
  }

  handleInteract() {
    const target = this.interaction.interact();
    if (!target) return;
    if (target.type === 'monument') this.examineMonument(target.ref);
    else if (target.type === 'npc') this.talkTo(target.ref);
    else if (target.type === 'ferry') this.handleFerry(target.ref.side);
  }

  /** Паром: сесть и переправиться либо вызвать к своему берегу. */
  handleFerry(side) {
    const ferry = this.world.ferry;
    if (!ferry) return;
    if (ferry.moving) {
      this.hud.toast('Паром уже в пути');
      return;
    }
    if (this.riding) return;
    if (ferry.side === side) {
      const requiredItem = this.ferryInfo?.requiresItem;
      if (requiredItem && !this.state.hasItem(requiredItem)) {
        this.hud.toast('Нужен билет на паром. Касса — у пристани, у кассира.');
        return;
      }
      const target = side === 'a' ? 'b' : 'a';
      if (!this.world.sendFerry(target)) return;
      this.state.takeItem(requiredItem);
      this.riding = { side, target };
      const deck = this.world.ferryDeckPosition();
      if (deck) {
        this.player.position.set(deck.x, deck.y, deck.z);
        this.player.humanoid.group.position.copy(this.player.position);
      }
      this.hud.toast('Вы на пароме. Переправа через Волгу…');
      this.audio.ui();
      const boardPier = this.world.ferryPiers.find((item) => item.side === side);
      if (boardPier?.anchorId) this.quests.progress('place', boardPier.anchorId);
    } else {
      if (this.world.sendFerry(side)) {
        this.hud.toast('Паром идёт к этому берегу');
        this.audio.ui();
      }
    }
  }

  showChapterIntro(number, delayed = false) {
    const chapter = (this.chapters || []).find((item) => item.number === number);
    if (!chapter) return;
    const show = () => {
      this.hud.toast(`Глава ${chapter.number}. ${chapter.title}`);
    };
    if (delayed) setTimeout(show, 1600);
    else setTimeout(show, 600);
  }

  /** Завершает переправу: высаживает игрока на берег. */
  finishRide() {
    const ferry = this.world.ferry;
    const pier = this.world.ferryPiers.find((item) => item.side === this.riding?.target);
    this.riding = null;
    if (!pier) return;
    const direction = pier.side === 'a' ? -1 : 1;
    const landX = pier.x + ferry.dirX * direction * 8;
    const landZ = pier.z + ferry.dirZ * direction * 8;
    this.player.spawn(landX, landZ, Math.atan2(ferry.dirX * direction, ferry.dirZ * direction));
    this.hud.toast('Переправа окончена. Вы на другом берегу.');
    this.audio.chime();
    const chapter = (this.chapters || []).find((item) => item.bank === pier.bank);
    if (chapter && this.state.chapter !== chapter.number) {
      this.state.chapter = chapter.number;
      this.showChapterIntro(chapter.number, true);
    }
    this.save();
  }

  examineMonument(monument) {
    const isNew = this.state.markVisited(monument.id);
    this.quests.progress('visit', monument.id);
    this.screens.showMonument(monument.id);
    this.hud.updateCounters();
    if (isNew) {
      this.hud.toast(`Осмотрено: ${monument.def.name}`);
      this.audio.chime();
      this.save();
    }
  }

  placeFlowers(monumentId) {
    if (!this.state.takeFlower()) {
      this.hud.toast('Цветов нет. Найдите продавщицу цветов на Юбилейной площади.');
      return;
    }
    this.state.placeFlowers(monumentId);
    this.world.addFlowers(monumentId);
    this.quests.progress('place', monumentId);
    this.audio.flowers();
    const monument = this.world.getMonument(monumentId);
    this.hud.toast(monument?.def.flowersText || 'Цветы возложены. Светлая память.');
    this.screens.showMonument(monumentId);
    this.hud.updateCounters();
    this.save();
  }

  talkTo(npc) {
    const quest = this.quests.availableFor(npc.id);
    const lines = [];
    const dialogue = Array.isArray(npc.def.dialogue) ? npc.def.dialogue : [];
    if (dialogue.length > 0) {
      for (const line of dialogue) lines.push({ text: line.text, quest: line.quest });
    } else if (npc.def.idle?.length) {
      lines.push({ text: npc.def.idle[Math.floor(Math.random() * npc.def.idle.length)] });
    }
    if (quest && !lines.some((line) => line.quest === quest.id)) {
      lines.push({ text: `${quest.description || ''}`, quest: quest.id });
    }
    if (lines.length === 0) lines.push({ text: 'Здравствуйте.' });
    this.dialogue = { npc, lines, index: 0 };
    npc.setTalking(true);
    this.releasePointer();
    this.quests.progress('talk', npc.id);
    this.showDialogueLine(0);
  }

  showDialogueLine(index) {
    if (!this.dialogue) return;
    const { npc, lines } = this.dialogue;
    if (index >= lines.length) {
      this.endDialogue();
      return;
    }
    const line = lines[index];
    if (line.quest && this.state.questStatus(line.quest) === 'none') {
      const quest = this.quests.getQuest(line.quest);
      if (quest) {
        this.quests.start(line.quest);
        this.hud.toast(`Новое задание: «${quest.title}»`);
        this.audio.chime();
      }
    }
    const isLast = index === lines.length - 1;
    this.screens.showDialogue({
      name: npc.name,
      role: npc.role,
      text: line.text,
      options: [{
        label: isLast ? 'Попрощаться' : 'Далее',
        primary: true,
        onClick: () => (isLast ? this.endDialogue() : this.showDialogueLine(index + 1)),
      }],
    });
  }

  endDialogue() {
    this.dialogue?.npc?.setTalking(false);
    this.dialogue = null;
    this.screens.hideDialogue();
  }

  onQuestUpdate() {
    this.hud?.updateQuestHint();
    if (this.screens?.isOpen('modal-quests')) this.screens.renderQuests();
    // подсказка-цель: ведём игрока к следующему шагу квеста
    const hint = this.quests.hint();
    if (hint) {
      const saved = this.state.quests[hint.quest.id];
      const step = (hint.quest.steps || []).find((item) => !saved?.steps?.[item.id]);
      const monument = step && (step.kind === 'visit' || step.kind === 'place') ? this.world.getMonument(step.target) : null;
      const key = `${hint.quest.id}:${step?.id}`;
      if (monument && this.lastQuestTargetKey !== key) {
        this.lastQuestTargetKey = key;
        this.state.setTarget(monument.id);
        this.world.setTarget(monument.id);
        this.hud?.toast(`Задание ведёт к: ${monument.def.name}`);
      }
    }
    this.save();
  }

  onQuestNotify(type, quest) {
    if (type === 'quest-done') {
      this.hud?.toast(`Задание выполнено: «${quest.title}». Награда: ${quest.reward?.medal || 'медаль'}`);
      this.audio?.chime();
      this.hud?.updateCounters();
    }
    if (type === 'quest-start') {
      this.hud?.updateQuestHint();
    }
  }

  releasePointer() {
    this.input?.releasePointer();
  }

  /** Безопасный захват курсора: в headless/без разрешения браузер может отклонить запрос. */
  lockPointer() {
    try {
      const result = canvas.requestPointerLock?.();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      /* ignore */
    }
  }

  save() {
    if (!this.player) return;
    this.state.player = {
      x: this.player.position.x,
      z: this.player.position.z,
      yaw: this.player.humanoid.group.rotation.y,
    };
    this.state.route = this.navigation?.destination?{...this.navigation.destination}:null;
    this.state.save();
    this.lastSave = performance.now();
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.pipeline?.resize();
    this.player?.resize(width / height);
  }

  loop() {
    requestAnimationFrame(() => this.loop());
    const elapsed = Math.min(.125,this.clock.getDelta());
    const dt = Math.min(.05,elapsed);
    const active = this.started && !this.paused && !this.screens.anyOpen();
    if (!active && this.input.enabled) this.input.resetTouch();
    this.input.enabled = active;
    if (this.started) {
      try {
      if(this.home?.inside){
        if(active){this.home.update(elapsed);this.state.playTime+=dt;}
      }else if (this.riding) {
        const ferry = this.world.ferry;
        const deck = this.world.ferryDeckPosition();
        if (deck) {
          this.player.position.set(deck.x, deck.y, deck.z);
          this.player.humanoid.group.position.copy(this.player.position);
        }
        this.player.updateLook(dt);
        this.player.humanoid.update(dt, 0);
        this.player.updateCamera(dt, false);
        this.hud.setPrompt(null);
        if (ferry && !ferry.moving) this.finishRide();
      } else if (active) {
        if (this.driving.active) this.driving.update(dt);
        else {
          // Keep the walking clock independent of frame rate, with short collision steps.
          const steps=Math.max(1,Math.ceil(elapsed*this.player.speedMultiplier/.052));
          for(let i=0;i<steps;i++) this.player.update(elapsed/steps);
        }
        this.state.playTime += dt;
      }
      for (const npc of this.world.npcs) {
      if (npc.group && npc.group.visible === false) continue;
      npc.update(dt, this.player.position);
    }
      if(!this.home?.inside)this.home?.approach(active && !this.driving.active && !this.riding);
      const indoors=this.home?.inside;
      this.world.update(dt, this.player.position, indoors?this.home.streetAngle:this.player.camYaw);
      this.economyPlaces.update(this.player.position,this.world.time);
      this.player.speedMultiplier=speedMultiplier(this.state.settings?.speed)*(this.state.economy.mealUntil>this.state.playTime?1.12:1);
      this.atmosphere.update(this.state.environment,this.state.playTime,this.player.position,active?dt:0);
      const clock=this.atmosphere.clock,clockLabel=document.getElementById('world-clock-label');
      if(clockLabel&&clock){const minute=Math.floor(clock.hour*60),pad=n=>String(n).padStart(2,'0');
        const label=`${clock.date.split('-').reverse().join('.')} · ${pad(Math.floor(minute/60))}:${pad(minute%60)}`;
        if(clockLabel.textContent!==label)clockLabel.textContent=label;
      }
      this.careerMarkers?.update(this.world.time);
      if(active&&!this.riding&&!indoors)this.navigation.update(dt,this.player.position,this.driving.active?'drive':'walk');
      if(this.fullMap.opened&&this.riding){
        const now=performance.now();
        if(!this.lastMapFrame||now-this.lastMapFrame>400){this.lastMapFrame=now;this.fullMap.request();}
      }
      if(!indoors){
        this.driving.updateHint(active && !this.riding);
        if(!this.riding){
          const normal=!this.driving.active?this.interaction.update():null;
          this.hud.setPrompt(this.careerPrompt()||this.cityPrompt()||normal);
        }
        if (!active || this.riding || (this.driving.active&&!this.careerPrompt()&&!this.cityPrompt())) this.hud.setPrompt(null);
        this.hud.updateCompass(this.player, this.world.getMonument(this.state.target));
        const now = performance.now();
        if (now - this.lastCounters > 500) {
          this.lastCounters = now;
          this.hud.updateCounters();
          for (const npc of this.world.npcs) {
            if (npc.questMarker) npc.questMarker.visible = Boolean(this.quests.availableFor(npc.id));
          }
        }
        if (now - this.lastMinimap > 100) {
          this.lastMinimap = now;
          this.hud.updateNavigation(this.player);
          this.hud.drawMinimap(this.player, this.world.getMonument(this.state.target));
        }
      }
      if (performance.now() - this.lastSave > 15000) this.save();
      } catch (error) {
        const now = performance.now();
        if (!this._loopErrorAt || now - this._loopErrorAt > 2000) {
          this._loopErrorAt = now;
          console.error('Ошибка игрового цикла (игра продолжает работать):', error);
        }
      }
    }
    if(this.home?.inside)this.home.render();
    else this.pipeline.render(this.scene, this.player.camera);
    if (this.debug) this.updateDebug(dt);
  }

  setupDebug() {
    if (!this.debug) return;
    this.debugEl = document.getElementById('debug');
    this.debugEl.classList.remove('hidden');
    this.debugInfo = { fps: 0, frames: 0, time: 0 };
  }

  updateDebug(dt) {
    const info = this.debugInfo;
    info.frames += 1;
    info.time += dt;
    if (info.time >= 0.5) {
      info.fps = Math.round(info.frames / info.time);
      info.frames = 0;
      info.time = 0;
      const render = this.renderer.info.render;
      const position = this.player.position;
      this.debugEl.textContent = [
        `FPS: ${info.fps}`,
        `draw calls: ${render.calls}`,
        `triangles: ${render.triangles}`,
        `player: ${position.x.toFixed(1)}, ${position.z.toFixed(1)}`,
        `target: ${this.state.target || '—'}`,
        `zones: ${this.world.monuments.length} памятников, ${this.world.npcs.length} NPC`,
        `v${VERSION}`,
      ].join('\n');
    }
  }
}

const app = new App();
window.__TUETAEV__ = app;
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`./sw.js?v=${BUILD_TAG}`, { updateViaCache: 'none' })
      .then((registration) => {
        if (!registration) return;
        registration.update().catch(() => {});
        setInterval(() => registration.update().catch(() => {}), 60000);
        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              worker.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        });
      })
      .catch((error) => console.warn('Service worker не зарегистрирован:', error));
  });
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || refreshing) return;
    refreshing = true;
    window.location.reload();
  });
}

app.boot().catch((error) => {
  console.error('Не удалось запустить игру:', error);
  const label = document.getElementById('loading-text');
  if (label) label.textContent = `Ошибка запуска: ${error.message}`;
});
