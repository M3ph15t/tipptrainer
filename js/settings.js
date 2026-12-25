// Einstellungen (angelehnt an keybr.com): Definition, Standardwerte, Laden/Speichern.
// Schlüsselnamen wie bei keybr. Fehlende oder ungültige Werte fallen auf den Standard
// zurück, Zahlen werden auf ihren Bereich begrenzt.

const SETTINGS_KEY = 'tipptrainer.settings.v1';

// Typ: bool | int | num (0…1 als Anteil) | enum | text
const SETTINGS_DEFS = {
  // ---- Lektionen ----
  'lesson.type':                 { type: 'enum', def: 'guided', values: ['guided', 'wordlist', 'custom', 'numbers'] },
  'lesson.targetSpeed':          { type: 'int', def: 175, min: 75, max: 750 },          // Zeichen/Minute (175 = 35 WPM)
  'lesson.guided.recoverKeys':   { type: 'bool', def: false },
  'lesson.guided.keyboardOrder': { type: 'bool', def: false },
  'lesson.guided.naturalWords':  { type: 'bool', def: true },
  'lesson.guided.freeWriting':   { type: 'bool', def: false },                           // Freies Schreiben: kein Fokus, alle Buchstaben
  'lesson.guided.alphabetSize':  { type: 'num', def: 0, min: 0, max: 1 },
  'lesson.repeatWords':          { type: 'int', def: 1, min: 1, max: 10 },
  'lesson.capitals':             { type: 'num', def: 0, min: 0, max: 1 },
  'lesson.nounsCapitalized':     { type: 'bool', def: false },                           // Nomen großschreiben (js/nouns.js)
  'lesson.punctuators':          { type: 'num', def: 0, min: 0, max: 1 },
  'lesson.length':               { type: 'num', def: 0, min: 0, max: 1 },
  'lesson.wordList.wordListSize':  { type: 'int', def: 1000, min: 10, max: 1000 },
  'lesson.wordList.longWordsOnly': { type: 'bool', def: false },
  'lesson.customText.content':   { type: 'text', def: 'Franz jagt im komplett verwahrlosten Taxi quer durch Bayern.', max: 10000 },
  'lesson.customText.lettersOnly': { type: 'bool', def: true },
  'lesson.customText.lowercase': { type: 'bool', def: true },
  'lesson.customText.randomize': { type: 'bool', def: false },
  'lesson.numbers.benford':      { type: 'bool', def: true },
  'lesson.dailyGoal':            { type: 'int', def: 30, min: 0, max: 120 },            // Minuten, 0 = kein Ziel
  // ---- Tippen ----
  'textInput.stopOnError':       { type: 'bool', def: true },
  'textInput.forgiveErrors':     { type: 'bool', def: true },
  'textInput.spaceSkipsWords':   { type: 'bool', def: false },
  'textDisplay.font':            { type: 'enum', def: 'mono', values: ['mono', 'sans', 'serif'] },
  'textDisplay.whitespaceStyle': { type: 'enum', def: 'bullet', values: ['none', 'bar', 'bullet'] },
  'textDisplay.caretShapeStyle': { type: 'enum', def: 'underline', values: ['block', 'box', 'line', 'underline'] },
  'textDisplay.caretMovementStyle': { type: 'enum', def: 'smooth', values: ['jumping', 'smooth'] },
  'textInput.playSounds':        { type: 'enum', def: 'none', values: ['none', 'errorsonly', 'keysonly', 'all'] },
  'textInput.soundVolume':       { type: 'num', def: 0.5, min: 0, max: 1 },
  'textInput.soundTheme':        { type: 'enum', def: 'default', values: ['default', 'mechanical1', 'mechanical2', 'typewriter1', 'typewriter2'] },
  // ---- Tastatur ----
  'keyboard.colors':             { type: 'enum', def: 'zones', values: ['zones', 'confidence', 'off'] },
  'keyboard.pointers':           { type: 'bool', def: true },
  // ---- Sonstiges ----
  'ui.speedUnit':                { type: 'enum', def: 'wpm', values: ['wpm', 'wps', 'cpm', 'cps'] },
  'ui.historyOpen':              { type: 'bool', def: true },                            // Abschnitt „Verlauf“ aufgeklappt
  'ui.keysOpen':                 { type: 'bool', def: true },                            // Abschnitt „Tasten“ aufgeklappt
  'ui.statsOpen':                { type: 'bool', def: true },                            // Abschnitt „Statistik“ aufgeklappt
  'ui.confetti':                 { type: 'bool', def: true },                            // Konfetti, wenn das Tagesziel erreicht wird
  'ui.theme':                    { type: 'enum', def: 'dunkel', values: ['dunkel', 'oled', 'nacht', 'ruhig', 'hell'] }
};

