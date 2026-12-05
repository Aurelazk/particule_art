#!/usr/bin/env node
/**
 * Voie Lactée — pipeline HD.
 *
 * Télécharge pour chaque œuvre une version 1600 px depuis Wikimedia Commons
 * (URL de vignette, pas l'original : plus rapide et suffisant), puis encode
 * deux niveaux : 1024 px et 1600 px, en AVIF (repli WebP), noms hachés,
 * ≤ 250 Ko chacun. Met à jour artworks/manifest.json.
 *
 *   node scripts/gen-hd.mjs [--force] [--limit=N] [--only=id1,id2]
 *
 * Les fichiers sont écrits dans artworks/hd/. Le script est reprenable :
 * un fichier déjà présent et référencé dans le manifest est conservé.
 */
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const MANIFEST = path.join(ROOT, 'artworks/manifest.json');
const HD_DIR = path.join(ROOT, 'artworks/hd');
const CACHE = path.join('/tmp/vl-hd');
const SRC_DIR = path.join(CACHE, 'src');
const TMP_DIR = path.join(HD_DIR, '.tmp');
const META_OUT = path.join(ROOT, 'artworks/source-meta.json');
const UA = 'VoieLactee/1.0 (projet galerie libre; contact local)';
const args = new Set(process.argv.slice(2));
const FORCE = args.has('--force');
const LIMIT = Number([...args].find(a => a.startsWith('--limit='))?.split('=')[1] || 0);
const ONLY = [...args].find(a => a.startsWith('--only='))?.split('=')[1]?.split(',').filter(Boolean) || [];

const SIZES = [
  { key: '1024', field: 'hd1024', max: 1024, avifCrf: 33, webpQ: 80 },
  { key: '1600', field: 'hd1600', max: 1600, avifCrf: 35, webpQ: 82 },
];
const MAX_BYTES = 250 * 1024;

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));

function fileTitleFromSource(src) {
  try {
    const u = new URL(src);
    if (!/commons\.wikimedia\.org$/.test(u.hostname)) return null;
    const raw = decodeURIComponent(u.pathname.replace(/^\/wiki\//, ''));
    if (!raw.startsWith('File:')) return null;
    return raw;
  } catch { return null; }
}

function curl(args) {
  return new Promise((resolve, reject) => {
    execFile('curl', ['-sS', '--max-time', '60', '-H', 'User-Agent: ' + UA, ...args],
      { maxBuffer: 64 * 1024 * 1024 },
      (err, stdout, stderr) => err ? reject(new Error(err.message + ' ' + String(stderr).slice(0, 200))) : resolve(stdout));
  });
}

async function fetchJson(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const txt = await curl(['-H', 'Accept: application/json', url]);
      return JSON.parse(txt);
    } catch (e) {
      if (i === tries - 1) throw e;
      await sleep(800 * (i + 1));
    }
  }
}

async function commonsMeta(titles) {
  const out = new Map();
  for (let i = 0; i < titles.length; i += 25) {
    const batch = titles.slice(i, i + 25);
    const url = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2' +
      '&prop=imageinfo&iiprop=url%7Csize%7Cextmetadata&iiurlwidth=1600&titles=' +
      encodeURIComponent(batch.join('|'));
    const j = await fetchJson(url);
    for (const p of j?.query?.pages || []) {
      const ii = p.imageinfo?.[0];
      if (!ii) continue;
      const md = ii.extmetadata || {};
      const val = k => String(md[k]?.value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      const rec = {
        title: p.title,
        descriptionurl: ii.descriptionurl,
        thumburl: ii.thumburl,
        thumbwidth: ii.thumbwidth,
        thumbheight: ii.thumbheight,
        width: ii.width,
        height: ii.height,
        artist: val('Artist'),
        credit: val('Credit'),
        date: val('DateTimeOriginal'),
        license: val('LicenseShortName'),
        usageTerms: val('UsageTerms'),
        description: val('ImageDescription'),
        objectName: val('ObjectName'),
      };
      out.set(p.title, rec);
      out.set(p.title.replace(/ /g, '_'), rec);
    }
    if (i + 25 < titles.length) await sleep(250);
  }
  return out;
}

async function download(url, dest) {
  if (!FORCE && fss.existsSync(dest) && fss.statSync(dest).size > 1024) return dest;
  await fs.mkdir(path.dirname(dest), { recursive: true });
  for (let i = 0; i < 4; i++) {
    try {
      await curl(['-L', '--retry', '2', '-o', dest, url]);
      const st = fss.statSync(dest);
      if (st.size < 1024) throw new Error('fichier trop petit');
      return dest;
    } catch (e) {
      if (i === 3) throw e;
      await sleep(1000 * (i + 1));
    }
  }
}

function ffmpeg(args) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => { err += d; });
    p.on('close', code => code === 0 ? resolve() : reject(new Error('ffmpeg ' + code + ': ' + err.slice(0, 300))));
  });
}

