/**
 * Юнит-тесты чистой логики игры (без DOM и Three.js).
 * Запуск: node tests/logic.test.mjs
 */

import assert from 'node:assert/strict';
import {
  clamp,
  lerp,
  damp,
  dist,
  bearing,
  normalizeAngle,
  pointInPolygon,
  polygonArea,
  closestPointOnSegment,
  pushOutOfPolygon,
  mulberry32,
  escapeHtml,
} from '../js/core/utils.js';
import { GameState } from '../js/core/state.js';
import { QuestSystem } from '../js/systems/quests.js';
import { MONUMENTS, CHAPTERS } from '../js/content/monuments.js';
import { NPCS, FERRY } from '../js/content/npcs.js';
import { QUESTS } from '../js/content/quests.js';

let passed = 0;
let failed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    failed += 1;
    failures.push({ name, message: error.message });
    console.error(`  FAIL ${name}: ${error.message}`);
  }
}

function makeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

console.log('utils');
test('clamp/lerp/damp', () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(lerp(0, 10, 0.5), 5);
  assert.ok(damp(0, 10, 10, 0.1) > 5);
});
test('dist и bearing', () => {
  assert.equal(dist(0, 0, 3, 4), 5);
  assert.ok(Math.abs(bearing(0, 0, 1, 0) - Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(bearing(0, 0, 0, -1)) < 1e-9);
});
test('normalizeAngle', () => {
  assert.ok(Math.abs(normalizeAngle(Math.PI * 3) - Math.PI) < 1e-9);
  assert.ok(Math.abs(normalizeAngle(-Math.PI * 1.5) - Math.PI / 2) < 1e-9);
});
test('полигоны: площадь, точка внутри, ближайшая точка', () => {
  const square = [[0, 0], [10, 0], [10, 10], [0, 10]];
  assert.equal(polygonArea(square), 100);
  assert.equal(pointInPolygon(5, 5, square), true);
  assert.equal(pointInPolygon(15, 5, square), false);
  const [cx, cz] = closestPointOnSegment(5, 8, 0, 0, 10, 0);
  assert.equal(cx, 5);
  assert.equal(cz, 0);
});
test('выталкивание из здания', () => {
  const square = [[0, 0], [10, 0], [10, 10], [0, 10]];
  const outside = pushOutOfPolygon(20, 5, 0.5, square);
  assert.equal(outside, null);
  const inside = pushOutOfPolygon(5, 5, 0.5, square);
  assert.ok(Array.isArray(inside));
  assert.ok(inside[0] <= 0.6 || inside[0] >= 9.4 || inside[1] <= 0.6 || inside[1] >= 9.4);
});
test('mulberry32 детерминирован', () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  assert.equal(a(), b());
  assert.equal(a(), b());
});
test('escapeHtml', () => {
  assert.equal(escapeHtml('<b>&"'), '&lt;b&gt;&amp;&quot;');
});

console.log('state');
test('цветы, визиты, медали, предметы', () => {
  const state = new GameState(makeStorage());
  state.addFlowers(2);
  assert.equal(state.flowers, 2);
  assert.equal(state.takeFlower(), true);
  assert.equal(state.flowers, 1);
  state.addItem('ferry-ticket');
  assert.equal(state.hasItem('ferry-ticket'), true);
  assert.equal(state.hasItem('nope'), false);
  state.markVisited('yubileynaya');
  assert.equal(state.visited.has('yubileynaya'), true);
  state.addMedal('«За память»');
  state.addMedal('«За память»');
  assert.equal(state.medals.length, 1);
});
test('сохранение и загрузка прогресса', () => {
  const storage = makeStorage();
  const state = new GameState(storage);
  state.setCharacter('f');
  state.addFlowers(3);
  state.markVisited('yubileynaya');
  state.addItem('ferry-ticket');
  state.placeFlowers('yubileynaya');
  state.player = { x: 12.5, z: -8, yaw: 1 };
  assert.equal(state.save(), true);
  const restored = new GameState(storage);
  assert.equal(restored.load(), true);
  assert.equal(restored.character, 'f');
  assert.equal(restored.flowers, 3);
  assert.equal(restored.visited.has('yubileynaya'), true);
  assert.equal(restored.placed.yubileynaya, 1);
  assert.equal(restored.hasItem('ferry-ticket'), true);
  assert.equal(restored.player.x, 12.5);
});
test('сброс прогресса', () => {
  const state = new GameState(makeStorage());
  state.addFlowers(5);
  state.reset();
  assert.equal(state.flowers, 0);
});

