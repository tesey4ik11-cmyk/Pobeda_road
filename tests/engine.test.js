'use strict';
/*
 * Автотесты движка «Дороги Победы».
 * Запуск: node site/tests/engine.test.js
 * Чистый Node, без npm-зависимостей.
 */
const vm = require('vm');
const fs = require('fs');
const path = require('path');

const sandbox = { window: {}, console };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
for (const file of ['../js/data.js', '../js/engine.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, file), 'utf8'), sandbox, { filename: file });
}
const { GAME_DATA } = sandbox.window;
const E = sandbox.window.GameEngine;

let passed = 0;
const failures = [];

function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('PASS ' + name);
  } catch (error) {
    failures.push(name + ' — ' + error.message);
    console.log('FAIL ' + name);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function eq(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(label + ': ожидалось ' + JSON.stringify(expected) + ', получено ' + JSON.stringify(actual));
  }
}

function throwsError(fn, label) {
  let thrown = false;
  try {
    fn();
  } catch (error) {
    thrown = true;
  }
  if (!thrown) throw new Error(label + ': ожидалась ошибка, но её не было');
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function freshJourney() {
  return E.beginJourney(E.createState()).state;
}

function playChapter(state, decisionId, quizIndex) {
  let next = E.decide(state, decisionId).state;
  next = E.answerQuiz(next, quizIndex).state;
  return E.finishChapter(next);
}

function completeAll(decisionId, quizIndex) {
  let state = freshJourney();
  let last = null;
  for (let i = 0; i < E.CHAPTER_COUNT; i += 1) {
    last = playChapter(state, decisionId, quizIndex);
    state = last.state;
  }
  return last;
}

/* ---------- 1. Контент ---------- */

check('1 validateData(GAME_DATA) — данные корректны', () => {
  const result = E.validateData(GAME_DATA);
  assert(result.errors.length === 0, 'ошибки валидации: ' + result.errors.join('; '));
  eq(result.ok, true, 'ok');
});

check('2 ровно 6 глав в нужном порядке и 24 факта', () => {
  eq(GAME_DATA.chapters.length, 6, 'глав');
  eq(GAME_DATA.chapters.map((c) => c.id).join(','), 'moscow,leningrad,stalingrad,kursk,bagration,berlin', 'порядок id');
  eq(E.totalFacts(GAME_DATA), 24, 'фактов');
});

/* ---------- 2. Состояние и старт ---------- */

check('3 createState — значения по умолчанию', () => {
  const state = E.createState();
  eq(state.v, 1, 'v');
  eq(state.started, false, 'started');
  eq(state.chapter, 0, 'chapter');
  eq(state.stars, 0, 'stars');
  eq(state.chapterStars.length, 0, 'chapterStars');
  eq(state.spirit, 50, 'spirit');
  eq(state.decision, null, 'decision');
  eq(state.quiz, null, 'quiz');
  eq(state.unlocked.length, 0, 'unlocked');
  eq(state.sound, true, 'sound');
  eq(state.finished, false, 'finished');
});

check('4 beginJourney открывает 3 факта пролога', () => {
  const started = E.beginJourney(E.createState());
  eq(started.state.started, true, 'started');
  eq(started.state.unlocked.length, 3, 'открыто фактов');
  GAME_DATA.prologue.facts.forEach((fact) => {
    assert(started.state.unlocked.indexOf(fact.id) !== -1, 'не открыт факт ' + fact.id);
  });
});

check('5 beginJourney идемпотентен', () => {
  const first = E.beginJourney(E.createState()).state;
  const second = E.beginJourney(first).state;
  eq(second.unlocked.length, 3, 'количество фактов');
  eq(E.serialize(second), E.serialize(first), 'состояние не изменилось');
});

/* ---------- 3. Решение ---------- */

check('6 верное решение: дух 56, correct=true', () => {
  const result = E.decide(freshJourney(), 'a');
  eq(result.correct, true, 'correct');
  eq(result.state.spirit, 56, 'боевой дух');
  eq(result.state.decision.optionId, 'a', 'optionId');
  eq(result.state.decision.correct, true, 'decision.correct');
  eq(result.option.id, 'a', 'возвращённый вариант');
});

check('7 неверное решение: дух 44, correct=false', () => {
  const result = E.decide(freshJourney(), 'b');
  eq(result.correct, false, 'correct');
  eq(result.state.spirit, 44, 'боевой дух');
  eq(result.state.decision.correct, false, 'decision.correct');
});

check('8 decide бросает ошибку при повторном и некорректном вызове', () => {
  throwsError(() => E.decide(E.createState(), 'a'), 'решение до старта');
  const decided = E.decide(freshJourney(), 'a').state;
  throwsError(() => E.decide(decided, 'b'), 'повторное решение');
  throwsError(() => E.decide(freshJourney(), 'z'), 'несуществующий вариант');
  const top = completeAll('a', 0).state;
  throwsError(() => E.decide(top, 'a'), 'решение после финала');
});

/* ---------- 4. Викторина ---------- */

check('9 верная викторина: дух +4', () => {
  const decided = E.decide(freshJourney(), 'b').state;
  eq(decided.spirit, 44, 'дух после неверного решения');
  const result = E.answerQuiz(decided, 0);
  eq(result.correct, true, 'correct');
  eq(result.state.spirit, 48, 'боевой дух');
  eq(result.state.quiz.index, 0, 'quiz.index');
  eq(result.state.quiz.correct, true, 'quiz.correct');
});

check('10 неверная викторина: дух −4', () => {
  const decided = E.decide(freshJourney(), 'a').state;
  const result = E.answerQuiz(decided, 1);
  eq(result.correct, false, 'correct');
  eq(result.state.spirit, 52, 'боевой дух');
  eq(result.state.quiz.correct, false, 'quiz.correct');
});

check('11 answerQuiz бросает ошибку при некорректном вызове', () => {
  throwsError(() => E.answerQuiz(freshJourney(), 0), 'викторина до решения');
  const answered = E.answerQuiz(E.decide(freshJourney(), 'a').state, 0).state;
  throwsError(() => E.answerQuiz(answered, 0), 'повторный ответ');
  const decided = E.decide(freshJourney(), 'a').state;
  throwsError(() => E.answerQuiz(decided, 3), 'индекс вне диапазона');
  throwsError(() => E.answerQuiz(decided, -1), 'отрицательный индекс');
  throwsError(() => E.answerQuiz(decided, 1.5), 'нецелый индекс');
});

/* ---------- 5. Итоги главы ---------- */

check('12 finishChapter: 3 звезды за два верных ответа', () => {
  const result = playChapter(freshJourney(), 'a', 0);
  eq(result.stars, 3, 'звёзды за главу');
  eq(result.state.stars, 3, 'всего звёзд');
  eq(result.chapterStars.length, 1, 'chapterStars');
  eq(result.chapterStars[0], 3, 'chapterStars[0]');
  eq(result.state.chapter, 1, 'глава увеличилась');
  eq(result.state.decision, null, 'decision сброшен');
  eq(result.state.quiz, null, 'quiz сброшен');
  eq(result.unlockedFacts.length, 3, 'открыто фактов главы');
  GAME_DATA.chapters[0].facts.forEach((fact) => {
    assert(result.state.unlocked.indexOf(fact.id) !== -1, 'не открыт факт ' + fact.id);
  });
  eq(result.state.unlocked.length, 6, 'пролог + глава');
  eq(result.state.spirit, 60, 'дух не изменился на итогах');
});

check('13 finishChapter: 2 звезды за один верный ответ', () => {
  const result = playChapter(freshJourney(), 'a', 1);
  eq(result.stars, 2, 'звёзды за главу');
  eq(result.state.chapterStars[0], 2, 'chapterStars');
  eq(result.state.stars, 2, 'всего звёзд');
});

check('14 finishChapter: 1 звезда за два неверных ответа', () => {
  const result = playChapter(freshJourney(), 'c', 2);
  eq(result.stars, 1, 'звёзды за главу');
  eq(result.state.stars, 1, 'всего звёзд');
  eq(result.state.stars, 1, 'минимум одна звезда за главу');
});

check('15 finishChapter бросает ошибку при некорректном вызове', () => {
  throwsError(() => E.finishChapter(freshJourney()), 'без решения и викторины');
  const decided = E.decide(freshJourney(), 'a').state;
  throwsError(() => E.finishChapter(decided), 'без ответа на викторину');
  const finished = completeAll('a', 0).state;
  throwsError(() => E.finishChapter(finished), 'после финала');
});

check('16 полный проход: финал, глава 6, 18 звёзд, 24 факта', () => {
  const last = completeAll('a', 0);
  eq(last.finished, true, 'finished');
  eq(last.state.finished, true, 'state.finished');
  eq(last.state.chapter, 6, 'chapter');
  eq(last.state.stars, 18, 'звёзды');
  eq(last.state.spirit, 100, 'дух на максимуме');
  eq(last.state.unlocked.length, 24, 'открыто фактов');
  GAME_DATA.finale.facts.forEach((fact) => {
    assert(last.state.unlocked.indexOf(fact.id) !== -1, 'не открыт финальный факт ' + fact.id);
  });
  assert(last.state.stars <= E.MAX_STARS, 'звёзды не больше 18');
});

/* ---------- 6. Звания, прогресс ---------- */

check('17 rankForStars на границах', () => {
  eq(E.rankForStars(18).title, 'Хранитель памяти', '18');
  eq(E.rankForStars(16).title, 'Хранитель памяти', '16');
  eq(E.rankForStars(15).title, 'Знаток истории', '15');
  eq(E.rankForStars(12).title, 'Знаток истории', '12');
  eq(E.rankForStars(11).title, 'Юный исследователь', '11');
  eq(E.rankForStars(7).title, 'Юный исследователь', '7');
  eq(E.rankForStars(6).title, 'В начале пути', '6');
  eq(E.rankForStars(0).title, 'В начале пути', '0');
  eq(E.rankForStars(0).range.min, 0, 'range.min');
  eq(E.rankForStars(18).range.max, 18, 'range.max');
});

check('18 starsFor: 3 / 2 / 1', () => {
  eq(E.starsFor(true, true), 3, 'оба верны');
  eq(E.starsFor(true, false), 2, 'верно решение');
  eq(E.starsFor(false, true), 2, 'верна викторина');
  eq(E.starsFor(false, false), 1, 'оба неверны');
});

check('19 progress на старте, в середине и в финале', () => {
  eq(E.progress(E.createState()).chapterNumber, 1, 'старт: глава');
  eq(E.progress(E.createState()).percent, 0, 'старт: процент');
  const middle = E.createState();
  middle.chapter = 3;
  eq(E.progress(middle).chapterNumber, 4, 'середина: глава');
  eq(E.progress(middle).percent, 50, 'середина: процент');
  eq(E.progress(middle).total, 6, 'середина: всего');
  const final = completeAll('a', 0).state;
  eq(E.progress(final).chapterNumber, 6, 'финал: глава');
  eq(E.progress(final).percent, 100, 'финал: процент');
});

/* ---------- 7. Сохранение ---------- */

check('20 serialize/deserialize: roundtrip', () => {
  let state = freshJourney();
  state = E.decide(state, 'b').state;
  state = E.answerQuiz(state, 2).state;
  const json = E.serialize(state);
  eq(typeof json, 'string', 'тип результата');
  const restored = E.deserialize(json);
  assert(restored !== null, 'состояние не восстановилось');
  eq(E.serialize(restored), json, 'состояние после roundtrip');
});

check('21 deserialize: битый JSON → null', () => {
  eq(E.deserialize('{'), null, 'обрезанный JSON');
  eq(E.deserialize('не json'), null, 'не JSON');
  eq(E.deserialize(''), null, 'пустая строка');
  eq(E.deserialize('null'), null, 'null');
  eq(E.deserialize(42), null, 'не строка');
});

check('22 deserialize: неверная версия → null', () => {
  const raw = JSON.parse(E.serialize(freshJourney()));
  raw.v = 2;
  eq(E.deserialize(JSON.stringify(raw)), null, 'версия 2');
  raw.v = 0;
  eq(E.deserialize(JSON.stringify(raw)), null, 'версия 0');
});

check('23 deserialize: подделанные stars пересчитываются из chapterStars', () => {
  const state = playChapter(freshJourney(), 'a', 0).state;
  const raw = JSON.parse(E.serialize(state));
  eq(raw.stars, 3, 'исходные звёзды');
  raw.stars = 99;
  const restored = E.deserialize(JSON.stringify(raw));
  assert(restored !== null, 'состояние не восстановилось');
  eq(restored.stars, 3, 'звёзды пересчитаны');
  raw.stars = 0;
  eq(E.deserialize(JSON.stringify(raw)).stars, 3, 'нулевые звёзды пересчитаны');
});

check('24 deserialize: некорректные chapterStars → null', () => {
  const raw = JSON.parse(E.serialize(freshJourney()));
  raw.chapterStars = [4];
  eq(E.deserialize(JSON.stringify(raw)), null, 'звезда 4');
  raw.chapterStars = [0];
  eq(E.deserialize(JSON.stringify(raw)), null, 'звезда 0');
  raw.chapterStars = 'три';
  eq(E.deserialize(JSON.stringify(raw)), null, 'не массив');
  raw.chapterStars = [1, 1, 1, 1, 1, 1, 1];
  eq(E.deserialize(JSON.stringify(raw)), null, 'семь глав');
});

check('25 deserialize: неизвестный id факта → null', () => {
  const raw = JSON.parse(E.serialize(freshJourney()));
  raw.unlocked.push('fake-fact');
  eq(E.deserialize(JSON.stringify(raw)), null, 'неизвестный факт');
});

check('26 deserialize: несогласованные finished/chapter → null', () => {
  const raw = JSON.parse(E.serialize(freshJourney()));
  raw.chapter = 6;
  raw.finished = false;
  eq(E.deserialize(JSON.stringify(raw)), null, 'глава 6 без finished');
  const raw2 = JSON.parse(E.serialize(freshJourney()));
  raw2.chapter = 2;
  raw2.finished = true;
  eq(E.deserialize(JSON.stringify(raw2)), null, 'finished без главы 6');
});

/* ---------- 8. Валидация данных ---------- */

check('27 validateData ловит два правильных ответа', () => {
  const broken = clone(GAME_DATA);
  broken.chapters[0].decision.options[1].correct = true;
  const result = E.validateData(broken);
  eq(result.ok, false, 'ok');
  assert(result.errors.some((message) => message.indexOf('один правильный') !== -1), 'нет ошибки про правильный вариант');
});

check('28 validateData ловит дубль id факта', () => {
  const broken = clone(GAME_DATA);
  broken.chapters[1].facts[0].id = broken.chapters[0].facts[0].id;
  const result = E.validateData(broken);
  eq(result.ok, false, 'ok');
  assert(result.errors.some((message) => message.indexOf('повторяющийся id') !== -1), 'нет ошибки про дубль id');
});

check('29 validateData ловит пустой текст', () => {
  const broken = clone(GAME_DATA);
  broken.chapters[2].intro[1] = '   ';
  const result = E.validateData(broken);
  eq(result.ok, false, 'ok');
  assert(result.errors.some((message) => message.indexOf('пустой текст') !== -1), 'нет ошибки про пустой текст');
});

check('30 validateData ловит отсутствие главы', () => {
  const broken = clone(GAME_DATA);
  broken.chapters.pop();
  const result = E.validateData(broken);
  eq(result.ok, false, 'ok');
  assert(result.errors.some((message) => message.indexOf('6 глав') !== -1), 'нет ошибки про количество глав');
});

check('31 validateData ловит викторину без правильного ответа', () => {
  const broken = clone(GAME_DATA);
  broken.chapters[0].quiz.options.forEach((option) => {
    option.correct = false;
  });
  const result = E.validateData(broken);
  eq(result.ok, false, 'ok');
  assert(result.errors.some((message) => message.indexOf('один правильный') !== -1), 'нет ошибки про правильный вариант');
});

check('32 validateData ловит HTML в данных', () => {
  const broken = clone(GAME_DATA);
  broken.prologue.paragraphs[0] = '<b>Текст</b>';
  const result = E.validateData(broken);
  eq(result.ok, false, 'ok');
  assert(result.errors.some((message) => message.indexOf('HTML') !== -1), 'нет ошибки про HTML');
});

/* ---------- 9. Энциклопедия и дух ---------- */

check('33 unlockedFacts: только открытые, по годам', () => {
  const started = freshJourney();
  const onlyPrologue = E.unlockedFacts(started, GAME_DATA);
  eq(onlyPrologue.length, 3, 'после пролога');
  onlyPrologue.forEach((fact) => assert(fact.year === 1941, 'год пролога'));
  const crafted = E.createState();
  crafted.unlocked = ['berlin-banner', 'moscow-parade', 'leningrad-1944', 'kursk-salute'];
  const facts = E.unlockedFacts(crafted, GAME_DATA);
  eq(facts.length, 4, 'открыто');
  eq(facts.map((fact) => fact.year).join(','), '1941,1943,1944,1945', 'порядок по годам');
  assert(facts.every((fact) => crafted.unlocked.indexOf(fact.id) !== -1), 'есть закрытые факты');
});

check('34 дух не выходит за 0 при неверных ответах', () => {
  const last = completeAll('b', 1).state;
  eq(last.spirit, 0, 'нижняя граница духа');
});

check('35 дух не выходит за 100 при верных ответах', () => {
  const last = completeAll('a', 0).state;
  eq(last.spirit, 100, 'верхняя граница духа');
});

/* ---------- 10. Служебное ---------- */

check('36 totalFacts(data) === 24', () => {
  eq(E.totalFacts(GAME_DATA), 24, 'всего фактов');
});

check('37 setSound не мутирует состояние', () => {
  const state = freshJourney();
  const muted = E.setSound(state, false);
  eq(muted.sound, false, 'выключено');
  eq(state.sound, true, 'исходное состояние не изменилось');
  eq(E.setSound(muted, true).sound, true, 'включено');
});

check('38 константы движка', () => {
  eq(E.VERSION, '1.0.0', 'VERSION');
  eq(E.SAVE_KEY, 'dorogi-pobedy-save-v1', 'SAVE_KEY');
  eq(E.CHAPTER_COUNT, 6, 'CHAPTER_COUNT');
  eq(E.MAX_STARS, 18, 'MAX_STARS');
  eq(E.FACTS_TOTAL, 24, 'FACTS_TOTAL');
});

check('39 каждый факт имеет год 1941–1945 и уникальный id', () => {
  const ids = {};
  const index = [];
  GAME_DATA.prologue.facts.forEach((fact) => index.push(fact));
  GAME_DATA.chapters.forEach((chapter) => chapter.facts.forEach((fact) => index.push(fact)));
  GAME_DATA.finale.facts.forEach((fact) => index.push(fact));
  index.forEach((fact) => {
    assert(ids[fact.id] !== true, 'дубль id ' + fact.id);
    ids[fact.id] = true;
    assert(fact.year >= 1941 && fact.year <= 1945, 'год факта ' + fact.id);
    assert(typeof fact.text === 'string' && fact.text.trim() !== '', 'текст факта ' + fact.id);
  });
  eq(index.length, 24, 'фактов в данных');
});

check('40 сохранение не теряет decision между шагами главы', () => {
  const decided = E.decide(freshJourney(), 'a').state;
  const restored = E.deserialize(E.serialize(decided));
  assert(restored !== null, 'не восстановилось');
  eq(restored.decision.optionId, 'a', 'decision.optionId');
  eq(restored.decision.correct, true, 'decision.correct');
  eq(restored.quiz, null, 'quiz');
  const afterQuiz = E.answerQuiz(restored, 1).state;
  const restored2 = E.deserialize(E.serialize(afterQuiz));
  eq(restored2.quiz.index, 1, 'quiz.index');
  eq(restored2.quiz.correct, false, 'quiz.correct');
});

console.log('');
if (failures.length > 0) {
  console.log('Провалы:');
  failures.forEach((failure) => console.log('  · ' + failure));
  console.log('');
}
console.log('ИТОГ: ' + passed + ' passed, ' + failures.length + ' failed');
process.exit(failures.length > 0 ? 1 : 0);
