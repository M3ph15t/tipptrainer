// Prüft Wortwahl, Freischalten, Trefferzählung, Tastaturbild und getrennte Speicherung für
// beide Übungssprachen und Belegungen. Aufruf: node tools/test/logik.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Seitenskripte ohne Browser laden. vorgabe = Sprache des Windows, das nachgestellt wird
function seite(vorgabe, speicher = new Map()) {
  const T = (s, ...w) => s.replace(/\{(\d)\}/g, (m, i) => w[i]);
  const ctx = vm.createContext({ T, TK: (s) => s, performance, console });
  ctx.window = ctx;
  ctx.TIPPTAINER_I18N = { vorgabe: () => vorgabe };
  ctx.TIPPTAINER_STORE = {
    getItem: (k) => speicher.has(k) ? speicher.get(k) : null,
    setItem: (k, v) => speicher.set(k, v), removeItem: (k) => speicher.delete(k)
  };
  for (const f of ['words', 'words-en', 'nouns', 'data', 'settings', 'stats', 'keyboard', 'engine']) {
    vm.runInContext(readFileSync(join(root, 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
  }
  return { DATA: ctx.TIPPTAINER_DATA, SET: ctx.TIPPTAINER_SETTINGS, STATS: ctx.TIPPTAINER_STATS, KB: ctx.TIPPTAINER_KEYBOARD, ENGINE: ctx.TIPPTAINER_ENGINE, speicher };
}
const s = seite('de');
const { DATA, SET, STATS, KB, ENGINE } = s;
const CFG = DATA.LEARN_CONFIG;
const plain = (x) => JSON.parse(JSON.stringify(x));
const opts = { stopOnError: true, forgiveErrors: false, spaceSkipsWords: false };

for (const [sprache, belegung, anzahl] of [['de', 'qwertz-de', 30], ['de', 'qwerty-us', 26], ['en', 'qwerty-us', 26], ['en', 'qwertz-de', 26]]) {
  const name = sprache + '/' + belegung;
  const set = { ...SET.defaultSettings(sprache), 'lesson.language': sprache, 'keyboard.layout': belegung };
  const order = DATA.unlockOrder(set), tasten = new Set(KB.allKeys(belegung));

  // Buchstaben, Reihenfolge nach Lage, Tastaturbild, Fingerzonen
  assert.equal(order.length, anzahl, name);
  assert.deepEqual([...DATA.unlockOrder(set, true)].sort(), [...order].sort(), name);
  assert.ok(order.every(c => tasten.has(c)), name);
  assert.equal(tasten.size, KB.allKeys(belegung).length, 'doppelte Taste ' + name);
  for (const t of tasten) assert.ok(KB.LAYOUTS[belegung].zoneOf[t], `Taste ${t} ohne Finger (${name})`);
  for (const z of '.,?!:;') {   // eingestreute Satzzeichen sind tippbar und finden ihre Taste
    assert.ok(tasten.has(KB.baseKey(z, belegung)), `${z} ${name}`);
    assert.equal(KB.needsShift(z, belegung), !tasten.has(z), `${z} ${name}`);
  }

  // Wortliste
  const words = DATA.allWords(set);
  assert.ok(words.length > 3500 && new Set(words).size === words.length, name + ' ' + words.length);
  assert.ok(words.every(w => [...w].every(c => order.includes(c))), name);

  // Vom Start bis zu allen Buchstaben durchtippen: Text nur aus freien Buchstaben, Zählung stimmt
  const stats = STATS.defaultStats([]);
  ENGINE.ensureUnlocked(stats, set);
  assert.equal(stats.unlockedChars.length, 6);
  let lektionen = 0, jetzt = 1000, fokus = 0, woerter = 0;
  while (lektionen < 400) {
    const l = ENGINE.newLesson(stats, set, CFG, {});
    const frei = new Set([...stats.unlockedChars, ' ']);
    assert.ok(l.chars.every(c => frei.has(c)), `${name}: ${l.text}`);
    if (stats.unlockedChars.length < anzahl) { fokus += l.words.filter(w => w.includes(l.focus)).length; woerter += l.words.length; }
    ENGINE.typeChar(l, '§', jetzt += 200, opts);        // ein Fehler am ersten Zeichen
    for (const c of l.chars) ENGINE.typeChar(l, c, jetzt += 200, opts);
    assert.ok(l.finished);
    assert.equal(l.errors, 1);
    assert.equal(l.correct, l.chars.length);
    const treffer = Object.values(l.keys.hits).reduce((a, b) => a + b, 0);
    assert.equal(treffer, l.chars.filter(c => c !== ' ').length - 1);
    assert.deepEqual(plain(l.keys.misses), { [l.chars[0]]: 1 });
    STATS.applyKeySamples(stats, l.keys, CFG.emaAlpha);
    lektionen++;
    const neu = ENGINE.nextCharsToUnlock(stats, set);
    if (!neu.length && stats.unlockedChars.length === anzahl) break;
    stats.unlockedChars.push(...neu);
  }
  assert.deepEqual(plain(stats.unlockedChars), plain(order), name);
  assert.ok(fokus / woerter > 0.6, `${name}: Fokus-Anteil ${fokus / woerter}`);

  // Übrige Lektionsarten
  const bunt = { ...set, 'lesson.capitals': 0.5, 'lesson.punctuators': 0.5, 'lesson.nounsCapitalized': true };
  for (const [k, v] of [['lesson.type', 'wordlist'], ['lesson.type', 'numbers'], ['lesson.guided.freeWriting', true], ['lesson.guided.naturalWords', false]]) {
    const l = ENGINE.newLesson(stats, { ...bunt, [k]: v }, CFG, {});
    assert.ok(l.chars.every(c => c === ' ' || tasten.has(KB.baseKey(c, belegung))), `${name} ${k}: ${l.text}`);
  }
  console.log(`${name}: ${words.length} Wörter, alle ${anzahl} Buchstaben nach ${lektionen} Lektionen, Fokus-Anteil ${(100 * fokus / woerter).toFixed(0)} %`);
}

// Nomen groß nur im Deutschen
const nomen = (l) => { const e = { ...SET.defaultSettings(l), 'lesson.type': 'wordlist', 'lesson.nounsCapitalized': true, 'lesson.length': 1 }; return ENGINE.newLesson(STATS.defaultStats([]), e, CFG, {}).text; };
assert.match(nomen('de'), /[A-ZÄÖÜ]/);
assert.doesNotMatch(nomen('en'), /[A-Z]/);
// Eigener Text: englischer Apostroph bleibt im Wort, deutsches Verhalten wie bisher
const eigen = (l, t) => plain(ENGINE.customTextWords({ ...SET.defaultSettings(l), 'lesson.customText.content': t })).join(' ');
assert.equal(eigen('en', "Don’t say 'hello', it's me!"), "don't say hello it's me");
assert.equal(eigen('de', "Grüß Gott, wie geht's?"), 'grüß gott wie geht s');

// Einstellungen: neue Nutzer nach Windows-Sprache, alte Dateien und alter Lernstand bleiben Deutsch/QWERTZ
const art = (e) => [e['lesson.language'], e['keyboard.layout'], e['ui.language']];
const en = seite('en');
assert.deepEqual(art(en.SET.loadSettings(null)), ['en', 'qwerty-us', 'auto']);
assert.deepEqual(art(SET.loadSettings(null)), ['de', 'qwertz-de', 'auto']);
assert.deepEqual(art(en.SET.loadSettings({ targetWpm: 40 })), ['de', 'qwertz-de', 'auto']);
const alt = seite('en', new Map([['tipptrainer.settings.v1', '{"lesson.targetSpeed":200,"ui.theme":"hell"}']]));
const geladen = alt.SET.loadSettings(null);
assert.deepEqual(art(geladen), ['de', 'qwertz-de', 'auto']);
assert.equal(geladen['lesson.targetSpeed'], 200);
assert.equal(geladen['ui.theme'], 'hell');
// Umlaute bleiben gespeichert, auch wenn gerade US-QWERTY eingestellt ist
STATS.saveStats({ ...STATS.defaultStats(['e', 'ä', 'ß']), keys: { ä: { hits: 5, misses: 1, samples: 5, ms: 300 } } }, 'de');
assert.deepEqual(plain(STATS.loadStats('de').unlockedChars), ['e', 'ä', 'ß']);
assert.equal(STATS.loadStats('en'), null);

// Server: Deutsch und Englisch liegen getrennt in der Datenbank (eigener Ordner, eigener Port)
const ordner = mkdtempSync(join(tmpdir(), 'tipptrainer-test-'));
const PORT = process.env.TIPPTRAINER_PORT || '8187', url = `http://127.0.0.1:${PORT}`;
mkdirSync(join(ordner, 'tools'));
cpSync(join(root, 'tools', 'server.cjs'), join(ordner, 'tools', 'server.cjs'));
cpSync(join(root, 'js'), join(ordner, 'js'), { recursive: true });
const p = spawn(process.execPath, [join(ordner, 'tools', 'server.cjs'), '--sprache', 'en'], { env: { ...process.env, TIPPTRAINER_PORT: PORT, TIPPTRAINER_KEIN_BROWSER: '1', TIPPTRAINER_DB: '' }, stdio: ['ignore', 'pipe', 'inherit'] });
let ausgabe = '';
p.stdout.on('data', d => { ausgabe += d; });
try {
  const ende = Date.now() + 10000;
  while (!ausgabe.includes(PORT) && p.exitCode === null && Date.now() < ende) await new Promise(r => setTimeout(r, 100));
  assert.match(ausgabe, /Tipptrainer is running/);
  const put = async (k, wert) => assert.equal((await fetch(`${url}/api/werte/${k}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ wert }) })).status, 200);
  const alle = async () => (await (await fetch(url + '/api/werte')).json()).werte;
  const stand = (ch, ts) => JSON.stringify({ ...STATS.defaultStats([ch]), totalChars: ts, keys: { [ch]: { hits: 1, misses: 0, samples: 1, ms: 200 } }, daily: { '2026-01-02': ts }, sessions: [{ ts, type: 'guided', wpm: 30, cpm: 150, accuracy: 1, score: 1, chars: 1, errors: 0, words: 1 }] });
  await put('tipptrainer.stats.v1', stand('ä', 1));
  const vorher = (await alle())['tipptrainer.stats.v1'];
  await put('tipptrainer.stats.en.v1', stand('e', 2));
  const w = await alle();
  assert.equal(w['tipptrainer.stats.v1'], vorher);
  assert.deepEqual(JSON.parse(w['tipptrainer.stats.en.v1']), JSON.parse(stand('e', 2)));
  assert.equal((await fetch(`${url}/api/werte/tipptrainer.stats.en.v1`, { method: 'DELETE' })).status, 200);
  assert.equal((await alle())['tipptrainer.stats.v1'], vorher);
  assert.equal((await alle())['tipptrainer.stats.en.v1'], undefined);
  console.log('Server: Statistiken getrennt');
  await fetch(url + '/api/beenden', { method: 'POST' });
  await new Promise(r => p.exitCode === null ? p.on('exit', r) : r());
} finally {
  if (p.exitCode === null) p.kill();
  rmSync(ordner, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
console.log('alles in Ordnung');
