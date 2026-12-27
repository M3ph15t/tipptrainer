# Tipptrainer

[English](README.md)

Offline-Tipptrainer für das Zehnfingersystem, Deutsch und Englisch, auf deutscher QWERTZ- oder
US-QWERTY-Tastatur, angelehnt an das Lernprinzip von [keybr.com](https://www.keybr.com) (eigene Umsetzung, kein Code von dort). Läuft
komplett ohne Internet: keine CDNs, keine Schriften oder Schnittstellen von außen. Der Lernstand
liegt in einer lokalen SQLite-Datenbank.

## Funktionen

- **Geführte Lektionen:** Start mit 6 Buchstaben; ein neuer kommt dazu, sobald der zuletzt
  freigeschaltete das Zieltempo erreicht (Standard 175 Zeichen/Minute = 35 WPM, einstellbar). Der
  schwächste Buchstabe ist Fokus und kommt in 70 % der Wörter vor.
- **Alle Buchstaben frei:** Fokus-Anteil 35 %, Wörter der letzten 5 Lektionen werden gemieden. Sind
  alle Tasten im Ziel, wechselt der Fokus zufällig unter den 5 langsamsten.
- **Freies Schreiben:** echte, abwechslungsreiche Wörter ohne Fokus; die Tastenwerte werden weiter
  gemessen.
- Tagesziel in Prozent, Verlauf, Tastenstatistik, Bildschirmtastatur mit Fingerfarben, Töne,
  mehrere Farbschemata, Einstellungsseite.

- **Übungssprache** Deutsch oder Englisch (je rund 8000 Wörter) mit getrenntem Lernstand und
  **Tastaturbelegung** Deutsch – QWERTZ oder US-Englisch – QWERTY (Einstellungen › Tastatur).

## Sprache

Die Oberfläche folgt der Windows-Anzeigesprache: Deutsch, sonst Englisch. Umstellen unter
Einstellungen › Sonstiges › „Sprache / Language“. Neue Nutzer mit nicht deutschem Windows beginnen mit
Übungssprache Englisch und US-QWERTY; vorhandene Einstellungen und Lernstände bleiben, wie sie sind.
Oberfläche, Übungssprache und Belegung lassen sich unabhängig voneinander einstellen. Die Belegung
betrifft nur die Anzeige und sollte zur Tastatur in Windows passen.

Zum Ausprobieren: `Tipptrainer.exe --sprache en` (oder `de`), im Browser `?lang=en`.

## Aufbau

| Teil | Datei |
|---|---|
| Seite | `index.html`, `css/style.css`, `assets/favicon.svg` |
| Ablauf, Anzeige | `js/main.js` |
| Lektionen, Fokus, Freischalten | `js/engine.js`, Parameter in `js/data.js` |
| Wortlisten | `js/words.js`, `js/nouns.js` (Deutsch), `js/words-en.js` (Englisch) |
| Sprache der Oberfläche | `js/i18n.js`, englische Texte in `js/i18n-en.js` |
| Einstellungen | `js/settings.js`, `js/settings-ui.js` |
| Statistik, Speichern | `js/stats.js`, `js/storage.js` |
| Tastatur, Töne | `js/keyboard.js`, `js/sounds.js` |
| Server (Node, SQLite, nur 127.0.0.1) | `tools/server.cjs` |
| Programmfenster (WinForms + WebView2) | `tools/fenster/Fenster.cs`, `Sprache.cs`, gebaut mit `tools/fenster/bauen.ps1` |
| Tests | `tools/test/logik.mjs`, `tools/test/uebersetzung.mjs` |
| EXE bauen | `tools/build-exe.mjs`, `tools/icon-setzen.ps1`, `tools/tipptrainer.ico` |

## Starten ohne EXE

Braucht Node.js 22.5 oder neuer (eingebautes `node:sqlite`):

```
node tools/server.cjs --oeffnen
```

Ohne `--oeffnen` startet nur der Server; die Seite ist dann unter `http://127.0.0.1:8097/` erreichbar.
Umgebungsvariablen: `TIPPTRAINER_PORT` (Standard 8097), `TIPPTRAINER_DB` (Pfad der Datenbank),
`TIPPTRAINER_KEIN_BROWSER=1` (kein Fenster, für Tests), `TIPPTRAINER_LEERLAUF_MS` (Selbstbeenden,
wenn keine Seite mehr offen ist, Standard 5 Minuten).

## Als EXE bauen (Windows)

```
powershell -ExecutionPolicy Bypass -File tools/fenster/bauen.ps1
node tools/build-exe.mjs
```

Der erste Schritt baut das Programmfenster mit dem in Windows enthaltenen `csc.exe` und holt die
WebView2-Bibliotheken von nuget.org. Der zweite erzeugt `dist/Tipptrainer.exe`: eine
Node-Einzeldatei (SEA) mit eingebetteter Seite und eingebettetem Fenster, ohne Konsolenfenster.
Beim Start legt sie neben sich den Ordner `daten/` an (Datenbank, Fensterprofil, Log).

Tests: `node tools/test/logik.mjs` (Wortwahl, Trefferzählung, Speicherung in beiden Sprachen) und
`node tools/test/uebersetzung.mjs` (keine Übersetzung fehlt).

Hinweis für Änderungen: Normale Speicheranfragen nie mit `keepalive` schicken (64-KB-Grenze des
Browsers je Seite); `keepalive` nur beim Schließen in `STORE.flush()`.

## Lizenz

Code: MIT, siehe [LICENSE](LICENSE). Für die Wortlisten gelten die Lizenzen ihrer Quellen:

- `js/words.js` beruht auf den Häufigkeitslisten von
  [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords) (Daten aus OpenSubtitles,
  **CC BY-SA 4.0**), gefiltert mit dem Hunspell-Wörterbuch igerman98 von Björn Jacke.
- `js/nouns.js` ist aus igerman98 erzeugt (**GPLv2/GPLv3**).
- `js/words-en.js` ist eine eigene Zusammenstellung für dieses Projekt (MIT wie der Code).
