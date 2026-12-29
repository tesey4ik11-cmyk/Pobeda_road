/** Константы игры и настройки мира. */

export const VERSION = '1.1.0';
export const SAVE_KEY = 'dw_tutaev_walk_v1';
export const GAME_TITLE = 'Дороги Победы: Тутаев';
export const GAME_SUBTITLE = 'Прогулка по местам памяти';

/** Игровые персонажи. */
export const CHARACTERS = {
  m: {
    id: 'm',
    name: 'Эдвард',
    role: 'студент-краевед',
    coat: 0x3b4a5a,
    pants: 0x222b33,
    hair: 0x2b2119,
    skin: 0xd9b28e,
    boots: 0x1b2126,
    speed: 5.0,
    runSpeed: 10.0,
  },
  r: {
    id:'r', name:'Роберт', role:'городской фотограф', gender:'m', hat:'cap',
    coat:0x23756e, pants:0x26374a, hair:0x382519, skin:0xc99670, boots:0x30291f,
    speed:5, runSpeed:10,
  },
  f: {
    id: 'f', gender: 'f', scale: .96,
    name: 'Ульяна',
    role: 'экскурсовод-волонтёр',
    coat: 0x6b2f3a,
    pants: 0x2a2226,
    hair: 0x4a3524,
    skin: 0xe6c2a2,
    boots: 0x211a1d,
    speed: 5.0,
    runSpeed: 9.5,
  },
};

/** Настройка скорости героя: множители к базовой скорости ходьбы/бега. */
export const SPEED = {
  multipliers: { slow: 0.9, normal: 1.5, fast: 3.0 },
  labels: { slow: 'Медленно', normal: 'Обычно', fast: 'Очень быстро (×3)' },
  default: 'normal',
};

/** Множитель скорости по настройке ('slow' | 'normal' | 'fast'). */
export function speedMultiplier(setting) {
  return SPEED.multipliers[setting] ?? SPEED.multipliers[SPEED.default];
}

export const PLAYER = {
  radius: 0.42,
  eyeHeight: 1.62,
  cameraDistance: 4.6,
  cameraHeight: 1.95,
  cameraMinPitch: -0.42,
  cameraMaxPitch: 0.62,
  mouseSensitivity: 0.0024,
  stepUp: 0.9,
};

export const WORLD = {
  /** Масштаб рельефа браузерной версии до расширения карты. */
  terrainReliefScale: 0.15,
  /** Прежняя привязка высот в браузере без сдвига координат Godot. */
  terrainSamplingOffset: { x: 0, z: 0 },
  /** Насколько высоко над рельефом строится поверхность воды, м. */
  waterOffset: 0.35,
  /** Плоскость воды, если heightmap недоступна. */
  defaultWaterY: -0.6,
  /** Радиус прорисовки: дальние здания скрываются туманом. */
  fogNear: 90,
  fogFar: 640,
  sunDirection: [0.62, 0.71, -0.51],
  /** Размер шага для звука шагов, м. */
  stepDistance: 1.55,
};

export const INTERACTION = {
  monumentRadius: 4.2,
  npcRadius: 2.6,
  maxAngle: 0.95,
};

/** Цвета памятников по типу. */
export const MONUMENT_PALETTE = {
  granite: 0x7d7970,
  graniteDark: 0x5b5851,
  bronze: 0x6e5636,
  bronzeLight: 0x8f7046,
  stone: 0xa9a396,
  gold: 0xc9a86a,
  red: 0x9a2f2f,
  green: 0x4f6b45,
};

/** Ограничения и награды. */
export const RULES = {
  startFlowers: 0,
  flowersPerQuest: 3,
  medalsForVisit: 0,
};

/** Клавиши действий. */
export const KEYMAP = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  run: ['ShiftLeft', 'ShiftRight'],
  jump: ['Space'],
  drive: ['KeyF'],
  chooseCar: ['KeyC'],
  view: ['KeyV'],
  unstuck: ['KeyR'],
  interact: ['KeyE'],
  monuments: ['KeyM'],
    map: ['KeyL'],
  quests: ['KeyJ'],
  career: ['KeyB'],
  help: ['KeyH'],
  sound: ['KeyK'],
  pause: ['Escape'],
};
