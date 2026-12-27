// Oberflächensprache: Die deutschen Texte stehen im Quelltext und sind zugleich die Schlüssel,
// js/i18n-en.js enthält die englischen Entsprechungen.  T('Lektion {0}', 3) → „Lektion 3“ / “Lesson 3”
// Reihenfolge: ?lang=de|en in der Adresse, dann Einstellung ui.language, dann Windows-Anzeigesprache.
// Alles Nichtdeutsche wird Englisch. Gespeicherte Werte werden nie übersetzt, nur Angezeigtes.

const I18N = (function () {
  const EN = window.TIPPTAINER_EN;
  const MERK_KEY = 'tipptrainer.sprache';   // Kopie im Browser, damit beim Laden nichts aufblitzt
  const fehlend = new Set();                // Schlüssel ohne Übersetzung (für Tests)
  const seite = [];                         // feste Texte aus index.html: [Knoten, Attribut|null, Schlüssel]
  let sprache = 'de';

  const gueltig = (v) => v === 'de' || v === 'en';
  let adresse = new URLSearchParams(location.search).get('lang');
  if (!gueltig(adresse)) adresse = null;

  // Windows-Anzeigesprache; das Programmfenster (Fenster.cs) reicht sie durch, sonst Browsersprache
  function systemsprache() {
    return /^de\b/i.test(window.TIPPTRAINER_SYSTEMSPRACHE || navigator.language || '') ? 'de' : 'en';
  }

  function T(text, ...werte) {
    let s = text;
    if (sprache === 'en') {
      if (Object.prototype.hasOwnProperty.call(EN, text)) s = EN[text]; else fehlend.add(text);
    }
    return s.replace(/\{(\d)\}/g, (m, i) => (i in werte ? String(werte[i]) : m));
  }

  // Feste Texte der Seite einmal einsammeln (vor dem Füllen durch main.js)
  function sammeln() {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const n = walker.currentNode;
      if (/^(SCRIPT|STYLE)$/.test(n.parentNode.nodeName) || !/\p{L}{2}/u.test(n.data)) continue;
      seite.push([n, null, n.data]);
    }
    for (const el of document.body.querySelectorAll('[title], [aria-label]')) {
      for (const a of ['title', 'aria-label']) if (el.hasAttribute(a)) seite.push([el, a, el.getAttribute(a)]);
    }
  }

  function uebersetzeSeite() {
    document.documentElement.lang = sprache;
    for (const [n, attr, text] of seite) {
      const neu = text.replace(text.trim(), () => T(text.trim()));
      if (attr) n.setAttribute(attr, neu); else n.data = neu;
    }
  }

  // Einstellung anwenden: 'auto' | 'de' | 'en'. vonHand = im Einstellungsfenster gewählt (geht vor ?lang).
  // Liefert true, wenn sich die Anzeigesprache geändert hat.
  function anwenden(einstellung, vonHand) {
    if (vonHand) adresse = null;
    const neu = adresse || (gueltig(einstellung) ? einstellung : systemsprache());
    if (!adresse) try { localStorage.setItem(MERK_KEY, neu); } catch (e) {}
    if (neu === sprache) return false;
    sprache = neu;
    uebersetzeSeite();
    return true;
  }

  sammeln();
  let gemerkt = null;
  try { gemerkt = localStorage.getItem(MERK_KEY); } catch (e) {}
  sprache = adresse || (gueltig(gemerkt) ? gemerkt : systemsprache());
  uebersetzeSeite();

  return {
    T, anwenden, fehlend,
    sprache: () => sprache,
    // Vorgabe für Übungssprache und Belegung bei neuen Nutzern
    vorgabe: () => adresse || systemsprache(),
    gebiet: () => (sprache === 'de' ? 'de-DE' : 'en-US')
  };
})();

window.TIPPTAINER_I18N = I18N;
const T = I18N.T;
const TK = (text) => text;   // markiert Texte in Tabellen, die erst beim Anzeigen durch T() gehen
