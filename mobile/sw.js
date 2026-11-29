// Cadrage mobile (Phase 9b) — service worker : rend l'application 100 %
// hors-ligne. Il met en cache la coquille de l'app à l'installation, puis
// sert tout depuis le cache. IMPORTANT : il ne touche JAMAIS à IndexedDB
// (les saisies) — il ne gère que les fichiers de l'app.
//
// À chaque publication d'une nouvelle version, INCRÉMENTER CACHE_VERSION :
// le téléphone récupère alors la nouvelle version à la prochaine ouverture
// en ligne, et l'ancien cache est supprimé.
const CACHE_VERSION = 'budget-mobile-v9'; // v9 : une liste rangée par une version plus ancienne est relue (29-11-26)
const FICHIERS = [
  './',
  './index.html',
  './styles.css',
  './core.js',
  './store.js',
  './app.js',
  './manifest.webmanifest',
  './icon.svg',
  './icon-maskable.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_VERSION).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((cles) => Promise.all(cles.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Cache d'abord (offline-first) ; le réseau ne sert qu'à récupérer une
// nouvelle version des fichiers absents du cache. On ne met en cache que
// les requêtes GET de même origine.
// ⚠️ Les appels au relais Google (POST vers une autre origine) ne passent
// donc JAMAIS par ici : ne pas élargir ce filtre (29-11-26).
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res && res.status === 200 && res.type === 'basic') {
        const copie = res.clone();
        caches.open(CACHE_VERSION).then((c) => c.put(req, copie));
      }
      return res;
    }).catch(() => caches.match('./index.html')))
  );
});
