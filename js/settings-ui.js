// Einstellungsseite (Aufbau wie bei keybr: Reiter Lektionen, Tippen, Tastatur, Sonstiges;
// Knöpfe „Zurücksetzen“ und „Fertig“). Änderungen gelten erst nach „Fertig“.

const SettingsUI = (function () {
  const SET = window.TIPPTAINER_SETTINGS;
  const DATA = window.TIPPTAINER_DATA;
  const I18N = window.TIPPTAINER_I18N;

  let screen = null;    // Container
  let draft = null;     // bearbeitete Kopie
  let tab = 'lessons';
  let hooks = null;     // { onDone(settings), previewText(draft), keyboardPreview(el, draft), soundPreview(draft) }

  const TABS = [
    ['lessons', TK('Lektionen')],
    ['typing', TK('Tippen')],
    ['keyboard', TK('Tastatur')],
    ['misc', TK('Sonstiges')]
  ];

  // ---- Bausteine ----
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function fieldset(title, ...children) {
    const fs = el('fieldset', 'set-group');
    fs.appendChild(el('legend', null, title));
    children.filter(Boolean).forEach(c => fs.appendChild(c));
    return fs;
  }

  function hint(text) { return el('p', 'set-hint', text); }

  function set(key, value, rerender) {
    draft[key] = value;
    if (rerender !== false) render();
  }

  function checkbox(key, label, help) {
    const row = el('label', 'set-row set-check');
    const box = el('input');
    box.type = 'checkbox';
    box.checked = !!draft[key];
    box.addEventListener('change', () => set(key, box.checked));
    const txt = el('span');
    txt.appendChild(el('span', 'set-label', label));
    if (help) txt.appendChild(el('span', 'set-sub', help));
    row.append(box, txt);
    return row;
  }

  // Schieberegler. view(v) → angezeigter Wert; toUi/fromUi rechnen zwischen Speicher und Regler um.
  function slider(key, label, opt) {
    const row = el('div', 'set-row set-slider');
    const lab = el('span', 'set-label', label);
    const range = el('input');
    range.type = 'range';
    range.min = opt.min; range.max = opt.max; range.step = opt.step || 1;
    const toUi = opt.toUi || (v => v), fromUi = opt.fromUi || (v => v);
    range.value = toUi(draft[key]);
    const out = el('span', 'set-value', opt.view(draft[key]));
    range.addEventListener('input', () => { draft[key] = fromUi(+range.value); out.textContent = opt.view(draft[key]); });
    range.addEventListener('change', () => set(key, fromUi(+range.value)));
    const minus = el('button', 'btn-mini', '−');
    const plus = el('button', 'btn-mini', '+');
    const stepBy = (d) => {
      const v = Math.min(opt.max, Math.max(opt.min, +range.value + d * (opt.bigStep || opt.step || 1)));
      set(key, fromUi(v));
    };
    minus.type = plus.type = 'button';
    minus.addEventListener('click', () => stepBy(-1));
    plus.addEventListener('click', () => stepBy(1));
    row.append(lab, minus, range, plus, out);
    return row;
  }

  function select(key, label, options, help) {
    const row = el('label', 'set-row set-select');
    row.appendChild(el('span', 'set-label', label));
    const sel = el('select');
    for (const [v, t] of options) {
      const o = el('option', null, t);
      o.value = v;
      sel.appendChild(o);
    }
    sel.value = draft[key];
    sel.addEventListener('change', () => set(key, sel.value));
    row.appendChild(sel);
    if (help) row.appendChild(el('span', 'set-sub', help));
    return row;
  }

  // Segment-Knöpfe (für die Lektionsart)
  function segments(key, options) {
    const row = el('div', 'set-segments');
    for (const [v, t] of options) {
      const b = el('button', 'seg' + (draft[key] === v ? ' active' : ''), t);
      b.type = 'button';
      b.addEventListener('click', () => set(key, v));
      row.appendChild(b);
    }
    return row;
  }

  const pct = (v) => T('{0} %', Math.round(v * 100));
  const pctSlider = (key, label, min) => slider(key, label, {
    min: min || 0, max: 100, step: 1, bigStep: 5,
    toUi: v => Math.round(v * 100), fromUi: v => v / 100, view: pct
  });
  const speed = (cpm) => SET.formatSpeed(cpm, draft['ui.speedUnit'], true);

  const deutsch = () => DATA.langOf(draft) === 'de';   // Übungssprache Deutsch?

  // ---- Reiter: Lektionen ----
  function targetSpeed() {
    return slider('lesson.targetSpeed', T('Zieltempo:'), { min: 75, max: 750, step: 1, bigStep: 5, view: speed });
  }
  function repeatWords() {
    return slider('lesson.repeatWords', T('Jedes Wort wiederholen:'), { min: 1, max: 10, step: 1, view: v => v === 1 ? T('1× (aus)') : `${v}×` });
  }
  function mangling() {
    return fieldset(T('Text verändern'),
      deutsch() && checkbox('lesson.nounsCapitalized', T('Nomen großschreiben'), T('Hauptwörter wie im normalen Deutsch mit großem Anfangsbuchstaben (Haus, Zeit, Albtraum). Dafür braucht es die Umschalttaste.')),
      pctSlider('lesson.capitals', T('Großbuchstaben hinzufügen:')),
      pctSlider('lesson.punctuators', T('Satzzeichen hinzufügen:')));
  }
  const homeRow = () => DATA.unlockOrder(draft, true).slice(0, 8).join(' ');
  function lessonLength() {
    return pctSlider('lesson.length', T('Wörter hinzufügen (Lektionslänge):'));
  }

  function lessonsTab() {
    const parts = [];
    parts.push(segments('lesson.type', [
      ['guided', T('Geführte Lektionen')], ['wordlist', T('Häufige Wörter')], ['custom', T('Eigener Text')], ['numbers', T('Zahlen')]
    ]));
    const type = draft['lesson.type'];
    if (type === 'guided') {
      parts.push(hint(T('Beginnt mit wenigen Buchstaben und schaltet neue frei, sobald die bisherigen das Zieltempo erreichen. Der schwächste Buchstabe steht im Fokus und kommt im Text häufiger vor.')));
      parts.push(fieldset(T('Geführte Lektion'),
        targetSpeed(),
        checkbox('lesson.guided.freeWriting', T('Freies Schreiben'), T('Nicht auf einzelne Buchstaben fixiert: abwechslungsreiche echte Wörter mit allen Buchstaben, ohne Fokus. Tempo je Taste wird weiter gemessen.')),
        checkbox('lesson.guided.recoverKeys', T('Neuen Buchstaben erst freischalten, wenn auch alle bisherigen Tasten das Zieltempo erreichen')),
        checkbox('lesson.guided.keyboardOrder', T('Buchstaben nach Lage auf der Tastatur freischalten'), (deutsch()
          ? T('Grundreihe zuerst ({0} …) statt nach Häufigkeit im Deutschen', homeRow())
          : T('Grundreihe zuerst ({0} …) statt nach Häufigkeit im Englischen', homeRow()))),
        checkbox('lesson.guided.naturalWords', T('Natürliche Wörter bevorzugen'), (deutsch()
          ? T('Echte deutsche Wörter; nur wenn es mit den freien Buchstaben zu wenige gibt, wird mit erzeugten Wörtern aufgefüllt')
          : T('Echte englische Wörter; nur wenn es mit den freien Buchstaben zu wenige gibt, wird mit erzeugten Wörtern aufgefüllt'))),
        repeatWords(),
        pctSlider('lesson.guided.alphabetSize', T('Mehr Buchstaben freischalten:'))));
      parts.push(mangling());
      parts.push(fieldset(T('Länge'), lessonLength()));
    } else if (type === 'wordlist') {
      parts.push(hint(deutsch() ? T('Übt die häufigsten deutschen Wörter mit allen Buchstaben.') : T('Übt die häufigsten englischen Wörter mit allen Buchstaben.')));
      parts.push(fieldset(T('Häufige Wörter'),
        targetSpeed(),
        slider('lesson.wordList.wordListSize', T('Größe der Wortliste:'), { min: 10, max: 1000, step: 1, bigStep: 10, view: v => T('{0} Wörter', v) }),
        checkbox('lesson.wordList.longWordsOnly', T('Nur lange Wörter (ab 6 Buchstaben)')),
        repeatWords()));
      parts.push(mangling());
      parts.push(fieldset(T('Länge'), lessonLength()));
    } else if (type === 'custom') {
      const ta = el('textarea', 'set-textarea');
      ta.maxLength = SET.SETTINGS_DEFS['lesson.customText.content'].max;
      ta.value = draft['lesson.customText.content'];
      ta.rows = 6;
      ta.addEventListener('input', () => { draft['lesson.customText.content'] = ta.value; });
      ta.addEventListener('change', () => set('lesson.customText.content', ta.value));
      parts.push(fieldset(T('Eigener Text'),
        ta,
        hint(T('Höchstens {0} Zeichen. Der Text wird der Reihe nach in Lektionen aufgeteilt.', ta.maxLength.toLocaleString(I18N.gebiet()))),
        checkbox('lesson.customText.lettersOnly', T('Satzzeichen entfernen')),
        checkbox('lesson.customText.lowercase', T('In Kleinbuchstaben umwandeln')),
        checkbox('lesson.customText.randomize', T('Wörter mischen')),
        targetSpeed(),
        repeatWords(),
        lessonLength()));
    } else if (type === 'numbers') {
      parts.push(fieldset(T('Zahlen'),
        checkbox('lesson.numbers.benford', T('Benfordsches Gesetz'), T('Führende Ziffern so häufig wie in echten Zahlen (1 am häufigsten, 9 am seltensten)')),
        targetSpeed(),
        lessonLength()));
    }
    parts.push(fieldset(T('Tagesziel'),
      slider('lesson.dailyGoal', T('Tägliches Übungsziel:'), { min: 0, max: 24, step: 1, toUi: v => Math.round(v / 5), fromUi: v => v * 5, view: v => v === 0 ? T('kein Ziel') : T('{0} Minuten', v) })));
    parts.push(previewBox());
    return parts;
  }

  function previewBox() {
    const box = el('div', 'set-preview');
    box.textContent = hooks.previewText(draft);
    box.dataset.font = draft['textDisplay.font'];
    return fieldset(T('Vorschau'), box);
  }

  // ---- Reiter: Tippen ----
  function typingTab() {
    const soundBtn = el('button', 'btn-neben', T('Hörprobe ▶'));
    soundBtn.type = 'button';
    soundBtn.addEventListener('click', () => hooks.soundPreview(draft));
    return [
      fieldset(T('Tippoptionen'),
        checkbox('textInput.stopOnError', T('Bei Fehler anhalten'), T('Der Cursor wartet, bis das richtige Zeichen getippt ist. Aus: Fehler bleiben stehen und lassen sich mit der Rücktaste korrigieren.')),
        checkbox('textInput.forgiveErrors', T('Fehler verzeihen'), T('Wird ein Zeichen ausgelassen, zählt es als Fehler, aber die Eingabe geht ohne Korrektur weiter.')),
        checkbox('textInput.spaceSkipsWords', T('Leertaste überspringt Wörter'), T('Leertaste mitten im Wort springt zum nächsten Wort; der Rest zählt als Fehler.'))),
      fieldset(T('Textdarstellung'),
        select('textDisplay.font', T('Schrift:'), [['mono', T('Festbreite (Cascadia Mono)')], ['sans', T('Serifenlos (Segoe UI)')], ['serif', T('Serif (Georgia)')]]),
        select('textDisplay.whitespaceStyle', T('Leerzeichen:'), [['none', T('Leer')], ['bar', T('Strich ␣')], ['bullet', T('Punkt ·')]]),
        select('textDisplay.caretShapeStyle', T('Cursorform:'), [['block', T('Block')], ['box', T('Rahmen')], ['line', T('Strich')], ['underline', T('Unterstrich')]]),
        select('textDisplay.caretMovementStyle', T('Cursorbewegung:'), [['jumping', T('Springend')], ['smooth', T('Gleitend')]]),
        caretPreview()),
      fieldset(T('Töne'),
        select('textInput.playSounds', T('Töne abspielen:'), [['none', T('Keine Töne')], ['errorsonly', T('Nur Fehlertöne')], ['keysonly', T('Nur Tastentöne')], ['all', T('Alle Töne')]]),
        pctSlider('textInput.soundVolume', T('Lautstärke:')),
        select('textInput.soundTheme', T('Klangthema:'), [['default', T('Standard')], ['mechanical1', T('Mechanisch 1')], ['mechanical2', T('Mechanisch 2')], ['typewriter1', T('Schreibmaschine 1')], ['typewriter2', T('Schreibmaschine 2')]]),
        soundBtn)
    ];
  }

  // Kleine Vorschau von Schrift, Leerzeichen und Cursor.
  function caretPreview() {
    const box = el('div', 'set-caret-preview text-area');
    box.dataset.font = draft['textDisplay.font'];
    box.dataset.ws = draft['textDisplay.whitespaceStyle'];
    box.dataset.caret = draft['textDisplay.caretShapeStyle'];
    const sample = T('eine reise ans meer');
    [...sample].forEach((ch, i) => {
      const s = el('span', 'ch ' + (i < 5 ? 'correct' : 'pending') + (ch === ' ' ? ' wordbreak' : ''), ch);
      if (i === 5) s.classList.add('current', 'caret-here');
      box.appendChild(s);
    });
    return box;
  }

  // ---- Reiter: Tastatur ----
  // Der unveränderte Beispieltext für „Eigener Text“ wechselt mit der Übungssprache mit.
  function practiceLanguage() {
    const row = select('lesson.language', T('Übungssprache:'), [['de', T('Deutsch')], ['en', T('Englisch')]],
      T('Buchstaben und Wörter der Lektionen. Jede Übungssprache hat ihren eigenen Lernstand.'));
    row.querySelector('select').addEventListener('change', (ev) => {
      const andere = ev.target.value === 'en' ? 'de' : 'en';
      if (draft['lesson.customText.content'] === SET.CUSTOM_TEXT[andere]) draft['lesson.customText.content'] = SET.CUSTOM_TEXT[ev.target.value];
    });
    return row;
  }
  function keyboardTab() {
    const prev = el('div', 'keyboard set-kb-preview');
    const out = [
      fieldset(T('Optionen'),
        practiceLanguage(),
        select('keyboard.layout', T('Tastaturbelegung:'), [['qwertz-de', T('Deutsch – QWERTZ')], ['qwerty-us', T('US-Englisch – QWERTY')]],
          deutsch() && DATA.layoutOf(draft) === 'qwerty-us'
            ? T('Ä, Ö, Ü und ß liegen nicht auf dieser Belegung; Wörter damit kommen nicht vor.')
            : T('Gilt für das Tastaturbild und die Fingerzuordnung und sollte zur Tastatur in Windows passen.')),
        select('keyboard.colors', T('Farbige Tasten:'), [['zones', T('Fingerzonen')], ['confidence', T('Lernstand (rot → grün)')], ['off', T('Aus')]]),
        checkbox('keyboard.pointers', T('Tasten hervorheben'), T('Die als Nächstes zu drückende Taste wird markiert.'))),
      fieldset(T('Vorschau'), prev)
    ];
    hooks.keyboardPreview(prev, draft);
    return out;
  }

  // ---- Reiter: Sonstiges ----
  function miscTab() {
    const resetBtn = el('button', 'danger', T('Statistik zurücksetzen'));
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', () => { if (hooks.resetStats) hooks.resetStats(); });
    return [
      fieldset(T('Design'), themePicker()),
      fieldset(T('Oberfläche'),
        uiLanguage(),
        select('ui.speedUnit', T('Tempo messen in:'), Object.entries(SET.SPEED_UNITS).map(([k, u]) => [k, `${T(u.name)} (${u.label})`]), T('Ein Wort = 5 Anschläge.')),
        checkbox('ui.confetti', T('Konfetti beim Tagesziel'), T('Ein kurzer, bunter Effekt, der über das Fenster fällt, wenn das Tagesziel auf 100 % kommt. Pro Tag einmal.'))),
      fieldset(T('Daten'),
        hint(T('Löscht freigeschaltete Buchstaben, Tastenwerte und Verlauf sofort (nicht erst mit „Fertig“). Die Einstellungen bleiben erhalten.')),
        resetBtn)
    ];
  }

  // Sprache der Oberfläche; zweisprachig beschriftet, damit man sie immer wiederfindet. Wirkt sofort.
  function uiLanguage() {
    const row = select('ui.language', 'Sprache / Language:', [['auto', T('Automatisch (Windows-Sprache)')], ['de', 'Deutsch'], ['en', 'English']]);
    const sel = row.querySelector('select');
    sel.addEventListener('change', () => { if (I18N.anwenden(sel.value, true)) render(); });
    return row;
  }

  // Karten mit einer kleinen Textprobe, jede in den Farben ihres Themes. Die Wahl wirkt sofort als Vorschau.
  function themePicker() {
    const grid = el('div', 'theme-grid');
    for (const [id, name, sub] of SET.THEMES) {
      const b = el('button', 'theme-card' + (draft['ui.theme'] === id ? ' active' : ''));
      b.type = 'button';
      b.dataset.theme = id;
      b.setAttribute('aria-pressed', String(draft['ui.theme'] === id));
      const sample = el('span', 'tc-sample');
      sample.dataset.font = 'mono';
      sample.append(el('span', 't1', T('nase an')), el('span', 't3', ' '), el('span', 't2', 's'), el('span', 't3', T('eines')));
      b.append(sample, el('span', 'tc-name', T(name)), el('span', 'tc-sub', T(sub)));
      b.addEventListener('click', () => set('ui.theme', id));
      grid.appendChild(b);
    }
    return grid;
  }

  // ---- Aufbau ----
  function render() {
    const scrollY = window.scrollY;
    SET.applyTheme(draft['ui.theme']);
    screen.replaceChildren();
    const head = el('div', 'set-head');
    head.appendChild(el('h2', null, T('Einstellungen')));
    const tabs = el('div', 'set-tabs');
    for (const [id, name] of TABS) {
      const b = el('button', 'set-tab' + (tab === id ? ' active' : ''), T(name));
      b.type = 'button';
      b.addEventListener('click', () => { tab = id; render(); });
      tabs.appendChild(b);
    }
    head.appendChild(tabs);
    screen.appendChild(head);

    const body = el('div', 'set-body');
    const parts = tab === 'lessons' ? lessonsTab() : tab === 'typing' ? typingTab() : tab === 'keyboard' ? keyboardTab() : miscTab();
    parts.forEach(p => body.appendChild(p));
    screen.appendChild(body);

    const foot = el('div', 'set-foot');
    const reset = el('button', 'btn-neben', T('Zurücksetzen'));
    reset.type = 'button';
    reset.title = T('Alle Einstellungen auf Standard (Statistik bleibt erhalten)');
    reset.addEventListener('click', () => {
      if (confirm(T('Alle Einstellungen auf die Standardwerte zurücksetzen? Die Statistik bleibt erhalten.'))) { draft = SET.defaultSettings(); I18N.anwenden(draft['ui.language']); render(); }
    });
    const done = el('button', 'btn-haupt', T('Fertig'));
    done.type = 'button';
    done.addEventListener('click', close);
    foot.append(reset, done);
    screen.appendChild(foot);
    window.scrollTo(0, scrollY);
  }

  function open(container, settings, h) {
    screen = container;
    hooks = h;
    draft = SET.cleanSettings(settings);
    document.body.classList.add('settings-open');
    render();
    window.scrollTo(0, 0);
  }

  function close() {
    // Textfeld-Eingaben, die noch kein change-Ereignis hatten, mitnehmen
    const ta = screen.querySelector('.set-textarea');
    if (ta) draft['lesson.customText.content'] = ta.value;
    document.body.classList.remove('settings-open');
    screen.replaceChildren();
    const result = SET.cleanSettings(draft);
    draft = null;
    hooks.onDone(result);
  }

  function isOpen() { return document.body.classList.contains('settings-open'); }

  return { open, close, isOpen };
})();

window.TIPPTAINER_SETTINGS_UI = SettingsUI;
