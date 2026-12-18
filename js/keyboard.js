// Bildschirmtastatur: deutsches QWERTZ-Layout. Tasten zeigen den Lernstand
// (gesperrt / Farbe nach Tempo), die Fokus-Taste und die nächste zu tippende Taste.

const QWERTZ_ROWS = [
  ['^','1','2','3','4','5','6','7','8','9','0','ß','´'],
  ['q','w','e','r','t','z','u','i','o','p','ü','+'],
  ['a','s','d','f','g','h','j','k','l','ö','ä','#'],
  ['<','y','x','c','v','b','n','m',',','.','-']
];
// Einrückung der Reihen wie auf einer echten Tastatur (in Tastenbreiten;
// Tab, Feststell- und Umschalttaste werden nicht gezeichnet)
const ROW_OFFSETS = [0, 1.5, 1.75, 1.25];
const HOME_KEYS = new Set(['f', 'j']);

// Fingerzonen (Zehnfingersystem, deutsche Tastatur): Farbe je Finger wie bei keybr.
const ZONES = {
  lp: '^1qa<y', lr: '2wsx', lm: '3edc', li: '45rtfgvb',
  ri: '67zuhjnm', rm: '8ik,', rr: '9ol.', rp: '0ß´pü+öä#-'
};
const ZONE_OF = {};
for (const [z, keys] of Object.entries(ZONES)) for (const ch of keys) ZONE_OF[ch] = z;
ZONE_OF[' '] = 'th';

// Umschalt-Zeichen auf ihre Grundtaste abbilden (für die Hervorhebung).
const SHIFTED = { '°': '^', '!': '1', '"': '2', '§': '3', '$': '4', '%': '5', '&': '6',
  '/': '7', '(': '8', ')': '9', '=': '0', '?': 'ß', '`': '´', '*': '+', "'": '#',
  '>': '<', ';': ',', ':': '.', '_': '-' };
function baseKey(ch) {
  if (!ch) return ch;
  if (SHIFTED[ch]) return SHIFTED[ch];
  return ch.toLowerCase();
}
function needsShift(ch) {
  return !!ch && (ch in SHIFTED || (ch !== ch.toLowerCase()));
}

function buildKeyboard(container, opts) {
  container = container || document.getElementById('keyboard');
  if (!container) return;
  opts = opts || {};
  const unlockedSet = new Set(opts.unlocked || []);
  const trainable = new Set(opts.trainable || []);

  container.innerHTML = '';
  QWERTZ_ROWS.forEach((r, i) => {
    const row = document.createElement('div');
    row.className = 'kb-row';
    row.style.paddingLeft = `calc(${ROW_OFFSETS[i]} * var(--key-step))`;
    r.forEach(ch => row.appendChild(makeKey(ch, unlockedSet, trainable)));
    container.appendChild(row);
  });

  const spaceRow = document.createElement('div');
  spaceRow.className = 'kb-row kb-row-space';
  spaceRow.style.paddingLeft = 'calc(4 * var(--key-step))';
  const space = makeKey(' ', unlockedSet, trainable);
  space.classList.add('kb-space');
  space.textContent = 'Leertaste';
  spaceRow.appendChild(space);
  container.appendChild(spaceRow);

  container.dataset.colors = opts.colors || 'zones';
  updateKeyStates(container, opts);
}

function makeKey(ch, unlockedSet, trainable) {
  const key = document.createElement('div');
  key.className = 'kb-key';
  key.dataset.char = ch;
  key.textContent = ch;
  if (HOME_KEYS.has(ch)) key.classList.add('home');
  if (ZONE_OF[ch]) key.dataset.zone = ZONE_OF[ch];
  if (ch !== ' ') {
    if (!trainable.has(ch)) key.classList.add('inactive');   // Ziffern, Satzzeichen
    else if (!unlockedSet.has(ch)) key.classList.add('locked');
  }
  return key;
}

// Farbe je Taste nach Lernstand (0 = rot … 1 = grün) und Fokus-Markierung.
function updateKeyStates(container, opts) {
  const confidence = opts.confidence || {};
  container.querySelectorAll('.kb-key').forEach(key => {
    const ch = key.dataset.char;
    key.classList.toggle('focus', ch === opts.focus);
    if (opts.colors === 'confidence' && ch in confidence) {
      key.style.setProperty('--conf-hue', String(Math.round(confidence[ch] * 120)));
      key.classList.add('rated');
    } else {
      key.style.removeProperty('--conf-hue');
      key.classList.remove('rated');
    }
  });
}

function findKey(container, ch) {
  return container.querySelector('.kb-key[data-char="' + cssEscape(ch) + '"]');
}

function setCurrentKey(container, ch) {
  clearCurrentKey(container);
  if (!ch) return;
  const key = findKey(container, baseKey(ch));
  if (key) key.classList.add('current');
  container.classList.toggle('shift', needsShift(ch));   // Hinweis: Umschalttaste nötig
}

function clearCurrentKey(container) {
  container.querySelectorAll('.kb-key.current').forEach(k => k.classList.remove('current'));
}

function flashKey(container, ch, kind) {
  if (!ch) return;
  const key = findKey(container, baseKey(ch));
  if (!key) return;
  key.classList.remove('flash-ok', 'flash-bad');
  void key.offsetWidth; // Reflow, damit die Animation neu startet
  key.classList.add(kind === 'bad' ? 'flash-bad' : 'flash-ok');
  clearTimeout(key._flashTimer);
  key._flashTimer = setTimeout(() => key.classList.remove('flash-ok', 'flash-bad'), 250);
}

function pressKey(container, ch) {
  const key = findKey(container, baseKey(ch));
  if (!key) return;
  key.classList.add('pressed');
  clearTimeout(key._pressTimer);
  key._pressTimer = setTimeout(() => key.classList.remove('pressed'), 150);
}

function cssEscape(s) {
  if (window.CSS && CSS.escape) return CSS.escape(s);
  return s.replace(/[^a-zA-Z0-9_-]/g, c => '\\' + c);
}

window.TIPPTAINER_KEYBOARD = {
  buildKeyboard,
  updateKeyStates,
  setCurrentKey,
  clearCurrentKey,
  flashKey,
  pressKey,
  baseKey,
  QWERTZ_ROWS
};
