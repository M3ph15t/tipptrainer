// Daten: Übungssprachen (Freischaltreihenfolge, Wortliste) und Lernparameter (alles offline).

// Reihenfolge, in der Buchstaben freigeschaltet werden (grob nach Häufigkeit im Deutschen).
// Enthält alle 26 Buchstaben plus ä, ö, ü, ß.
const UNLOCK_ORDER_DE = [
  'e','n','i','s','r','a','t','d','h','u',
  'l','c','g','m','o','b','w','f','k','z',
  'p','v','ü','ä','ö','ß','j','y','x','q'
];
// Englisch: grob nach Häufigkeit, der Anfang so gewählt, dass es gleich genug echte Wörter gibt.
const UNLOCK_ORDER_EN = [
  'e','t','a','i','n','r','o','s','l','d',
  'h','c','u','m','p','g','f','y','w','b',
  'v','k','x','j','z','q'
];

// Alternative Reihenfolge nach Tastaturlage (Einstellung „Buchstaben nach Tastatur sortieren“):
// Grundreihe von innen nach außen, dann obere und untere Reihe. Buchstaben, die es in der
// Übungssprache nicht gibt, fallen weg.
const KEYBOARD_ORDER_QWERTZ = [
  'f','j','d','k','s','l','a','ö','g','h',
  'r','u','e','i','t','z','w','o','q','p',
  'v','m','c','b','n','x','y','ä','ü','ß'
];

const KEYBOARD_ORDER_QWERTY = [
  'f','j','d','k','s','l','a','g','h',
  'r','u','e','i','t','y','w','o','q','p',
  'v','m','c','b','n','x','z'
];

// Start mit 6 Buchstaben (e n i s r a) – damit gibt es schon gut 70 echte Wörter (Englisch: rund 50).
const START_UNLOCK_COUNT = 6;

// Übungssprachen: Buchstaben in Freischaltreihenfolge und echte Wörter aus js/words.js bzw.
// js/words-en.js (häufigste zuerst).
const LANGUAGES = {
  de: { order: UNLOCK_ORDER_DE, words: [...new Set(window.TIPPTAINER_WORDS)] },
  en: { order: UNLOCK_ORDER_EN, words: [...new Set(window.TIPPTAINER_WORDS_EN)] }
};
// Buchstaben, die sich auf der Belegung direkt tippen lassen
const LAYOUT_ORDER = { 'qwertz-de': KEYBOARD_ORDER_QWERTZ, 'qwerty-us': KEYBOARD_ORDER_QWERTY };

const langOf = (settings) => (settings['lesson.language'] === 'en' ? 'en' : 'de');
const layoutOf = (settings) => (settings['keyboard.layout'] === 'qwerty-us' ? 'qwerty-us' : 'qwertz-de');

// Alle Buchstaben einer Übungssprache, unabhängig von der Belegung (für gespeicherte Werte)
function alphabet(lang) { return LANGUAGES[lang].order; }

// Freischaltreihenfolge für Übungssprache + Belegung. Deutsch auf US-QWERTY: ohne ä ö ü ß.
function unlockOrder(settings, keyboardOrder) {
  const letters = alphabet(langOf(settings)), typable = LAYOUT_ORDER[layoutOf(settings)];
  return keyboardOrder ? typable.filter(c => letters.includes(c)) : letters.filter(c => typable.includes(c));
}

// Wortliste für Übungssprache + Belegung (nur tippbare Wörter)
const wordCache = new Map();
function allWords(settings) {
  const key = langOf(settings) + '|' + layoutOf(settings);
  if (!wordCache.has(key)) {
    const set = new Set(unlockOrder(settings));
    wordCache.set(key, LANGUAGES[langOf(settings)].words.filter(w => [...w].every(c => set.has(c))));
  }
  return wordCache.get(key);
}

// Echte Wörter, die nur aus freigeschalteten Buchstaben bestehen (Häufigkeitsreihenfolge bleibt).
function getLessonWords(unlockedChars, settings) {
  const set = new Set(unlockedChars);
  return allWords(settings).filter(w => [...w].every(c => set.has(c)));
}

// Lernparameter (angelehnt an keybr):
// - Eine Taste gilt als gelernt, wenn ihr eigenes Tempo das Zieltempo erreicht
//   und genug Messwerte vorliegen.
// - Hat der zuletzt freigeschaltete Buchstabe das Ziel erreicht, kommt der nächste dazu
//   (mit „Alte Tasten mitprüfen“ erst, wenn ALLE freien Tasten das Ziel erreichen; siehe engine.js).
const LEARN_CONFIG = {
  lessonChars: 70,          // Grund-Textlänge je Lektion (Zeichen inkl. Leerzeichen)
  focusShare: 0.7,          // Anteil der Wörter, die den Fokus-Buchstaben enthalten
  minSamples: 10,           // Messwerte je Taste, bevor sie als gelernt zählen kann
  minKeyAccuracy: 0.9,      // Mindest-Trefferquote je Taste
  maxGapMs: 2500,           // längere Pausen zählen nicht als Tippzeit
  emaAlpha: 0.15,           // Glättung der Zeit je Taste (gleitender Mittelwert)
  extraLessonChars: 230,    // so viel länger wird der Text bei „Wörter hinzufügen“ = 100 %
  minRealWords: 15,         // weniger echte Wörter → mit erzeugten Wörtern auffüllen (nur falls nötig)
  // Sind alle Buchstaben frei, wird mehr abgewechselt (js/engine.js, guidedWords):
  focusShareAll: 0.35,      // kleinerer Fokus-Anteil
  recentLessons: 5,         // Wörter der letzten so vielen Lektionen möglichst nicht wiederholen
  freqBiasAll: 1.3          // flachere Häufigkeitsgewichtung (2 = stark auf häufige Wörter, 1 = gleichmäßig)
};

window.TIPPTAINER_DATA = {
  langOf,
  layoutOf,
  alphabet,
  unlockOrder,
  allWords,
  getLessonWords,
  LEARN_CONFIG,
  START_UNLOCK_COUNT
};
