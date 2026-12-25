// Lets the app run offline. Online it always takes the newest files; after 3 slow seconds it uses the saved ones.
const CACHE = 'piano-12';
const ASSETS = ['./', 'style.css', 'manifest.webmanifest', 
  ...['app', 'detector', 'songs', 'midi', 'musicxml', 'import', 'omr', 'omr-glyphs', 'omr-worker', 'scenes', 'skins', 'gfx', 'particles', 'staff', 'glyphs', 'season', 'lessons', 'technique', 'fingers', 'timing', 'diary', 'chords', 'colors', 'piano', 'touch', 'edit', 'editor', 'store', 'backup'].map((f) => `js/${f}.js`),
  ...['pdf.min.mjs', 'pdf.worker.min.mjs'].map((f) => `lib/pdfjs-4.10.38/${f}`),
  ...Array.from({ length: 30 }, (_, i) => `sounds/${21 + i * 3}.mp3`),
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((a) => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('piano-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (/\/(sounds|lib)\//.test(req.url)) { e.respondWith(caches.match(req).then((r) => r || fetch(req))); return; } // these never change
  const key = req.mode === 'navigate' ? './' : req;
  const net = fetch(req, req.mode === 'navigate' ? {} : { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) await (await caches.open(CACHE)).put(key, res.clone());
    return res;
  });
  e.waitUntil(net.catch(() => {}));
  e.respondWith((async () => {
    const saved = await caches.match(key, { ignoreSearch: true });
    if (!saved) return net;
    return Promise.race([net.catch(() => saved), new Promise((r) => setTimeout(r, 3000, saved))]);
  })());
});