function hash8(buf) { return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 8); }

async function encode(src, w, out, kind, crf, quality) {
  const scale = `scale='min(${w},iw)':-2:flags=lanczos`;
  if (kind === 'avif') {
    await ffmpeg(['-i', src, '-vf', scale, '-c:v', 'libaom-av1', '-still-picture', '1', '-crf', String(crf), '-cpu-used', '8', '-row-mt', '1', out]);
  } else {
    await ffmpeg(['-i', src, '-vf', scale, '-c:v', 'libwebp', '-quality', String(quality), '-compression_level', '6', out]);
  }
}

async function encodeCapped(src, w, sizeDef, ext) {
  let crf = ext === 'avif' ? sizeDef.avifCrf : 0;
  let q = ext === 'webp' ? sizeDef.webpQ : 0;
  for (let attempt = 0; attempt < 5; attempt++) {
    const tmp = path.join(TMP_DIR, `enc-${process.pid}-${Math.random().toString(36).slice(2)}.${ext}`);
    await encode(src, w, tmp, ext, crf, q);
    const buf = await fs.readFile(tmp);
    if (buf.length <= MAX_BYTES || attempt === 4) {
      const h = hash8(buf);
      const name = path.join(HD_DIR, `${path.basename(tmp, '.' + ext)}.${h}.${ext}`);
      await fs.mkdir(HD_DIR, { recursive: true });
      // remove the temp name, keep deterministic id-based name
      await fs.rename(tmp, name);
      return { buf, name };
    }
    await fs.unlink(tmp);
    if (ext === 'avif') crf += 3; else q = Math.max(58, q - 6);
    log(`    ${ext} > 250 Ko, nouvel essai (crf=${crf} q=${q})`);
  }
}

