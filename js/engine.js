// Übungslogik: Lektionstexte (Geführt, Häufige Wörter, Eigener Text, Zahlen),
// Tippen mit den Tippmodi aus den Einstellungen, Messung je Taste,
// Fokus-Buchstabe, Freischalten, Tempo und Punkte.

const Engine = (function () {
  const DATA = window.TIPPTAINER_DATA;
  const STATS = window.TIPPTAINER_STATS;

  // ---------------------------------------------------------------------------
  // Hilfen
  // ---------------------------------------------------------------------------
  const rand = (n) => Math.floor(Math.random() * n);
  const pickAny = (list) => list[rand(list.length)];
  // Listen sind nach Häufigkeit sortiert: Zufallszahl hoch 2 → vordere Plätze öfter.
  const pickFrequent = (list) => list[Math.floor(Math.pow(Math.random(), 2) * list.length)];

  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  function lessonLength(settings, cfg) {
    return cfg.lessonChars + Math.round(settings['lesson.length'] * cfg.extraLessonChars);
  }

  // Wörter sammeln, bis die Textlänge erreicht ist; „Wörter wiederholen“ eingerechnet.
  function collectWords(nextWord, targetLen, repeat) {
    const words = [];
    let len = 0, guard = 0;
    while (len < targetLen && guard < 500) {
      guard++;
      const w = nextWord(words);
      if (!w) break;
      if (repeat === 1 && words[words.length - 1] === w) continue;   // keine direkte Wiederholung
      for (let r = 0; r < repeat; r++) words.push(w);
      len += (w.length + 1) * repeat;
    }
    return words;
  }

  // Großbuchstaben und Satzzeichen nach den Einstellungen einstreuen (je gewähltem Wort,
  // damit Wiederholungen gleich bleiben).
  const PUNCT = ['.', ',', ',', '?', '!', ':', ';'];
  function mangled(nextWord, settings) {
    const pCap = settings['lesson.capitals'], pPunct = settings['lesson.punctuators'];
    const nouns = DATA.langOf(settings) === 'de' && settings['lesson.nounsCapitalized'] && window.TIPPTAINER_NOUNS;
    return (words) => {
      let w = nextWord(words);
      if (!w) return w;
      if ((nouns && nouns.has(w)) || Math.random() < pCap) w = w[0].toUpperCase() + w.slice(1);
      if (Math.random() < pPunct) w += pickAny(PUNCT);
      return w;
    };
  }

  // ---------------------------------------------------------------------------
  // Erzeugte Wörter (nur für „Natürliche Wörter bevorzugen“ = aus oder wenn es mit
  // den freigeschalteten Buchstaben zu wenige echte Wörter gibt). Trigramm-Modell
  // aus der Wortliste der Übungssprache; '^' = Wortanfang, '$' = Wortende.
  // ---------------------------------------------------------------------------
  const MODELS = new Map();   // Wortliste → Modell
  function model(wordList) {
    if (MODELS.has(wordList)) return MODELS.get(wordList);
    const tri = new Map(), bi = new Map();
    const add = (map, key, ch) => {
      let m = map.get(key);
      if (!m) { m = new Map(); map.set(key, m); }
      m.set(ch, (m.get(ch) || 0) + 1);
    };
    for (const w of wordList) {
      const s = ['^', '^', ...w, '$'];
      for (let i = 2; i < s.length; i++) { add(tri, s[i - 2] + s[i - 1], s[i]); add(bi, s[i - 1], s[i]); }
    }
    MODELS.set(wordList, { tri, bi });
    return MODELS.get(wordList);
  }

  function pickWeighted(entries) {
    let total = 0;
    for (const [, w] of entries) total += w;
    if (total <= 0) return null;
    let r = Math.random() * total;
    for (const [ch, w] of entries) { r -= w; if (r < 0) return ch; }
    return entries[entries.length - 1][0];
  }

  function pseudoWord(allowed, focus, wordList) {
    const MIN = 3, MAX = 8, M = model(wordList);
    for (let attempt = 0; attempt < 30; attempt++) {
      let p2 = '^', p1 = '^', word = '';
      while (true) {
        const collect = (counts) => {
          const out = [];
          if (counts) for (const [ch, n] of counts) {
            if (ch === '$') { if (word.length >= MIN) out.push([ch, n * (word.length >= MAX - 1 ? 4 : 1)]); }
            else if (allowed.has(ch) && word.length < MAX) out.push([ch, ch === focus ? n * 3 : n]);
          }
          return out;
        };
        let c = collect(M.tri.get(p2 + p1));
        if (c.length === 0) c = collect(M.bi.get(p1));
        const ch = pickWeighted(c);
        if (ch === null || ch === '$') break;
        word += ch; p2 = p1; p1 = ch;
      }
      if (word.length >= MIN && (!focus || word.includes(focus) || attempt > 20)) return word;
    }
    const letters = [...allowed];
    let w = focus || '';
    while (w.length < MIN) w += pickAny(letters);
    return w;
  }

  // ---------------------------------------------------------------------------
  // Fokus und Freischaltung (geführte Lektion)
  // ---------------------------------------------------------------------------
  function targetCpm(settings) { return settings['lesson.targetSpeed']; }

  // Freigeschaltete Buchstaben, die es auf der gewählten Belegung gibt
  function activeChars(stats, settings) {
    const set = new Set(DATA.unlockOrder(settings));
    return stats.unlockedChars.filter(c => set.has(c));
  }

  // Fokus = schwächste freigeschaltete Taste; bei Gleichstand die zuletzt freigeschaltete.
  // Sind alle Buchstaben frei und im Ziel, wechselt der Fokus zufällig unter den 5 langsamsten Tasten
  // (sonst bliebe er wegen des Gleichstands dauerhaft auf dem zuletzt freigeschalteten Buchstaben).
  function focusChar(stats, settings) {
    let best = null, bestConf = Infinity;
    const active = activeChars(stats, settings);
    for (const ch of active) {
      const c = STATS.keyConfidence(stats, ch, targetCpm(settings));
      if (c <= bestConf) { best = ch; bestConf = c; }
    }
    if (bestConf >= 1 && allUnlocked(stats, settings)) {
      const slow = active.slice().sort((a, b) => STATS.keyCpm(stats.keys[a]) - STATS.keyCpm(stats.keys[b]));
      return pickAny(slow.slice(0, 5));
    }
    return best;
  }

  function allUnlocked(stats, settings) {
    const set = new Set(stats.unlockedChars);
    return DATA.unlockOrder(settings).every(c => set.has(c));
  }

  // Wie bei keybr: Standard = neuer Buchstabe, sobald der zuletzt freigeschaltete das Ziel
  // erreicht; „Alte Tasten mitprüfen“ = erst, wenn ALLE freigeschalteten Tasten im Ziel sind.
  function nextCharsToUnlock(stats, settings) {
    const t = targetCpm(settings);
    const active = activeChars(stats, settings);
    const keys = settings['lesson.guided.recoverKeys'] ? active : active.slice(-1);
    if (keys.length === 0 || !keys.every(ch => STATS.keyConfidence(stats, ch, t) >= 1)) return [];
    const unlocked = new Set(stats.unlockedChars);
    const next = DATA.unlockOrder(settings, settings['lesson.guided.keyboardOrder']).find(c => !unlocked.has(c));
    return next ? [next] : [];
  }

  // Anzahl Buchstaben, die mindestens frei sein müssen (Start + „Mehr Buchstaben freischalten“).
  function minUnlocked(settings) {
    const total = DATA.unlockOrder(settings).length, start = DATA.START_UNLOCK_COUNT;
    return start + Math.round(settings['lesson.guided.alphabetSize'] * (total - start));
  }

  // Sicherstellen, dass die ersten N Buchstaben der gewählten Reihenfolge frei sind.
  function ensureUnlocked(stats, settings) {
    const order = DATA.unlockOrder(settings, settings['lesson.guided.keyboardOrder']);
    let changed = false;
    for (const ch of order.slice(0, minUnlocked(settings))) {
      if (!stats.unlockedChars.includes(ch)) { stats.unlockedChars.push(ch); changed = true; }
    }
    return changed;
  }

  // ---------------------------------------------------------------------------
  // Lektionstexte
  // ---------------------------------------------------------------------------
  // Abwechslung, wenn alle Buchstaben frei sind: Wörter der letzten Lektionen (nur im Speicher,
  // gilt bis zum Neustart) und je Fokus-Buchstabe ein gemischter Stapel, der erst ganz durchläuft.
  const recentLessons = [];       // je Lektion ein Set der verwendeten Wörter
  const focusBags = new Map();    // Übungssprache, Belegung und Fokus-Buchstabe → noch nicht verwendete Fokus-Wörter

  function rotatingWords(stats, settings, cfg, focus, real) {
    const recent = new Set(recentLessons.flatMap(s => [...s]));
    const used = new Set();
    const fresh = (w) => !used.has(w) && !recent.has(w);
    const pickFlat = (list) => list[Math.floor(Math.pow(Math.random(), cfg.freqBiasAll) * list.length)];
    const bagKey = [DATA.langOf(settings), DATA.layoutOf(settings), focus].join('|');
    const fromBag = () => {
      let bag = focusBags.get(bagKey);
      for (let tries = 0; tries < 2; tries++) {
        if (!bag || bag.length === 0) { bag = shuffle(real.filter(w => w.includes(focus))); focusBags.set(bagKey, bag); }
        while (bag.length > 0) { const w = bag.pop(); if (!used.has(w)) return w; }
      }
      return null;
    };
    const next = () => {
      let w = focus && Math.random() < cfg.focusShareAll ? fromBag() : null;
      if (!w) {
        w = pickFlat(real);
        for (let i = 0; i < 30 && !fresh(w); i++) w = pickFlat(real);
      }
      used.add(w);
      return w;
    };
    const words = collectWords(mangled(next, settings), lessonLength(settings, cfg), settings['lesson.repeatWords']);
    recentLessons.push(used);
    while (recentLessons.length > cfg.recentLessons) recentLessons.shift();
    return words;
  }

  function guidedWords(stats, settings, cfg, focus) {
    if (settings['lesson.guided.naturalWords'] && allUnlocked(stats, settings)) {
      const real = DATA.getLessonWords(stats.unlockedChars, settings);
      if (real.length >= cfg.minRealWords) return rotatingWords(stats, settings, cfg, focus, real);
    }
    const allowed = new Set(activeChars(stats, settings));
    const natural = settings['lesson.guided.naturalWords'];
    const real = DATA.getLessonWords(stats.unlockedChars, settings);
    const realFocus = focus ? real.filter(w => w.includes(focus)) : [];
    // Anteil echter Wörter: voll, wenn genug vorhanden; sonst anteilig mit erzeugten auffüllen.
    const realShare = !natural || real.length === 0 ? 0 : Math.min(1, real.length / cfg.minRealWords);
    const used = new Set();
    const next = () => {
      const wantFocus = focus && Math.random() < cfg.focusShare;
      let w;
      if (Math.random() < realShare) {
        const pool = wantFocus && realFocus.length > 0 ? realFocus : real;
        w = pickFrequent(pool);
        for (let i = 0; i < 10 && used.has(w); i++) w = pickFrequent(pool);
      } else {
        w = pseudoWord(allowed, wantFocus ? focus : null, DATA.allWords(settings));
      }
      used.add(w);
      return w;
    };
    return collectWords(mangled(next, settings), lessonLength(settings, cfg), settings['lesson.repeatWords']);
  }

  function wordListWords(settings, cfg) {
    let pool = DATA.allWords(settings).slice(0, settings['lesson.wordList.wordListSize']);
    if (settings['lesson.wordList.longWordsOnly']) {
      const long = pool.filter(w => w.length >= 6);
      if (long.length > 0) pool = long;
    }
    return collectWords(mangled(() => pickAny(pool), settings), lessonLength(settings, cfg), settings['lesson.repeatWords']);
  }

  // Eigenen Text aufbereiten (Satzzeichen entfernen, klein schreiben).
  function customTextWords(settings) {
    let t = settings['lesson.customText.content'] || '';
    if (settings['lesson.customText.lettersOnly']) {
      // Englisch: Apostroph im Wort bleibt (don't), in der Form, die auf der Tastatur liegt
      t = DATA.langOf(settings) === 'en'
        ? t.replace(/(?<=\p{L})['’](?=\p{L})/gu, "'").replace(/(?<!\p{L})'|'(?!\p{L})|[^\p{L}\s']/gu, ' ')
        : t.replace(/[^\p{L}\s]/gu, ' ');
    }
    if (settings['lesson.customText.lowercase']) t = t.toLowerCase();
    return t.split(/\s+/).filter(Boolean);
  }

  // Eigener Text: der Reihe nach (ab Position pos) oder gemischt.
  function customWords(settings, cfg, pos) {
    const all = customTextWords(settings);
    if (all.length === 0) return { words: T('bitte eigenen text eingeben').split(' '), nextPos: 0 };
    const target = lessonLength(settings, cfg);
    const repeat = settings['lesson.repeatWords'];
    if (settings['lesson.customText.randomize']) {
      let bag = [];
      return { words: collectWords(() => { if (bag.length === 0) bag = shuffle(all); return bag.pop(); }, target, repeat), nextPos: 0 };
    }
    let p = pos >= 0 && pos < all.length ? pos : 0;
    const words = [];
    let len = 0;
    while (len < target && words.length < all.length * repeat) {
      for (let r = 0; r < repeat; r++) words.push(all[p]);
      len += (all[p].length + 1) * repeat;
      p = (p + 1) % all.length;
      if (p === 0) break;   // Textende → nächste Lektion beginnt wieder vorne
    }
    return { words, nextPos: p };
  }

  // Zahlen; mit Benford-Gesetz ist die 1 als erste Ziffer am häufigsten (log10(1 + 1/d)).
  function numberWords(settings, cfg) {
    const benford = settings['lesson.numbers.benford'];
    const firstDigit = () => {
      if (!benford) return 1 + rand(9);
      let r = Math.random();
      for (let d = 1; d <= 9; d++) { r -= Math.log10(1 + 1 / d); if (r < 0) return d; }
      return 9;
    };
    const next = () => {
      const len = 1 + Math.min(rand(5), rand(5));   // 1–5 Stellen, kurze häufiger
      let s = String(firstDigit());
      while (s.length < len) s += String(rand(10));
      return s;
    };
    return collectWords(next, lessonLength(settings, cfg), settings['lesson.repeatWords']);
  }

  // Neue Lektion nach der gewählten Lektionsart.
  function newLesson(stats, settings, cfg, opts) {
    opts = opts || {};
    const type = settings['lesson.type'];
    let words, focus = null, nextCustomPos = opts.customPos || 0;
    if (type === 'wordlist') words = wordListWords(settings, cfg);
    else if (type === 'custom') { const r = customWords(settings, cfg, opts.customPos || 0); words = r.words; nextCustomPos = r.nextPos; }
    else if (type === 'numbers') words = numberWords(settings, cfg);
    else if (settings['lesson.guided.freeWriting']) words = rotatingWords(stats, settings, cfg, null, DATA.allWords(settings));   // Freies Schreiben: kein Fokus
    else { focus = focusChar(stats, settings); words = guidedWords(stats, settings, cfg, focus); }
    if (words.length === 0) words = ['text'];
    return lessonState(type, words, focus, nextCustomPos, cfg, DATA.alphabet(DATA.langOf(settings)));
  }

  // Dieselbe Lektion (gleicher Text, gleicher Fokus) von vorn – für die Esc-Taste.
  // Der abgebrochene Versuch wird nicht gewertet.
  function restartLesson(old) {
    return lessonState(old.type, old.words, old.focus, old.nextCustomPos, old.config, old.tracked);
  }

  function lessonState(type, words, focus, nextCustomPos, cfg, tracked) {
    const text = words.join(' ');
    const chars = [...text];
    return {
      type, text, words, chars, focus, nextCustomPos,
      marks: new Array(chars.length).fill(null),   // null | 'ok' | 'fixed' (nach Fehler richtig) | 'err'
      index: 0, typed: 0, correct: 0, errors: 0,
      currentRun: 0, maxRun: 0,
      startedAt: null, finished: false, endTime: null,
      config: cfg,
      tracked,   // Buchstaben der Übungssprache: nur sie bekommen Tastenwerte
      lastKeyWasError: false,
      lastCorrectAt: null, currentHadError: false,
      keys: { samples: [], hits: {}, misses: {} }
    };
  }

  // ---------------------------------------------------------------------------
  // Tippen
  // ---------------------------------------------------------------------------
  function trackKey(state, ch) {
    const c = ch.toLowerCase();
    return state.tracked.includes(c) ? c : null;
  }

  function expectedChar(state) {
    return state.index < state.chars.length ? state.chars[state.index] : null;
  }

  function countMiss(state, ch) {
    const k = trackKey(state, ch);
    if (k) state.keys.misses[k] = (state.keys.misses[k] || 0) + 1;
  }

  // Richtiges Zeichen an der aktuellen Stelle übernehmen.
  function acceptCorrect(state, now, timed) {
    const exp = state.chars[state.index];
    state.correct++;
    state.currentRun++;
    state.maxRun = Math.max(state.maxRun, state.currentRun);
    const k = trackKey(state, exp);
    if (k && !state.currentHadError) {
      state.keys.hits[k] = (state.keys.hits[k] || 0) + 1;
      const gap = state.lastCorrectAt === null ? null : now - state.lastCorrectAt;
      if (timed && gap !== null && gap > 0 && gap <= state.config.maxGapMs) state.keys.samples.push({ ch: k, ms: gap });
    }
    state.marks[state.index] = state.currentHadError ? 'fixed' : 'ok';
    state.lastCorrectAt = now;
    state.index++;
    state.currentHadError = false;
  }

  // Eine Taste verarbeiten. opts: stopOnError, forgiveErrors, spaceSkipsWords.
  function typeChar(state, key, now, opts) {
    opts = opts || { stopOnError: true, forgiveErrors: false, spaceSkipsWords: false };
    if (now === undefined) now = performance.now();
    if (state.finished) return { ok: false, done: true };
    if (!state.startedAt) state.startedAt = now;
    const exp = expectedChar(state);
    state.typed++;
    let ok = false, skipped = false;

    if (key === exp) {
      acceptCorrect(state, now, true);
      ok = true;
    } else if (opts.spaceSkipsWords && key === ' ' && exp !== ' ' && state.index > 0 && state.chars[state.index - 1] !== ' ') {
      // Leertaste mitten im Wort: Rest des Wortes als Fehler markieren, zum nächsten Wort springen.
      while (state.index < state.chars.length && state.chars[state.index] !== ' ') {
        if (!state.currentHadError) countMiss(state, state.chars[state.index]);
        state.marks[state.index] = 'err';
        state.errors++;
        state.index++;
        state.currentHadError = false;
      }
      if (state.index < state.chars.length) acceptCorrect(state, now, false);   // das Leerzeichen selbst
      state.currentRun = 0;
      state.lastCorrectAt = null;
      skipped = true;
    } else if (opts.forgiveErrors && state.index + 1 < state.chars.length && key === state.chars[state.index + 1] && exp !== ' ') {
      // Ein Zeichen ausgelassen: als Fehler werten, getipptes Zeichen für die nächste Stelle nehmen.
      if (!state.currentHadError) countMiss(state, exp);
      state.marks[state.index] = 'err';
      state.errors++;
      state.index++;
      state.currentHadError = false;
      state.lastCorrectAt = null;
      acceptCorrect(state, now, false);
      state.currentRun = 1;
      skipped = true;
    } else {
      state.errors++;
      state.currentRun = 0;
      if (!state.currentHadError) countMiss(state, exp);
      if (opts.stopOnError) {
        state.currentHadError = true;   // Zeichen muss richtig getippt werden
      } else {
        state.marks[state.index] = 'err';   // weiter, Fehler bleibt stehen (Rücktaste möglich)
        state.index++;
        state.currentHadError = false;
        state.lastCorrectAt = null;
      }
    }
    state.lastKeyWasError = !ok;

    const done = state.index >= state.chars.length;
    if (done) { state.finished = true; state.endTime = now; }
    return { ok, skipped, expected: exp, typed: key, done, index: state.index, total: state.chars.length };
  }

  // Rücktaste (nur sinnvoll, wenn „Bei Fehler anhalten“ aus ist): ein Zeichen zurück.
  function backspace(state) {
    if (state.finished || state.index === 0) return false;
    state.index--;
    state.marks[state.index] = null;
    state.currentHadError = true;   // die Stelle zählt nicht mehr als fehlerfrei
    state.lastCorrectAt = null;
    state.lastKeyWasError = false;
    return true;
  }

  // ---------------------------------------------------------------------------
  // Werte
  // ---------------------------------------------------------------------------
  function elapsedMinutes(state) {
    if (!state.startedAt) return 0;
    const end = state.finished ? state.endTime : performance.now();
    return Math.max(0, (end - state.startedAt) / 60000);
  }

  // Tempo in Zeichen pro Minute (nur richtig getippte Zeichen).
  function cpm(state) {
    const m = elapsedMinutes(state);
    return m > 0 ? state.correct / m : 0;
  }

  function wpm(state) { return Math.round(cpm(state) / 5); }

  function accuracy(state) {
    // Übersprungene Zeichen zählen als Fehler, daher richtig / (richtig + Fehler).
    const total = state.correct + state.errors;
    return total === 0 ? 1 : state.correct / total;
  }

  // Punkte: schnelle und genaue Eingaben ergeben mehr Punkte.
  function score(state) {
    if (!state.startedAt) return 0;
    return Math.max(0, Math.round(wpm(state) * accuracy(state) * accuracy(state) * 10));
  }

  return {
    newLesson, restartLesson, typeChar, backspace,
    cpm, wpm, accuracy, timeSpentMinutes: elapsedMinutes, score,
    activeChars, focusChar, nextCharsToUnlock, ensureUnlocked, minUnlocked,
    expectedChar, customTextWords
  };
})();

window.TIPPTAINER_ENGINE = Engine;
