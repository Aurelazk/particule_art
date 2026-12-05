'use strict';
/* VOIE LACTÉE — Service Worker. Change VERSION à chaque déploiement. */
const VERSION = '2026-12-05-2339';
const APP = 'vl-app-' + VERSION;
const IMG = 'vl-img-v1';
const SHELL = ['/', '/index.html', '/artworks/manifest.json',
  '/scripts/vl-core.js', '/scripts/vl-gl.js', '/scripts/vl-load.js', '/scripts/vl-worker.js',
  '/scripts/vl-audio.js', '/scripts/vl-ui.js', '/scripts/vl-export.js', '/scripts/vl-app.js', '/scripts/vl-main.js'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL).catch(() => {}))); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== APP && k !== IMG).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const p = url.pathname;
  if (p.startsWith('/artworks/previews/') || p.startsWith('/artworks/hd/')) {
    e.respondWith(caches.open(IMG).then(c => c.match(req).then(hit => hit || fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => Response.error()))));
    return;
  }
  e.respondWith(fetch(req).then(r => { if (r.ok) { const copy = r.clone(); caches.open(APP).then(c => c.put(req, copy)); } return r; }).catch(() => caches.match(req).then(hit => hit || (req.mode === 'navigate' ? caches.match('/index.html') : Response.error()))));
});