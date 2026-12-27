# Tipptrainer

[Deutsch](README.de.md)

An offline touch-typing tutor for English and German, for US QWERTY and German QWERTZ keyboards. The
learning method is inspired by [keybr.com](https://www.keybr.com) (independent implementation, no code
taken from there). It runs entirely without internet access: no CDNs, no external fonts or APIs. Your
progress is stored in a local SQLite database. (“Tipptrainer” is German for “typing tutor”.)

## Features

- **Guided lessons:** You start with 6 letters; a new one is added as soon as the most recently
  unlocked letter reaches the target speed (default: 175 characters per minute = 35 WPM, adjustable).
  Your weakest letter is the focus and appears in about 70% of the words.
- **All letters unlocked:** The focus share drops to 35%, and words from the last 5 lessons are avoided.
  Once all keys reach the target, the focus switches randomly among the 5 slowest ones.
- **Free typing:** Real, varied words without a focus; key data is still recorded.
- **Practice language** English or German (about 8,000 words each) with separate progress, and
  **keyboard layout** US QWERTY or German QWERTZ (Settings › Keyboard).
- Daily goal in percent, history, key statistics, on-screen keyboard with finger colors, sounds,
  several color themes, settings page.

## Language

The interface follows the Windows display language: German on German Windows, English everywhere else.
You can change it under Settings › Other › “Sprache / Language”. New users on a non-German Windows start
with English as the practice language and the US QWERTY layout; existing settings and progress are left
as they are. Interface language, practice language, and keyboard layout can be set independently. The
layout only affects what is displayed and should match your keyboard layout in Windows.

To try a language: `Tipptrainer.exe --sprache en` (or `de`), or `?lang=en` in the browser.

## Download

Get `Tipptrainer.exe` from the
[releases page](https://github.com/M3ph15t/tipptrainer/releases/latest). There is no installer: put it
in a folder of its own where you can write, because it creates the folder `daten` (database, window
profile, log) next to itself. To uninstall it, delete that folder and the exe. The window uses the
WebView2 Runtime, which is included in Windows 11.

## Project structure

| Part | File |
|---|---|
| Page | `index.html`, `css/style.css`, `assets/favicon.svg` |
| Program flow, display | `js/main.js` |
| Lessons, focus, unlocking | `js/engine.js`, parameters in `js/data.js` |
| Word lists | `js/words-en.js` (English), `js/words.js`, `js/nouns.js` (German) |
| Interface language | `js/i18n.js`, English texts in `js/i18n-en.js` |
| Settings | `js/settings.js`, `js/settings-ui.js` |
| Statistics, saving | `js/stats.js`, `js/storage.js` |
| Keyboard, sounds | `js/keyboard.js`, `js/sounds.js` |
| Server (Node, SQLite, 127.0.0.1 only) | `tools/server.cjs` |
| Program window (WinForms + WebView2) | `tools/fenster/Fenster.cs`, `Sprache.cs`, built with `tools/fenster/bauen.ps1` |
| Tests | `tools/test/logik.mjs`, `tools/test/uebersetzung.mjs` |
| Building the EXE | `tools/build-exe.mjs`, `tools/icon-setzen.ps1`, `tools/tipptrainer.ico` |

Comments and identifiers in the code are in German.

## Running without the EXE

Requires Node.js 22.5 or later (built-in `node:sqlite`):

```
node tools/server.cjs --oeffnen
```

Without `--oeffnen` (“open”), only the server starts; the page is then available at
`http://127.0.0.1:8097/`. Environment variables: `TIPPTRAINER_PORT`, `TIPPTRAINER_DB` (path of the
database), `TIPPTRAINER_KEIN_BROWSER=1` (no window, for tests), `TIPPTRAINER_LEERLAUF_MS` (the server
exits when no page has been open for this long, default 5 minutes).

## Building the EXE (Windows)

```
powershell -ExecutionPolicy Bypass -File tools/fenster/bauen.ps1
node tools/build-exe.mjs
```

The first step builds the program window with the `csc.exe` included in Windows and downloads the
WebView2 libraries from nuget.org. The second creates `dist/Tipptrainer.exe`: a Node single executable
application (SEA) with the page and the window embedded, without a console window; it needs a Node
version that supports `--build-sea`. On startup it creates the folder `daten/` (“data”) next to itself.

Tests: `node tools/test/logik.mjs` (word selection, hit counting, and saving in both languages) and
`node tools/test/uebersetzung.mjs` (no translation is missing).

When changing the code: never send regular save requests with `keepalive` (browsers limit it to 64 KB
per page); use `keepalive` only on closing, in `STORE.flush()`.

## License

Code: MIT, see [LICENSE](LICENSE). The word lists are subject to the licenses of their sources:

- `js/words-en.js` was compiled for this project (MIT, like the code).
- `js/words.js` is based on the frequency lists from
  [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords) (data from OpenSubtitles,
  **CC BY-SA 4.0**), filtered with the Hunspell dictionary igerman98 by Björn Jacke.
- `js/nouns.js` was generated from igerman98 (**GPLv2/GPLv3**).
