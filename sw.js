'use strict';
/* Généré par scripts/build.mjs — ne pas éditer à la main. */
const VERSION = 'vl-1fa0fe9b8c';
const SHELL = [
  "/",
  "/index.html",
  "/scripts/vl-core.js",
  "/scripts/vl-gl.js",
  "/scripts/vl-load.js",
  "/scripts/vl-worker.js",
  "/scripts/vl-audio.js",
  "/scripts/vl-ui.js",
  "/scripts/vl-export.js",
  "/scripts/vl-app.js",
  "/scripts/vl-main.js",
  "/artworks/manifest.json",
  "/artworks/content.json",
  "/perf-budget.json"
];
const IMMUTABLE = /^\/artworks\/(previews|hd)\//;

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await Promise.all(SHELL.map(async u => {
      try { const r = await fetch(u, { cache: 'reload' }); if (r.ok) await c.put(u, r); } catch (err) {}
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (IMMUTABLE.test(url.pathname)) {
    e.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok) { const c = await caches.open(VERSION); c.put(req, r.clone()); }
      return r;
    })());
    return;
  }
  const networkFirst = req.mode === 'navigate' || /\.(html|js|json|css)$/.test(url.pathname) || url.pathname === '/';
  if (networkFirst) {
    e.respondWith((async () => {
      try {
        const r = await fetch(req);
        if (r.ok) { const c = await caches.open(VERSION); c.put(req, r.clone()); }
        return r;
      } catch (err) {
        const hit = await caches.match(req);
        if (hit) return hit;
        if (req.mode === 'navigate') return caches.match('/index.html');
        return new Response('', { status: 504 });
      }
    })());
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req)));
});
