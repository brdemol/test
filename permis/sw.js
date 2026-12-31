// Garde l'application sur le téléphone : réponse immédiate depuis la copie locale, mise à jour en arrière-plan.
const CACHE = 'gps-examen-21';
const FICHIERS = ['./', 'index.html', 'style.css', 'app.js', 'moteur.js', 'reseau.js', 'freinage.js', 'vitesse.js', 'examen.js', 'ecoute.js', 'parole.js', 'carte.js', 'ordres/claire.json', 'ordres/alice.json', 'ordres/emma.json', 'ordres/louis.json', 'ordres/hugo.json', 'ordres/marc.json', 'voix/ouvrier.js', 'voix/micro.js', 'voix/sherpa.js', 'voix/sherpa-asr.js', 'tomtom.js', 'rues.js', 'vision.js', 'modele.js', 'manifest.webmanifest', 'icone-180.png', 'icone-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(K => Promise.all(K.filter(k => k.startsWith('gps-examen-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (/\/voix\/(encoder|decoder|joiner|tokens|sherpa\.wasm)/.test(e.request.url)) return; // gros fichiers : gérés par l'app, dans un cache à part
  e.respondWith(caches.open(CACHE).then(async c => {
    const local = await c.match(e.request, { ignoreSearch: true });
    const reseau = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (local) { e.waitUntil(reseau.catch(() => {})); return local; } return reseau;
  }));
});
