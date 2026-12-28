// Lokaler Server für den Tipptrainer: liefert die Seite aus und speichert den
// Fortschritt in einer SQLite-Datenbank (daten/tipptrainer.db). Nur 127.0.0.1, kein Internet.
// Start: node tools/server.cjs   →   http://127.0.0.1:8097/
// Als Tipptrainer.exe (gebaut mit tools/build-exe.mjs) stecken die Seitendateien in der exe;
// die Datenbank liegt dann im Ordner „daten“ neben der exe.
'use strict';
const http = require('node:http');
const { readFile } = require('node:fs/promises');
const { mkdirSync } = require('node:fs');
const { extname, normalize, join, resolve, dirname, sep, relative, isAbsolute } = require('node:path');
const { exec } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

let sea = null;
try { sea = require('node:sea'); if (!sea.isSea()) sea = null; } catch (e) { sea = null; }
const IS_EXE = !!sea;
const root = IS_EXE ? dirname(process.execPath) : resolve(__dirname, '..');
const PORT = parseInt(process.env.TIPPTRAINER_PORT || '8097', 10);
const HOST = '127.0.0.1';
const MAX_BODY = 2 * 1024 * 1024;
// Automatisch beenden, wenn so lange keine Trainer-Seite mehr offen war (die Seite meldet sich jede Minute)
const IDLE_MS = parseInt(process.env.TIPPTRAINER_LEERLAUF_MS || String(5 * 60 * 1000), 10);
// Statistik je Übungssprache: Schlüssel der Seite → Zusatz der Tabellennamen. Deutsch liegt in den
// ursprünglichen Tabellen ohne Zusatz, damit vorhandene Datenbanken unverändert weiter gelten.
const STATS_KEYS = { 'tipptrainer.stats.v1': '', 'tipptrainer.stats.en.v1': '_en' };
const SETTINGS_KEY = 'tipptrainer.settings.v1';

// ---- Sprache ----
// --sprache de|en (sonst Einstellung „Sprache“, sonst Windows-Sprache). Die englischen Texte stehen in
// js/i18n-en.js; in der exe ist die Datei eingebettet.
const SPRACHE_WAHL = (() => {
  const i = process.argv.indexOf('--sprache');
  const v = i >= 0 ? String(process.argv[i + 1] || '').toLowerCase() : '';
  return v === 'de' || v === 'en' ? v : null;
})();
let sprache = SPRACHE_WAHL || (/^de\b/i.test(Intl.DateTimeFormat().resolvedOptions().locale) ? 'de' : 'en');
const EN = (() => {
  try {
    const quelle = IS_EXE ? Buffer.from(sea.getAsset('js/i18n-en.js')).toString('utf8')
      : require('node:fs').readFileSync(join(root, 'js', 'i18n-en.js'), 'utf8');
    const w = {};
    new Function('window', quelle)(w);
    return w.TIPPTAINER_EN;
  } catch (e) { return {}; }
})();
function T(text, ...werte) {
  return ((sprache === 'en' && EN[text]) || text).replace(/\{(\d)\}/g, (m, i) => (i in werte ? String(werte[i]) : m));
}

const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json; charset=utf-8'
};

// ---- Datenbank ----
const dbDir = join(root, 'daten');
mkdirSync(dbDir, { recursive: true });