function defaultSettings() {
  const out = {};
  for (const [k, d] of Object.entries(SETTINGS_DEFS)) out[k] = d.def;
  return out;
}

function cleanValue(def, v) {
  switch (def.type) {
    case 'bool': return typeof v === 'boolean' ? v : def.def;
    case 'int': return Number.isFinite(v) ? Math.min(def.max, Math.max(def.min, Math.round(v))) : def.def;
    case 'num': return Number.isFinite(v) ? Math.min(def.max, Math.max(def.min, v)) : def.def;
    case 'enum': return def.values.includes(v) ? v : def.def;
    case 'text': return typeof v === 'string' ? v.slice(0, def.max) : def.def;
  }
  return def.def;
}

function cleanSettings(obj) {
  const out = {};
  const src = obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
  for (const [k, d] of Object.entries(SETTINGS_DEFS)) out[k] = cleanValue(d, src[k]);
  return out;
}

// Laden; beim ersten Mal das alte Zieltempo aus der Statistik (WPM) übernehmen.
function loadSettings(stats) {
  try {
    const raw = window.TIPPTAINER_STORE.getItem(SETTINGS_KEY);
    if (raw) return cleanSettings(JSON.parse(raw));
  } catch (e) { /* beschädigt → Standard */ }
  const s = defaultSettings();
  if (stats && Number.isFinite(stats.targetWpm)) s['lesson.targetSpeed'] = cleanValue(SETTINGS_DEFS['lesson.targetSpeed'], stats.targetWpm * 5);
  return s;
}

function saveSettings(s) {
  try { window.TIPPTAINER_STORE.setItem(SETTINGS_KEY, JSON.stringify(cleanSettings(s))); return true; } catch (e) { return false; }
}

// ---- Tempo-Einheiten (intern immer Zeichen pro Minute) ----
const SPEED_UNITS = {
  wpm: { label: 'WPM', name: 'Wörter pro Minute', factor: 1 / 5, digits: 0 },
  wps: { label: 'WPS', name: 'Wörter pro Sekunde', factor: 1 / 300, digits: 2 },
  cpm: { label: 'CPM', name: 'Zeichen pro Minute', factor: 1, digits: 0 },
  cps: { label: 'CPS', name: 'Zeichen pro Sekunde', factor: 1 / 60, digits: 1 }
};

// ---- Themes ----
const THEMES = [
  ['dunkel', 'Dunkel', 'Standard, aufgeräumt'],
  ['oled', 'OLED', 'Echtes Schwarz, Akzent Weiß'],
  ['nacht', 'Nachtblau', 'Lebendig, Indigo'],
  ['ruhig', 'Ruhig', 'Gedämpft, Gold'],
  ['hell', 'Hell', 'Papierton, Terrakotta']
];

// Theme anwenden und eine Kopie im Browser merken, damit beim nächsten Laden nichts aufblitzt.
// Maßgeblich bleibt die Einstellung in der Datenbank.
function applyTheme(theme) {
  const d = SETTINGS_DEFS['ui.theme'];
  const t = d.values.includes(theme) ? theme : d.def;
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('tipptrainer.theme', t); } catch (e) {}
  // Im eigenen Fenster (WebView2): Titelleiste an das Theme anpassen
  try { if (window.chrome && window.chrome.webview) window.chrome.webview.postMessage('theme:' + t); } catch (e) {}
}

function formatSpeed(cpm, unit, withLabel) {
  const u = SPEED_UNITS[unit] || SPEED_UNITS.wpm;
  const v = (cpm * u.factor).toFixed(u.digits);
  return withLabel ? `${v} ${u.label}` : v;
}

window.TIPPTAINER_SETTINGS = {
  SETTINGS_DEFS,
  SPEED_UNITS,
  THEMES,
  applyTheme,
  defaultSettings,
  cleanSettings,
  loadSettings,
  saveSettings,
  formatSpeed
};
