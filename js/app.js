'use strict';
/*
 * «Дороги Победы» — интерфейс игры.
 *
 * Здесь только DOM, звук, модальные окна и localStorage.
 * Логика и контент — в js/engine.js и js/data.js.
 */
(function () {
  var data = window.GAME_DATA;
  var Engine = window.GameEngine;
  if (!data || !Engine) {
    return;
  }

  var ui = data.meta.ui;
  var STAR_PATH = 'M12 2.4l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.3 6.1 20.4l1.2-6.5L2.5 9.3l6.6-.9z';
  var OPTION_LETTERS = ['a', 'b', 'c'];
  var FILTER_YEARS = ['all', '1941', '1942', '1943', '1944', '1945'];

  var el = {
    screen: document.getElementById('screen'),
    modalRoot: document.getElementById('modal-root'),
    toastRegion: document.getElementById('toast-region'),
    progress: document.querySelector('[data-progress]'),
    soundButton: document.querySelector('[data-action="sound-toggle"]')
  };

  var state = null;
  var view = 'start';
  var storageAvailable = true;
  var storageErrorShown = false;
  var activeModal = null;
  var modalTrigger = null;
  var encyclopediaFilter = 'all';
  var audioContext = null;
  var toastTimeout = null;
  var reducedMotion = false;

  if (window.matchMedia) {
    var motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion = motionQuery.matches;
    if (motionQuery.addEventListener) {
      motionQuery.addEventListener('change', function (event) {
        reducedMotion = event.matches;
      });
    } else if (motionQuery.addListener) {
      motionQuery.addListener(function (event) {
        reducedMotion = event.matches;
      });
    }
  }

  /* ------------------------------------------------------------------
     Утилиты
     ------------------------------------------------------------------ */

  function esc(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmt(template, values) {
    return String(template).replace(/\{(\w+)\}/g, function (match, key) {
      return Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match;
    });
  }

  /* Детерминированное перемешивание: порядок кнопок зависит только от главы
     и типа карточки, поэтому при повторной отрисовке он не «прыгает». */
  function hashSeed(text) {
    var hash = 2166136261;
    for (var i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function shuffledOrder(seedText, length) {
    var order = [];
    var i;
    for (i = 0; i < length; i += 1) {
      order.push(i);
    }
    var seed = hashSeed(seedText);
    for (i = order.length - 1; i > 0; i -= 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      var j = seed % (i + 1);
      var swap = order[i];
      order[i] = order[j];
      order[j] = swap;
    }
    return order;
  }

  function starPoints(cx, cy, outer, inner) {
    var points = [];
    for (var i = 0; i < 10; i += 1) {
      var radius = i % 2 === 0 ? outer : inner;
      var angle = (Math.PI / 5) * i - Math.PI / 2;
      points.push((cx + Math.cos(angle) * radius).toFixed(1) + ',' + (cy + Math.sin(angle) * radius).toFixed(1));
    }
    return points.join(' ');
  }

  function scrollToElement(node, block) {
    if (!node || !node.scrollIntoView) {
      return;
    }
    node.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: block || 'start' });
  }

  function paragraphs(items) {
    return items.map(function (text) {
      return '<p>' + esc(text) + '</p>';
    }).join('');
  }

  function quoteHtml(quote) {
    if (!quote) {
      return '';
    }
    return '<blockquote class="quote">' +
      '<p class="quote__text">' + esc(quote.text) + '</p>' +
      '<footer class="quote__author">' + esc(quote.author) + '</footer>' +
      '</blockquote>';
  }

  /* ------------------------------------------------------------------
     Иллюстрации глав (инлайновые SVG, без внешних изображений)
     ------------------------------------------------------------------ */

  var ART = {};

  ART.prologue = function () {
    var svg = '<rect width="640" height="220" fill="#0f1216"/>' +
      '<circle cx="516" cy="52" r="34" fill="#d6b264" opacity=".07"/>' +
      '<circle cx="516" cy="52" r="21" fill="#d6b264" opacity=".06"/>' +
      '<path d="M0 170 L118 120 L248 166 L352 128 L470 168 L640 126 L640 220 L0 220 Z" fill="#141920"/>' +
      '<path d="M0 186 H640" stroke="#c9a25a" stroke-opacity=".18"/>' +
      '<g fill="none" stroke="#c9a25a" stroke-opacity=".5" stroke-width="1.6" stroke-linecap="round">' +
      '<path d="M104 66 L196 132"/><path d="M196 132 l-15 -3 M196 132 l-2 -15"/>' +
      '<path d="M232 50 L322 122"/><path d="M322 122 l-15 -3 M322 122 l-2 -15"/>' +
      '<path d="M358 38 L448 114"/><path d="M448 114 l-15 -3 M448 114 l-2 -15"/>' +
      '</g>' +
      '<polygon points="' + starPoints(78, 44, 17, 7) + '" fill="#d6b264" opacity=".8"/>';
    return svg;
  };

  ART.moscow = function () {
    var svg = '<rect width="640" height="220" fill="#0f1216"/>' +
      '<circle cx="104" cy="56" r="30" fill="#d6b264" opacity=".06"/>' +
      '<rect x="0" y="176" width="640" height="44" fill="#171d24"/>';
    for (var x = 10; x < 640; x += 46) {
      svg += '<rect x="' + x + '" y="160" width="24" height="18" fill="#171d24"/>';
    }
    svg += '<rect x="148" y="122" width="30" height="54" fill="#1a2028"/>' +
      '<path d="M142 122 L163 96 L184 122 Z" fill="#1a2028"/>' +
      '<rect x="462" y="122" width="30" height="54" fill="#1a2028"/>' +
      '<path d="M456 122 L477 96 L498 122 Z" fill="#1a2028"/>' +
      '<rect x="292" y="92" width="56" height="84" fill="#1d242c"/>' +
      '<path d="M284 92 L320 46 L356 92 Z" fill="#1d242c"/>' +
      '<rect x="300" y="104" width="40" height="20" rx="2" fill="#12161b"/>' +
      '<circle cx="320" cy="114" r="8" fill="none" stroke="#c9a25a" stroke-opacity=".7" stroke-width="1.4"/>' +
      '<path d="M320 110 v4 h3" fill="none" stroke="#c9a25a" stroke-opacity=".7" stroke-width="1.2"/>' +
      '<rect x="308" y="136" width="8" height="16" fill="#0f1216"/>' +
      '<rect x="324" y="136" width="8" height="16" fill="#0f1216"/>' +
      '<polygon points="' + starPoints(320, 30, 12, 5) + '" fill="#d6b264" opacity=".9"/>';
    return svg;
  };

  ART.leningrad = function () {
    var svg = '<rect width="640" height="220" fill="#0f1216"/>' +
      '<circle cx="320" cy="106" r="62" fill="none" stroke="#8f8a70" stroke-opacity=".42" stroke-width="2" stroke-dasharray="10 12"/>' +
      '<path d="M258 88 a62 62 0 0 1 40 -34" fill="none" stroke="#c9a25a" stroke-opacity=".55" stroke-width="2"/>';
    var wave = 'M0 176';
    for (var x = 40; x <= 680; x += 40) {
      wave += ' q20 -8 40 0';
    }
    svg += '<path d="' + wave + '" fill="none" stroke="#c9a25a" stroke-opacity=".25" stroke-width="1.4"/>';
    svg += '<path d="M236 220 L300 150 L364 220" fill="none" stroke="#d6b264" stroke-opacity=".3" stroke-width="2" stroke-dasharray="6 8"/>' +
      '<polygon points="' + starPoints(320, 28, 13, 6) + '" fill="#d6b264" opacity=".75"/>';
    return svg;
  };

  ART.stalingrad = function () {
    var svg = '<rect width="640" height="220" fill="#0f1216"/>' +
      '<circle cx="502" cy="52" r="24" fill="#d6b264" opacity=".08"/>' +
      '<path d="M0 220 V150 h28 v-24 h22 v24 h30 v-40 h26 v40 h20 v-14 h30 v14 h24 v-52 h30 v24 h20 v28 h30 v-38 h24 v38 h40 v-20 h30 v20 h28 V220 Z" fill="#171d24"/>';
    for (var i = 0; i < 7; i += 1) {
      svg += '<rect x="' + (58 + i * 74) + '" y="' + (150 + (i % 2) * 8) + '" width="7" height="10" fill="#d6b264" opacity=".14"/>';
    }
    var river = 'M0 192';
    for (var x = 40; x <= 680; x += 40) {
      river += ' q20 -7 40 0';
    }
    svg += '<path d="' + river + '" fill="none" stroke="#c9a25a" stroke-opacity=".22" stroke-width="1.4"/>';
    return svg;
  };

  ART.kursk = function () {
    function tank(x, y, scale) {
      return '<g transform="translate(' + x + ' ' + y + ') scale(' + scale + ')" fill="#1e252d" stroke="#c9a25a" stroke-opacity=".35" stroke-width="1">' +
        '<rect x="-27" y="-10" width="54" height="14" rx="3"/>' +
        '<rect x="-13" y="-21" width="27" height="12" rx="3"/>' +
        '<rect x="13" y="-18" width="31" height="3"/>' +
        '<circle cx="-17" cy="6" r="5"/><circle cx="0" cy="6" r="5"/><circle cx="17" cy="6" r="5"/>' +
        '</g>';
    }
    var svg = '<rect width="640" height="220" fill="#0f1216"/>' +
      '<circle cx="524" cy="54" r="30" fill="#d6b264" opacity=".08"/>' +
      '<g stroke="#c9a25a" stroke-opacity=".12" stroke-width="1.2">';
    for (var x = -80; x < 720; x += 64) {
      svg += '<path d="M' + x + ' 220 L' + (x + 96) + ' 128"/>';
    }
    svg += '</g>' +
      '<path d="M0 206 H640" stroke="#c9a25a" stroke-opacity=".16"/>' +
      tank(168, 178, 1) +
      tank(330, 192, 0.85) +
      tank(478, 168, 0.72);
    return svg;
  };

  ART.bagration = function () {
    var svg = '<rect width="640" height="220" fill="#0f1216"/>' +
      '<g fill="#151b21">';
    for (var x = 30; x < 640; x += 64) {
      var height = 44 + ((x * 7) % 30);
      svg += '<polygon points="' + (x - 20) + ',' + (200 - height * 0.2) + ' ' + x + ',' + (200 - height) + ' ' + (x + 20) + ',' + (200 - height * 0.2) + '"/>';
      svg += '<rect x="' + (x - 2) + '" y="' + (198 - height * 0.2) + '" width="4" height="' + (height * 0.2 + 8) + '"/>';
    }
    svg += '</g>' +
      '<path d="M0 204 H640" stroke="#c9a25a" stroke-opacity=".16"/>' +
      '<g fill="none" stroke="#c9a25a" stroke-opacity=".5" stroke-width="1.8" stroke-linecap="round">' +
      '<path d="M118 40 L242 130"/><path d="M242 130 l-16 -4 M242 130 l-2 -16"/>' +
      '<path d="M320 24 L320 126"/><path d="M320 126 l-8 -13 M320 126 l8 -13"/>' +
      '<path d="M522 40 L398 130"/><path d="M398 130 l16 -4 M398 130 l2 -16"/>' +
      '</g>' +
      '<polygon points="' + starPoints(320, 150, 14, 6) + '" fill="#d6b264" opacity=".8"/>';
    return svg;
  };

  ART.berlin = function () {
    var svg = '<rect width="640" height="220" fill="#0f1216"/>' +
      '<circle cx="112" cy="52" r="26" fill="#d6b264" opacity=".06"/>' +
      '<rect x="120" y="122" width="400" height="78" fill="#1a2129"/>' +
      '<path d="M120 122 h400 l-22 -18 h-356 Z" fill="#1a2129"/>' +
      '<path d="M290 122 a30 26 0 0 1 60 0 Z" fill="#1a2129"/>' +
      '<rect x="316" y="72" width="7" height="24" fill="#1a2129"/>' +
      '<path d="M323 72 h34 v17 h-34 Z" fill="#7d2b38"/>' +
      '<polygon points="' + starPoints(340, 80, 6, 2.6) + '" fill="#f0d18a" opacity=".9"/>';
    for (var i = 0; i < 8; i += 1) {
      svg += '<rect x="' + (150 + i * 40) + '" y="136" width="16" height="52" fill="#12161b"/>';
    }
    svg += '<rect x="100" y="200" width="440" height="7" fill="#171d24"/>' +
      '<rect x="84" y="207" width="472" height="7" fill="#141920"/>';
    return svg;
  };

  ART.finale = function () {
    var svg = '<rect width="640" height="220" fill="#0f1216"/>' +
      '<g stroke="#d6b264" stroke-opacity=".14" stroke-width="1.4">';
    for (var angle = 0; angle < 360; angle += 30) {
      var radians = (angle * Math.PI) / 180;
      svg += '<path d="M320 96 L' + (320 + Math.cos(radians) * 210).toFixed(0) + ' ' + (96 + Math.sin(radians) * 210).toFixed(0) + '"/>';
    }
    svg += '</g>' +
      '<polygon points="' + starPoints(320, 96, 52, 21) + '" fill="#d6b264" opacity=".85"/>' +
      '<polygon points="' + starPoints(320, 96, 22, 9) + '" fill="#12151a" opacity=".55"/>' +
      '<path d="M0 206 H640" stroke="#c9a25a" stroke-opacity=".18"/>' +
      '<g fill="#d6b264" opacity=".18">';
    for (var x = 96; x < 560; x += 22) {
      svg += '<rect x="' + x + '" y="214" width="2" height="6"/>';
    }
    svg += '</g>';
    return svg;
  };

  function artSvg(kind) {
    var draw = ART[kind];
    var inner = draw ? draw() : ART.prologue();
    return '<figure class="art">' +
      '<svg viewBox="0 0 640 220" role="presentation" aria-hidden="true" focusable="false">' + inner + '</svg>' +
      '</figure>';
  }

  /* ------------------------------------------------------------------
     Звук (WebAudio, создаётся после первого жеста)
     ------------------------------------------------------------------ */

  var SOUND_ON_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path d="M4 9.5h3.2L12 5.6v12.8L7.2 14.5H4z" fill="currentColor"/>' +
    '<path d="M15.5 8.6a4.8 4.8 0 0 1 0 6.8M18 6a8.2 8.2 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>' +
    '</svg>';
  var SOUND_OFF_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path d="M4 9.5h3.2L12 5.6v12.8L7.2 14.5H4z" fill="currentColor"/>' +
    '<path d="M16 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>' +
    '</svg>';

  var SOUND_NOTES = {
    click: [[440, 0, 0.05]],
    correct: [[659.25, 0, 0.11], [987.77, 0.1, 0.15]],
    wrong: [[196, 0, 0.18]],
    chapter: [[523.25, 0, 0.13], [659.25, 0.11, 0.13], [783.99, 0.22, 0.2]],
    victory: [[523.25, 0, 0.15], [659.25, 0.14, 0.15], [783.99, 0.28, 0.15], [1046.5, 0.42, 0.4]]
  };

  function ensureAudio() {
    if (!state || !state.sound) {
      return null;
    }
    var Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) {
      return null;
    }
    try {
      if (!audioContext) {
        audioContext = new Context();
      }
      if (audioContext.state === 'suspended' && audioContext.resume) {
        audioContext.resume();
      }
    } catch (error) {
      return null;
    }
    return audioContext;
  }

  function playSound(name) {
    var context = ensureAudio();
    if (!context) {
      return;
    }
    var notes = SOUND_NOTES[name];
    if (!notes) {
      return;
    }
    try {
      var now = context.currentTime;
      for (var i = 0; i < notes.length; i += 1) {
        var note = notes[i];
        var oscillator = context.createOscillator();
        var gain = context.createGain();
        var start = now + note[1];
        var duration = note[2];
        oscillator.type = name === 'wrong' ? 'triangle' : 'sine';
        oscillator.frequency.setValueAtTime(note[0], start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.045, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + duration + 0.03);
      }
    } catch (error) {
      /* Звук не критичен для игры. */
    }
  }

  /* ------------------------------------------------------------------
     Сохранение прогресса
     ------------------------------------------------------------------ */

  function readSave() {
    var raw;
    try {
      raw = window.localStorage.getItem(Engine.SAVE_KEY);
    } catch (error) {
      storageAvailable = false;
      return null;
    }
    if (!raw) {
      return null;
    }
    try {
      var loaded = Engine.deserialize(raw);
      if (loaded) {
        storageAvailable = true;
      }
      return loaded;
    } catch (error) {
      return null;
    }
  }

  function persist() {
    try {
      window.localStorage.setItem(Engine.SAVE_KEY, Engine.serialize(state));
      storageAvailable = true;
      return true;
    } catch (error) {
      storageAvailable = false;
      return false;
    }
  }

  function notifyStorageError() {
    if (storageErrorShown) {
      return;
    }
    storageErrorShown = true;
    showToast(ui.storageError, 7000);
  }

  function saveAfterAction() {
    if (persist()) {
      showToast(ui.toasts.saved, 1600);
    } else {
      notifyStorageError();
    }
  }

  function clearSave() {
    try {
      window.localStorage.removeItem(Engine.SAVE_KEY);
    } catch (error) {
      storageAvailable = false;
    }
  }

  /* ------------------------------------------------------------------
     Тосты
     ------------------------------------------------------------------ */

  function showToast(message, duration) {
    if (!el.toastRegion) {
      return;
    }
    var toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    el.toastRegion.textContent = '';
    el.toastRegion.appendChild(toast);
    if (toastTimeout) {
      window.clearTimeout(toastTimeout);
    }
    toastTimeout = window.setTimeout(function () {
      if (toast.parentNode === el.toastRegion) {
        el.toastRegion.removeChild(toast);
      }
      toastTimeout = null;
    }, duration || 2200);
  }

  /* ------------------------------------------------------------------
     Отрисовка экранов
     ------------------------------------------------------------------ */

  function starMarkup(earned, index) {
    return '<svg class="star' + (earned ? ' star--earned' : '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false" style="animation-delay:' +
      (index * 0.12) + 's"><path d="' + STAR_PATH + '"/></svg>';
  }

  function factCard(fact, lockedLabel) {
    if (lockedLabel) {
      return '<li class="fact-card fact-card--locked">' +
        '<span class="fact-card__year">' + esc(fact.year) + '</span>' +
        '<h3 class="fact-card__title">' + esc(fact.title) + '</h3>' +
        '<p class="fact-card__locked">' + esc(lockedLabel) + '</p>' +
        '</li>';
    }
    return '<li class="fact-card">' +
      '<span class="fact-card__year">' + esc(fact.year) + '</span>' +
      '<h3 class="fact-card__title">' + esc(fact.title) + '</h3>' +
      '<p class="fact-card__text">' + esc(fact.text) + '</p>' +
      '</li>';
  }

  function feedbackHtml(kind, correct, title, text, explain) {
    var html = '<div class="feedback" data-correct="' + (correct ? 'true' : 'false') + '" data-feedback="' + kind +
      '" role="status" aria-live="polite">' +
      '<p class="feedback__title" tabindex="-1">' + esc(title) + '</p>';
    if (text) {
      html += '<p class="feedback__text">' + esc(text) + '</p>';
    }
    if (explain) {
      html += '<p class="feedback__explain">' + esc(explain) + '</p>';
    }
    return html + '</div>';
  }

  function optionKey(value) {
    return '<span class="option__key" aria-hidden="true">' + value + '</span>';
  }

  function decisionOptionsHtml(chapter, answered) {
    var order = shuffledOrder(chapter.id + ':decision', chapter.decision.options.length);
    var items = '';
    order.forEach(function (sourceIndex, displayIndex) {
      var option = chapter.decision.options[sourceIndex];
      var classes = 'option';
      var key = String(displayIndex + 1);
      var attrs = '';
      var dataAttrs = ' data-option-id="' + esc(option.id) + '" data-option-index="' + sourceIndex + '"';
      if (answered) {
        if (option.correct) {
          classes += ' is-correct';
          key = '✓';
        } else if (state.decision && state.decision.optionId === option.id) {
          classes += ' is-wrong';
          key = '✕';
        }
        attrs = ' aria-disabled="true"' + dataAttrs;
      } else {
        attrs = ' data-action="option"' + dataAttrs;
      }
      items += '<li class="options__item"><button type="button" class="' + classes + '"' + attrs + '>' +
        optionKey(key) +
        '<span class="option__text">' + esc(option.text) + '</span></button></li>';
    });
    return '<ul class="options" aria-label="' + esc(ui.chapter.decisionButton) + '">' + items + '</ul>';
  }

  function quizOptionsHtml(chapter, answered) {
    var order = shuffledOrder(chapter.id + ':quiz', chapter.quiz.options.length);
    var items = '';
    order.forEach(function (sourceIndex, displayIndex) {
      var option = chapter.quiz.options[sourceIndex];
      var classes = 'option';
      var key = String(displayIndex + 1);
      var attrs = '';
      var dataAttrs = ' data-option-id="' + OPTION_LETTERS[sourceIndex] + '" data-option-index="' + sourceIndex + '"';
      if (answered) {
        if (option.correct) {
          classes += ' is-correct';
          key = '✓';
        } else if (state.quiz && state.quiz.index === sourceIndex) {
          classes += ' is-wrong';
          key = '✕';
        }
        attrs = ' aria-disabled="true"' + dataAttrs;
      } else {
        attrs = ' data-action="option"' + dataAttrs;
      }
      items += '<li class="options__item"><button type="button" class="' + classes + '"' + attrs + '>' +
        optionKey(key) +
        '<span class="option__text">' + esc(option.text) + '</span></button></li>';
    });
    return '<ul class="options">' + items + '</ul>';
  }

  function screenStart() {
    var started = state.started && !state.finished;
    var actions;
    if (state.finished) {
      actions = '<button type="button" class="btn btn--primary btn--wide" data-action="view-final">' + esc(ui.start.buttonViewFinal) + '</button>' +
        '<button type="button" class="btn btn--ghost btn--wide" data-action="restart">' + esc(ui.start.buttonRestart) + '</button>';
    } else if (started) {
      var chapterNumber = Engine.progress(state).chapterNumber;
      actions = '<button type="button" class="btn btn--primary btn--wide" data-action="continue">' +
        '<span class="btn__label">' + esc(ui.start.buttonContinue) + '</span>' +
        '<span class="btn__hint">' + esc(fmt(ui.start.continueCaption, { n: chapterNumber })) + '</span>' +
        '</button>' +
        '<button type="button" class="btn btn--ghost btn--wide" data-action="restart">' + esc(ui.start.buttonRestart) + '</button>';
    } else {
      actions = '<button type="button" class="btn btn--primary btn--wide" data-action="start">' + esc(ui.start.buttonStart) + '</button>';
    }
    return '<section class="view start">' +
      '<div class="start__main">' +
      '<p class="kicker">' + esc('Образовательный проект · ' + data.meta.period) + '</p>' +
      '<h1 class="start__title" data-screen-heading tabindex="-1">' + esc(data.meta.title) + '</h1>' +
      '<p class="start__subtitle">' + esc(data.meta.subtitle) + '</p>' +
      '<p class="start__desc">' + esc(data.meta.description) + '</p>' +
      '<ul class="badges">' + ui.start.badges.map(function (badge) {
        return '<li>' + esc(badge) + '</li>';
      }).join('') + '</ul>' +
      '<div class="start__actions">' + actions + '</div>' +
      '<div class="start__links">' +
      '<button type="button" class="link-button" data-action="open-about">' + esc(ui.start.aboutLink) + '</button>' +
      '<button type="button" class="link-button" data-action="open-encyclopedia">' + esc(ui.start.encyclopediaLink) + '</button>' +
      '</div>' +
      '</div>' +
      '<div class="start__art">' + artSvg('prologue') + '</div>' +
      '</section>';
  }

  function screenPrologue() {
    return '<section class="view prologue">' +
      '<header class="prologue__head">' +
      '<p class="kicker">' + esc(data.prologue.kicker) + '</p>' +
      '<h1 data-screen-heading tabindex="-1">' + esc(data.prologue.title) + '</h1>' +
      '</header>' +
      artSvg('prologue') +
      '<div class="prose">' + paragraphs(data.prologue.paragraphs) + '</div>' +
      quoteHtml(data.prologue.quote) +
      '<div class="chapter__actions">' +
      '<button type="button" class="btn btn--primary btn--wide" data-action="prologue-next">' + esc(ui.prologue.next) + '</button>' +
      '</div>' +
      '</section>';
  }

  function screenChapter() {
    var chapter = data.chapters[state.chapter];
    if (!chapter) {
      view = 'final';
      return screenFinal();
    }
    var decisionAnswered = state.decision !== null;
    var quizAnswered = state.quiz !== null;
    var decisionOption = null;
    if (decisionAnswered) {
      for (var i = 0; i < chapter.decision.options.length; i += 1) {
        if (chapter.decision.options[i].id === state.decision.optionId) {
          decisionOption = chapter.decision.options[i];
          break;
        }
      }
    }
    var html = '<section class="view chapter">' +
      '<header class="chapter__head">' +
      '<p class="kicker">' + esc(fmt(ui.chapter.kicker, { n: chapter.number })) + '</p>' +
      '<h1 class="chapter__title" data-screen-heading tabindex="-1">' + esc(chapter.title) + '</h1>' +
      '<p class="chapter__meta"><span>' + esc(chapter.years) + '</span><span>' + esc(chapter.dates) + '</span><span>' + esc(chapter.place) + '</span></p>' +
      '</header>' +
      artSvg(chapter.id) +
      '<div class="prose">' + paragraphs(chapter.intro) + '</div>' +
      quoteHtml(chapter.quote) +
      '<section class="card" aria-labelledby="decision-title">' +
      '<h2 class="card__title" id="decision-title">' + esc(ui.chapter.decisionTitle) + '</h2>' +
      '<p class="card__lead">' + esc(chapter.decision.prompt) + '</p>' +
      decisionOptionsHtml(chapter, decisionAnswered);

    if (decisionAnswered && decisionOption) {
      html += feedbackHtml(
        'decision',
        state.decision.correct === true,
        state.decision.correct ? ui.chapter.correct : ui.chapter.wrong,
        decisionOption.feedback,
        chapter.decision.explain
      );
      if (!quizAnswered) {
        html += '<div class="card__actions">' +
          '<button type="button" class="btn btn--primary" data-action="next-quiz">' + esc(ui.chapter.nextQuiz) + '</button>' +
          '</div>';
      }
    }
    html += '</section>';

    if (decisionAnswered) {
      html += '<section class="card quiz-section" aria-labelledby="quiz-title">' +
        '<h2 class="card__title" id="quiz-title" tabindex="-1">' + esc(ui.chapter.quizTitle) + '</h2>' +
        '<p class="card__lead">' + esc(chapter.quiz.question) + '</p>' +
        quizOptionsHtml(chapter, quizAnswered);
      if (quizAnswered) {
        html += feedbackHtml(
          'quiz',
          state.quiz.correct === true,
          state.quiz.correct ? ui.chapter.quizCorrect : ui.chapter.quizWrong,
          chapter.quiz.explain,
          ''
        );
        html += '<div class="card__actions">' +
          '<button type="button" class="btn btn--primary" data-action="finish-chapter">' + esc(ui.chapter.finishChapter) + '</button>' +
          '</div>';
      }
      html += '</section>';
    }

    html += '</section>';
    return html;
  }

  function screenResult() {
    var chapterIndex = Math.max(0, state.chapter - 1);
    var chapter = data.chapters[chapterIndex];
    var starsCount = state.chapterStars[chapterIndex] || 1;
    var chapterFacts = chapter ? chapter.facts : [];
    var stars = '';
    for (var i = 0; i < 3; i += 1) {
      stars += starMarkup(i < starsCount, i);
    }
    var nextLabel = state.finished ? ui.result.toParade : ui.result.nextChapter;
    return '<section class="view result">' +
      '<header class="result__hero">' +
      '<p class="kicker">' + esc(fmt(ui.chapter.kicker, { n: chapter ? chapter.number : state.chapter })) + '</p>' +
      '<h1 class="result__title" data-screen-heading tabindex="-1">' + esc(ui.result.title) + '</h1>' +
      '<p class="result__chapter">' + (chapter ? esc(chapter.title) : '') + '</p>' +
      '<div class="stars-row" role="img" aria-label="' + esc(fmt(ui.result.stars, { n: starsCount })) + '">' + stars + '</div>' +
      '<p class="result__stars-label">' + esc(fmt(ui.result.stars, { n: starsCount })) + '</p>' +
      '</header>' +
      '<ul class="stats">' +
      '<li class="stat">' +
      '<span class="stat__value">' + String(state.spirit) + '</span>' +
      '<span class="stat__label">' + esc(ui.result.spirit) + '</span>' +
      '<div class="spirit-meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + String(state.spirit) + '" aria-label="' + esc(ui.result.spirit) + '">' +
      '<span class="spirit-meter__fill" style="width:' + String(state.spirit) + '%"></span>' +
      '</div>' +
      '</li>' +
      '<li class="stat">' +
      '<span class="stat__value">' + String(state.unlocked.length) + '</span>' +
      '<span class="stat__label">Открыто фактов</span>' +
      '</li>' +
      '</ul>' +
      '<section class="result__facts">' +
      '<h2>' + esc(fmt(ui.result.facts, { x: state.unlocked.length })) + '</h2>' +
      '<ul class="facts-grid">' + chapterFacts.map(function (fact) {
        return factCard(fact);
      }).join('') + '</ul>' +
      '</section>' +
      '<div class="chapter__actions">' +
      '<button type="button" class="btn btn--primary btn--wide" data-action="next-chapter">' + esc(nextLabel) + '</button>' +
      '</div>' +
      '</section>';
  }

  function screenFinal() {
    var rank = Engine.rankForStars(state.stars);
    var rankText = fmt(ui.finale.rank, {});
    return '<section class="view final">' +
      '<header class="final__hero">' +
      '<h1 class="final__title" data-screen-heading tabindex="-1">' + esc(ui.finale.title) + '</h1>' +
      '<p class="final__date">' + esc(ui.finale.date) + '</p>' +
      '</header>' +
      artSvg('finale') +
      '<div class="rank-card">' +
      '<p class="rank-card__label">' + esc(rankText) + '</p>' +
      '<h2 class="rank-card__title">' + esc(rank.title) + '</h2>' +
      '<p class="rank-card__text">' + esc(rank.text) + '</p>' +
      '</div>' +
      '<ul class="stats">' +
      '<li class="stat"><span class="stat__value">' + String(state.stars) + ' / ' + Engine.MAX_STARS + '</span><span class="stat__label">' + esc(ui.finale.stars) + '</span></li>' +
      '<li class="stat"><span class="stat__value">' + String(state.spirit) + '</span><span class="stat__label">' + esc(ui.finale.spirit) + '</span></li>' +
      '<li class="stat"><span class="stat__value">' + String(state.unlocked.length) + ' / ' + Engine.FACTS_TOTAL + '</span><span class="stat__label">' + esc(ui.finale.facts) + '</span></li>' +
      '</ul>' +
      '<div class="prose">' + paragraphs(data.finale.paragraphs) + '</div>' +
      quoteHtml(data.finale.quote) +
      '<p class="final__tagline">' + esc(data.meta.tagline) + '</p>' +
      '<div class="final__actions">' +
      '<button type="button" class="btn btn--primary" data-action="open-encyclopedia">' + esc(ui.finale.encyclopedia) + '</button>' +
      '<button type="button" class="btn btn--ghost" data-action="share">' + esc(ui.finale.share) + '</button>' +
      '<button type="button" class="btn btn--ghost" data-action="restart">' + esc(ui.finale.restart) + '</button>' +
      '</div>' +
      '</section>';
  }

  var SCREENS = {
    start: screenStart,
    prologue: screenPrologue,
    chapter: screenChapter,
    result: screenResult,
    final: screenFinal
  };

  function renderSound() {
    if (!el.soundButton) {
      return;
    }
    var on = state.sound !== false;
    /* aria-pressed описывает нажатое состояние «звук включён». */
    el.soundButton.setAttribute('aria-pressed', on ? 'true' : 'false');
    el.soundButton.setAttribute('aria-label', on ? 'Звук включён' : 'Звук выключен');
    el.soundButton.setAttribute('title', on ? 'Звук включён' : 'Звук выключен');
    var icon = el.soundButton.querySelector('.sound-toggle__icon');
    if (icon) {
      icon.innerHTML = on ? SOUND_ON_ICON : SOUND_OFF_ICON;
    }
  }

  function renderProgress() {
    if (!el.progress) {
      return;
    }
    var done = Math.min(state.chapter, Engine.CHAPTER_COUNT);
    var segments = el.progress.querySelectorAll('.progress-rail__seg');
    for (var i = 0; i < segments.length; i += 1) {
      var segment = segments[i];
      segment.classList.toggle('is-done', i < done);
      segment.classList.toggle('is-current', i === done && done < Engine.CHAPTER_COUNT);
      segment.setAttribute('aria-hidden', 'true');
    }
    el.progress.setAttribute('aria-valuenow', String(done));
    el.progress.setAttribute('aria-label', 'Пройдено глав: ' + done + ' из ' + Engine.CHAPTER_COUNT);
  }

  function focusHeading() {
    var heading = el.screen.querySelector('[data-screen-heading]');
    if (heading) {
      heading.focus({ preventScroll: true });
    }
    window.scrollTo(0, 0);
  }

  function focusFeedback(kind) {
    var panel = el.screen.querySelector('[data-feedback="' + kind + '"]');
    if (!panel) {
      focusHeading();
      return;
    }
    var title = panel.querySelector('.feedback__title');
    if (title) {
      title.focus({ preventScroll: true });
    }
    scrollToElement(panel, 'center');
  }

  function focusQuiz() {
    var title = document.getElementById('quiz-title');
    if (!title) {
      return;
    }
    scrollToElement(title, 'start');
    title.focus({ preventScroll: true });
  }

  function renderScreen(focusMode) {
    var builder = SCREENS[view] || screenStart;
    el.screen.innerHTML = builder();
    el.screen.setAttribute('data-screen', view);
    renderProgress();
    renderSound();
    if (focusMode === 'heading') {
      focusHeading();
    } else if (focusMode === 'feedback-decision') {
      focusFeedback('decision');
    } else if (focusMode === 'feedback-quiz') {
      focusFeedback('quiz');
    } else if (focusMode === 'quiz') {
      focusQuiz();
    }
  }

  /* ------------------------------------------------------------------
     Модальные окна
     ------------------------------------------------------------------ */

  function modalShell(title, subtitle, body) {
    var subtitleHtml = subtitle ? '<p class="modal__subtitle">' + esc(subtitle) + '</p>' : '';
    return '<div class="modal-backdrop" data-modal-backdrop="true">' +
      '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabindex="-1">' +
      '<div class="modal__head">' +
      '<div><h2 class="modal__title" id="modal-title">' + esc(title) + '</h2>' + subtitleHtml + '</div>' +
      '<button type="button" class="modal__close" data-action="close-modal" aria-label="Закрыть окно">×</button>' +
      '</div>' +
      '<div class="modal__body">' + body + '</div>' +
      '</div>' +
      '</div>';
  }

  function aboutModalHtml() {
    var about = data.meta.about;
    var sources = data.meta.sources.map(function (source) {
      if (source.url) {
        return '<li>' + esc(source.title) + ' — <a href="' + esc(source.url) + '" target="_blank" rel="noopener noreferrer">' + esc(source.url) + '</a></li>';
      }
      return '<li>' + esc(source.title) + '</li>';
    }).join('');
    var body = '<p>' + esc(about.p) + '</p>' +
      '<h3>' + esc(ui.about.howToTitle) + '</h3>' +
      '<p>' + esc(about.howTo) + '</p>' +
      '<h3>Для чего</h3>' +
      '<p>' + esc(about.purpose) + '</p>' +
      '<h3>' + esc(ui.about.techTitle) + '</h3>' +
      '<p>' + esc(about.tech) + '</p>' +
      '<h3>' + esc(ui.about.authorTitle) + '</h3>' +
      '<p>' + esc(about.author) + '</p>' +
      '<p class="about__disclaimer">' + esc(about.disclaimer) + '</p>' +
      '<h3 id="modal-sources" tabindex="-1">' + esc(ui.about.sourcesTitle) + '</h3>' +
      '<ol class="sources">' + sources + '</ol>';
    return modalShell(ui.about.title, '', body);
  }

  function allEncyclopediaFacts() {
    var items = [];
    data.prologue.facts.forEach(function (fact) {
      items.push({ fact: fact, lockedLabel: ui.encyclopedia.lockedPrologue });
    });
    data.chapters.forEach(function (chapter) {
      chapter.facts.forEach(function (fact) {
        items.push({ fact: fact, lockedLabel: fmt(ui.encyclopedia.lockedChapter, { n: chapter.number }) });
      });
    });
    data.finale.facts.forEach(function (fact) {
      items.push({ fact: fact, lockedLabel: ui.encyclopedia.lockedFinale });
    });
    return items;
  }

  function encyclopediaListHtml() {
    var items = allEncyclopediaFacts().filter(function (item) {
      return encyclopediaFilter === 'all' || String(item.fact.year) === encyclopediaFilter;
    });
    if (!items.length) {
      return '<p class="encyclopedia__empty">Фактов за этот год пока нет.</p>';
    }
    return '<ul class="facts-grid">' + items.map(function (item) {
      var opened = state.unlocked.indexOf(item.fact.id) !== -1;
      return factCard(item.fact, opened ? null : item.lockedLabel);
    }).join('') + '</ul>';
  }

  function encyclopediaFiltersHtml() {
    return FILTER_YEARS.map(function (year) {
      var selected = encyclopediaFilter === year;
      var label = year === 'all' ? ui.encyclopedia.filterAll : year;
      return '<button type="button" class="filter" data-filter="' + year + '" aria-pressed="' + (selected ? 'true' : 'false') + '">' + esc(label) + '</button>';
    }).join('');
  }

  function encyclopediaModalHtml() {
    var body = '<p class="encyclopedia__counter">' + esc(fmt(ui.encyclopedia.counter, { x: state.unlocked.length })) + '</p>' +
      '<div class="filters" role="group" aria-label="Фильтр по годам">' + encyclopediaFiltersHtml() + '</div>' +
      '<div data-facts-list="true">' + encyclopediaListHtml() + '</div>';
    return modalShell(ui.encyclopedia.title, ui.encyclopedia.subtitle, body);
  }

  function restartModalHtml() {
    var body = '<p>' + esc(ui.reset.text) + '</p>' +
      '<div class="modal__actions">' +
      '<button type="button" class="btn btn--primary" data-action="confirm-restart">' + esc(ui.reset.confirm) + '</button>' +
      '<button type="button" class="btn btn--ghost" data-action="close-modal">' + esc(ui.reset.cancel) + '</button>' +
      '</div>';
    return modalShell(ui.reset.title, '', body);
  }

  function openModal(kind, trigger, sectionId) {
    if (activeModal) {
      return;
    }
    activeModal = kind;
    modalTrigger = trigger || document.activeElement;
    if (kind === 'encyclopedia') {
      encyclopediaFilter = 'all';
    }
    var html;
    if (kind === 'about') {
      html = aboutModalHtml();
    } else if (kind === 'encyclopedia') {
      html = encyclopediaModalHtml();
    } else {
      html = restartModalHtml();
    }
    el.modalRoot.innerHTML = html;
    document.body.classList.add('is-locked');
    var dialog = el.modalRoot.querySelector('.modal');
    if (dialog) {
      dialog.focus({ preventScroll: true });
      dialog.scrollTop = 0;
    }
    if (sectionId) {
      window.setTimeout(function () {
        var target = document.getElementById(sectionId);
        if (target && el.modalRoot.contains(target)) {
          target.focus({ preventScroll: true });
          scrollToElement(target, 'start');
        }
      }, 60);
    }
  }

  function closeModal() {
    if (!activeModal) {
      return;
    }
    var trigger = modalTrigger;
    activeModal = null;
    modalTrigger = null;
    el.modalRoot.innerHTML = '';
    document.body.classList.remove('is-locked');
    if (trigger && document.contains(trigger) && typeof trigger.focus === 'function') {
      trigger.focus({ preventScroll: true });
    }
  }

  function modalFocusables(dialog) {
    var selector = 'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])';
    var nodes = dialog.querySelectorAll(selector);
    var result = [];
    for (var i = 0; i < nodes.length; i += 1) {
      if (nodes[i].getClientRects().length > 0) {
        result.push(nodes[i]);
      }
    }
    return result;
  }

  function onModalKeydown(event) {
    if (!activeModal) {
      return;
    }
    var dialog = el.modalRoot.querySelector('.modal');
    if (!dialog) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal();
      return;
    }
    if (event.key !== 'Tab') {
      return;
    }
    var items = modalFocusables(dialog);
    if (!items.length) {
      event.preventDefault();
      dialog.focus();
      return;
    }
    var first = items[0];
    var last = items[items.length - 1];
    var active = document.activeElement;
    var outside = active === dialog || !dialog.contains(active);
    if (event.shiftKey) {
      if (outside || active === first) {
        event.preventDefault();
        last.focus();
      }
    } else if (outside || active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function applyEncyclopediaFilter(button) {
    var value = button.getAttribute('data-filter');
    if (FILTER_YEARS.indexOf(value) === -1) {
      return;
    }
    encyclopediaFilter = value;
    var filters = el.modalRoot.querySelectorAll('[data-filter]');
    for (var i = 0; i < filters.length; i += 1) {
      filters[i].setAttribute('aria-pressed', filters[i].getAttribute('data-filter') === value ? 'true' : 'false');
    }
    var list = el.modalRoot.querySelector('[data-facts-list]');
    if (list) {
      list.innerHTML = encyclopediaListHtml();
    }
  }

  /* ------------------------------------------------------------------
     Действия игрока
     ------------------------------------------------------------------ */

  function handleStart() {
    state = Engine.beginJourney(state).state;
    view = 'prologue';
    saveAfterAction();
    renderScreen('heading');
  }

  function handleContinue() {
    view = 'chapter';
    if (state.decision !== null && state.quiz !== null) {
      renderScreen('feedback-quiz');
    } else if (state.decision !== null) {
      renderScreen('quiz');
    } else {
      renderScreen('heading');
    }
  }

  function handlePrologueNext() {
    view = 'chapter';
    renderScreen('heading');
  }

  function handleDecisionOption(button) {
    var optionId = button.getAttribute('data-option-id');
    var outcome = Engine.decide(state, optionId);
    state = outcome.state;
    saveAfterAction();
    playSound(outcome.correct ? 'correct' : 'wrong');
    renderScreen('feedback-decision');
  }

  function handleQuizOption(button) {
    var index = parseInt(button.getAttribute('data-option-index'), 10);
    if (isNaN(index)) {
      return;
    }
    var outcome = Engine.answerQuiz(state, index);
    state = outcome.state;
    saveAfterAction();
    playSound(outcome.correct ? 'correct' : 'wrong');
    renderScreen('feedback-quiz');
  }

  function handleOption(button) {
    if (state.decision === null) {
      handleDecisionOption(button);
    } else if (state.quiz === null) {
      handleQuizOption(button);
    }
  }

  function handleNextQuiz() {
    focusQuiz();
  }

  function handleFinishChapter() {
    var outcome = Engine.finishChapter(state);
    state = outcome.state;
    saveAfterAction();
    playSound(state.finished ? 'victory' : 'chapter');
    view = 'result';
    renderScreen('heading');
  }

  function handleNextChapter() {
    view = state.finished ? 'final' : 'chapter';
    renderScreen('heading');
  }

  function handleRestart() {
    state = Engine.createState();
    clearSave();
    view = 'start';
    closeModal();
    renderScreen('heading');
  }

  function handleSoundToggle() {
    state = Engine.setSound(state, !state.sound);
    if (!persist()) {
      notifyStorageError();
    }
    renderSound();
    showToast(state.sound ? ui.toasts.soundOn : ui.toasts.soundOff, 1800);
    if (state.sound) {
      playSound('click');
    }
  }

  function copyLink(url) {
    function legacyCopy() {
      try {
        var area = document.createElement('textarea');
        area.value = url;
        area.setAttribute('readonly', 'readonly');
        area.style.position = 'fixed';
        area.style.top = '-1000px';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        var copied = document.execCommand && document.execCommand('copy');
        document.body.removeChild(area);
        showToast(copied ? ui.toasts.copied : ui.toasts.copyFailed);
      } catch (error) {
        showToast(ui.toasts.copyFailed);
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        showToast(ui.toasts.copied);
      }, legacyCopy);
      return;
    }
    legacyCopy();
  }

  function handleShare() {
    var url = window.location.href;
    if (navigator.share) {
      var payload = { title: data.meta.title, text: data.meta.description, url: url };
      try {
        var shared = navigator.share(payload);
        if (shared && typeof shared.then === 'function') {
          shared.then(function () {
            /* Пользователь выбрал приложение и поделился ссылкой. */
          }, function () {
            copyLink(url);
          });
          return;
        }
      } catch (error) {
        /* переходим к копированию */
      }
    }
    copyLink(url);
  }

  function handleViewFinal() {
    view = 'final';
    renderScreen('heading');
  }

  /* ------------------------------------------------------------------
     Маршрутизация кликов и клавиатуры
     ------------------------------------------------------------------ */

  var ACTIONS = {
    'start': handleStart,
    'continue': handleContinue,
    'prologue-next': handlePrologueNext,
    'option': handleOption,
    'next-quiz': handleNextQuiz,
    'finish-chapter': handleFinishChapter,
    'next-chapter': handleNextChapter,
    'open-about': function (button) {
      openModal('about', button, button.getAttribute('data-section') === 'sources' ? 'modal-sources' : null);
    },
    'open-encyclopedia': function (button) {
      openModal('encyclopedia', button);
    },
    'close-modal': function () {
      closeModal();
    },
    'restart': function (button) {
      openModal('restart', button);
    },
    'confirm-restart': function () {
      handleRestart();
    },
    'sound-toggle': function () {
      handleSoundToggle();
    },
    'share': function () {
      handleShare();
    },
    'view-final': function () {
      handleViewFinal();
    }
  };

  function onDocumentClick(event) {
    var target = event.target;
    if (!target || typeof target.closest !== 'function') {
      return;
    }
    var filter = target.closest('[data-filter]');
    if (filter && activeModal === 'encyclopedia') {
      event.preventDefault();
      applyEncyclopediaFilter(filter);
      return;
    }
    var actionEl = target.closest('[data-action]');
    if (!actionEl) {
      return;
    }
    var action = actionEl.getAttribute('data-action');
    if (activeModal && action !== 'close-modal' && action !== 'confirm-restart') {
      return;
    }
    if (actionEl.getAttribute('aria-disabled') === 'true') {
      return;
    }
    var handler = ACTIONS[action];
    if (!handler) {
      return;
    }
    event.preventDefault();
    if (action !== 'option' && action !== 'sound-toggle') {
      playSound('click');
    }
    handler(actionEl);
  }

  function onModalBackdropClick(event) {
    var target = event.target;
    if (target && target.getAttribute && target.getAttribute('data-modal-backdrop') === 'true') {
      closeModal();
    }
  }

  function boot() {
    var saved = readSave();
    state = saved || Engine.createState();
    renderSound();
    renderProgress();
    view = state.finished ? 'final' : 'start';
    renderScreen(null);
  }

  document.addEventListener('click', onDocumentClick);
  document.addEventListener('keydown', onModalKeydown);
  el.modalRoot.addEventListener('click', onModalBackdropClick);

  boot();
}());
