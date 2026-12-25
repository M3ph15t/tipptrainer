// Einstellungsseite (Aufbau wie bei keybr: Reiter Lektionen, Tippen, Tastatur, Sonstiges;
// Knöpfe „Zurücksetzen“ und „Fertig“). Änderungen gelten erst nach „Fertig“.

const SettingsUI = (function () {
  const SET = window.TIPPTAINER_SETTINGS;

  let screen = null;    // Container
  let draft = null;     // bearbeitete Kopie
  let tab = 'lessons';
  let hooks = null;     // { onDone(settings), previewText(draft), keyboardPreview(el, draft), soundPreview(draft) }

  const TABS = [
    ['lessons', 'Lektionen'],
    ['typing', 'Tippen'],
    ['keyboard', 'Tastatur'],
    ['misc', 'Sonstiges']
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

  const pct = (v) => `${Math.round(v * 100)} %`;
  const pctSlider = (key, label, min) => slider(key, label, {
    min: min || 0, max: 100, step: 1, bigStep: 5,
    toUi: v => Math.round(v * 100), fromUi: v => v / 100, view: pct
  });
  const speed = (cpm) => SET.formatSpeed(cpm, draft['ui.speedUnit'], true);

  // ---- Reiter: Lektionen ----
  function targetSpeed() {
    return slider('lesson.targetSpeed', 'Zieltempo:', { min: 75, max: 750, step: 1, bigStep: 5, view: speed });
  }
  function repeatWords() {
    return slider('lesson.repeatWords', 'Jedes Wort wiederholen:', { min: 1, max: 10, step: 1, view: v => v === 1 ? '1× (aus)' : `${v}×` });
  }
  function mangling() {
    return fieldset('Text verändern',
      checkbox('lesson.nounsCapitalized', 'Nomen großschreiben', 'Hauptwörter wie im normalen Deutsch mit großem Anfangsbuchstaben (Haus, Zeit, Albtraum). Dafür braucht es die Umschalttaste.'),
      pctSlider('lesson.capitals', 'Großbuchstaben hinzufügen:'),
      pctSlider('lesson.punctuators', 'Satzzeichen hinzufügen:'));
  }
  function lessonLength() {
    return pctSlider('lesson.length', 'Wörter hinzufügen (Lektionslänge):');
  }

  function lessonsTab() {
    const parts = [];
    parts.push(segments('lesson.type', [
      ['guided', 'Geführte Lektionen'], ['wordlist', 'Häufige Wörter'], ['custom', 'Eigener Text'], ['numbers', 'Zahlen']
    ]));
    const type = draft['lesson.type'];
    if (type === 'guided') {
      parts.push(hint('Beginnt mit wenigen Buchstaben und schaltet neue frei, sobald die bisherigen das Zieltempo erreichen. Der schwächste Buchstabe steht im Fokus und kommt im Text häufiger vor.'));
      parts.push(fieldset('Geführte Lektion',
        targetSpeed(),
        checkbox('lesson.guided.freeWriting', 'Freies Schreiben', 'Nicht auf einzelne Buchstaben fixiert: abwechslungsreiche echte Wörter mit allen Buchstaben, ohne Fokus. Tempo je Taste wird weiter gemessen.'),
        checkbox('lesson.guided.recoverKeys', 'Neuen Buchstaben erst freischalten, wenn auch alle bisherigen Tasten das Zieltempo erreichen'),
        checkbox('lesson.guided.keyboardOrder', 'Buchstaben nach Lage auf der Tastatur freischalten', 'Grundreihe zuerst (f j d k s l a ö …) statt nach Häufigkeit im Deutschen'),
        checkbox('lesson.guided.naturalWords', 'Natürliche Wörter bevorzugen', 'Echte deutsche Wörter; nur wenn es mit den freien Buchstaben zu wenige gibt, wird mit erzeugten Wörtern aufgefüllt'),
        repeatWords(),
        pctSlider('lesson.guided.alphabetSize', 'Mehr Buchstaben freischalten:')));
      parts.push(mangling());
      parts.push(fieldset('Länge', lessonLength()));
    } else if (type === 'wordlist') {
      parts.push(hint('Übt die häufigsten deutschen Wörter mit allen Buchstaben.'));
      parts.push(fieldset('Häufige Wörter',
        targetSpeed(),
        slider('lesson.wordList.wordListSize', 'Größe der Wortliste:', { min: 10, max: 1000, step: 1, bigStep: 10, view: v => `${v} Wörter` }),
        checkbox('lesson.wordList.longWordsOnly', 'Nur lange Wörter (ab 6 Buchstaben)'),
        repeatWords()));
      parts.push(mangling());
      parts.push(fieldset('Länge', lessonLength()));
    } else if (type === 'custom') {
      const ta = el('textarea', 'set-textarea');
      ta.maxLength = SET.SETTINGS_DEFS['lesson.customText.content'].max;
      ta.value = draft['lesson.customText.content'];
      ta.rows = 6;
      ta.addEventListener('input', () => { draft['lesson.customText.content'] = ta.value; });
      ta.addEventListener('change', () => set('lesson.customText.content', ta.value));
      parts.push(fieldset('Eigener Text',
        ta,
        hint(`Höchstens ${ta.maxLength.toLocaleString('de-DE')} Zeichen. Der Text wird der Reihe nach in Lektionen aufgeteilt.`),
        checkbox('lesson.customText.lettersOnly', 'Satzzeichen entfernen'),
        checkbox('lesson.customText.lowercase', 'In Kleinbuchstaben umwandeln'),
        checkbox('lesson.customText.randomize', 'Wörter mischen'),
        targetSpeed(),
        repeatWords(),
        lessonLength()));
    } else if (type === 'numbers') {
      parts.push(fieldset('Zahlen',
        checkbox('lesson.numbers.benford', 'Benfordsches Gesetz', 'Führende Ziffern so häufig wie in echten Zahlen (1 am häufigsten, 9 am seltensten)'),
        targetSpeed(),
        lessonLength()));
    }
    parts.push(fieldset('Tagesziel',
      slider('lesson.dailyGoal', 'Tägliches Übungsziel:', { min: 0, max: 24, step: 1, toUi: v => Math.round(v / 5), fromUi: v => v * 5, view: v => v === 0 ? 'kein Ziel' : `${v} Minuten` })));
    parts.push(previewBox());
    return parts;
  }

  function previewBox() {
    const box = el('div', 'set-preview');
    box.textContent = hooks.previewText(draft);
    box.dataset.font = draft['textDisplay.font'];
    return fieldset('Vorschau', box);
  }

  // ---- Reiter: Tippen ----
  function typingTab() {
    const soundBtn = el('button', 'btn-neben', 'Hörprobe ▶');
    soundBtn.type = 'button';
    soundBtn.addEventListener('click', () => hooks.soundPreview(draft));
    return [
      fieldset('Tippoptionen',
        checkbox('textInput.stopOnError', 'Bei Fehler anhalten', 'Der Cursor wartet, bis das richtige Zeichen getippt ist. Aus: Fehler bleiben stehen und lassen sich mit der Rücktaste korrigieren.'),
        checkbox('textInput.forgiveErrors', 'Fehler verzeihen', 'Wird ein Zeichen ausgelassen, zählt es als Fehler, aber die Eingabe geht ohne Korrektur weiter.'),
        checkbox('textInput.spaceSkipsWords', 'Leertaste überspringt Wörter', 'Leertaste mitten im Wort springt zum nächsten Wort; der Rest zählt als Fehler.')),
      fieldset('Textdarstellung',
        select('textDisplay.font', 'Schrift:', [['mono', 'Festbreite (Cascadia Mono)'], ['sans', 'Serifenlos (Segoe UI)'], ['serif', 'Serif (Georgia)']]),
        select('textDisplay.whitespaceStyle', 'Leerzeichen:', [['none', 'Leer'], ['bar', 'Strich ␣'], ['bullet', 'Punkt ·']]),
        select('textDisplay.caretShapeStyle', 'Cursorform:', [['block', 'Block'], ['box', 'Rahmen'], ['line', 'Strich'], ['underline', 'Unterstrich']]),
        select('textDisplay.caretMovementStyle', 'Cursorbewegung:', [['jumping', 'Springend'], ['smooth', 'Gleitend']]),
        caretPreview()),
      fieldset('Töne',
        select('textInput.playSounds', 'Töne abspielen:', [['none', 'Keine Töne'], ['errorsonly', 'Nur Fehlertöne'], ['keysonly', 'Nur Tastentöne'], ['all', 'Alle Töne']]),
        pctSlider('textInput.soundVolume', 'Lautstärke:'),
        select('textInput.soundTheme', 'Klangthema:', [['default', 'Standard'], ['mechanical1', 'Mechanisch 1'], ['mechanical2', 'Mechanisch 2'], ['typewriter1', 'Schreibmaschine 1'], ['typewriter2', 'Schreibmaschine 2']]),
        soundBtn)
    ];
  }

  // Kleine Vorschau von Schrift, Leerzeichen und Cursor.
  function caretPreview() {
    const box = el('div', 'set-caret-preview text-area');
    box.dataset.font = draft['textDisplay.font'];
    box.dataset.ws = draft['textDisplay.whitespaceStyle'];
    box.dataset.caret = draft['textDisplay.caretShapeStyle'];
    const sample = 'eine reise ans meer';
    [...sample].forEach((ch, i) => {
      const s = el('span', 'ch ' + (i < 5 ? 'correct' : 'pending') + (ch === ' ' ? ' wordbreak' : ''), ch);
      if (i === 5) s.classList.add('current', 'caret-here');
      box.appendChild(s);
    });
    return box;
  }

  // ---- Reiter: Tastatur ----
  function keyboardTab() {
    const prev = el('div', 'keyboard set-kb-preview');
    const out = [
      fieldset('Optionen',
        el('p', 'set-row', 'Sprache und Layout: Deutsch – QWERTZ'),
        select('keyboard.colors', 'Farbige Tasten:', [['zones', 'Fingerzonen'], ['confidence', 'Lernstand (rot → grün)'], ['off', 'Aus']]),
        checkbox('keyboard.pointers', 'Tasten hervorheben', 'Die als Nächstes zu drückende Taste wird markiert.')),
      fieldset('Vorschau', prev)
    ];
    hooks.keyboardPreview(prev, draft);
    return out;
  }

  // ---- Reiter: Sonstiges ----
  function miscTab() {
    const resetBtn = el('button', 'danger', 'Statistik zurücksetzen');
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', () => { if (hooks.resetStats) hooks.resetStats(); });
    return [
      fieldset('Design', themePicker()),
      fieldset('Oberfläche',
        select('ui.speedUnit', 'Tempo messen in:', Object.entries(SET.SPEED_UNITS).map(([k, u]) => [k, `${u.name} (${u.label})`]), 'Ein Wort = 5 Anschläge.'),
        checkbox('ui.confetti', 'Konfetti beim Tagesziel', 'Ein kurzer, bunter Effekt, der über das Fenster fällt, wenn das Tagesziel auf 100 % kommt. Pro Tag einmal.')),
      fieldset('Daten',
        hint('Löscht freigeschaltete Buchstaben, Tastenwerte und Verlauf sofort (nicht erst mit „Fertig“). Die Einstellungen bleiben erhalten.'),
        resetBtn)
    ];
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
      sample.append(el('span', 't1', 'nase an'), el('span', 't3', ' '), el('span', 't2', 's'), el('span', 't3', 'eines'));
      b.append(sample, el('span', 'tc-name', name), el('span', 'tc-sub', sub));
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
    head.appendChild(el('h2', null, 'Einstellungen'));
    const tabs = el('div', 'set-tabs');
    for (const [id, name] of TABS) {
      const b = el('button', 'set-tab' + (tab === id ? ' active' : ''), name);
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
    const reset = el('button', 'btn-neben', 'Zurücksetzen');
    reset.type = 'button';
    reset.title = 'Alle Einstellungen auf Standard (Statistik bleibt erhalten)';
    reset.addEventListener('click', () => {
      if (confirm('Alle Einstellungen auf die Standardwerte zurücksetzen? Die Statistik bleibt erhalten.')) { draft = SET.defaultSettings(); render(); }
    });
    const done = el('button', 'btn-haupt', 'Fertig');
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
