#!/usr/bin/env node
/* Vérifie manifeste, content.json, aperçus et HD. Sortie non nulle en cas d'erreur. */
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const STRICT_HD = process.argv.includes('--strict-hd');
const m = JSON.parse(await fs.readFile(path.join(ROOT, 'artworks/manifest.json'), 'utf8'));
let content = null;
try { content = JSON.parse(await fs.readFile(path.join(ROOT, 'artworks/content.json'), 'utf8')); } catch (e) {}
const errors = [], warnings = [];
const works = m.artworks || [];

if (m.count !== works.length) errors.push('count ' + m.count + ' ≠ artworks ' + works.length);
if (!Array.isArray(m.acts) || m.acts.length !== 10) errors.push('10 actes attendus');
if (works.length < 100) errors.push('moins de 100 œuvres');
const ids = new Set();
let hdCount = 0, hdBytes = 0, hdOver = 0, previewBytes = 0, storyDiff = 0;

for (const w of works) {
  if (!w.id || ids.has(w.id)) errors.push('id absent ou dupliqué: ' + w.id);
  ids.add(w.id);
  if (!w.title || !w.artist) errors.push(w.id + ' : titre ou artiste manquant');
  if (!w.narrative || String(w.narrative).trim().length < 20) errors.push(w.id + ' : narratif absent');
  if (!w.act || !(m.acts || []).some(a => a.id === w.act)) errors.push(w.id + ' : acte inconnu');
  for (const key of ['prev', 'prevAvif']) {
    const rel = w[key];
    if (!rel) { errors.push(w.id + ' : ' + key + ' absent'); continue; }
    if (!fss.existsSync(path.join(ROOT, rel))) errors.push(w.id + ' : fichier ' + key + ' introuvable');
  }
  if (w.prevBytes) previewBytes += w.prevBytes;
  if (w.hd1024 && w.hd1600) {
    hdCount++;
    for (const key of ['hd1024', 'hd1600', 'hd1024Webp', 'hd1600Webp']) {
      const rel = w[key];
      if (!rel) { warnings.push(w.id + ' : ' + key + ' manquant'); continue; }
      const f = path.join(ROOT, rel);
      if (!fss.existsSync(f)) { warnings.push(w.id + ' : ' + key + ' introuvable'); continue; }
      const size = fss.statSync(f).size;
      if (key.startsWith('hd1024') || key.startsWith('hd1600')) hdBytes += 0;
      if (size > 250 * 1024) { hdOver++; if (STRICT_HD) errors.push(w.id + ' : ' + key + ' > 250 Ko (' + size + ')'); }
    }
    hdBytes += (w.hd1024Bytes || 0) + (w.hd1600Bytes || 0) + (w.hd1024WebpBytes || 0) + (w.hd1600WebpBytes || 0);
  } else warnings.push(w.id + ' : HD incomplet');
  if (content && content.works && content.works[w.id] && content.works[w.id].story && content.works[w.id].story !== w.narrative) storyDiff++;
}
if (STRICT_HD && hdCount !== works.length) errors.push('HD strict : ' + hdCount + '/' + works.length + ' œuvres');
if (content) {
  if (!content.acts || content.acts.length !== 10) errors.push('content.json : 10 actes attendus');
  if (storyDiff < works.length * 0.8) errors.push('content.json : notices trop proches des narratifs (' + storyDiff + ')');
} else warnings.push('content.json absent');

for (const rel of ['index.html', 'scripts/vl-main.js', 'scripts/vl-app.js', 'scripts/vl-core.js', 'scripts/vl-gl.js', 'scripts/vl-load.js', 'scripts/vl-worker.js', 'scripts/vl-ui.js', 'scripts/vl-audio.js', 'scripts/vl-export.js', 'sw.js']) {
  if (!fss.existsSync(path.join(ROOT, rel))) errors.push('fichier requis absent : ' + rel);
}
if (fss.existsSync(path.join(ROOT, 'scripts/vl-sw.js'))) errors.push('doublon scripts/vl-sw.js encore présent');
const vercel = await fs.readFile(path.join(ROOT, 'vercel.json'), 'utf8');
if (/"dest":\s*"\/index.html"/.test(vercel)) errors.push('vercel.json contient encore un attrape-tout');
const netlify = await fs.readFile(path.join(ROOT, 'netlify.toml'), 'utf8');
if (/\[\[redirects\]\]/.test(netlify)) errors.push('netlify.toml contient encore des redirections');

const report = {
  at: new Date().toISOString(), works: works.length, acts: (m.acts || []).length,
  hdComplete: hdCount, hdBytes, hdOver250: hdOver, previewBytes, storyDiff,
  errors, warnings: warnings.slice(0, 20), strictHd: STRICT_HD
};
await fs.mkdir(path.join(ROOT, 'reports'), { recursive: true });
await fs.writeFile(path.join(ROOT, 'reports/assets-report.json'), JSON.stringify(report, null, 2) + '\n');
console.log('ASSETS · ' + works.length + ' œuvres · ' + hdCount + '/' + works.length + ' HD · ' + (previewBytes / 1048576).toFixed(2) + ' Mo d’aperçus · ' + Math.round(hdBytes / 1048576) + ' Mo HD');
if (warnings.length) console.log('Avertissements : ' + warnings.length + ' (voir reports/assets-report.json)');
if (errors.length) { console.error('ERREURS :\n- ' + errors.join('\n- ')); process.exit(1); }
console.log('ASSETS OK' + (STRICT_HD ? ' (HD strict)' : ''));
