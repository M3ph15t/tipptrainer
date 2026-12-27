// Baut dist\Tipptrainer.exe: Node als Einzeldatei (SEA) mit tools\server.cjs als Hauptskript,
// den Seitendateien und dem Fensterprogramm (tools\fenster\bin) als eingebettete Dateien.
// Aufruf im Projektordner:  node tools\build-exe.mjs
// Vorher einmal tools\fenster\bauen.ps1 ausführen (baut das Fensterprogramm nach tools\fenster\bin).
// Danach dist\Tipptrainer.exe an ihren Ort kopieren (Trainer vorher beenden, den Ordner „daten“ nie überschreiben).
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, openSync, readSync, writeSync, closeSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Meldungen in der Windows-Sprache; --sprache de|en erzwingt eine
const wahl = process.argv[process.argv.indexOf('--sprache') + 1];
const deutsch = process.argv.includes('--sprache') ? wahl === 'de' : /^de\b/i.test(Intl.DateTimeFormat().resolvedOptions().locale);
const T = (de, en) => (deutsch ? de : en);

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const basis = join(dist, 'basis.exe');
const ziel = join(dist, 'Tipptrainer.exe');
const config = join(dist, 'sea-config.json');
const fensterBin = join(root, 'tools', 'fenster', 'bin');

// Alle Dateien eines Ordners (rekursiv) als Liste absoluter Pfade
function dateien(ordner) {
  return readdirSync(ordner, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? dateien(join(ordner, e.name)) : [join(ordner, e.name)]);
}

// Eingebettete Dateien: Schlüssel = Pfad relativ zum Projekt mit „/“ (so liest sie server.cjs)
const assets = {};
for (const f of [join(root, 'index.html'), ...['js', 'css', 'assets'].flatMap(o => dateien(join(root, o)))]) {
  assets[relative(root, f).split(sep).join('/')] = f;
}
for (const name of ['Fenster.exe', 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll']) {
  const f = join(fensterBin, name);
  if (!existsSync(f)) throw new Error(T(`Fensterdatei fehlt: ${f} – zuerst tools\\fenster\\bauen.ps1 ausführen`, `Window file missing: ${f} – run tools\\fenster\\bauen.ps1 first`));
  assets['fenster/' + name] = f;
}

mkdirSync(dist, { recursive: true });
for (const f of [basis, ziel]) rmSync(f, { force: true });

// 1. Node kopieren, Konsolenfenster abschalten (PE-Subsystem 3 → 2) und Symbol setzen
copyFileSync(process.execPath, basis);
{
  const fd = openSync(basis, 'r+');
  const b = Buffer.alloc(4);
  readSync(fd, b, 0, 4, 0x3c);
  const sub = b.readUInt32LE(0) + 4 + 20 + 68;   // PE-Kopf + COFF-Kopf + Abstand zum Feld „Subsystem“
  readSync(fd, b, 0, 2, sub);
  if (b.readUInt16LE(0) !== 3) throw new Error(T('Unerwartetes Subsystem: ', 'Unexpected subsystem: ') + b.readUInt16LE(0));
  b.writeUInt16LE(2, 0);
  writeSync(fd, b, 0, 2, sub);
  closeSync(fd);
}
execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(root, 'tools', 'icon-setzen.ps1'),
  '-Exe', basis, '-Ico', join(root, 'tools', 'tipptrainer.ico'), '-Sprache', T('de', 'en')], { stdio: 'inherit' });

// 2. Skript und Dateien einbetten – alle Pfade relativ zum Projektordner, damit kein
//    absoluter Pfad des Bau-Rechners in der exe landet (Node speichert den Pfad von „main“).
const rel = (f) => relative(root, f).split(sep).join('/');
for (const k of Object.keys(assets)) assets[k] = rel(assets[k]);
writeFileSync(config, JSON.stringify({
  main: 'tools/server.cjs',
  executable: rel(basis),
  output: rel(ziel),
  disableExperimentalSEAWarning: true,
  assets
}, null, 2));
execFileSync(process.execPath, ['--build-sea', config], { stdio: 'inherit', cwd: root });
for (const f of [basis, config]) rmSync(f, { force: true });

const mb = (statSync(ziel).size / 1048576).toFixed(1), anzahl = Object.keys(assets).length;
console.log(T(`Fertig: ${ziel} (${mb} MB, Node ${process.version}, ${anzahl} eingebettete Dateien)`,
  `Done: ${ziel} (${mb} MB, Node ${process.version}, ${anzahl} embedded files)`));
