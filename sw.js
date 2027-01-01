// Service worker: rende l'app disponibile offline. Cambia VERSION a ogni rilascio.
const VERSION = 'v407.09';
const FILES = ['./', 'index.html', 'guida.html', 'styles.css', 'manifest.json', 'privacy.html', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'manifest-light.json', 'icon-light-180.png', 'icon-light-192.png', 'icon-light-512.png',
  'js/app.js', 'js/fit.js', 'js/metrics.js', 'js/intervals.js', 'js/advice.js', 'js/calendar.js', 'js/fuel.js', 'js/coach.js', 'js/readiness.js', 'js/analysis.js', 'js/plan.js', 'js/wkedit.js', 'js/prefsync.js', 'js/wkguide.js', 'js/news.js', 'js/rideana.js', 'js/road.js', 'js/cloud.js', 'js/cloudadmin.js', 'js/cloudme.js', 'js/friends.js', 'js/guide.js', 'js/icons.js', 'js/barretta.js', 'js/exhow.js', 'js/exfig.js', 'js/extimer.js',
  'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'];

// cache 'reload': all'installazione si scaricano i file nuovi, mai le copie vecchie del browser
// (altrimenti si potevano mescolare il codice nuovo e lo stile vecchio)
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Rete prima (così vedi sempre la versione nuova), cache se offline. Le chiamate API non passano dalla cache.
self.addEventListener('fetch', e => {
  // Solo i file dell'app e le librerie: niente dati personali (API, proxy) né mappe, che riempirebbero la memoria
  const url = new URL(e.request.url);
  const mine = url.origin === self.location.origin || url.hostname === 'cdnjs.cloudflare.com' || url.hostname === 'unpkg.com' || url.hostname === 'cdn.jsdelivr.net';
  if (e.request.method !== 'GET' || !mine) return;
  e.respondWith(
    // no-cache: chiede sempre a GitHub se il file è cambiato, invece di usare la copia del browser (che dura 10 minuti).
    fetch(e.request, { cache: 'no-cache' }).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return r; }
      // file mancante sul server (per esempio per qualche minuto durante una pubblicazione): si usa la copia salvata
      return caches.match(e.request).then(c => c || r);
    }).catch(() => caches.match(e.request))
  );
});

// la versione del service worker attivo (per il controllo delle notifiche nella pagina Amici)
self.addEventListener('message', e => { if (e.data?.ask === 'version') e.ports?.[0]?.postMessage({ version: VERSION }); });
// Notifiche push dal cloud di KAIROS (richieste di amicizia): { title, body, tag, url }
self.addEventListener('push', e => {
  let m = {}; try { m = e.data?.json() || {}; } catch { m = { body: e.data?.text() }; }
  e.waitUntil(Promise.all([
    self.registration.showNotification(m.title || 'KAIROS', { body: m.body || '', tag: m.tag || 'kairos', icon: 'icon-192.png', badge: 'icon-192.png', data: { url: m.url || './' } }),
    // nuova richiesta: pallino sull'icona; se KAIROS è aperta si aggiorna la lista amici
    m.tag === 'fr-in' && self.navigator.setAppBadge ? self.navigator.setAppBadge().catch(() => {}) : null,
    self.clients.matchAll({ type: 'window' }).then(cs => cs.forEach(c => c.postMessage({ fr: m.tag || 1 }))),
  ]));
});
// Toccando la notifica: se KAIROS è già aperta si porta davanti sulla pagina Amici, altrimenti si apre
self.addEventListener('notificationclick', e => {
  e.notification.close();
  let url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  if (!url.startsWith(self.registration.scope)) url = self.registration.scope; // si apre solo KAIROS, mai un altro sito
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const c = cs.find(x => x.url.startsWith(self.registration.scope));
    if (c) { c.postMessage({ open: new URL(url).searchParams.get('apri') }); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