console.log('quests');
test('квест «Цветы»: выдача, шаги, награда', () => {
  const state = new GameState(makeStorage());
  const events = [];
  const system = new QuestSystem({ state, quests: QUESTS, onNotify: (type) => events.push(type) });
  assert.equal(system.availableFor('flower-seller')?.id, 'flowers');
  assert.equal(system.start('flowers'), true);
  assert.equal(state.flowers, 1);
  assert.equal(system.progress('place', 'yubileynaya'), true);
  assert.equal(state.questStatus('flowers'), 'done');
  assert.ok(state.medals.includes('«За память»'));
  assert.ok(events.includes('quest-start') && events.includes('quest-done'));
});
test('квест нельзя взять дважды', () => {
  const state = new GameState(makeStorage());
  const system = new QuestSystem({ state, quests: QUESTS });
  system.start('flowers');
  assert.equal(system.start('flowers'), false);
});
test('hint подсказывает следующий шаг', () => {
  const state = new GameState(makeStorage());
  const system = new QuestSystem({ state, quests: QUESTS });
  system.start('plaques');
  const hint = system.hint();
  assert.ok(hint && hint.quest.id === 'plaques');
  assert.ok(hint.text.includes('Ярославской'));
});

console.log('content');
test('20 памятников, id уникальны', () => {
  assert.equal(MONUMENTS.length, 20);
  assert.equal(new Set(MONUMENTS.map((item) => item.id)).size, 20);
});
test('у каждого памятника есть описание и адрес', () => {
  for (const monument of MONUMENTS) {
    assert.ok(Array.isArray(monument.description) && monument.description.length > 0, monument.id);
    assert.ok(typeof monument.address === 'string' && monument.address.length > 3, monument.id);
    assert.ok(typeof monument.name === 'string' && monument.name.length > 1, monument.id);
  }
});
test('главы ссылаются на существующие памятники', () => {
  const ids = new Set(MONUMENTS.map((item) => item.id));
  for (const chapter of CHAPTERS) {
    for (const id of chapter.monuments) assert.ok(ids.has(id), `${chapter.id}: ${id}`);
  }
});
test('NPC, квесты и паром согласованы', () => {
  const npcIds = new Set(NPCS.map((item) => item.id));
  const monumentIds = new Set(MONUMENTS.map((item) => item.id));
  const pierIds = new Set((FERRY?.piers || []).map((item) => item.id));
  const anchors = new Set([...monumentIds, ...pierIds, 'spawn']);
  for (const npc of NPCS) assert.ok(anchors.has(npc.anchor), `${npc.id}: ${npc.anchor}`);
  for (const quest of QUESTS) {
    assert.ok(npcIds.has(quest.giver), `${quest.id}: giver ${quest.giver}`);
    for (const step of quest.steps) {
      if (step.kind === 'talk') assert.ok(npcIds.has(step.target), `${quest.id}: talk ${step.target}`);
      if (step.kind === 'visit' || step.kind === 'place') {
        assert.ok(monumentIds.has(step.target) || pierIds.has(step.target), `${quest.id}: ${step.kind} ${step.target}`);
      }
    }
  }
  assert.ok(FERRY.requiresItem === 'ferry-ticket');
});
test('все памятники имеют корректную модель', () => {
  const models = new Set(['obelisk', 'eternal-flame', 'bust', 'complex', 'plaque', 'cemetery', 'cathedral', 'statue', 'stele', 'sign-wall', 'afghan']);
  for (const monument of MONUMENTS) assert.ok(models.has(monument.model), `${monument.id}: ${monument.model}`);
});

console.log(`\nИтого: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.error(failures);
  process.exit(1);
}
