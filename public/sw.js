// Service Worker nur für Benachrichtigungen. Er greift bewusst nicht in Seitenaufrufe ein und cacht nichts.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let nachricht = {};
  try {
    nachricht = e.data?.json() ?? {};
  } catch {
    // Unlesbarer Inhalt: allgemeiner Text. Ohne sichtbare Meldung entzieht der Browser irgendwann die Erlaubnis.
  }
  e.waitUntil(Promise.all([
    zaehlen(),
    self.registration.showNotification(nachricht.titel ?? 'Elias’ Caps', {
      body: nachricht.text ?? 'Es gibt etwas zu prüfen.',
      icon: 'icon-192.png',
      lang: 'de',
    }),
  ]));
});

// Die App meldet sich, sobald sie sichtbar ist.
self.addEventListener('message', (e) => {
  if (e.data === 'gelesen') e.waitUntil(abzeichenSetzen(() => 0));
});

// ---------- Zahl am App-Symbol: Meldungen seit dem letzten Öffnen ----------

async function zaehlen() {
  const fenster = await self.clients.matchAll({ type: 'window' });
  if (!fenster.some((f) => f.visibilityState === 'visible')) await abzeichenSetzen((bisher) => bisher + 1);
}

/** Fehler nur protokollieren: Die Nachricht selbst muss immer erscheinen. */
async function abzeichenSetzen(aendern) {
  if (!('setAppBadge' in self.navigator)) return;
  try {
    const anzahl = await zaehlerAendern(aendern);
    await (anzahl ? self.navigator.setAppBadge(anzahl) : self.navigator.clearAppBadge());
  } catch (fehler) {
    console.warn('Abzeichen:', fehler);
  }
}

/** Der Browser beendet den Service Worker zwischen zwei Nachrichten, deshalb liegt der Zähler in IndexedDB. */
function zaehlerAendern(aendern) {
  return new Promise((fertig, fehler) => {
    const oeffnen = indexedDB.open('mycaps-abzeichen', 1);
    oeffnen.onupgradeneeded = () => oeffnen.result.createObjectStore('zaehler');
    oeffnen.onerror = () => fehler(oeffnen.error);
    oeffnen.onsuccess = () => {
      const db = oeffnen.result;
      const vorgang = db.transaction('zaehler', 'readwrite');
      const zaehler = vorgang.objectStore('zaehler');
      let neu = 0;
      const lesen = zaehler.get('ungelesen');
      lesen.onsuccess = () => {
        neu = aendern(lesen.result ?? 0);
        zaehler.put(neu, 'ungelesen');
      };
      vorgang.oncomplete = () => { db.close(); fertig(neu); };
      vorgang.onabort = () => { db.close(); fehler(vorgang.error); };
    };
  });
}

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    (async () => {
      const app = new URL('./', self.registration.scope).href;
      const fenster = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const offen = fenster.find((f) => f.url.split(/[?#]/)[0] === app);
      if (!offen) return self.clients.openWindow(`${app}#sammlung`);
      offen.postMessage('sammlung');
      return offen.focus();
    })(),
  );
});
