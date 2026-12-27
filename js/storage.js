// Speicher: Fortschritt und Einstellungen liegen in der Datenbank des lokalen Servers
// (tools/server.cjs → daten/tipptrainer.db), nicht im Browser.
// Die Seite arbeitet mit einer Kopie im Speicher; jede Änderung wird der Reihe nach
// an den Server geschickt. Ohne Server (Datei direkt geöffnet) wird nichts gespeichert.

const Store = (function () {
  const KEYS = ['tipptrainer.stats.v1', 'tipptrainer.settings.v1', 'tipptrainer.lessonNo', 'tipptrainer.customPos'];
  const mem = new Map();
  let online = false;
  let queue = Promise.resolve();
  let lastError = null;
  const failed = new Set();   // Schlüssel, deren letztes Speichern fehlschlug
  const listeners = [];

  function notify() { listeners.forEach(fn => { try { fn(status()); } catch (e) {} }); }
  function status() { return { online, error: lastError }; }

  // Schreibvorgänge nacheinander ausführen (Reihenfolge bleibt erhalten).
  // PUT schickt den Wert, der beim Senden aktuell ist – so überschreibt ein älterer, noch
  // wartender Auftrag nie einen neueren, der schon mit flush() hinausging.
  // Kein keepalive: Der Browser erlaubt dafür nur 64 KB je Seite, die Statistik hat ~12 KB –
  // nach wenigen Lektionen schlug das Speichern sonst still fehl (Fehler 06.12.2026).
  // keepalive nur in flush() beim Schließen der Seite.
  function enqueue(method, key) {
    if (!online) return;
    queue = queue.then(async () => {
      try {
        const value = mem.get(key);
        if (method === 'PUT' && value === undefined) return;
        const r = await fetch('/api/werte/' + encodeURIComponent(key), {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: method === 'PUT' ? JSON.stringify({ wert: value }) : undefined
        });
        await r.text();
        if (!r.ok) throw new Error('HTTP ' + r.status);
        // Meldung erst weg, wenn alle fehlgeschlagenen Werte wieder gespeichert sind
        if (failed.delete(key) && failed.size === 0 && lastError) { lastError = null; notify(); }
      } catch (e) {
        failed.add(key);
        lastError = T('Speichern fehlgeschlagen – läuft der Server noch?');
        notify();
      }
    });
  }

  // Alte Daten aus dem Browser (frühere Version) einmalig in die Datenbank übernehmen.
  async function migrateFromBrowser() {
    let moved = 0;
    for (const key of KEYS) {
      let v = null;
      try { v = localStorage.getItem(key); } catch (e) {}
      if (v === null || mem.has(key)) continue;
      mem.set(key, v);
      enqueue('PUT', key);
      moved++;
    }
    await queue;
    if (moved > 0 && !lastError) {
      try { KEYS.forEach(k => localStorage.removeItem(k)); } catch (e) {}
    }
    return moved;
  }

  // Übergabe von der direkt geöffneten Datei (file://): Deren Browserdaten kann die
  // Server-Seite nicht lesen, daher kommen sie als Adress-Anhang #uebernahme=… mit.
  async function importFromHash() {
    const m = location.hash.match(/^#uebernahme=(.+)$/);
    if (!m) return 0;
    history.replaceState(null, '', location.pathname + location.search);
    let data;
    try { data = JSON.parse(decodeURIComponent(m[1])); } catch (e) { return 0; }
    let moved = 0;
    for (const key of KEYS) {
      if (typeof data[key] !== 'string' || mem.has(key)) continue;   // Vorhandenes nie überschreiben
      mem.set(key, data[key]);
      enqueue('PUT', key);
      moved++;
    }
    await queue;
    return moved;
  }

  // Alte Browserdaten dieser Datei-Seite (nur bei file://)
  function legacyData() {
    const out = {};
    try { for (const k of KEYS) { const v = localStorage.getItem(k); if (v !== null) out[k] = v; } } catch (e) {}
    return Object.keys(out).length ? out : null;
  }

  let imported = 0;
  const ready = (async () => {
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      try {
        const r = await fetch('/api/werte', { cache: 'no-store' });
        if (r.ok) {
          const data = await r.json();
          for (const [k, v] of Object.entries(data.werte || {})) mem.set(k, v);
          online = true;
          imported = await importFromHash() + await migrateFromBrowser();
          // Lebenszeichen: Server beendet sich, wenn längere Zeit keine Seite mehr offen ist
          setInterval(() => { fetch('/api/da', { method: 'POST' }).catch(() => {}); }, 60000);
        }
      } catch (e) { /* kein Server */ }
    }
    notify();
    return status();
  })();

  return {
    ready,
    status,
    imported: () => imported,
    // Server beenden, nachdem alle Speichervorgänge erledigt sind
    async quit() {
      await queue;
      await fetch('/api/beenden', { method: 'POST' });
      online = false;
    },
    // Adresse der Server-Seite samt alten Daten (für den Übernahme-Knopf bei file://)
    importUrl() {
      const d = location.protocol === 'file:' ? legacyData() : null;
      return d ? 'http://127.0.0.1:8097/#uebernahme=' + encodeURIComponent(JSON.stringify(d)) : null;
    },
    onStatus(fn) { listeners.push(fn); },
    getItem(key) { return mem.has(key) ? mem.get(key) : null; },
    setItem(key, value) {
      const v = String(value);
      if (mem.get(key) === v) return;
      mem.set(key, v);
      enqueue('PUT', key);
    },
    // Sofort senden, ohne auf die Warteschlange zu warten – beim Schließen der Seite
    // (pagehide) läuft die Warteschlange nicht mehr weiter; keepalive-Anfragen schon.
    flush(keys) {
      if (!online) return;
      for (const key of keys) {
        if (!mem.has(key)) continue;
        try {
          fetch('/api/werte/' + encodeURIComponent(key), {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ wert: mem.get(key) }), keepalive: true
          }).catch(() => {});
        } catch (e) {}
      }
    },
    removeItem(key) {
      if (!mem.has(key)) return;
      mem.delete(key);
      enqueue('DELETE', key);
    }
  };
})();

window.TIPPTAINER_STORE = Store;