async function main() {
  const manifest = JSON.parse(await fs.readFile(MANIFEST, 'utf8'));
  let works = manifest.artworks;
  if (ONLY.length) works = works.filter(w => ONLY.includes(w.id));
  works = works.slice(0, LIMIT || works.length);
  await fs.mkdir(SRC_DIR, { recursive: true });
  await fs.mkdir(HD_DIR, { recursive: true });
  await fs.mkdir(TMP_DIR, { recursive: true });

  const existing = new Map(manifest.artworks.map(w => [w.id, w]));
  const needMeta = works.filter(w => !existing.get(w.id)?.hd1024 || FORCE);
  log(`${works.length} œuvres · ${needMeta.length} à traiter`);

  const titles = [...new Set(needMeta.map(w => fileTitleFromSource(w.source)).filter(Boolean))];
  log(`métadonnées Commons : ${titles.length} fichiers`);
  const meta = await commonsMeta(titles);
  const sourceMeta = {};
  try { Object.assign(sourceMeta, JSON.parse(await fs.readFile(META_OUT, 'utf8'))); } catch {}

  const results = [];
  let done = 0;
  for (const w of works) {
    const cur = existing.get(w.id);
    if (!FORCE && cur?.hd1024 && cur?.hd1600 &&
        fss.existsSync(path.join(ROOT, cur.hd1024)) && fss.existsSync(path.join(ROOT, cur.hd1600)) &&
        fss.existsSync(path.join(ROOT, cur.hd1024Webp)) && fss.existsSync(path.join(ROOT, cur.hd1600Webp))) {
      results.push(cur); done++;
      continue;
    }
    const title = fileTitleFromSource(w.source);
    const md = title ? (meta.get(title) || meta.get(title.replace(/_/g, ' '))) : null;
    if (!md?.thumburl) {
      log(`SKIP ${w.id} — source Commons introuvable (${title || 'URL non Commons'})`);
      results.push(cur || w);
      continue;
    }
    sourceMeta[w.id] = { ...md, source: w.source };
    const srcFile = path.join(SRC_DIR, w.id + '.jpg');
    try {
      await download(md.thumburl, srcFile);
    } catch (e) {
      log(`SKIP ${w.id} — téléchargement échoué: ${e.message}`);
      results.push(cur || w);
      continue;
    }
    const patch = {
      sourceWidth: md.width, sourceHeight: md.height,
      sourceLicense: md.license || w.license,
      sourceArtist: md.artist || w.artist,
      sourceDate: md.date || w.year,
      sourceCredit: md.credit || w.credit || '',
      sourceVerifiedAt: new Date().toISOString().slice(0, 10),
    };
    for (const def of SIZES) {
      for (const ext of ['avif', 'webp']) {
        const tmpBase = `${w.id}.${def.key}`;
        try {
          // deterministic base name: id.size.<hash>.<ext>
          const src = srcFile;
          let crf = ext === 'avif' ? def.avifCrf : 0;
          let q = ext === 'webp' ? def.webpQ : 0;
          let out = null;
          for (let attempt = 0; attempt < 5; attempt++) {
            const tmp = path.join(TMP_DIR, `${tmpBase}.${process.pid}.${attempt}.tmp.${ext}`);
            await encode(src, def.max, tmp, ext, crf, q);
            const buf = await fs.readFile(tmp);
            if (buf.length <= MAX_BYTES || attempt === 4) {
              const h = hash8(buf);
              const rel = `artworks/hd/${tmpBase}.${h}.${ext}`;
              await fs.rename(tmp, path.join(ROOT, rel));
              out = { rel, bytes: buf.length };
              break;
            }
            await fs.unlink(tmp);
            if (ext === 'avif') crf += 3; else q = Math.max(56, q - 6);
          }
          if (ext === 'avif') {
            patch[ext === 'avif' ? def.field : def.field + 'Webp'] = out.rel;
            patch[def.field + 'Bytes'] = out.bytes;
          } else {
            patch[def.field + 'Webp'] = out.rel;
            patch[def.field + 'WebpBytes'] = out.bytes;
          }
        } catch (e) {
          log(`ERREUR ${w.id} ${def.key} ${ext}: ${e.message}`);
        }
      }
    }
    Object.assign(w, patch);
    results.push(w);
    done++;
    if (done % 5 === 0 || done === works.length) {
      log(`${done}/${works.length} — ${w.id} (${Math.round((patch.hd1600Bytes || 0) / 1024)} Ko / ${Math.round((patch.hd1024Bytes || 0) / 1024)} Ko)`);
      await fs.writeFile(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
      await fs.writeFile(META_OUT, JSON.stringify(sourceMeta, null, 2) + '\n');
    }
  }

  // Remplace les entrées modifiées dans le manifest complet.
  const byId = new Map(results.map(w => [w.id, w]));
  manifest.artworks = manifest.artworks.map(w => byId.get(w.id) || w);
  manifest.count = manifest.artworks.length;
  manifest.hd = {
    levels: [1024, 1600],
    formats: ['avif', 'webp'],
    maxBytesPerFile: MAX_BYTES,
    generatedAt: new Date().toISOString(),
  };
  await fs.writeFile(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  await fs.writeFile(META_OUT, JSON.stringify(sourceMeta, null, 2) + '\n');
  const withHd = manifest.artworks.filter(w => w.hd1024 && w.hd1600).length;
  const total = manifest.artworks.reduce((s, w) => s + (w.hd1024Bytes || 0) + (w.hd1600Bytes || 0) + (w.hd1024WebpBytes || 0) + (w.hd1600WebpBytes || 0), 0);
  log(`TERMINÉ — ${withHd}/${manifest.artworks.length} œuvres HD · ${(total / 1048576).toFixed(1)} Mo`);
}

main().catch(e => { console.error('FATAL', e); process.exit(1); });
