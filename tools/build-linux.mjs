// Baut dist/Tipptrainer (Linux): Node als Einzeldatei (SEA) mit tools/server.cjs als Hauptskript
// und den Seitendateien als eingebettete Dateien. Das Fensterprogramm (Windows/WebView2) fehlt
// absichtlich; der Server öffnet auf Linux den Standardbrowser (xdg-open).
// Aufruf im Projektordner:  node tools/build-linux.mjs
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const basis = join(dist, 'basis');
const ziel = join(dist, 'Tipptrainer');
const config = join(dist, 'sea-config-linux.json');

function dateien(ordner) {
  return readdirSync(ordner, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? dateien(join(ordner, e.name)) : [join(ordner, e.name)]);
}

// Eingebettete Dateien: Schlüssel = Pfad relativ zum Projekt mit „/" (so liest sie server.cjs)
const assets = {};
for (const f of [join(root, 'index.html'), ...['js', 'css', 'assets'].flatMap(o => dateien(join(root, o)))]) {
  assets[relative(root, f).split(sep).join('/')] = f;
}

mkdirSync(dist, { recursive: true });
for (const f of [basis, ziel]) rmSync(f, { force: true });

// Node als Basis kopieren (kein PE-Subsystem, kein Symbol – das ist Windows-only)
copyFileSync(process.execPath, basis);

// Skript und Dateien einbetten – Pfade relativ zum Projektordner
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
rmSync(basis, { force: true }); rmSync(config, { force: true });

const mb = (statSync(ziel).size / 1048576).toFixed(1);
console.log(`Fertig: ${ziel} (${mb} MB, Node ${process.version}, ${Object.keys(assets).length} eingebettete Dateien)`);