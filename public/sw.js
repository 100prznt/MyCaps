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
  e.waitUntil(
    self.registration.showNotification(nachricht.titel ?? 'Elias’ Caps', {
      body: nachricht.text ?? 'Es gibt etwas zu prüfen.',
      icon: 'icon-192.png',
      lang: 'de',
    }),
  );
});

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
