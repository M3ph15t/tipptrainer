// Prüft die Übersetzung: jeder T()/TK()-Schlüssel und jeder feste Text der Seite braucht einen
// englischen Eintrag, kein Eintrag ist überflüssig, Platzhalter stimmen überein.
// Aufruf: node tools/test/uebersetzung.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lies = (f) => readFileSync(join(root, f), 'utf8').replaceAll('\r\n', '\n');
const w = {};
new Function('window', lies('js/i18n-en.js'))(w);
const EN = w.TIPPTAINER_EN;
const fehler = [], benutzt = new Set();
const pruefe = (key, wo) => { benutzt.add(key); if (!Object.hasOwn(EN, key)) fehler.push(`fehlt (${wo}): ${key}`); };

const skripte = ['js/main.js', 'js/engine.js', 'js/keyboard.js', 'js/storage.js', 'js/settings.js', 'js/settings-ui.js', 'tools/server.cjs'];
for (const f of skripte) {
  const code = lies(f).replace(/^\s*\/\/.*$/gm, '');
  for (const m of code.matchAll(/\bTK?\('((?:[^'\\]|\\.)*)'/g)) pruefe(m[1].replace(/\\(.)/g, '$1'), f);
  // Deutsch aussehende Texte, die nicht durch T() gehen
  const rest = code.replace(/\bTK?\('((?:[^'\\]|\\.)*)'/g, '').replace(/\s\/\/ .*$/gm, '');
  const erlaubt = /^(Sprache \/ Language:|Deutsch|English|Franz jagt|The quick|0ß´)/;
  for (const m of rest.matchAll(/'((?:[^'\\\n]|\\.)*)'|"([^"\n]*)"/g)) {
    const t = m[1] ?? m[2];
    if (!erlaubt.test(t) && /[a-zäöüß]{2}/i.test(t) && (/[äöüß]{1}[a-z]|[a-z][äöüß]/i.test(t) || /^[A-Z][a-z]+( |$)/.test(t) && !/^(Escape|Arrow|Backspace|Content|Fenster\.exe|Tipptrainer)/.test(t)))
      fehler.push(`ohne T() (${f}): ${t}`);
  }
}
// Feste Texte: wie js/i18n.js – Textknoten mit mindestens zwei Buchstaben, title, aria-label
const html = lies('index.html').replace(/^[\s\S]*<body>/, '').replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>/g, '');
for (const m of html.matchAll(/>([^<]+)</g)) if (/\p{L}{2}/u.test(m[1])) pruefe(m[1].trim(), 'index.html');
for (const m of html.matchAll(/(?:title|aria-label)="([^"]*)"/g)) pruefe(m[1], 'index.html');

// Eigenname eines Themes, steht ohne TK() in settings.js
benutzt.add('OLED');
for (const [k, v] of Object.entries(EN)) {
  if (!benutzt.has(k)) fehler.push('überflüssig: ' + k);
  const p = (s) => [...new Set(s.match(/\{\d\}/g) || [])].sort().join();
  if (p(k) !== p(v)) fehler.push('Platzhalter: ' + k);
  if (/[äöüßÄÖÜ]/.test(v) && !/Ä, Ö, Ü/.test(v)) fehler.push('Umlaut im Englischen: ' + v);
}
// Fenster: jeder Sprache.T-Text steht in Sprache.cs
const cs = lies('tools/fenster/Sprache.cs');
for (const m of lies('tools/fenster/Fenster.cs').matchAll(/Sprache\.T\(("(?:[^"\\]|\\.)*")/g)) if (!cs.includes('{ ' + m[1])) fehler.push('fehlt (Sprache.cs): ' + m[1]);
if (/MessageBox\.Show\("/.test(lies('tools/fenster/Fenster.cs'))) fehler.push('Fenster.cs: Meldung ohne Sprache.T');

if (fehler.length) { console.log(fehler.join('\n')); process.exit(1); }
console.log(`Übersetzung vollständig: ${Object.keys(EN).length} Texte`);
