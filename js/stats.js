// Statistik: gespeichert in der Datenbank des lokalen Servers (über js/storage.js).
// Datenmodell:
// {
//   version: 2,
//   unlockedChars: ['e','n', ...],   // bisher freigeschaltet (Reihenfolge = Freischaltung)
//   (Zieltempo steht seit den Einstellungen in settings.js)
//   keys: { e: {hits, misses, samples, ms}, ... },  // Werte je Taste
//   totalChars: 0, totalErrors: 0,   // kumulativ
//   streakBest: 0, streakCurrent: 0, // längste fehlerfreie Zeichenfolge
//   sessions: [ {ts, wpm, accuracy, score, chars, errors, words} ],  // letzte 100
//   daily: { 'YYYY-MM-DD': Minuten },                // Tagesziel
//   lastLessonTs: number
// }
// Jede Übungssprache hat ihren eigenen Stand (eigener Schlüssel, eigene Tabellen im Server).
// Deutsch behält den alten Schlüssel, damit vorhandene Daten unverändert weiter gelten.
// Version 1 (ohne keys/targetWpm) wird beim Laden automatisch übernommen.

const STATS_KEY = 'tipptrainer.stats.v1';
const STATS_KEY_EN = 'tipptrainer.stats.en.v1';
const statsKey = (lang) => (lang === 'en' ? STATS_KEY_EN : STATS_KEY);
const SCHEMA_VERSION = 2;
const MAX_SESSIONS = 100;

function defaultStats(unlockedChars) {
  return {
    version: SCHEMA_VERSION,
    unlockedChars: unlockedChars || [],
    keys: {},
    totalChars: 0,
    totalErrors: 0,
    streakBest: 0,
    streakCurrent: 0,
    sessions: [],
    daily: {},
    lastLessonTs: 0
  };
}

function num(v, fallback) {
  return Number.isFinite(v) ? v : fallback;
}

function mergeKeys(obj) {
  const out = {};
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
  for (const [ch, k] of Object.entries(obj)) {
    if (typeof ch !== 'string' || [...ch].length !== 1 || !k || typeof k !== 'object') continue;
    out[ch] = {
      hits: Math.max(0, num(k.hits, 0)),
      misses: Math.max(0, num(k.misses, 0)),
      samples: Math.max(0, num(k.samples, 0)),
      ms: Math.max(0, num(k.ms, 0))
    };
  }
  return out;
}

function mergeWithDefaults(obj, lang) {
  const DATA = window.TIPPTAINER_DATA;
  const base = defaultStats([]);
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return base;
  const out = Object.assign({}, base);
  // Nur bekannte Buchstaben übernehmen, Reihenfolge beibehalten.
  out.unlockedChars = Array.isArray(obj.unlockedChars)
    ? [...new Set(obj.unlockedChars.filter(c => typeof c === 'string' && DATA.alphabet(lang || 'de').includes(c)))]
    : base.unlockedChars;
  // altes Zieltempo (Version 2) nur zur Übernahme in die Einstellungen behalten
  if (Number.isFinite(obj.targetWpm)) out.targetWpm = obj.targetWpm;
  out.keys = mergeKeys(obj.keys);
  out.totalChars = num(obj.totalChars, 0);
  out.totalErrors = num(obj.totalErrors, 0);
  out.streakBest = num(obj.streakBest, 0);
  out.streakCurrent = num(obj.streakCurrent, 0);
  out.sessions = Array.isArray(obj.sessions)
    ? obj.sessions.filter(s => s && typeof s === 'object' && Number.isFinite(s.ts)).slice(-MAX_SESSIONS)
    : [];
  out.daily = (obj.daily && typeof obj.daily === 'object' && !Array.isArray(obj.daily))
    ? Object.fromEntries(Object.entries(obj.daily).filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && Number.isFinite(v)))
    : {};
  out.lastLessonTs = num(obj.lastLessonTs, 0);
  out.version = SCHEMA_VERSION;
  return out;
}

function loadStats(lang) {
  try {
    const raw = window.TIPPTAINER_STORE.getItem(statsKey(lang));
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (obj && typeof obj === 'object') return mergeWithDefaults(obj, lang);
  } catch (e) { /* Beschädigte Daten ignorieren und neu anfangen */ }
  return null;
}

function saveStats(stats, lang) {
  try {
    window.TIPPTAINER_STORE.setItem(statsKey(lang), JSON.stringify(mergeWithDefaults(stats, lang)));
    return true;
  } catch (e) {
    return false;
  }
}

function resetStats(lang) {
  try { window.TIPPTAINER_STORE.removeItem(statsKey(lang)); } catch (e) {}
}

function localDateKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDailyMinutes(stats, minutes) {
  const key = localDateKey(new Date());
  stats.daily = stats.daily || {};
  const cur = stats.daily[key] || 0;
  stats.daily[key] = +(cur + Math.max(0, minutes)).toFixed(2);
  return key;
}

function getDailyMinutes(stats) {
  const key = localDateKey(new Date());
  return (stats.daily && stats.daily[key]) || 0;
}

function trimSessions(stats, max = MAX_SESSIONS) {
  if (stats.sessions.length > max) stats.sessions = stats.sessions.slice(-max);
}

// ---- Werte je Taste ----

// Messwerte einer Lektion einrechnen: samples = [{ch, ms}], misses = {ch: Anzahl}, hits = {ch: Anzahl}
function applyKeySamples(stats, lessonKeys, alpha) {
  stats.keys = stats.keys || {};
  const get = (ch) => (stats.keys[ch] = stats.keys[ch] || { hits: 0, misses: 0, samples: 0, ms: 0 });
  for (const [ch, n] of Object.entries(lessonKeys.hits)) get(ch).hits += n;
  for (const [ch, n] of Object.entries(lessonKeys.misses)) get(ch).misses += n;
  for (const s of lessonKeys.samples) {
    const k = get(s.ch);
    // Gleitender Mittelwert: neuere Messungen zählen mehr, Ausreißer werden gedämpft.
    k.ms = k.samples === 0 ? s.ms : k.ms + alpha * (s.ms - k.ms);
    k.samples += 1;
  }
}

// Tempo einer Taste in Zeichen pro Minute.
function keyCpm(k) {
  return k && k.ms > 0 ? 60000 / k.ms : 0;
}

// Tempo einer Taste in WPM (1 Wort = 5 Zeichen).
function keyWpm(k) {
  return Math.round(keyCpm(k) / 5);
}

function keyAccuracy(k) {
  if (!k) return 1;
  const total = k.hits + k.misses;
  return total > 0 ? k.hits / total : 1;
}

// Lernstand einer Taste von 0 bis 1 (1 = Ziel erreicht). targetCpm = Zieltempo in Zeichen/Minute.
function keyConfidence(stats, ch, targetCpm) {
  const cfg = window.TIPPTAINER_DATA.LEARN_CONFIG;
  const k = stats.keys && stats.keys[ch];
  if (!k || k.samples === 0) return 0;
  const speed = keyCpm(k) / targetCpm;
  const enough = Math.min(1, k.samples / cfg.minSamples);
  const accOk = keyAccuracy(k) >= cfg.minKeyAccuracy ? 1 : 0.9;
  return Math.max(0, Math.min(1, speed * enough * accOk));
}

window.TIPPTAINER_STATS = {
  loadStats,
  defaultStats,
  saveStats,
  resetStats,
  addDailyMinutes,
  getDailyMinutes,
  trimSessions,
  mergeWithDefaults,
  applyKeySamples,
  keyCpm,
  keyWpm,
  keyAccuracy,
  keyConfidence,
  statsKey,
  SCHEMA_VERSION
};
