'use strict';
/* VOIE LACTÉE — chargement : manifeste, aperçus, HD 1024/1600, worker, uploads */
import { createWork, STRIDE } from './vl-core.js';

const WORKER_URL = 'scripts/vl-worker.js';
let worker = null;
function getWorker() { if (!worker) worker = new Worker(WORKER_URL); return worker; }
const MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || innerWidth < 720;

export class AssetLoader {
  constructor(glRenderer, onProgress = () => {}) {
    this.gl = glRenderer;
    this.works = []; this.byId = new Map();
    this.px = new Map();
    this.inflight = new Map();
    this.prepPromise = new Map();
    this.buildQueue = []; this.building = new Set();
    this.uploadQueue = []; this.uploading = false;
    this.hdLoading = new Set();
    this.hdOrder = [];
    this.hdBytes = 0;
    this.onProgress = onProgress;
    this.manifestLoaded = false;
    this.avif = false;
    this.tier = 'T1';
  }
  setWorks(works) { this.works = works; this.byId = new Map(works.map(w => [w.id, w])); }
  setTier(tier) { this.tier = tier; }
  setAvifSupport(v) { this.avif = !!v; }
  static supportsAVIF() { try { const c = document.createElement('canvas'); c.width = c.height = 1; return c.toDataURL('image/avif').startsWith('data:image/avif'); } catch (e) { return false; } }

  particleCounts(kind) {
    const m = MOBILE;
    const lo = { T1: m ? 6500 : 12000, T2: m ? 14000 : 26000, T3: m ? 22000 : 42000 }[this.tier] || (m ? 6500 : 12000);
    const hi = { T1: m ? 9000 : 16000, T2: m ? 40000 : 85000, T3: m ? 90000 : 190000 }[this.tier] || (m ? 9000 : 16000);
    return kind === 'lo' ? { count: Math.round(lo * (this.tier === 'T0' ? .5 : 1)), dim: 560 } : { count: hi, dim: this.tier === 'T3' ? 1100 : 900 };
  }

  async loadManifest(url = 'artworks/manifest.json') {
    const [r, cr] = await Promise.all([
      fetch(url, { cache: 'no-cache' }),
      fetch('artworks/content.json', { cache: 'no-cache' }).catch(() => null)
    ]);
    if (!r.ok) throw new Error('manifest ' + r.status);
    const m = await r.json();
    let content = null;
    try { if (cr && cr.ok) content = await cr.json(); } catch (e) { content = null; }
    window.__VL_ACTS__ = (m.acts || []).map(a => {
      const x = content && content.acts ? content.acts.find(c => c.id === a.id) : null;
      return x ? { ...a, intro: x.intro, outro: x.outro, soundscape: x.soundscape } : a;
    });
    this.avif = AssetLoader.supportsAVIF();
    const works = (m.artworks || []).map(a => {
      const w = createWork(a, null, null);
      const notice = content && content.works ? content.works[a.id] : null;
      Object.assign(w, {
        prev: a.prev || '', prevAvif: a.prevAvif || '', prevBytes: a.prevBytes || 0, thumb: a.thumb || '',
        actTitle: a.actTitle || '', story: (notice && notice.story) || a.story || '', detailFocus: a.detailFocus || '', verified: a.verified,
        hd1024: a.hd1024 || '', hd1600: a.hd1600 || '', hd1024Webp: a.hd1024Webp || '', hd1600Webp: a.hd1600Webp || '',
        hd1024Bytes: a.hd1024Bytes || 0, hd1600Bytes: a.hd1600Bytes || 0
      });
      return w;
    });
    this.setWorks(works);
    this.manifestLoaded = true;
    this.hd = m.hd || null;
    return works;
  }

  abort(id) { const c = this.inflight.get(id); if (c) { c.abort(); this.inflight.delete(id); } }
  abortAll() { this.inflight.forEach(c => c.abort()); this.inflight.clear(); }

  async fetchBytes(work) {
    if (work.imgBytes) return work.imgBytes;
    if (this.inflight.has(work.id)) return null;
    const ctrl = new AbortController(); this.inflight.set(work.id, ctrl);
    const timer = setTimeout(() => ctrl.abort(), 15000);
    const tryUrl = async url => { const r = await fetch(url, { signal: ctrl.signal, cache: 'force-cache' }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); };
    try {
      const primary = this.avif && work.prevAvif ? work.prevAvif : work.prev;
      const secondary = this.avif && work.prevAvif ? work.prev : null;
      let ab;
      try { ab = await tryUrl(primary); } catch (e) { if (!secondary) throw e; ab = await tryUrl(secondary); }
      work.imgBytes = ab;
      return ab;
    } catch (e) {
      if (e.name !== 'AbortError') console.warn('aperçu', work.id, e.message);
      return null;
    } finally { clearTimeout(timer); this.inflight.delete(work.id); }
  }

