#!/usr/bin/env node
/* Construit sw.js versionné par hash. Network-first pour HTML/scripts, cache-first pour les images. */
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SHELL = [
  'index.html', 'scripts/vl-core.js', 'scripts/vl-gl.js', 'scripts/vl-load.js', 'scripts/vl-worker.js',
  'scripts/vl-audio.js', 'scripts/vl-ui.js', 'scripts/vl-export.js', 'scripts/vl-app.js', 'scripts/vl-main.js',
  'artworks/manifest.json', 'artworks/content.json', 'perf-budget.json'
];
const hash = crypto.createHash('sha256');
let bytes = 0;
for (const rel of SHELL) {
  const f = path.join(ROOT, rel);
  if (!fss.existsSync(f)) throw new Error('fichier manquant : ' + rel);
  const b = await fs.readFile(f); hash.update(rel); hash.update(b); bytes += b.length;
}
const version = 'vl-' + hash.digest('hex').slice(0, 10);
const assets = ['/', ...SHELL.map(f => '/' + f)];
const sw = `'use strict';
/* Généré par scripts/build.mjs — ne pas éditer à la main. */
const VERSION = '${version}';
const SHELL = ${JSON.stringify(assets, null, 2)};
const IMMUTABLE = /^\\/artworks\\/(previews|hd)\\//;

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
  const networkFirst = req.mode === 'navigate' || /\\.(html|js|json|css)$/.test(url.pathname) || url.pathname === '/';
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
`;
await fs.writeFile(path.join(ROOT, 'sw.js'), sw);
await fs.mkdir(path.join(ROOT, 'reports'), { recursive: true });
await fs.writeFile(path.join(ROOT, 'reports/build.json'), JSON.stringify({ at: new Date().toISOString(), version, shellBytes: bytes, shellKb: Math.round(bytes / 1024), assets: SHELL.length }, null, 2) + '\n');
console.log('BUILD · ' + version + ' · shell ' + (bytes / 1024).toFixed(1) + ' Ko brut · ' + SHELL.length + ' fichiers');
