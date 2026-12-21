// Génère sw.js avec la liste des fichiers à mettre en cache (jeu 100 % hors ligne).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root = path.resolve(new URL('..', import.meta.url).pathname);
const list = ['./', 'index.html', 'manifest.webmanifest'];
const walk = (d) => {
  for (const f of fs.readdirSync(path.join(root, d))) {
    const p = path.join(d, f);
    const st = fs.statSync(path.join(root, p));
    if (st.isDirectory()) walk(p);
    else if (!f.endsWith('.LICENSE')) list.push(p.split(path.sep).join('/'));
  }
};
['css', 'js', 'vendor', 'icons'].forEach(walk);
const h = crypto.createHash('sha1');
for (const f of list.slice(1)) h.update(fs.readFileSync(path.join(root, f)));
const ver = h.digest('hex').slice(0, 10);
const sw = `// Service worker généré par tools/build-sw.mjs — met tout le jeu en cache pour jouer hors ligne.
const CACHE = 'albatros-golf-${ver}';
const ASSETS = ${JSON.stringify(list, null, 2)};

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
`;
fs.writeFileSync(path.join(root, 'sw.js'), sw);
console.log(`sw.js : ${list.length} fichiers, version ${ver}`);