// Die exe hat kein Konsolenfenster: Meldungen zusätzlich in daten/tipptrainer.log schreiben.
if (IS_EXE) {
  const { appendFileSync } = require('node:fs');
  const logFile = join(dbDir, 'tipptrainer.log');
  const log = (fehler) => (...a) => { try { appendFileSync(logFile, `${new Date().toISOString()} ${fehler ? T('FEHLER') : 'INFO'} ${a.map(String).join(' ')}
`); } catch (e) {} };
  console.log = log(false);
  console.error = log(true);
  process.on('uncaughtException', (e) => { console.error(e && e.stack || e); process.exit(1); });
}
const db = new DatabaseSync(process.env.TIPPTRAINER_DB || join(dbDir, 'tipptrainer.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  -- Einstellungen, Lektionsnummer, Position im eigenen Text, Gesamtwerte (Schlüssel → JSON)
  CREATE TABLE IF NOT EXISTS werte (schluessel TEXT PRIMARY KEY, wert TEXT NOT NULL, geaendert INTEGER NOT NULL);
`);
for (const zusatz of Object.values(STATS_KEYS)) db.exec(`
  -- Lernstand je Taste
  CREATE TABLE IF NOT EXISTS tasten${zusatz} (zeichen TEXT PRIMARY KEY, treffer INTEGER NOT NULL, fehler INTEGER NOT NULL,
    messungen INTEGER NOT NULL, ms REAL NOT NULL);
  -- Freigeschaltete Buchstaben in Reihenfolge der Freischaltung
  CREATE TABLE IF NOT EXISTS freigeschaltet${zusatz} (reihenfolge INTEGER PRIMARY KEY, zeichen TEXT NOT NULL UNIQUE);
  -- Jede gespielte Lektion
  CREATE TABLE IF NOT EXISTS lektionen${zusatz} (ts INTEGER PRIMARY KEY, art TEXT, wpm INTEGER, cpm INTEGER, genauigkeit REAL,
    score INTEGER, zeichen INTEGER, fehler INTEGER, woerter INTEGER, uebersprungen INTEGER NOT NULL DEFAULT 0);
  -- Übungsminuten je Tag
  CREATE TABLE IF NOT EXISTS tage${zusatz} (datum TEXT PRIMARY KEY, minuten REAL NOT NULL);
`);

const q = {
  kvGetAll: db.prepare('SELECT schluessel, wert FROM werte'),
  kvSet: db.prepare('INSERT INTO werte (schluessel, wert, geaendert) VALUES (?, ?, ?) ON CONFLICT(schluessel) DO UPDATE SET wert = excluded.wert, geaendert = excluded.geaendert'),
  kvDel: db.prepare('DELETE FROM werte WHERE schluessel = ?')
};
// Abfragen für die Tabellen einer Übungssprache (z = Zusatz der Tabellennamen)
const statsQueries = (z) => ({
  keysAll: db.prepare(`SELECT * FROM tasten${z}`),
  keySet: db.prepare(`INSERT INTO tasten${z} (zeichen, treffer, fehler, messungen, ms) VALUES (?, ?, ?, ?, ?) ON CONFLICT(zeichen) DO UPDATE SET treffer = excluded.treffer, fehler = excluded.fehler, messungen = excluded.messungen, ms = excluded.ms`),
  unlockedAll: db.prepare(`SELECT zeichen FROM freigeschaltet${z} ORDER BY reihenfolge`),
  unlockedAdd: db.prepare(`INSERT INTO freigeschaltet${z} (reihenfolge, zeichen) VALUES (?, ?)`),
  sessionsLast: db.prepare(`SELECT * FROM (SELECT * FROM lektionen${z} ORDER BY ts DESC LIMIT 100) ORDER BY ts`),
  sessionAdd: db.prepare(`INSERT OR IGNORE INTO lektionen${z} (ts, art, wpm, cpm, genauigkeit, score, zeichen, fehler, woerter, uebersprungen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
  sessionCount: db.prepare(`SELECT COUNT(*) AS n FROM lektionen${z}`),
  daysAll: db.prepare(`SELECT datum, minuten FROM tage${z}`),
  daySet: db.prepare(`INSERT INTO tage${z} (datum, minuten) VALUES (?, ?) ON CONFLICT(datum) DO UPDATE SET minuten = excluded.minuten`)
});
const sq = Object.fromEntries(Object.entries(STATS_KEYS).map(([key, z]) => [key, statsQueries(z)]));
const isStatsKey = (key) => Object.hasOwn(STATS_KEYS, key);

// Gespeicherte Sprachwahl übernehmen (--sprache geht vor)
function uiLanguage() {
  try {
    const v = JSON.parse(q.kvGetAll.all().find(r => r.schluessel === SETTINGS_KEY).wert)['ui.language'];
    return v === 'de' || v === 'en' ? v : null;
  } catch (e) { return null; }
}
if (!SPRACHE_WAHL) sprache = uiLanguage() || sprache;

function tx(fn) {
  db.exec('BEGIN');
  try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// Statistik-Objekt der Seite aus den Tabellen zusammensetzen.
function readStats(statsKey) {
  const t = sq[statsKey];
  const kv = Object.fromEntries(q.kvGetAll.all().map(r => [r.schluessel, r.wert]));
  if (!(statsKey in kv)) return null;
  const base = JSON.parse(kv[statsKey]);
  base.unlockedChars = t.unlockedAll.all().map(r => r.zeichen);
  base.keys = Object.fromEntries(t.keysAll.all().map(r => [r.zeichen, { hits: r.treffer, misses: r.fehler, samples: r.messungen, ms: r.ms }]));
  base.daily = Object.fromEntries(t.daysAll.all().map(r => [r.datum, r.minuten]));
  base.sessions = t.sessionsLast.all().map(r => {
    const s = { ts: r.ts, type: r.art, wpm: r.wpm, cpm: r.cpm, accuracy: r.genauigkeit, score: r.score, chars: r.zeichen, errors: r.fehler, words: r.woerter };
    if (r.uebersprungen) s.skipped = true;
    return s;
  });
  return JSON.stringify(base);
}

const num = (v) => (Number.isFinite(v) ? v : 0);

// Statistik-Objekt der Seite in die Tabellen schreiben.
function writeStats(statsKey, json) {
  const t = sq[statsKey], z = STATS_KEYS[statsKey];
  const s = JSON.parse(json);
  if (!s || typeof s !== 'object') throw new Error(T('ungültige Statistik'));
  tx(() => {
    // Gesamtwerte (ohne die Teile, die eigene Tabellen haben)
    const { unlockedChars, keys, daily, sessions, ...rest } = s;
    q.kvSet.run(statsKey, JSON.stringify(rest), Date.now());
    db.exec(`DELETE FROM freigeschaltet${z}`);
    (Array.isArray(unlockedChars) ? unlockedChars : []).forEach((ch, i) => { if (typeof ch === 'string') t.unlockedAdd.run(i, ch); });
    db.exec(`DELETE FROM tasten${z}`);
    for (const [ch, k] of Object.entries(keys || {})) t.keySet.run(ch, num(k.hits), num(k.misses), num(k.samples), num(k.ms));
    db.exec(`DELETE FROM tage${z}`);
    for (const [d, m] of Object.entries(daily || {})) if (/^\d{4}-\d{2}-\d{2}$/.test(d)) t.daySet.run(d, num(m));
    // Lektionen nur anhängen – ältere bleiben in der Datenbank, auch wenn die Seite nur 100 kennt
    for (const x of Array.isArray(sessions) ? sessions : []) {
      if (!Number.isFinite(x.ts)) continue;
      t.sessionAdd.run(x.ts, typeof x.type === 'string' ? x.type : null, num(x.wpm), Number.isFinite(x.cpm) ? x.cpm : num(x.wpm) * 5,
        num(x.accuracy), num(x.score), num(x.chars), num(x.errors), num(x.words), x.skipped ? 1 : 0);
    }
  });
}

// Statistik zurücksetzen = alle Lernwerte dieser Übungssprache löschen (Einstellungen bleiben).
function resetStats(statsKey) {
  const z = STATS_KEYS[statsKey];
  tx(() => {
    q.kvDel.run(statsKey);
    db.exec(`DELETE FROM freigeschaltet${z}; DELETE FROM tasten${z}; DELETE FROM tage${z}; DELETE FROM lektionen${z};`);
  });
}

function readAll() {
  const out = {};
  for (const r of q.kvGetAll.all()) if (!isStatsKey(r.schluessel)) out[r.schluessel] = r.wert;
  for (const key of Object.keys(STATS_KEYS)) {
    const st = readStats(key);
    if (st !== null) out[key] = st;
  }
  return out;
}

// Seitendatei aus der exe lesen (Schlüssel = Pfad relativ zum Projekt, mit /).
function readAsset(file) {
  const key = relative(root, file).split(sep).join('/');
  try { return Buffer.from(sea.getAsset(key)); }
  catch (e) { const err = new Error('fehlt'); err.code = 'ENOENT'; throw err; }
}

// ---- Eigenes Fenster ----
// Der Trainer läuft in einem eigenen Windows-Fenster (tools\fenster\Fenster.cs) mit WebView2,
// der in Windows eingebauten Anzeige-Komponente. Es wird kein Browser benutzt.
// In der exe stecken Fenster.exe und die WebView2-Dateien; beim Start landen sie in
// daten\fenster\programm (nur wenn sie fehlen oder sich geändert haben). Das WebView2-Profil
// liegt in daten\fenster\profil. Der Fortschritt bleibt in der Datenbank.
// Wird das Fenster geschlossen, beendet sich der Server.
const { spawn } = require('node:child_process');
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const WINDOW_FILES = ['Fenster.exe', 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll'];
const WINDOW_DIR = join(dbDir, 'fenster');
let windowProc = null;

// Ordner mit Fenster.exe bereitstellen; null, wenn nicht vorhanden.
function windowProgramDir() {
  if (!IS_EXE) {
    const dev = join(root, 'tools', 'fenster', 'bin');   // von tools\build-exe.mjs erzeugt
    return existsSync(join(dev, 'Fenster.exe')) ? dev : null;
  }
  const dir = join(WINDOW_DIR, 'programm');
  mkdirSync(dir, { recursive: true });
  for (const name of WINDOW_FILES) {
    let data;
    try { data = Buffer.from(sea.getAsset('fenster/' + name)); } catch (e) { return null; }
    const file = join(dir, name);
    let same = false;
    try { same = readFileSync(file).equals(data); } catch (e) {}
    if (!same) {
      try { writeFileSync(file, data); }
      catch (e) { if (!existsSync(file)) { console.error(T('Fensterdatei nicht schreibbar:'), file, e.message); return null; } }
    }
  }
  return dir;
}

function openInDefaultBrowser(url) {
  console.log(T('Notlösung: öffne im Standardbrowser.'));
  const cmd = process.platform === 'win32' ? `start "" "${url}"`
    : process.platform === 'darwin' ? `open "${url}"`
    : `xdg-open "${url}"`;
  exec(cmd, (e) => { if (e) console.error(T('Browser ließ sich nicht öffnen:'), e.message); });
}

// Fenster öffnen (nur als exe oder mit --oeffnen). watch: Server beenden, wenn das Fenster zugeht.
function openBrowser(watch) {
  if (process.env.TIPPTRAINER_KEIN_BROWSER) return;   // für Tests
  if (!(IS_EXE || process.argv.includes('--oeffnen'))) return;
  const url = `http://${HOST}:${PORT}/` + (SPRACHE_WAHL ? '?lang=' + SPRACHE_WAHL : '');
  const dir = windowProgramDir();
  if (!dir) { console.error(T('Fensterprogramm fehlt.')); return openInDefaultBrowser(url); }
  const profile = join(WINDOW_DIR, 'profil');
  mkdirSync(profile, { recursive: true });
  const wahl = SPRACHE_WAHL || uiLanguage();   // sonst richtet sich das Fenster nach Windows
  const p = spawn(join(dir, 'Fenster.exe'), [url, profile, ...(wahl ? ['--sprache', wahl] : [])], { cwd: dir, stdio: 'ignore', windowsHide: false });
  p.on('error', (e) => { console.error(T('Fenster ließ sich nicht starten:'), e.message); openInDefaultBrowser(url); });
  if (!watch) return;
  windowProc = p;
  p.on('exit', (code) => {
    windowProc = null;
    if (code === 2) { console.error(T('WebView2-Laufzeit fehlt.')); return openInDefaultBrowser(url); }
    console.log(T('Fenster geschlossen – beendet.'));
    // Kurz warten: Die Seite schickt beim Schließen noch die angefangene Lektion (keepalive).
    shutdown(1500);
  });
}

// ---- HTTP ----
// Schutz: nur Anfragen von dieser Seite selbst (Host + Origin prüfen, gegen fremde Webseiten / DNS-Rebinding).
const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
function allowedApi(req) {
  if (!ALLOWED_HOSTS.has(req.headers.host || '')) return false;
  const origin = req.headers.origin;
  if (origin && !ALLOWED_HOSTS.has(origin.replace(/^http:\/\//, ''))) return false;
  return true;
}

function readBody(req) {
  return new Promise((ok, fail) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { fail(new Error(T('zu groß'))); req.destroy(); } else chunks.push(c); });
    req.on('end', () => ok(Buffer.concat(chunks).toString('utf8')));
    req.on('error', fail);
  });
}

function sendJson(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

async function api(req, res, path) {
  if (!allowedApi(req)) return sendJson(res, 403, { fehler: T('nicht erlaubt') });
  lastSeen = Date.now();
  if (path === '/api/da' && req.method === 'POST') return sendJson(res, 200, { ok: true });   // Seite ist noch offen
  if (path === '/api/beenden' && req.method === 'POST') {
    sendJson(res, 200, { ok: true });
    console.log(T('Beendet über den Knopf in der Seite.'));
    return shutdown();
  }
  if (path === '/api/werte' && req.method === 'GET') {
    return sendJson(res, 200, { werte: readAll(), lektionen: Object.values(sq).reduce((n, t) => n + t.sessionCount.get().n, 0) });
  }
  const m = path.match(/^\/api\/werte\/([A-Za-z0-9._-]{1,64})$/);
  if (m) {
    const key = m[1];
    if (req.method === 'PUT') {
      if (!(req.headers['content-type'] || '').startsWith('application/json')) return sendJson(res, 415, { fehler: T('JSON erwartet') });
      const body = await readBody(req);
      const { wert } = JSON.parse(body);
      if (typeof wert !== 'string') return sendJson(res, 400, { fehler: T('wert fehlt') });
      if (isStatsKey(key)) writeStats(key, wert); else q.kvSet.run(key, wert, Date.now());
      if (key === SETTINGS_KEY && !SPRACHE_WAHL) sprache = uiLanguage() || sprache;
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'DELETE') {
      if (isStatsKey(key)) resetStats(key); else q.kvDel.run(key);
      return sendJson(res, 200, { ok: true });
    }
  }
  return sendJson(res, 404, { fehler: T('unbekannt') });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const path = decodeURIComponent(url.pathname);
    if (path.startsWith('/api/')) return await api(req, res, path);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    const file = normalize(join(root, path === '/' ? '/index.html' : path));
    // Nur Dateien der Seite ausliefern – nie die Datenbank oder Werkzeuge.
    // Über relative() geprüft, damit es auch im Laufwerks-Hauptverzeichnis (z. B. E:) stimmt.
    const rel = relative(root, file);
    const first = rel.split(sep)[0].toLowerCase();
    if (!rel || rel.startsWith('..') || isAbsolute(rel) || first === 'daten' || first === 'tools' || first === 'dist' || first === 'fenster') {
      res.writeHead(403); return res.end(T('Verboten'));
    }
    const body = IS_EXE ? readAsset(file) : await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch (e) {
    if (res.headersSent) return res.end();
    if (e.code === 'ENOENT' || e.code === 'EISDIR') { res.writeHead(404); return res.end(T('Nicht gefunden')); }
    console.error(e);
    sendJson(res, 500, { fehler: T('Serverfehler') });
  }
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    // läuft schon (z. B. zweiter Doppelklick) → nur den Browser öffnen
    console.log(T('Der Tipptrainer läuft bereits: {0}', `http://${HOST}:${PORT}/`));
    openBrowser(false);
    setTimeout(() => process.exit(0), 1500);
    return;
  }
  console.error(e);
  process.exit(1);
});
let lastSeen = Date.now();
function shutdown(delayMs = 200) {
  // Beenden über den Knopf: das eigene Fenster gleich mit schließen
  if (windowProc) { const p = windowProc; windowProc = null; p.removeAllListeners('exit'); setTimeout(() => { try { p.kill(); } catch (e) {} }, 150); }
  setTimeout(() => {
    server.close();
    try { db.close(); } catch (e) {}
    process.exit(0);
  }, delayMs);
}
setInterval(() => {
  if (Date.now() - lastSeen > IDLE_MS) { console.log(T('Keine Trainer-Seite mehr offen – beendet.')); shutdown(); }
}, Math.min(30000, IDLE_MS)).unref();

server.listen(PORT, HOST, () => {
  console.log(T('Tipptrainer läuft: {0}', `http://${HOST}:${PORT}/`));
  console.log(T('Datenbank: {0}', process.env.TIPPTRAINER_DB || join(dbDir, 'tipptrainer.db')));
  console.log(T('Beenden: Fenster schließen, Knopf „Beenden“ in der Seite, oder automatisch, wenn keine Trainer-Seite mehr offen ist.'));
  openBrowser(true);
});
