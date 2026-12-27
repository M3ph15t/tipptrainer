// Steuerung: verbindet Engine, Tastatur, Statistik, Einstellungen, Töne und DOM.
// Startet erst, wenn die gespeicherten Daten vom Server geladen sind (js/storage.js).

window.TIPPTAINER_STORE.ready.then(function () {
  const DATA = window.TIPPTAINER_DATA;
  const STATS = window.TIPPTAINER_STATS;
  const SET = window.TIPPTAINER_SETTINGS;
  const KB = window.TIPPTAINER_KEYBOARD;
  const ENGINE = window.TIPPTAINER_ENGINE;
  const SOUNDS = window.TIPPTAINER_SOUNDS;
  const UI = window.TIPPTAINER_SETTINGS_UI;
  const CFG = DATA.LEARN_CONFIG;
  const STORE = window.TIPPTAINER_STORE;
  const I18N = window.TIPPTAINER_I18N;

  const $ = (id) => document.getElementById(id);

  // DOM-Elemente
  const textArea = $('text-area');
  const hiddenInput = $('hidden-input');
  const keyboard = $('keyboard');
  const metricWpm = $('metric-wpm');
  const metricSpeedLabel = $('metric-speed-label');
  const metricAcc = $('metric-acc');
  const metricScore = $('metric-score');
  const metricFocus = $('metric-focus');
  const metricLetters = $('metric-letters');
  const metricErrors = $('metric-errors');
  const dailyGoal = $('daily-goal');
  const goalRing = $('goal-ring');
  const goalText = $('goal-text');
  const resultCard = $('result-card');
  const toast = $('toast');
  const history = $('history');
  const historySub = $('history-sub');
  const kbHeat = $('kb-heat');
  const lessonInfo = $('lesson-info');
  const statsGrid = $('stats-grid');
  const streaks = $('streaks');
  const keyStats = $('key-stats');
  const typingHint = $('typing-hint');
  const settingsScreen = $('settings-screen');

  const lessonNoKey = () => lang() === 'en' ? 'tipptrainer.lessonNo.en' : 'tipptrainer.lessonNo';
  const CUSTOM_POS_KEY = 'tipptrainer.customPos';
  const CONFETTI_TAG_KEY = 'tipptrainer.confettiTag';
  const TYPE_NAMES = { guided: TK('Geführt'), wordlist: TK('Häufige Wörter'), custom: TK('Eigener Text'), numbers: TK('Zahlen') };
  const LANG_NAMES = { de: TK('Deutsch'), en: TK('Englisch') };

  // ---- Zustand laden ----
  // stats gehört immer zur eingestellten Übungssprache (settings['lesson.language'])
  let settings = SET.loadSettings(STATS.loadStats('de'));
  const lang = () => DATA.langOf(settings);
  let stats = STATS.loadStats(lang()) || STATS.defaultStats([]);
  const saveStats = () => STATS.saveStats(stats, lang());
  // Lernstand einer Übungssprache: der laufende oder der gespeicherte der anderen Sprache
  const statsFor = (l) => l === lang() ? stats : STATS.loadStats(l) || STATS.defaultStats([]);
  I18N.anwenden(settings['ui.language']);
  SET.applyTheme(settings['ui.theme']);
  ENGINE.ensureUnlocked(stats, settings);
  saveStats();
  SET.saveSettings(settings);

  // Einklappbare Abschnitte (Verlauf, Tasten, Statistik): ein-/ausgeklappt merken
  document.querySelectorAll('details.fold[data-setting]').forEach((fold) => {
    const key = fold.dataset.setting;
    fold.open = settings[key];
    fold.addEventListener('toggle', () => {
      if (settings[key] === fold.open) return;
      settings[key] = fold.open;
      SET.saveSettings(settings);
    });
  });

  let lesson = null;
  let toastTimer = null;
  let justUnlocked = [];   // Buchstaben, die auf der Tastatur kurz aufleuchten
  let spans = [];
  const caret = document.createElement('div');
  caret.className = 'caret';

  const isGuided = () => settings['lesson.type'] === 'guided';
  const target = () => settings['lesson.targetSpeed'];
  const unit = () => settings['ui.speedUnit'];
  const fmt = (cpm) => SET.formatSpeed(cpm, unit(), false);
  const fmtL = (cpm) => SET.formatSpeed(cpm, unit(), true);
  const typingOpts = () => ({
    stopOnError: settings['textInput.stopOnError'],
    forgiveErrors: settings['textInput.forgiveErrors'],
    spaceSkipsWords: settings['textInput.spaceSkipsWords']
  });

  function lsGet(key, def) { try { const v = STORE.getItem(key); return v === null ? def : v; } catch (e) { return def; } }
  function lsSet(key, v) { try { STORE.setItem(key, String(v)); } catch (e) {} }

  // ---- Übungstext ----
  function applyTextSettings(el) {
    el.dataset.font = settings['textDisplay.font'];
    el.dataset.ws = settings['textDisplay.whitespaceStyle'];
    el.dataset.caret = settings['textDisplay.caretShapeStyle'];
    el.dataset.move = settings['textDisplay.caretMovementStyle'];
  }

  // Text einmal je Lektion aufbauen; danach nur noch Klassen aktualisieren (Cursor kann gleiten).
  function buildText() {
    applyTextSettings(textArea);
    const frag = document.createDocumentFragment();
    spans = lesson.chars.map((ch) => {
      const span = document.createElement('span');
      span.textContent = ch;
      frag.appendChild(span);
      return span;
    });
    frag.appendChild(caret);
    textArea.replaceChildren(frag);
    caret.classList.add('no-anim');
    updateText();
    void caret.offsetWidth;
    caret.classList.remove('no-anim');
  }

  function updateText() {
    lesson.chars.forEach((ch, i) => {
      let cls = ch === ' ' ? 'ch wordbreak' : 'ch';
      const m = lesson.marks[i];
      if (i === lesson.index) cls += lesson.lastKeyWasError && settings['textInput.stopOnError'] ? ' current error' : ' current';
      else if (m === 'ok') cls += ' correct';
      else if (m === 'fixed') cls += ' fixed';
      else if (m === 'err') cls += ' wrong';
      else {
        cls += ' pending';
        if (lesson.focus && ch === lesson.focus) cls += ' focus-char';
      }
      if (spans[i].className !== cls) spans[i].className = cls;
    });
    positionCaret();
  }

  function positionCaret() {
    const span = spans[Math.min(lesson.index, spans.length - 1)];
    if (!span) return;
    const atEnd = lesson.index >= spans.length;
    caret.style.left = (span.offsetLeft + (atEnd ? span.offsetWidth : 0)) + 'px';
    caret.style.top = span.offsetTop + 'px';
    caret.style.width = (atEnd ? 2 : span.offsetWidth) + 'px';
    caret.style.height = span.offsetHeight + 'px';
    caret.classList.toggle('error', lesson.lastKeyWasError);
    caret.hidden = lesson.finished;
  }

  // ---- Anzeigen ----
  function updateMetrics() {
    if (!lesson) return;
    metricSpeedLabel.textContent = SET.SPEED_UNITS[unit()].label;
    metricWpm.textContent = fmt(ENGINE.cpm(lesson));
    metricAcc.textContent = Math.round(ENGINE.accuracy(lesson) * 100) + '%';
    metricScore.textContent = String(ENGINE.score(lesson));
    metricFocus.textContent = lesson.focus || '–';
    metricErrors.textContent = String(lesson.errors);
    metricLetters.textContent = `${ENGINE.activeChars(stats, settings).length}/${DATA.unlockOrder(settings).length}`;
  }

  function currentLessonNumber() { return parseInt(lsGet(lessonNoKey(), '1'), 10) || 1; }
  function bumpLessonNumber() { lsSet(lessonNoKey(), currentLessonNumber() + 1); }

  function lessonLabel() {
    const n = T('Lektion {0}', currentLessonNumber());
    if (isGuided() && settings['lesson.guided.freeWriting']) return `${n} · ${T('Freies Schreiben')}`;
    if (isGuided()) return `${n} · ${T('Fokus: {0}', lesson && lesson.focus ? lesson.focus : '–')}`;
    return `${n} · ${T(TYPE_NAMES[settings['lesson.type']])}`;
  }

  function updateDailyGoal() {
    const goal = settings['lesson.dailyGoal'];
    dailyGoal.hidden = goal === 0;
    if (goal === 0) return;
    const mins = STATS.getDailyMinutes(stats);
    const pct = Math.min(100, Math.floor((mins / goal) * 100));   // abgerundet: 100 % erst, wenn das Ziel wirklich erreicht ist
    goalRing.style.setProperty('--p', String(pct));
    goalText.textContent = pct >= 100 ? T('Tagesziel erreicht ✓') : T('{0} %', pct);
    dailyGoal.title = T('Tagesziel: {0} von {1} Minuten ({2} %)', mins.toFixed(1), goal, pct);
    dailyGoal.classList.toggle('done', pct >= 100);
    // Konfetti: einmal pro Tag, wenn das Ziel auf 100 % kommt und der Schalter an ist
    if (pct >= 100 && settings['ui.confetti']) {
      const heute = new Date().toISOString().slice(0, 10);
      if (lsGet(CONFETTI_TAG_KEY, '') !== heute) {
        lsSet(CONFETTI_TAG_KEY, heute);
        window.TIPPTAINER_CONFETTI.fire();
      }
    }
  }

  function updateHint() {
    const o = typingOpts();
    const parts = [T('Einfach lostippen.')];
    parts.push(o.stopOnError ? T('Falsche Zeichen müssen korrigiert werden.') : T('Fehler bleiben stehen – Rücktaste korrigiert.'));
    if (o.spaceSkipsWords) parts.push(T('Leertaste springt zum nächsten Wort.'));
    parts.push(T('Esc von vorn, Strg+← neuer Text, Strg+→ überspringen.'));
    typingHint.textContent = parts.join(' ');
  }

  function confidenceMap(s, st) {
    const map = {};
    for (const ch of st.unlockedChars) {
      if (st.keys[ch] && st.keys[ch].samples > 0) map[ch] = STATS.keyConfidence(st, ch, s['lesson.targetSpeed']);
    }
    return map;
  }

  function keyboardOpts(s, focus) {
    const guided = s['lesson.type'] === 'guided';
    let st = statsFor(DATA.langOf(s));
    if (s !== settings) { st = JSON.parse(JSON.stringify(st)); ENGINE.ensureUnlocked(st, s); }   // Vorschau in den Einstellungen
    const layout = DATA.layoutOf(s), allKeys = KB.allKeys(layout);
    return {
      layout,
      unlocked: guided ? st.unlockedChars : allKeys,
      trainable: guided ? DATA.unlockOrder(s) : allKeys,
      confidence: confidenceMap(s, st),
      focus: guided ? focus : null,
      colors: s['keyboard.colors']
    };
  }

  function renderKeyboard() {
    KB.buildKeyboard(keyboard, keyboardOpts(settings, lesson ? lesson.focus : null));
    setCurrentKeyDisplay();
    // Neu freigeschaltete Tasten kurz aufleuchten lassen
    for (const ch of justUnlocked) {
      const k = keyboard.querySelector('.kb-key[data-char="' + (window.CSS && CSS.escape ? CSS.escape(ch) : ch) + '"]');
      if (k) k.classList.add('just-unlocked');
    }
    justUnlocked = [];
  }

  // Lernstand je Taste als kleine Tastatur (immer in Lernstand-Farben)
  function renderHeatmap() {
    const opts = keyboardOpts(settings, lesson ? lesson.focus : null);
    opts.colors = 'confidence';
    KB.buildKeyboard(kbHeat, opts);
    kbHeat.querySelectorAll('.kb-key').forEach((key) => {
      const ch = key.dataset.char;
      const k = stats.keys[ch];
      if (k && k.samples > 0) key.title = T('{0}: {1}, {2} % Treffer, Lernstand {3} %', ch, fmtL(STATS.keyCpm(k)), Math.round(STATS.keyAccuracy(k) * 100), Math.round(STATS.keyConfidence(stats, ch, target()) * 100));
    });
  }

  function setCurrentKeyDisplay() {
    if (!lesson || lesson.finished || !settings['keyboard.pointers']) { KB.clearCurrentKey(keyboard); return; }
    const ch = ENGINE.expectedChar(lesson);
    if (ch !== null) KB.setCurrentKey(keyboard, ch);
  }

  function renderKeyStats() {
    const unlocked = new Set(stats.unlockedChars);
    const focus = lesson ? lesson.focus : null;
    const frag = document.createDocumentFragment();
    for (const ch of DATA.unlockOrder(settings, settings['lesson.guided.keyboardOrder'])) {
      const k = stats.keys[ch];
      const el = document.createElement('div');
      el.className = 'key-stat';
      const letter = document.createElement('span');
      letter.className = 'key-stat-char';
      letter.textContent = ch;
      const info = document.createElement('span');
      info.className = 'key-stat-info';
      const conf = STATS.keyConfidence(stats, ch, target());
      if (!unlocked.has(ch) && isGuided()) {
        el.classList.add('locked');
        info.textContent = T('gesperrt');
      } else if (!k || k.samples === 0) {
        info.textContent = T('neu');
      } else {
        el.classList.add('rated');
        el.style.setProperty('--conf-hue', String(Math.round(conf * 120)));
        info.textContent = `${fmtL(STATS.keyCpm(k))} · ${Math.round(STATS.keyAccuracy(k) * 100)}%`;
      }
      if (ch === focus) el.classList.add('focus');
      el.title = k && k.samples > 0
        ? T('{0}: {1}, Trefferquote {2} %, {3} Messungen, Lernstand {4} %', ch, fmtL(STATS.keyCpm(k)), Math.round(STATS.keyAccuracy(k) * 100), k.samples, Math.round(conf * 100))
        : ch;
      el.append(letter, info);
      frag.appendChild(el);
    }
    keyStats.replaceChildren(frag);
  }

  // Sitzungen speichern WPM (alt) bzw. CPM (neu) → in CPM umrechnen.
  const sessionCpm = (s) => Number.isFinite(s.cpm) ? s.cpm : (s.wpm || 0) * 5;
  function avg(list, f) {
    return list.length === 0 ? 0 : list.reduce((a, s) => a + f(s), 0) / list.length;
  }

  function renderStats() {
    const typedTotal = stats.totalChars + stats.totalErrors;
    const acc = typedTotal > 0 ? Math.round(100 * stats.totalChars / typedTotal) : 100;
    const done = stats.sessions.filter(s => !s.skipped);
    const last10 = done.slice(-10);
    const best = done.reduce((m, s) => Math.max(m, sessionCpm(s)), 0);
    const u = SET.SPEED_UNITS[unit()].label;
    const cards = [
      [stats.totalChars, T('Zeichen insgesamt')],
      [stats.totalErrors, T('Fehler gesamt')],
      [acc + '%', T('Genauigkeit (gesamt)')],
      [fmt(avg(last10, sessionCpm)), T('Ø {0} (letzte 10)', u)],
      [fmt(best), T('beste {0}', u)],
      [Math.round(avg(last10, s => s.score || 0)), T('Ø {0} (letzte 10)', T('Score'))]
    ];
    statsGrid.replaceChildren(...cards.map(([v, l]) => statBox('stat-card', 'stat-value', v, 'stat-label', l)));
    renderHistory(done);
    streaks.replaceChildren(
      statBox('streak', 'streak-num', stats.streakCurrent, 'streak-label', T('fehlerfreie Folge (letzte Lektion)')),
      statBox('streak', 'streak-num', stats.streakBest, 'streak-label', T('beste fehlerfreie Folge')),
      statBox('streak', 'streak-num', T('{0} Min.', STATS.getDailyMinutes(stats).toFixed(1)), 'streak-label', T('heute geübt'))
    );
  }

  // Verlauf: Tempo der letzten (bis zu 50) abgeschlossenen Lektionen als Linie, Zieltempo gestrichelt.
  // Eine Achse, eine Reihe; Werte per Hover (Fadenkreuz + Tooltip).
  const SVG_NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs) {
    const e = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    return e;
  }
  function renderHistory(done) {
    const list = done.slice(-50);
    const u = SET.SPEED_UNITS[unit()];
    if (list.length < 2) {
      historySub.textContent = '';
      const empty = document.createElement('div');
      empty.className = 'h-empty';
      empty.textContent = T('Nach zwei abgeschlossenen Lektionen erscheint hier dein Tempoverlauf.');
      history.replaceChildren(empty);
      return;
    }
    const vals = list.map(sessionCpm);
    const tgt = target();
    const maxV = Math.max(tgt, ...vals) * 1.12;
    const W = 1000, H = 150, n = list.length;
    const x = (i) => (i / (n - 1)) * W;
    const y = (v) => H - (v / maxV) * H;
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', role: 'img', 'aria-label': T('Tempo der letzten {0} Lektionen', n) });
    svg.appendChild(svgEl('line', { class: 'h-grid', x1: 0, x2: W, y1: H, y2: H }));
    const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
    svg.appendChild(svgEl('polygon', { class: 'h-area', points: `0,${H} ${pts.join(' ')} ${W},${H}` }));
    svg.appendChild(svgEl('line', { class: 'h-target', x1: 0, x2: W, y1: y(tgt), y2: y(tgt) }));
    svg.appendChild(svgEl('polyline', { class: 'h-line', points: pts.join(' ') }));
    const cross = svgEl('line', { class: 'h-cross', x1: 0, x2: 0, y1: 0, y2: H, visibility: 'hidden' });
    svg.appendChild(cross);

    const lab = (text, css) => { const s = document.createElement('span'); s.className = 'h-label'; s.textContent = text; Object.assign(s.style, css); return s; };
    const targetLab = lab(T('Ziel {0}', SET.formatSpeed(tgt, unit(), true)), { right: '0', top: `calc(${(y(tgt) / H) * 100}% - 16px)` });
    const lastLab = lab(SET.formatSpeed(vals[n - 1], unit(), true), { right: '0', top: `calc(${(y(vals[n - 1]) / H) * 100}% + 6px)`, color: 'var(--text)' });
    const dot = document.createElement('span'); dot.className = 'h-dot';
    dot.style.left = '100%'; dot.style.top = `${(y(vals[n - 1]) / H) * 100}%`;
    const tip = document.createElement('div'); tip.className = 'h-tip'; tip.hidden = true;
    history.replaceChildren(svg, targetLab, lastLab, dot, tip);

    // Anfang und Ende vergleichen (je ein Drittel, höchstens 5 Lektionen, damit sie sich nicht überschneiden)
    const k = Math.max(1, Math.min(5, Math.floor(n / 3)));
    const first = vals.slice(0, k).reduce((a, b) => a + b, 0) / k;
    const last = vals.slice(-k).reduce((a, b) => a + b, 0) / k;
    const diff = (last - first) * u.factor;
    historySub.textContent = T('letzte {0} Lektionen · {1} {2} seit Beginn', n, (diff >= 0 ? '+' : '−') + Math.abs(diff).toFixed(u.digits), u.label);

    const fmtDate = (ts) => new Date(ts).toLocaleString(I18N.gebiet(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); dot.style.left = '100%'; dot.style.top = `${(y(vals[n - 1]) / H) * 100}%`; };
    history.onmousemove = (ev) => {
      const r = history.getBoundingClientRect();
      const i = Math.max(0, Math.min(n - 1, Math.round(((ev.clientX - r.left) / r.width) * (n - 1))));
      const px = (x(i) / W) * 100, py = (y(vals[i]) / H) * 100;
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
      dot.style.left = px + '%'; dot.style.top = py + '%';
      const s = list[i];
      tip.replaceChildren();
      const b = document.createElement('b'); b.textContent = SET.formatSpeed(vals[i], unit(), true);
      const sp = document.createElement('span'); sp.textContent = ` · ${T('{0} %', Math.round((s.accuracy || 0) * 100))} · ${fmtDate(s.ts)}`;
      tip.append(b, sp);
      tip.style.left = Math.max(8, Math.min(92, px)) + '%'; tip.style.top = py + '%';
      tip.hidden = false;
    };
    history.onmouseleave = hide;
  }

  function statBox(cls, valueCls, value, labelCls, label) {
    const box = document.createElement('div');
    box.className = cls;
    const v = document.createElement('span');
    v.className = valueCls;
    v.textContent = String(value);
    const l = document.createElement('span');
    l.className = labelCls;
    l.textContent = label;
    box.append(v, l);
    return box;
  }

  // ---- Lektion ----
  function startLesson() {
    lesson = ENGINE.newLesson(stats, settings, CFG, { customPos: parseInt(lsGet(CUSTOM_POS_KEY, '0'), 10) || 0 });
    lessonInfo.textContent = lessonLabel();
    freeToggle.hidden = !isGuided();
    chkFree.checked = settings['lesson.guided.freeWriting'];
    buildText();
    renderKeyboard();
    renderHeatmap();
    renderKeyStats();
    updateMetrics();
    updateDailyGoal();
    updateHint();
    focusInput();
  }

  function focusInput() {
    if (UI.isOpen()) return;
    if (hiddenInput && document.activeElement !== hiddenInput) hiddenInput.focus({ preventScroll: true });
  }

  // Ergebnisse einer (beendeten oder übersprungenen) Lektion speichern.
  function recordLesson(skipped) {
    const cpm = ENGINE.cpm(lesson);
    const acc = ENGINE.accuracy(lesson);
    const score = ENGINE.score(lesson);
    stats.totalChars += lesson.correct;
    stats.totalErrors += lesson.errors;
    STATS.addDailyMinutes(stats, ENGINE.timeSpentMinutes(lesson));
    STATS.applyKeySamples(stats, lesson.keys, CFG.emaAlpha);
    if (!skipped) {
      stats.streakCurrent = lesson.maxRun || 0;
      stats.streakBest = Math.max(stats.streakBest || 0, stats.streakCurrent);
      if (lesson.type === 'custom') lsSet(CUSTOM_POS_KEY, lesson.nextCustomPos);
    }
    if (lesson.typed > 0) {
      const entry = { ts: Date.now(), wpm: Math.round(cpm / 5), cpm: Math.round(cpm), accuracy: +acc.toFixed(3), score, chars: lesson.correct, errors: lesson.errors, words: lesson.words.length, type: lesson.type };
      if (skipped) entry.skipped = true;
      stats.sessions.push(entry);
      STATS.trimSessions(stats);
    }
    stats.lastLessonTs = Date.now();

    const toUnlock = lesson.type === 'guided' ? ENGINE.nextCharsToUnlock(stats, settings) : [];
    if (toUnlock.length) stats.unlockedChars = stats.unlockedChars.concat(toUnlock);
    saveStats();
    return { cpm, acc, toUnlock };
  }

  function endLesson() {
    if (!lesson || !lesson.finished) return;
    // Vergleichswert: Ø der letzten 10 abgeschlossenen Lektionen vor dieser
    const before = stats.sessions.filter(s => !s.skipped).slice(-10);
    const ref = before.length ? { cpm: avg(before, sessionCpm), acc: avg(before, s => s.accuracy || 0), score: avg(before, s => s.score || 0) } : null;
    const errors = lesson.errors;
    const res = recordLesson(false);
    res.score = stats.sessions.length ? stats.sessions[stats.sessions.length - 1].score : 0;
    res.errors = errors;
    justUnlocked = res.toUnlock.slice();
    bumpLessonNumber();
    renderStats();
    startLesson();
    showResult(res, ref);
  }

  // Ergebniskarte über dem neuen Text; verschwindet beim ersten Tastendruck der nächsten Lektion.
  function showResult(res, ref) {
    const u = SET.SPEED_UNITS[unit()];
    const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
    const delta = (d, digits, suffix) => {
      if (d === null) return null;
      const r = +d.toFixed(digits);
      const cls = r > 0 ? 'up' : r < 0 ? 'down' : 'same';
      return mk('span', 'delta ' + cls, (r > 0 ? '▲ ' : r < 0 ? '▼ ' : '= ') + Math.abs(r).toFixed(digits) + suffix);
    };
    const item = (value, label, d) => {
      const box = mk('div', 'result-item');
      const v = mk('span', 'rv', value);
      if (d) v.appendChild(d);
      box.append(v, mk('span', 'rl', label));
      return box;
    };
    const title = mk('div', 'result-title');
    if (res.toUnlock.length) {
      title.append(T('Neuer Buchstabe'));
      res.toUnlock.forEach(ch => title.appendChild(mk('span', 'new-key', ch)));
    } else {
      title.textContent = T('Lektion geschafft');
    }
    resultCard.replaceChildren(
      title,
      item(fmtL(res.cpm), T('Tempo'), ref ? delta((res.cpm - ref.cpm) * u.factor, u.digits, '') : null),
      item(T('{0} %', Math.round(res.acc * 100)), T('Genauigkeit'), ref ? delta((res.acc - ref.acc) * 100, 0, '') : null),
      item(String(res.score), T('Score'), ref ? delta(res.score - ref.score, 0, '') : null),
      item(String(res.errors), T('Fehler'))
    );
    resultCard.title = ref ? T('Pfeile: Vergleich mit dem Durchschnitt der letzten 10 Lektionen') : '';
    resultCard.classList.toggle('unlock', res.toUnlock.length > 0);
    resultCard.classList.remove('fade');
    resultCard.hidden = false;
    if (res.toUnlock.length) showToast(T('Neuer Buchstabe freigeschaltet: {0}', res.toUnlock.join(' ')));
  }

  function hideResult() {
    if (resultCard.hidden || resultCard.classList.contains('fade')) return;
    resultCard.classList.add('fade');
    setTimeout(() => { if (resultCard.classList.contains('fade')) { resultCard.hidden = true; resultCard.classList.remove('fade'); } }, 260);
  }

  function showToast(text) {
    toast.textContent = text;
    toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; toastTimer = null; }, 3500);
  }

  // Esc: gleicher Text von vorn, der angefangene Versuch zählt nicht
  function restartLesson() {
    if (!lesson || lesson.finished) return;
    if (lesson.typed === 0) return;
    lesson = ENGINE.restartLesson(lesson);
    hideResult();
    buildText();
    setCurrentKeyDisplay();
    updateMetrics();
    focusInput();
  }

  // Angefangene Lektion beim Schließen/Beenden als übersprungen speichern (Tippzeit, Tastenwerte).
  function saveUnfinished() {
    if (!lesson || lesson.finished || lesson.savedOnExit || lesson.typed === 0) return false;
    lesson.savedOnExit = true;
    recordLesson(true);
    bumpLessonNumber();
    return true;
  }
  // Fenster-X, Neuladen, Tab schließen: sofort senden (die Warteschlange läuft dann nicht mehr)
  window.addEventListener('pagehide', () => {
    if (saveUnfinished()) STORE.flush([STATS.statsKey(lang()), lessonNoKey()]);
  });

  function skipLesson() {
    if (!lesson || lesson.finished) return;
    if (lesson.typed > 0) recordLesson(true);
    if (lesson.type === 'custom') lsSet(CUSTOM_POS_KEY, lesson.nextCustomPos);
    bumpLessonNumber();
    renderStats();
    startLesson();
  }

  // ---- Tastatur-Eingabe ----
  function isEditable(t) {
    if (!t || t === hiddenInput) return false;
    return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
  }

  function onKeydown(e) {
    if (UI.isOpen()) {
      if (e.key === 'Escape' && !isEditable(e.target)) { e.preventDefault(); UI.close(); }
      return;
    }
    if (isEditable(e.target)) return;
    if (e.key === 'Escape') { e.preventDefault(); restartLesson(); return; }
    if (e.ctrlKey && e.key === 'ArrowLeft') { e.preventDefault(); startLesson(); return; }
    if (e.ctrlKey && e.key === 'ArrowRight') { e.preventDefault(); skipLesson(); return; }
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (!settings['textInput.stopOnError'] && lesson && ENGINE.backspace(lesson)) { updateText(); setCurrentKeyDisplay(); }
      return;
    }
    // AltGr (= Strg+Alt unter Windows) erlauben, sonst Tastenkürzel durchlassen
    const altGr = e.getModifierState && e.getModifierState('AltGraph');
    if ((e.ctrlKey || e.altKey || e.metaKey) && !altGr) return;
    if (e.key.length !== 1) return;   // Umschalt, Pfeile, Tote Tasten …
    e.preventDefault();
    handleChar(e.key, e.timeStamp || performance.now());
  }

  function handleChar(ch, now) {
    if (!lesson || lesson.finished) return;
    hideResult();
    const res = ENGINE.typeChar(lesson, ch, now, typingOpts());
    SOUNDS.play(res.ok ? 'key' : 'error', settings);
    KB.pressKey(keyboard, ch);
    KB.flashKey(keyboard, ch, res.ok ? 'ok' : 'bad');
    setCurrentKeyDisplay();
    updateText();
    updateMetrics();
    if (res.done) setTimeout(endLesson, 150);
  }

  // ---- Einstellungen ----
  function openSettings() {
    UI.open(settingsScreen, settings, {
      previewText(draft) {
        const st = JSON.parse(JSON.stringify(statsFor(DATA.langOf(draft))));
        ENGINE.ensureUnlocked(st, draft);
        return ENGINE.newLesson(st, draft, CFG, { customPos: 0 }).text;
      },
      keyboardPreview(el, draft) {
        KB.buildKeyboard(el, keyboardOpts(draft, lesson ? lesson.focus : null));
        if (draft['keyboard.pointers'] && lesson) KB.setCurrentKey(el, ENGINE.expectedChar(lesson) || 'f');
      },
      soundPreview(draft) { SOUNDS.preview(draft); },
      resetStats() { resetAllStats(); },
      onDone(newSettings) {
        const typeChanged = newSettings['lesson.type'] !== settings['lesson.type']
          || newSettings['lesson.customText.content'] !== settings['lesson.customText.content'];
        stats = statsFor(DATA.langOf(newSettings));   // Übungssprache gewechselt → deren Lernstand
        settings = newSettings;
        SET.saveSettings(settings);
        I18N.anwenden(settings['ui.language']);
        SET.applyTheme(settings['ui.theme']);
        if (typeChanged) lsSet(CUSTOM_POS_KEY, 0);
        if (ENGINE.ensureUnlocked(stats, settings)) saveStats();
        renderStats();
        startLesson();
      }
    });
  }

  // ---- Bedienelemente ----
  window.addEventListener('keydown', onKeydown);

  // Fallback für mobile/virtuelle Tastaturen: Eingabe am versteckten Feld.
  // Auf dem Desktop verhindert der keydown-Pfad die Eingabe, das Feld bleibt leer.
  if (hiddenInput) {
    hiddenInput.addEventListener('input', () => {
      const v = hiddenInput.value;
      if (!v) return;
      hiddenInput.value = '';
      for (const ch of v) handleChar(ch, performance.now());
    });
  }

  $('btn-settings').addEventListener('click', (ev) => { ev.preventDefault(); UI.isOpen() ? UI.close() : openSettings(); });
  $('btn-reset').addEventListener('click', (ev) => { ev.preventDefault(); startLesson(); });
  // Haken „Freies Schreiben“ (gleiche Einstellung wie in Einstellungen › Lektionen)
  const freeToggle = $('free-toggle');
  const chkFree = $('chk-free');
  chkFree.addEventListener('change', () => {
    settings['lesson.guided.freeWriting'] = chkFree.checked;
    SET.saveSettings(settings);
    startLesson();   // setzt auch den Tastaturfokus zurück aufs Eingabefeld
  });
  $('btn-skip').addEventListener('click', (ev) => { ev.preventDefault(); skipLesson(); });
  // Statistik zurücksetzen (Knopf in Einstellungen › Sonstiges)
  function resetAllStats() {
    // Nur die laufende Übungssprache; gibt es Werte für die andere, wird das dazugesagt
    const andere = STORE.getItem(STATS.statsKey(lang() === 'en' ? 'de' : 'en')) !== null;
    const frage = T('Statistik wirklich zurücksetzen? Freigeschaltete Buchstaben, Tastenwerte und Verlauf gehen verloren. Die Einstellungen bleiben erhalten.')
      + (andere ? '\n\n' + T('Betrifft nur die Übungssprache {0}.', T(LANG_NAMES[lang()])) : '');
    if (!confirm(frage)) return;
    STATS.resetStats(lang());
    stats = STATS.defaultStats([]);
    ENGINE.ensureUnlocked(stats, settings);
    saveStats();
    STORE.removeItem(lessonNoKey());
    STORE.removeItem(CUSTOM_POS_KEY);
    resultCard.hidden = true;
    renderStats();
    if (!UI.isOpen()) startLesson();
    showToast(T('Statistik zurückgesetzt.'));
  }

  // Beenden (nur mit Server/exe sichtbar)
  const quitBtn = $('btn-quit');
  quitBtn.hidden = !STORE.status().online;
  quitBtn.addEventListener('click', async () => {
    if (!confirm(T('Tipptrainer beenden? Der Fortschritt wird gespeichert.'))) return;
    saveUnfinished();
    try { await STORE.quit(); } catch (e) {}
    document.body.replaceChildren();
    const msg = document.createElement('p');
    msg.className = 'quit-msg';
    msg.textContent = T('Der Tipptrainer wurde beendet. Dieses Browserfenster kann geschlossen werden.');
    document.body.appendChild(msg);
  });

  // Fokus zurückholen (nicht in der Einstellungsseite)
  window.addEventListener('click', (e) => {
    if (UI.isOpen()) return;
    if (!(e.target && e.target.closest && e.target.closest('select, label, textarea, input:not(#hidden-input)'))) focusInput();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) focusInput(); });
  window.addEventListener('resize', () => { if (lesson) positionCaret(); });

  // ---- Start ----
  renderStats();
  startLesson();
  setInterval(updateMetrics, 500);

  // Hinweis, wenn nicht gespeichert werden kann
  const banner = $('store-banner');
  let infoTimer = null;
  function showStore(st) {
    banner.hidden = st.online && !st.error;
    banner.classList.remove('ok');
    banner.textContent = !st.online
      ? T('Fortschritt wird nicht gespeichert: bitte Tipptrainer.exe starten (oder node tools/server.cjs --oeffnen).')
      : st.error || '';
    const url = !st.online && STORE.importUrl();
    if (url) {
      const a = document.createElement('a');
      a.href = url;
      a.className = 'btn-haupt store-import';
      a.textContent = T('Bisherigen Fortschritt in die Datenbank übernehmen');
      a.title = T('Erst Tipptrainer.exe starten, dann hier klicken');
      banner.append(' ', a);
    }
  }
  if (STORE.imported() > 0) {
    // kurze Bestätigung nach der Übernahme
    banner.hidden = false;
    banner.classList.add('ok');
    banner.textContent = T('Bisheriger Fortschritt wurde in die Datenbank übernommen.');
    infoTimer = setTimeout(() => showStore(STORE.status()), 6000);
  }
  STORE.onStatus((st) => { if (infoTimer) { clearTimeout(infoTimer); infoTimer = null; } showStore(st); });
  if (!infoTimer) showStore(STORE.status());
});
