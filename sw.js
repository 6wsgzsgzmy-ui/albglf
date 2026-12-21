// Service worker généré par tools/build-sw.mjs — met tout le jeu en cache pour jouer hors ligne.
const CACHE = 'albatros-golf-860b947b7d';
const ASSETS = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/style.css",
  "js/core/noise.js",
  "js/core/rng.js",
  "js/core/spline.js",
  "js/game/career.js",
  "js/game/challenges.js",
  "js/game/clubs.js",
  "js/game/courses.js",
  "js/game/custom.js",
  "js/game/game.js",
  "js/game/holegen.js",
  "js/game/physics.js",
  "js/game/save.js",
  "js/game/surfaces.js",
  "js/main.js",
  "js/render/camera.js",
  "js/render/golfer.js",
  "js/render/holeview.js",
  "js/render/props.js",
  "js/render/scene.js",
  "js/render/sky.js",
  "js/render/terrain.js",
  "js/render/vegetation.js",
  "js/render/water.js",
  "js/ui/audio.js",
  "js/ui/editor.js",
  "js/ui/hud.js",
  "js/ui/menus.js",
  "vendor/three.module.min.js",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png"
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((resp) => {
        if (resp && resp.ok) {
          const copy = resp.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return resp;
      }).catch(() => (req.mode === 'navigate' ? caches.match('index.html') : undefined));
    }),
  );
});