  async prepPreview(work, maxDim = 560) {
    const key = 'p' + maxDim;
    if (work._prep?.[key]) return work._prep[key];
    if (work.img) return this.prepBitmap(work, key, work.img, maxDim);
    const ab = await this.fetchBytes(work);
    if (!ab) throw new Error('aperçu indisponible');
    const wk = getWorker();
    const res = await new Promise((ok, rej) => {
      const h = e => { if (e.data.id !== work.id || e.data.key !== key) return; wk.removeEventListener('message', h); e.data.type === 'prepDone' ? ok(e.data) : rej(new Error(e.data.message)); };
      wk.addEventListener('message', h);
      wk.postMessage({ type: 'prep', id: work.id, key, imageBytes: ab, maxDim }, [ab]);
      setTimeout(() => { wk.removeEventListener('message', h); rej(new Error('prep timeout')); }, 25000);
    });
    work.imgBytes = null;
    const px = this._px(res);
    work._prep = work._prep || {}; work._prep[key] = px;
    work.px = px; work.aspect = px.aspect; work.hue = px.hue; work.lum = px.lum;
    return px;
  }

  prepBitmap(work, key, bmp, maxDim) {
    const wk = getWorker();
    return new Promise((ok, rej) => {
      const h = e => { if (e.data.id !== work.id || e.data.key !== key) return; wk.removeEventListener('message', h); e.data.type === 'prepDone' ? ok(e.data) : rej(new Error(e.data.message)); };
      wk.addEventListener('message', h);
      wk.postMessage({ type: 'prepBitmap', id: work.id, key, bitmap: bmp, maxDim }, [bmp]);
      setTimeout(() => { wk.removeEventListener('message', h); rej(new Error('prep bitmap timeout')); }, 25000);
    }).then(res => {
      const px = this._px(res);
      work._prep = work._prep || {}; work._prep[key] = px;
      work.px = px;
      return px;
    });
  }

  _px(res) {
    return { w: res.w, h: res.h, aspect: res.aspect, L: res.L, H: res.H, NX: res.NX, NY: res.NY, mask: res.mask, ch: res.ch, colorGain: res.colorGain, hue: res.hue, lum: res.lum, cropBox: res.cropBox };
  }

  ensureLow(work) {
    if (!work || work.loBuilt || work.loPending) return;
    work.loPending = true;
    const spec = this.particleCounts('lo');
    this.prepPreview(work, spec.dim)
      .then(px => this.enqueueBuild(work, 'lo', px, spec.count, 0x9e37, px.aspect ? 1 : 1))
      .catch(() => { work.loPending = false; });
  }

  ensureHigh(work) {
    if (!work || work.hiBuilt || work.hiPending) return;
    if (work.hdPx && work.hdTier) {
      work.hiPending = true;
      const spec = this.particleCounts('hi');
      this.enqueueBuild(work, 'hi', work.hdPx, Math.round(spec.count * (work.hdTier / 1024)), 0x51ed);
      work.hdPx = null;
      return;
    }
    if (!work.px && !work.loBuilt) return;
    work.hiPending = true;
    const spec = this.particleCounts('hi');
    const go = work.px ? Promise.resolve(work.px) : this.prepPreview(work, spec.dim);
    go.then(px => this.enqueueBuild(work, 'hi', px, spec.count, 0x51ed)).catch(() => { work.hiPending = false; });
  }

