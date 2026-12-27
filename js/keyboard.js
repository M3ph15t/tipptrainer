// Bildschirmtastatur: deutsches QWERTZ und US-QWERTY. Tasten zeigen den Lernstand
// (gesperrt / Farbe nach Tempo), die Fokus-Taste und die nächste zu tippende Taste.

// Je Belegung:
//   rows     Tastenreihen
//   offsets  Einrückung der Reihen wie auf einer echten Tastatur (in Tastenbreiten;
//            Tab, Feststell- und Umschalttaste werden nicht gezeichnet)
//   zones    Fingerzonen (Zehnfingersystem): Farbe je Finger wie bei keybr
//   shifted  Umschalt-Zeichen → Grundtaste (für die Hervorhebung)
const LAYOUTS = {
  'qwertz-de': {
    rows: [
      ['^','1','2','3','4','5','6','7','8','9','0','ß','´'],
      ['q','w','e','r','t','z','u','i','o','p','ü','+'],
      ['a','s','d','f','g','h','j','k','l','ö','ä','#'],
      ['<','y','x','c','v','b','n','m',',','.','-']
    ],
    offsets: [0, 1.5, 1.75, 1.25],
    zones: {
      lp: '^1qa<y', lr: '2wsx', lm: '3edc', li: '45rtfgvb',
      ri: '67zuhjnm', rm: '8ik,', rr: '9ol.', rp: '0ß´pü+öä#-'
    },
    shifted: { '°': '^', '!': '1', '"': '2', '§': '3', '$': '4', '%': '5', '&': '6',
      '/': '7', '(': '8', ')': '9', '=': '0', '?': 'ß', '`': '´', '*': '+', "'": '#',
      '>': '<', ';': ',', ':': '.', '_': '-' }
  },
  'qwerty-us': {
    rows: [
      ['`','1','2','3','4','5','6','7','8','9','0','-','='],
      ['q','w','e','r','t','y','u','i','o','p','[',']','\\'],
      ['a','s','d','f','g','h','j','k','l',';',"'"],
      ['z','x','c','v','b','n','m',',','.','/']
    ],
    offsets: [0, 1.5, 1.75, 2.25],
    zones: {
      lp: '`1qaz', lr: '2wsx', lm: '3edc', li: '45rtfgvb',
      ri: '67yuhjnm', rm: '8ik,', rr: '9ol.', rp: "0-=p[]\\;'/"
    },
    shifted: { '~': '`', '!': '1', '@': '2', '#': '3', '$': '4', '%': '5', '^': '6',
      '&': '7', '*': '8', '(': '9', ')': '0', '_': '-', '+': '=', '{': '[', '}': ']', '|': '\\',
      ':': ';', '"': "'", '<': ',', '>': '.', '?': '/' }
  }
};
const HOME_KEYS = new Set(['f', 'j']);
for (const l of Object.values(LAYOUTS)) {
  l.zoneOf = { ' ': 'th' };
  for (const [z, keys] of Object.entries(l.zones)) for (const ch of keys) l.zoneOf[ch] = z;
}

const layoutByName = (name) => LAYOUTS[name] || LAYOUTS['qwertz-de'];
const allKeys = (name) => layoutByName(name).rows.flat();
function baseKey(ch, name) {
  if (!ch) return ch;
  return layoutByName(name).shifted[ch] || ch.toLowerCase();
}
function needsShift(ch, name) {
  return !!ch && (ch in layoutByName(name).shifted || (ch !== ch.toLowerCase()));
}

function buildKeyboard(container, opts) {
  container = container || document.getElementById('keyboard');
  if (!container) return;
  opts = opts || {};
  const unlockedSet = new Set(opts.unlocked || []);
  const trainable = new Set(opts.trainable || []);

  const layout = layoutByName(opts.layout);

  container.innerHTML = '';
  container.dataset.layout = opts.layout || 'qwertz-de';
  container.dataset.shift = T('⇧ Umschalttaste');   // Hinweis über der Tastatur (style.css, .shift)
  layout.rows.forEach((r, i) => {
    const row = document.createElement('div');
    row.className = 'kb-row';
    row.style.paddingLeft = `calc(${layout.offsets[i]} * var(--key-step))`;
    r.forEach(ch => row.appendChild(makeKey(ch, unlockedSet, trainable, layout)));
    container.appendChild(row);
  });

  const spaceRow = document.createElement('div');
  spaceRow.className = 'kb-row kb-row-space';
  spaceRow.style.paddingLeft = 'calc(4 * var(--key-step))';
  const space = makeKey(' ', unlockedSet, trainable, layout);
  space.classList.add('kb-space');
  space.textContent = T('Leertaste');
  spaceRow.appendChild(space);
  container.appendChild(spaceRow);

  container.dataset.colors = opts.colors || 'zones';
  updateKeyStates(container, opts);
}

function makeKey(ch, unlockedSet, trainable, layout) {
  const key = document.createElement('div');
  key.className = 'kb-key';
  key.dataset.char = ch;
  key.textContent = ch;
  if (HOME_KEYS.has(ch)) key.classList.add('home');
  if (layout.zoneOf[ch]) key.dataset.zone = layout.zoneOf[ch];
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
  const key = findKey(container, baseKey(ch, container.dataset.layout));
  if (key) key.classList.add('current');
  container.classList.toggle('shift', needsShift(ch, container.dataset.layout));   // Hinweis: Umschalttaste nötig
}

function clearCurrentKey(container) {
  container.querySelectorAll('.kb-key.current').forEach(k => k.classList.remove('current'));
}

function flashKey(container, ch, kind) {
  if (!ch) return;
  const key = findKey(container, baseKey(ch, container.dataset.layout));
  if (!key) return;
  key.classList.remove('flash-ok', 'flash-bad');
  void key.offsetWidth; // Reflow, damit die Animation neu startet
  key.classList.add(kind === 'bad' ? 'flash-bad' : 'flash-ok');
  clearTimeout(key._flashTimer);
  key._flashTimer = setTimeout(() => key.classList.remove('flash-ok', 'flash-bad'), 250);
}

function pressKey(container, ch) {
  const key = findKey(container, baseKey(ch, container.dataset.layout));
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
  needsShift,
  allKeys,
  LAYOUTS
};
