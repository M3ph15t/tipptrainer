// Daten: Freischaltreihenfolge, deutsche Wortliste und Lernparameter (alles offline).

// Reihenfolge, in der Buchstaben freigeschaltet werden (grob nach Häufigkeit im Deutschen).
// Enthält alle 26 Buchstaben plus ä, ö, ü, ß.
const UNLOCK_ORDER = [
  'e','n','i','s','r','a','t','d','h','u',
  'l','c','g','m','o','b','w','f','k','z',
  'p','v','ü','ä','ö','ß','j','y','x','q'
];

// Alternative Reihenfolge nach Tastaturlage (Einstellung „Buchstaben nach Tastatur sortieren“):
// Grundreihe von innen nach außen, dann obere und untere Reihe.
const KEYBOARD_ORDER = [
  'f','j','d','k','s','l','a','ö','g','h',
  'r','u','e','i','t','z','w','o','q','p',
  'v','m','c','b','n','x','y','ä','ü','ß'
];

function unlockOrder(keyboardOrder) {
  return keyboardOrder ? KEYBOARD_ORDER : UNLOCK_ORDER;
}

// Start mit 6 Buchstaben (e n i s r a) – damit gibt es schon gut 70 echte Wörter.
const START_UNLOCK_COUNT = 6;

// Echte deutsche Wörter aus js/words.js (nach Häufigkeit sortiert, häufigste zuerst).
const ALL_WORDS = [...new Set(window.TIPPTAINER_WORDS)];

// Echte Wörter, die nur aus freigeschalteten Buchstaben bestehen (Häufigkeitsreihenfolge bleibt).
function getLessonWords(unlockedChars) {
  const set = new Set(unlockedChars);
  return ALL_WORDS.filter(w => [...w].every(c => set.has(c)));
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
  UNLOCK_ORDER,
  KEYBOARD_ORDER,
  unlockOrder,
  ALL_WORDS,
  getLessonWords,
  LEARN_CONFIG,
  START_UNLOCK_COUNT
};