  async ensureHD(work, size = 1024) {
    if (!work || work.hdTier >= size || this.hdLoading.has(work.id)) return;
    if (work.hdFailedAt && Date.now() - work.hdFailedAt < 30000) return;
    const url = this.avif ? (size === 1600 ? work.hd1600 : work.hd1024) : (size === 1600 ? work.hd1600Webp : work.hd1024Webp);
    if (!url) return;
    this.hdLoading.add(work.id);
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const r = await fetch(url, { signal: ctrl.signal, cache: 'force-cache' });
      if (!r.ok) throw new Error('HD ' + r.status);
      const buf = await r.arrayBuffer();
      this.hdBytes += buf.byteLength;
      const bmp = await createImageBitmap(new Blob([buf]));
      const px = await this.prepBitmap(work, 'h' + size, bmp, size);
      work.hdPx = px; work.hdTier = size;
      this.hdOrder.push(work);
      while (this.hdOrder.length > 2) { const old = this.hdOrder.shift(); if (old !== work && old.hdPx) { old.hdPx = null; } }
      work.hiBuilt = false;
      this.ensureHigh(work);
    } catch (e) {
      work.hdFailedAt = Date.now();
    } finally { clearTimeout(timer); this.hdLoading.delete(work.id); }
  }

  enqueueBuild(work, kind, px, target, salt) {
    const key = work.id + ':' + kind + ':' + (px === work.hdPx ? 'h' + work.hdTier : 'p');
    if (this.building.has(key)) return;
    this.buildQueue.push({ work, kind, px, target, salt, key });
    this._tick();
  }

  _tick() {
    const budget = this.tier === 'T3' ? 2 : 1;
    while (this.building.size < budget) {
      const job = this.buildQueue.shift(); if (!job) return;
      const px = job.px; if (!px) { continue; }
      this.building.add(job.key);
      const wk = getWorker();
      const copy = {
        w: px.w, h: px.h, aspect: px.aspect, L: px.L.slice(), H: px.H.slice(), NX: px.NX.slice(), NY: px.NY.slice(),
        mask: px.mask ? px.mask.slice() : null, ch: px.ch.map(c => c.slice()), colorGain: px.colorGain, seed: job.work.seed
      };
      const transfer = [copy.L.buffer, copy.H.buffer, copy.NX.buffer, copy.NY.buffer, ...copy.ch.map(c => c.buffer)];
      if (copy.mask) transfer.push(copy.mask.buffer);
      const h = e => {
        if (e.data.id !== job.work.id || e.data.kind !== job.kind) return;
        wk.removeEventListener('message', h);
        clearTimeout(job._to);
        this.building.delete(job.key);
        if (e.data.type === 'buildDone') this._done(job, e.data);
        else { this._fail(job); console.warn('build', job.work.id, e.data.message); }
        this._tick();
      };
      wk.addEventListener('message', h);
      job._to = setTimeout(() => { wk.removeEventListener('message', h); this.building.delete(job.key); this._fail(job); this._tick(); }, 45000);
      wk.postMessage({ type: 'build', id: job.work.id, kind: job.kind, target: job.target, salt: job.salt, px: copy }, transfer);
    }
  }

  _done(job, data) {
    const w = job.work, arr = data.arr, count = Math.min(data.target, arr.length / STRIDE | 0);
    if (job.kind === 'lo') { w.loArr = arr; w.loCount = count; w.loBuilt = true; w.loPending = false; }
    else { w.hiArr = arr; w.hiCount = count; w.hiBuilt = true; w.hiPending = false; }
    this.uploadQueue.push({ work: w, arr, count, kind: job.kind });
    if (!this.uploading) this._flush();
    this.onProgress(w.id, 'built', w);
  }
  _fail(job) { job.work[job.kind === 'lo' ? 'loPending' : 'hiPending'] = false; }

  _flush() {
    if (this.uploading) return;
    const job = this.uploadQueue.shift();
    if (!job) { this.uploading = false; return; }
    const gl = this.gl.gl;
    if (!gl) { this.uploading = false; return; }
    this.uploading = true;
    const w = job.work;
    let v = this.gl.workVao.get(w);
    const needLo = job.kind === 'lo' ? job.count : 0, needHi = job.kind === 'hi' ? job.count : 0;
    if (!v) v = this.gl.ensureWork(w, needLo, needHi);
    else if (needLo * STRIDE * 4 > v.loBytes || needHi * STRIDE * 4 > v.hiBytes) {
      const hadLo = v.loReady && w.loArr, hadHi = v.hiReady && w.hiArr;
      const loCnt = v.loCount, hiCnt = v.hiCount;
      v = this.gl.ensureWork(w, needLo, needHi);
      gl.bindBuffer(gl.ARRAY_BUFFER, v.buf);
      if (hadLo && w.loArr) gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Uint8Array(w.loArr.buffer, w.loArr.byteOffset, loCnt * STRIDE * 4));
      if (hadHi && w.hiArr) gl.bufferSubData(gl.ARRAY_BUFFER, v.loBytes, new Uint8Array(w.hiArr.buffer, w.hiArr.byteOffset, hiCnt * STRIDE * 4));
      v.loReady = !!hadLo; v.hiReady = !!hadHi; v.loCount = loCnt; v.hiCount = hiCnt;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, v.buf);
    const offset = job.kind === 'lo' ? 0 : v.loBytes;
    const bytes = job.count * STRIDE * 4;
    if (offset + bytes <= v.loBytes + v.hiBytes) {
      gl.bufferSubData(gl.ARRAY_BUFFER, offset, new Uint8Array(job.arr.buffer, job.arr.byteOffset, bytes));
      if (job.kind === 'lo') { v.loCount = job.count; v.loReady = true; } else { v.hiCount = job.count; v.hiReady = true; }
      this.gl.buildVAO(w, this.gl.pProg);
    }
    setTimeout(() => { this.uploading = false; this._flush(); }, 16);
  }

  releaseHD(work) { work.hdPx = null; work.hdTier = 0; }
}
