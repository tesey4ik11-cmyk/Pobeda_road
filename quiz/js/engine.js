'use strict';
/*
 * «Дороги Победы» — чистая игровая логика.
 *
 * Модуль не обращается к DOM, localStorage и сети: только к window.GAME_DATA.
 * Все функции, меняющие состояние, возвращают новые объекты и не мутируют вход.
 * На некорректные вызовы бросается Error.
 */
(function () {
  var VERSION = '1.0.0';
  var SAVE_KEY = 'dorogi-pobedy-save-v1';
  var CHAPTER_COUNT = 6;
  var MAX_STARS = 18;
  var FACTS_TOTAL = 24;

  /* Итоговые звания (02-content.md, раздел 5). */
  var RANKS = [
    { id: 'memory-keeper', min: 16, max: 18, title: 'Хранитель памяти', text: 'Ты прошёл дорогами войны и сохранил главное — память.' },
    { id: 'history-expert', min: 12, max: 15, title: 'Знаток истории', text: 'Ты хорошо знаешь события войны и умеешь принимать решения.' },
    { id: 'young-researcher', min: 7, max: 11, title: 'Юный исследователь', text: 'Ты открыл для себя важные страницы истории. Продолжай изучать.' },
    { id: 'at-the-start', min: 0, max: 6, title: 'В начале пути', text: 'Дорога памяти только начинается. Пройди игру ещё раз и открой новые факты.' }
  ];

  var CHAPTER_IDS = ['moscow', 'leningrad', 'stalingrad', 'kursk', 'bagration', 'berlin'];

  var DECISION_SPIRIT = 6;
  var QUIZ_SPIRIT = 4;

  function fail(message) {
    throw new Error('GameEngine: ' + message);
  }

  function getData() {
    var data = window.GAME_DATA;
    if (!isObject(data)) fail('GAME_DATA не загружен');
    return data;
  }

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function isInt(value) {
    return typeof value === 'number' && isFinite(value) && Math.floor(value) === value;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function isText(value) {
    return typeof value === 'string' && value.trim() !== '';
  }

  /* Факты всех разделов в порядке прохождения. */
  function factIndex(data) {
    var items = [];
    var i;
    for (i = 0; i < data.prologue.facts.length; i += 1) {
      items.push({ fact: data.prologue.facts[i], scope: 'prologue', chapter: 0 });
    }
    for (i = 0; i < data.chapters.length; i += 1) {
      var chapter = data.chapters[i];
      for (var j = 0; j < chapter.facts.length; j += 1) {
        items.push({ fact: chapter.facts[j], scope: 'chapter', chapter: chapter.number });
      }
    }
    for (i = 0; i < data.finale.facts.length; i += 1) {
      items.push({ fact: data.finale.facts[i], scope: 'finale', chapter: CHAPTER_COUNT + 1 });
    }
    return items;
  }

  function knownFactIds(data) {
    var index = factIndex(data);
    var ids = {};
    for (var i = 0; i < index.length; i += 1) {
      ids[index[i].fact.id] = true;
    }
    return ids;
  }

  function cloneFact(fact) {
    return { id: fact.id, year: fact.year, title: fact.title, text: fact.text };
  }

  function cloneState(state) {
    var copy = {
      v: 1,
      started: !!state.started,
      chapter: state.chapter,
      stars: state.stars,
      chapterStars: Array.isArray(state.chapterStars) ? state.chapterStars.slice() : [],
      spirit: state.spirit,
      decision: state.decision ? { optionId: state.decision.optionId, correct: !!state.decision.correct } : null,
      quiz: state.quiz ? { index: state.quiz.index, correct: !!state.quiz.correct } : null,
      unlocked: Array.isArray(state.unlocked) ? state.unlocked.slice() : [],
      sound: !!state.sound,
      finished: !!state.finished
    };
    return copy;
  }

  function assertState(state) {
    if (!isObject(state)) fail('состояние должно быть объектом');
    if (!isInt(state.chapter) || state.chapter < 0 || state.chapter > CHAPTER_COUNT) {
      fail('некорректный номер главы в состоянии');
    }
    if (!Array.isArray(state.chapterStars)) fail('chapterStars должен быть массивом');
    if (!Array.isArray(state.unlocked)) fail('unlocked должен быть массивом');
    return state;
  }

  function currentChapter(state) {
    var data = getData();
    if (state.chapter < 0 || state.chapter >= data.chapters.length) {
      fail('главы с таким номером нет');
    }
    return data.chapters[state.chapter];
  }

  function addUnlocked(target, fact) {
    if (target.unlocked.indexOf(fact.id) === -1) {
      target.unlocked.push(fact.id);
    }
  }

  /* ---------- Состояние ---------- */

  function createState() {
    return {
      v: 1,
      started: false,
      chapter: 0,
      stars: 0,
      chapterStars: [],
      spirit: 50,
      decision: null,
      quiz: null,
      unlocked: [],
      sound: true,
      finished: false
    };
  }

  function beginJourney(state) {
    assertState(state);
    var next = cloneState(state);
    if (next.started) {
      /* Идемпотентно: повторный старт ничего не меняет. */
      return { state: next };
    }
    var data = getData();
    next.started = true;
    for (var i = 0; i < data.prologue.facts.length; i += 1) {
      addUnlocked(next, data.prologue.facts[i]);
    }
    return { state: next };
  }

  function decide(state, optionId) {
    assertState(state);
    if (!state.started) fail('путь ещё не начат');
    if (state.finished) fail('игра уже завершена');
    if (state.decision !== null) fail('решение уже принято');
    var chapter = currentChapter(state);
    var options = chapter.decision.options;
    var option = null;
    for (var i = 0; i < options.length; i += 1) {
      if (options[i].id === optionId) {
        option = options[i];
        break;
      }
    }
    if (!option) fail('вариант решения «' + String(optionId) + '» не найден');
    var next = cloneState(state);
    next.decision = { optionId: option.id, correct: option.correct === true };
    next.spirit = clamp(next.spirit + (option.correct ? DECISION_SPIRIT : -DECISION_SPIRIT), 0, 100);
    return { state: next, correct: option.correct === true, option: option };
  }

  function answerQuiz(state, optionIndex) {
    assertState(state);
    if (!state.started) fail('путь ещё не начат');
    if (state.finished) fail('игра уже завершена');
    if (state.decision === null) fail('сначала нужно принять решение');
    if (state.quiz !== null) fail('на вопрос викторины уже дан ответ');
    if (!isInt(optionIndex)) fail('индекс варианта должен быть целым числом');
    var chapter = currentChapter(state);
    var options = chapter.quiz.options;
    if (optionIndex < 0 || optionIndex >= options.length) fail('индекс варианта вне диапазона');
    var option = options[optionIndex];
    var next = cloneState(state);
    next.quiz = { index: optionIndex, correct: option.correct === true };
    next.spirit = clamp(next.spirit + (option.correct ? QUIZ_SPIRIT : -QUIZ_SPIRIT), 0, 100);
    return { state: next, correct: option.correct === true, option: option };
  }

  function finishChapter(state) {
    assertState(state);
    if (state.finished) fail('игра уже завершена');
    if (state.decision === null) fail('решение ещё не принято');
    if (state.quiz === null) fail('ответ на викторину ещё не дан');
    var data = getData();
    var chapter = currentChapter(state);
    var earned = starsFor(state.decision.correct, state.quiz.correct);
    var next = cloneState(state);
    next.stars = next.stars + earned;
    next.chapterStars.push(earned);
    for (var i = 0; i < chapter.facts.length; i += 1) {
      addUnlocked(next, chapter.facts[i]);
    }
    var unlockedFacts = chapter.facts.slice();
    var isLast = next.chapter >= CHAPTER_COUNT - 1;
    if (isLast) {
      next.finished = true;
      next.chapter = CHAPTER_COUNT;
      for (var j = 0; j < data.finale.facts.length; j += 1) {
        addUnlocked(next, data.finale.facts[j]);
      }
      unlockedFacts = unlockedFacts.concat(data.finale.facts);
    } else {
      next.chapter = next.chapter + 1;
    }
    next.decision = null;
    next.quiz = null;
    return {
      state: next,
      stars: earned,
      chapterStars: next.chapterStars.slice(),
      totalStars: next.stars,
      unlockedFacts: unlockedFacts.map(cloneFact),
      finished: next.finished
    };
  }

  function starsFor(decisionCorrect, quizCorrect) {
    var correctCount = (decisionCorrect ? 1 : 0) + (quizCorrect ? 1 : 0);
    if (correctCount === 2) return 3;
    if (correctCount === 1) return 2;
    return 1;
  }

  function rankForStars(stars) {
    if (typeof stars !== 'number' || isNaN(stars)) fail('звёзды должны быть числом');
    var value = clamp(Math.floor(stars), 0, MAX_STARS);
    for (var i = 0; i < RANKS.length; i += 1) {
      var rank = RANKS[i];
      if (value >= rank.min && value <= rank.max) {
        return {
          id: rank.id,
          title: rank.title,
          text: rank.text,
          range: { min: rank.min, max: rank.max }
        };
      }
    }
    return { id: RANKS[0].id, title: RANKS[0].title, text: RANKS[0].text, range: { min: RANKS[0].min, max: RANKS[0].max } };
  }

  function progress(state) {
    assertState(state);
    var chapterNumber = clamp(state.chapter + 1, 1, CHAPTER_COUNT);
    var percent = Math.round((clamp(state.chapter, 0, CHAPTER_COUNT) / CHAPTER_COUNT) * 100);
    return { chapterNumber: chapterNumber, total: CHAPTER_COUNT, percent: percent };
  }

  function setSound(state, on) {
    assertState(state);
    var next = cloneState(state);
    next.sound = !!on;
    return next;
  }

  /* ---------- Сохранение ---------- */

  function serialize(state) {
    assertState(state);
    return JSON.stringify(cloneState(state));
  }

  function deserialize(json) {
    if (typeof json !== 'string' || json === '') return null;
    var raw;
    try {
      raw = JSON.parse(json);
    } catch (error) {
      return null;
    }
    if (!isObject(raw)) return null;
    if (raw.v !== 1) return null;
    if (typeof raw.started !== 'boolean') return null;
    if (typeof raw.finished !== 'boolean') return null;
    if (typeof raw.sound !== 'boolean') return null;
    if (!isInt(raw.chapter) || raw.chapter < 0 || raw.chapter > CHAPTER_COUNT) return null;
    if (!isInt(raw.spirit) || raw.spirit < 0 || raw.spirit > 100) return null;
    if (!Array.isArray(raw.chapterStars) || raw.chapterStars.length > CHAPTER_COUNT) return null;
    var chapterStars = [];
    var starsSum = 0;
    for (var i = 0; i < raw.chapterStars.length; i += 1) {
      var value = raw.chapterStars[i];
      if (!isInt(value) || value < 1 || value > 3) return null;
      chapterStars.push(value);
      starsSum += value;
    }
    if (starsSum > MAX_STARS) return null;
    /* Завершённость и номер главы должны быть согласованы. */
    if (raw.finished !== (raw.chapter === CHAPTER_COUNT)) return null;
    if (!Array.isArray(raw.unlocked)) return null;
    var known = knownFactIds(getData());
    var unlocked = [];
    for (var j = 0; j < raw.unlocked.length; j += 1) {
      var id = raw.unlocked[j];
      if (typeof id !== 'string' || !known[id]) return null;
      if (unlocked.indexOf(id) === -1) unlocked.push(id);
    }
    var decision = null;
    if (raw.decision !== null && raw.decision !== undefined) {
      if (!isObject(raw.decision)) return null;
      if (raw.decision.optionId !== 'a' && raw.decision.optionId !== 'b' && raw.decision.optionId !== 'c') return null;
      if (typeof raw.decision.correct !== 'boolean') return null;
      decision = { optionId: raw.decision.optionId, correct: raw.decision.correct };
    }
    var quiz = null;
    if (raw.quiz !== null && raw.quiz !== undefined) {
      if (!isObject(raw.quiz)) return null;
      if (!isInt(raw.quiz.index) || raw.quiz.index < 0 || raw.quiz.index > 2) return null;
      if (typeof raw.quiz.correct !== 'boolean') return null;
      quiz = { index: raw.quiz.index, correct: raw.quiz.correct };
    }
    return {
      v: 1,
      started: raw.started,
      chapter: raw.chapter,
      stars: starsSum,
      chapterStars: chapterStars,
      spirit: raw.spirit,
      decision: decision,
      quiz: quiz,
      unlocked: unlocked,
      sound: raw.sound,
      finished: raw.finished
    };
  }

  /* ---------- Контент ---------- */

  function factProblems(items, seenIds, errors, prefix) {
    if (!Array.isArray(items)) {
      errors.push(prefix + ': факты должны быть массивом');
      return;
    }
    if (items.length !== 3) {
      errors.push(prefix + ': должно быть ровно 3 факта, найдено ' + items.length);
    }
    for (var i = 0; i < items.length; i += 1) {
      var fact = items[i];
      var id = prefix + '.факт[' + i + ']';
      if (!isObject(fact)) {
        errors.push(id + ': должен быть объектом');
        continue;
      }
      if (!isText(fact.id)) {
        errors.push(id + ': пустой id');
      } else if (seenIds[fact.id]) {
        errors.push(id + ': повторяющийся id «' + fact.id + '»');
      } else {
        seenIds[fact.id] = true;
      }
      if (!isText(fact.title)) errors.push(id + ': пустой заголовок');
      if (!isText(fact.text)) errors.push(id + ': пустой текст');
      if (!isInt(fact.year) || fact.year < 1941 || fact.year > 1945) {
        errors.push(id + ': год должен быть числом 1941–1945');
      }
    }
  }

  function optionsProblem(options, prefix, errors) {
    if (!Array.isArray(options)) {
      errors.push(prefix + ': варианты должны быть массивом');
      return null;
    }
    if (options.length !== 3) {
      errors.push(prefix + ': должно быть ровно 3 варианта, найдено ' + options.length);
    }
    var correctCount = 0;
    for (var i = 0; i < options.length; i += 1) {
      var option = options[i];
      var label = prefix + '.вариант[' + i + ']';
      if (!isObject(option)) {
        errors.push(label + ': должен быть объектом');
        continue;
      }
      if (!isText(option.text)) errors.push(label + ': пустой текст');
      if (typeof option.correct !== 'boolean') {
        errors.push(label + ': признак correct должен быть true/false');
      } else if (option.correct) {
        correctCount += 1;
      }
      if (option.id !== undefined && (option.id !== 'a' && option.id !== 'b' && option.id !== 'c')) {
        errors.push(label + ': id должен быть a, b или c');
      }
    }
    if (correctCount !== 1) {
      errors.push(prefix + ': должен быть ровно один правильный вариант, найдено ' + correctCount);
    }
    return options;
  }

  function hasHtml(text) {
    return typeof text === 'string' && /<[a-zA-Z!/]/.test(text);
  }

  function scanStrings(value, errors, path, depth) {
    if (depth > 8 || errors.length > 200) return;
    if (typeof value === 'string') {
      if (hasHtml(value)) errors.push(path + ': HTML в данных не допускается');
      return;
    }
    if (Array.isArray(value)) {
      for (var i = 0; i < value.length; i += 1) {
        scanStrings(value[i], errors, path + '[' + i + ']', depth + 1);
      }
      return;
    }
    if (isObject(value)) {
      for (var key in value) {
        if (Object.prototype.hasOwnProperty.call(value, key)) {
          scanStrings(value[key], errors, path + '.' + key, depth + 1);
        }
      }
    }
  }

  function validateData(data) {
    var errors = [];
    function check(condition, message) {
      if (!condition) errors.push(message);
    }
    function text(value) {
      return isText(value);
    }
    function paragraphs(items, prefix) {
      if (!Array.isArray(items)) {
        errors.push(prefix + ': абзацы должны быть массивом');
        return;
      }
      if (items.length !== 3) {
        errors.push(prefix + ': должно быть ровно 3 абзаца, найдено ' + items.length);
      }
      for (var i = 0; i < items.length; i += 1) {
        if (!text(items[i])) errors.push(prefix + '.абзац[' + i + ']: пустой текст');
      }
    }

    if (!isObject(data)) {
      return { ok: false, errors: ['данные игры не загружены'] };
    }

    var meta = data.meta;
    if (!isObject(meta)) {
      errors.push('meta: отсутствуют метаданные');
    } else {
      check(text(meta.title), 'meta.title: пустое значение');
      check(text(meta.subtitle), 'meta.subtitle: пустое значение');
      check(text(meta.description), 'meta.description: пустое значение');
      check(text(meta.period), 'meta.period: пустое значение');
      check(text(meta.age), 'meta.age: пустое значение');
      check(text(meta.duration), 'meta.duration: пустое значение');
      check(meta.chaptersCount === CHAPTER_COUNT, 'meta.chaptersCount: должно быть 6');
      check(meta.factsCount === FACTS_TOTAL, 'meta.factsCount: должно быть 24');
      check(meta.maxStars === MAX_STARS, 'meta.maxStars: должно быть 18');
      var about = meta.about;
      if (!isObject(about)) {
        errors.push('meta.about: отсутствует');
      } else {
        ['p', 'howTo', 'purpose', 'tech', 'author', 'disclaimer'].forEach(function (key) {
          check(text(about[key]), 'meta.about.' + key + ': пустое значение');
        });
      }
      if (!Array.isArray(meta.sources) || meta.sources.length < 1) {
        errors.push('meta.sources: должен быть непустой массив');
      } else {
        for (var s = 0; s < meta.sources.length; s += 1) {
          if (!isObject(meta.sources[s]) || !text(meta.sources[s].title)) {
            errors.push('meta.sources[' + s + ']: пустое название источника');
          } else if (meta.sources[s].url !== undefined && typeof meta.sources[s].url !== 'string') {
            errors.push('meta.sources[' + s + ']: url должен быть строкой');
          }
        }
      }
    }

    var seenIds = {};

    var prologue = data.prologue;
    if (!isObject(prologue)) {
      errors.push('prologue: отсутствует');
    } else {
      check(text(prologue.kicker), 'prologue.kicker: пустое значение');
      check(text(prologue.title), 'prologue.title: пустое значение');
      paragraphs(prologue.paragraphs, 'prologue');
      if (!isObject(prologue.quote) || !text(prologue.quote.text) || !text(prologue.quote.author)) {
        errors.push('prologue.quote: нужны непустые text и author');
      }
      factProblems(prologue.facts, seenIds, errors, 'prologue');
    }

    if (!Array.isArray(data.chapters)) {
      errors.push('chapters: должен быть массивом');
    } else {
      check(data.chapters.length === CHAPTER_COUNT, 'chapters: должно быть ровно 6 глав, найдено ' + data.chapters.length);
      for (var c = 0; c < data.chapters.length; c += 1) {
        var chapter = data.chapters[c];
        var prefix = 'chapters[' + c + ']';
        if (!isObject(chapter)) {
          errors.push(prefix + ': должен быть объектом');
          continue;
        }
        check(chapter.id === CHAPTER_IDS[c], prefix + ': id должен быть «' + CHAPTER_IDS[c] + '», получено «' + chapter.id + '»');
        check(chapter.number === c + 1, prefix + ': number должен быть ' + (c + 1));
        check(text(chapter.title), prefix + ': пустой title');
        check(text(chapter.years), prefix + ': пустой years');
        check(text(chapter.dates), prefix + ': пустой dates');
        check(text(chapter.place), prefix + ': пустой place');
        paragraphs(chapter.intro, prefix + '.intro');
        if (chapter.quote !== null) {
          if (!isObject(chapter.quote) || !text(chapter.quote.text) || !text(chapter.quote.author)) {
            errors.push(prefix + '.quote: нужен null или объект с непустыми text и author');
          }
        }
        var decision = chapter.decision;
        if (!isObject(decision)) {
          errors.push(prefix + '.decision: отсутствует');
        } else {
          check(text(decision.prompt), prefix + '.decision.prompt: пустой вопрос');
          if (decision.options === null || decision.options === undefined) {
            errors.push(prefix + '.decision.options: отсутствуют варианты');
          } else {
            optionsProblem(decision.options, prefix + '.decision', errors);
            if (Array.isArray(decision.options)) {
              for (var d = 0; d < decision.options.length; d += 1) {
                if (isObject(decision.options[d]) && !text(decision.options[d].feedback)) {
                  errors.push(prefix + '.decision.options[' + d + ']: пустой разбор');
                }
              }
            }
          }
          check(text(decision.explain), prefix + '.decision.explain: пустая справка');
        }
        var quiz = chapter.quiz;
        if (!isObject(quiz)) {
          errors.push(prefix + '.quiz: отсутствует');
        } else {
          check(text(quiz.question), prefix + '.quiz.question: пустой вопрос');
          if (quiz.options === null || quiz.options === undefined) {
            errors.push(prefix + '.quiz.options: отсутствуют варианты');
          } else {
            optionsProblem(quiz.options, prefix + '.quiz', errors);
          }
          check(text(quiz.explain), prefix + '.quiz.explain: пустой разбор');
        }
        factProblems(chapter.facts, seenIds, errors, prefix);
      }
    }

    var finale = data.finale;
    if (!isObject(finale)) {
      errors.push('finale: отсутствует');
    } else {
      check(text(finale.title), 'finale.title: пустое значение');
      check(text(finale.date), 'finale.date: пустое значение');
      paragraphs(finale.paragraphs, 'finale');
      if (!isObject(finale.quote) || !text(finale.quote.text) || !text(finale.quote.author)) {
        errors.push('finale.quote: нужны непустые text и author');
      }
      factProblems(finale.facts, seenIds, errors, 'finale');
    }

    if (isObject(prologue) && isObject(finale) && Array.isArray(data.chapters)) {
      var total = factIndex(data).length;
      check(total === FACTS_TOTAL, 'фактов должно быть 24, найдено ' + total);
    }

    scanStrings(meta, errors, 'meta', 0);
    scanStrings(prologue, errors, 'prologue', 0);
    scanStrings(data.chapters, errors, 'chapters', 0);
    scanStrings(finale, errors, 'finale', 0);

    return { ok: errors.length === 0, errors: errors };
  }

  function unlockedFacts(state, data) {
    if (!isObject(state) || !Array.isArray(state.unlocked)) fail('состояние с массивом unlocked обязательно');
    var source = data || getData();
    var index = factIndex(source);
    var unlocked = [];
    for (var i = 0; i < index.length; i += 1) {
      if (state.unlocked.indexOf(index[i].fact.id) !== -1) {
        unlocked.push({ fact: cloneFact(index[i].fact), order: i });
      }
    }
    unlocked.sort(function (a, b) {
      if (a.fact.year !== b.fact.year) return a.fact.year - b.fact.year;
      return a.order - b.order;
    });
    return unlocked.map(function (item) {
      return item.fact;
    });
  }

  function totalFacts(data) {
    var source = data || getData();
    if (!isObject(source)) fail('данные игры не загружены');
    return factIndex(source).length;
  }

  window.GameEngine = {
    VERSION: VERSION,
    SAVE_KEY: SAVE_KEY,
    CHAPTER_COUNT: CHAPTER_COUNT,
    MAX_STARS: MAX_STARS,
    FACTS_TOTAL: FACTS_TOTAL,
    createState: createState,
    beginJourney: beginJourney,
    decide: decide,
    answerQuiz: answerQuiz,
    finishChapter: finishChapter,
    rankForStars: rankForStars,
    starsFor: starsFor,
    progress: progress,
    setSound: setSound,
    serialize: serialize,
    deserialize: deserialize,
    validateData: validateData,
    unlockedFacts: unlockedFacts,
    totalFacts: totalFacts
  };
}());
