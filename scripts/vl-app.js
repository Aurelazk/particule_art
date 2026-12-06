'use strict';
/* VOIE LACTÉE — application : une boucle, un cran par œuvre, poussière, contemplation */
import { clamp, fin, lerp, smoothstep, sub, add, mul, norm, cross, dist, mPerspective, mLookAt, mMul, mPoint, ordered, frameDist, createWork, REDUCED, MOBILE, buildStations, cameraAt, progressToChapter, chapterProgress, STRIDE } from './vl-core.js';
import { GLRenderer } from './vl-gl.js';
import { AssetLoader } from './vl-load.js';
import { AudioEngine } from './vl-audio.js';

const $ = id => document.getElementById(id);

export class App {
  constructor(canvas, hud) {
    this.canvas = canvas; this.hud = hud;
    this.gl = new GLRenderer(canvas);
    this.load = new AssetLoader(this.gl);
    this.audio = new AudioEngine();
    this.works = []; this.layout = 'emotion';
    this.stations = [];
    this.progress = 0; this.targetProgress = 0; this.chapter = 0; this.lastChapter = -1;
    this.actId = ''; this.actIndex = 0;
    this.cam = [0, 0, 20]; this.target = [0, 0, 0];
    this.free = false; this.freeAz = 0.6; this.freeEl = 0.22; this.freeDist = 80;
    this.drag = null; this.dragMoved = 0;
    this.contemplation = 0; this.idle = 0; this.entered = false;
    this.finale = false; this.onFinale = null;
    this.time = 0; this.lastFrame = 0; this.rafId = null;
    this.fps = 60; this.p95 = 16; this.frameHist = [];
    this.tier = 'auto'; this.tierResolved = 'T1'; this.qualityLock = null;
    this.pointScale = 1; this.debug = 0; this.hudVisible = false;
    this.hidden = false; this.paused = false;
    this.onEvent = null;
    this.lastAudio = 0;
    this.actPulse = 0;
    this._af = this._af.bind(this);
    this._onScroll = this._onScroll.bind(this);
    this._onResize = this._onResize.bind(this);
  }

  emit(kind, data) { if (this.onEvent) this.onEvent(kind, data); }

  async boot() {
    await this.gl.init();
    await this.load.loadManifest();
    this.works = this.load.works;
    this.load.setWorks(this.works);
    this.rebuild(true);
    this._events();
    await this._detectTier();
    this.gl.setHidden(false);
    return this.works.length;
  }

  rebuild(initial = false) {
    this.stations = buildStations(this.works, this.layout);
    this.n = this.stations.length;
    if (this.n) {
      this.progress = clamp(this.progress, 0, 1);
      this.chapter = progressToChapter(this.progress, this.n);
      const st = this.stations[this.chapter];
      if (st) { this.cam = [...st.p]; this.target = [...st.t]; this.actId = st.w.act || ''; this.actIndex = this._actIndex(this.actId); }
    }
    if (!initial) this.emit('rebuilt', { works: this.works, stations: this.stations });
  }

  _actIndex(id) { const acts = window.__VL_ACTS__ || []; return Math.max(0, acts.findIndex(a => a.id === id)); }
  actInfo(id) { const acts = window.__VL_ACTS__ || []; return acts.find(a => a.id === id) || acts[0] || null; }

  start(withSound = false) {
    if (this.entered) return;
    this.entered = true;
    this.lastFrame = performance.now();
    if (withSound) this.audio.enable();
    if (!this.rafId) requestAnimationFrame(this._af);
    this.emit('started');
  }

  _events() {
    addEventListener('resize', this._onResize, { passive: true });
    addEventListener('scroll', this._onScroll, { passive: true });
    addEventListener('visibilitychange', () => {
      this.hidden = document.hidden;
      this.gl.setHidden(this.hidden); this.paused = this.hidden;
      if (!this.hidden) {
        this.lastFrame = performance.now();
        if (this.entered && !this.rafId) this.rafId = requestAnimationFrame(this._af);
      }
    });
    const cv = this.canvas;
    cv.addEventListener('pointerdown', e => {
      if (!this.entered) return;
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY };
      this.dragMoved = 0; this.idle = 0;
      cv.setPointerCapture?.(e.pointerId);
      document.body.classList.add('dragging');
    }, { passive: true });
    cv.addEventListener('pointermove', e => {
      if (!this.drag || this.drag.id !== e.pointerId) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX; this.drag.y = e.clientY;
      this.dragMoved += Math.abs(dx) + Math.abs(dy);
      if (this.free) {
        this.freeAz -= dx * 0.004;
        this.freeEl = clamp(this.freeEl + dy * 0.003, -1.15, 1.15);
        return;
      }
      const w = this.activeWork(); if (!w) return;
      if (e.shiftKey) {
        w.userScale = clamp((w.userScale || 1) * (1 - dy * 0.003), 0.72, 1.35);
      } else {
        w.rotUser[0] = clamp((w.rotUser[0] || 0) + dx * 0.0038, -0.85, 0.85);
        w.rotUser[1] = clamp((w.rotUser[1] || 0) - dy * 0.003, -0.55, 0.55);
      }
    }, { passive: true });
    const end = e => {
      if (!this.drag || this.drag.id !== e.pointerId) return;
      this.canvas.releasePointerCapture?.(e.pointerId);
      this.drag = null; document.body.classList.remove('dragging');
    };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.addEventListener('dblclick', () => { const w = this.activeWork(); if (w) { w.rotUser = [0, 0]; w.userScale = 1; w.roll = 0; } });
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('wheel', e => {
      if (this.free) {
        e.preventDefault();
        this.freeDist = clamp(this.freeDist * (e.deltaY > 0 ? 1.08 : 0.925), 26, 180);
      } else if (e.ctrlKey || e.altKey) {
        e.preventDefault();
        const w = this.activeWork(); if (w) w.userScale = clamp((w.userScale || 1) * (e.deltaY > 0 ? 0.95 : 1.05), 0.72, 1.35);
      }
    }, { passive: false });
    addEventListener('keydown', e => this._key(e));
  }

  _key(e) {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!this.entered) return;
    const k = e.key.toLowerCase();
    if (k === 'h') { document.body.classList.toggle('hide'); return; }
    if (k === 'p') { this.hudVisible = !this.hudVisible; document.body.classList.toggle('perf', this.hudVisible); return; }
    if (k === 's') { this.audio.toggle(); this.emit('sound', this.audio.enabled); return; }
    if (k === 'f') { this.setFree(!this.free); return; }
    if (k === 'm') { this.emit('menu'); return; }
    if (k === 'escape') { if (this.free) this.setFree(false); this.emit('escape'); return; }
    if (k === 'arrowright' || k === 'arrowdown' || k === 'pageDown'.toLowerCase()) { e.preventDefault(); this.goToChapter(clamp(this.chapter + 1, 0, this.n - 1)); return; }
    if (k === 'arrowleft' || k === 'arrowup') { e.preventDefault(); this.goToChapter(clamp(this.chapter - 1, 0, this.n - 1)); return; }
    if (k === 'end') { e.preventDefault(); this.goToChapter(this.n - 1); return; }
    if (k === 'home') { e.preventDefault(); this.goToChapter(0); }
  }

  _onScroll() {
    if (!this.entered || this.free || !this.n) return;
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    const p = clamp(scrollY / max, 0, 1);
    this.targetProgress = p;
    this.idle = 0;
  }
  _onResize() {
    this.gl.resize();
    const n = this.n || 1;
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    if (this.entered && !this.free) window.scrollTo(0, this.progress * max);
    this.emit('resize', { n });
  }

  setFree(on) {
    if (!this.n) return;
    if (on === this.free) return;
    this.free = on;
    document.body.classList.toggle('free', on);
    if (on) {
      document.documentElement.style.overflow = 'hidden';
      this.freeAz = 0.6; this.freeEl = 0.22; this.freeDist = 78;
      this.emit('mode', 'free');
    } else {
      document.documentElement.style.overflow = '';
      this.emit('mode', 'tour');
      const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
      window.scrollTo(0, this.progress * max);
    }
  }

  activeWork() {
    if (!this.n) return null;
    if (this.free) {
      let best = null, bd = 1e9;
      for (const w of this.works) { const d = dist(w.pos, this.cam); if (d < bd) { bd = d; best = w; } }
      return best;
    }
    return this.stations[this.chapter]?.w || null;
  }

  goToChapter(i) {
    if (!this.n) return;
    i = clamp(i, 0, this.n - 1);
    if (this.finale) this.emit('finale', false);
    if (this.free) this.setFree(false);
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    const y = chapterProgress(i, this.n) * max;
    window.scrollTo({ top: y, behavior: REDUCED ? 'auto' : 'smooth' });
    this.targetProgress = y / max;
    this.emit('goto', i);
  }
  goToAct(id) {
    const i = this.works.findIndex(w => w.act === id);
    if (i >= 0) this.goToChapter(i);
  }
  goToWork(w) { const i = this.works.indexOf(w); if (i >= 0) this.goToChapter(i); }
  reset() { this.setFree(false); this.emit('finale', false); this.goToChapter(0); }

  async _detectTier() {
    const raw = this.gl.gl;
    const dm = navigator.deviceMemory || 4, hc = navigator.hardwareConcurrency || 4;
    const ct = navigator.connection; const eff = ct ? ct.effectiveType : '4g', save = !!(ct && ct.saveData);
    let sw = false, renderer = '';
    try {
      const c = document.createElement('canvas'); const g = c.getContext('webgl');
      if (g) { const ri = g.getExtension('WEBGL_debug_renderer_info'); renderer = ri ? g.getParameter(ri.UNMASKED_RENDERER_WEBGL) : ''; sw = /swiftshader|llvmpipe|software|raster/i.test(renderer); }
    } catch (e) { sw = true; }
    const bench = await this._bench();
    let tier = 'T1';
    if (!raw || sw || dm < 2 || (dm <= 2 && save)) tier = 'T0';
    else if (save || bench > 1400 || dm <= 3 || hc <= 2) tier = 'T1';
    else if (bench > 700 || dm <= 6 || hc <= 4) tier = 'T2';
    else tier = 'T3';
    const saved = localStorage.getItem('vl-tier');
    if (saved && /^T[0-3]$/.test(saved) && !save) tier = saved;
    this.renderer = renderer;
    this.setTier(tier, true);
    this.emit('tier', tier);
    return tier;
  }
  async _bench() {
    const t0 = performance.now(); let s = 0;
    while (performance.now() - t0 < 60) { for (let i = 0; i < 8000; i++) s += Math.sin(i) * Math.cos(i); await new Promise(r => setTimeout(r, 0)); }
    return performance.now() - t0;
  }
  setTier(tier, initial = false) {
    this.tierResolved = tier;
    this.load.setTier(tier);
    this.gl.setPixelRatio(tier === 'T3' ? 2 : tier === 'T2' ? 1.25 : 1);
    this.pointScale = tier === 'T3' ? 0.82 : 1;
    if (!initial) { this.emit('tier', tier); localStorage.setItem('vl-tier', tier); }
    if (tier === 'T0' && !initial) this.emit('t0');
  }
  setQuality(v) {
    this.qualityLock = v === 'auto' ? null : v;
    if (v === 'auto') this.setTier(this.tierResolved);
    else this.setTier(v);
    this.emit('quality', v);
  }
  regulate(ms) {
    if (this.qualityLock) return;
    let next = this.tierResolved;
    if (ms > 34) next = next === 'T3' ? 'T2' : next === 'T2' ? 'T1' : 'T0';
    else if (ms > 22) next = next === 'T3' ? 'T2' : next === 'T2' ? 'T1' : next;
    else if (ms < 13) next = next === 'T0' ? 'T1' : next === 'T1' ? 'T2' : next === 'T2' ? 'T3' : next;
    if (next !== this.tierResolved) this.setTier(next);
  }

  _af(now) {
    const dt = clamp((now - this.lastFrame) / 1000, 0.001, 0.05);
    this.lastFrame = now;
    if (this.paused || this.hidden) { this.rafId = 0; return; }
    this.time += dt;
    this.fps = this.fps * 0.94 + (1 / dt) * 0.06;
    this.frameHist.push(1000 * dt); if (this.frameHist.length > 90) this.frameHist.shift();
    this.p95 = this.frameHist.slice().sort((a, b) => a - b)[Math.floor(this.frameHist.length * 0.95)] || 16;
    if (this.frameHist.length === 90 && this.frameHist.length % 30 === 0) this.regulate(this.p95);

    if (!this.free) {
      const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
      const p = clamp(scrollY / max, 0, 1);
      this.targetProgress = p;
      this.progress += (p - this.progress) * (REDUCED ? 1 : 1 - Math.pow(0.0008, dt));
      if (Math.abs(p - this.progress) < 1e-4) this.progress = p;
      this.idle += dt;
    }
    const n = this.n || 1;
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    const fin_ = this.progress > (n - 0.22) / n && this.progress > 0.985;
    if (fin_ !== this.finale) { this.finale = fin_; this.emit('finale', fin_); }

    let cam;
    if (this.free) {
      const ce = Math.cos(this.freeEl), se = Math.sin(this.freeEl);
      const eye = [Math.sin(this.freeAz) * ce * this.freeDist, se * this.freeDist, Math.cos(this.freeAz) * ce * this.freeDist];
      const look = [0, 0, 0];
      cam = { p: eye, t: look, w: this.activeWork() };
      this.contemplation += ((this.drag ? 0 : 0.35) - this.contemplation) * 0.02;
    } else {
      const ch = progressToChapter(this.progress, n);
      if (ch !== this.chapter) { this.idle = 0; this.contemplation = 0; }
      if (ch !== this.chapter && this.entered) {
        this.chapter = ch;
        const w = this.stations[ch]?.w;
        if (w) {
          const ai = this._actIndex(w.act);
          if (w.act !== this.actId) { this.actId = w.act; this.actIndex = ai; this.actPulse = 1; this.audio.setAct(w.act, ai); }
          this.emit('chapter', { index: ch, work: w, act: this.actInfo(w.act) });
        }
      }
      const targetC = this.idle > 1.5 && this.dragMoved < 6 ? 1 : 0;
      this.contemplation += (targetC - this.contemplation) * (REDUCED ? 1 : 1 - Math.pow(0.15, dt));
      cam = cameraAt(this.stations, this.progress, this.contemplation);
    }
    this.actPulse = Math.max(0, this.actPulse - dt * 0.5);
    const pulse = Math.sin(this.actPulse * Math.PI) * 0.6;
    if (this.free) { this.cam = cam.p; this.target = cam.t; }
    else {
      const settle = REDUCED ? 1 : 1 - Math.pow(0.002, dt);
      this.cam = this.cam.map((v, i) => v + (cam.p[i] - v) * settle);
      this.target = this.target.map((v, i) => v + (cam.t[i] - v) * settle);
      if (pulse > 0.001) { const back = norm(sub(this.cam, this.target)); this.cam = add(this.cam, mul(back, pulse)); }
    }

    this._focus(dt);
    this._loads();
    const VP = this.curVP();
    const visible = this._cull(VP);
    const act = this.actInfo(this.actId);
    const ambient = this._ambient(act);
    const drawn = this.gl.drawFrame({ VP, CAM: this.cam, time: this.time, visibleWorks: visible, dpr: this.gl.DPR, pointScale: this.pointScale, reduced: REDUCED, debug: this.debug, ambient });
    if (this.entered) {
      if (this.time - this.lastAudio > 0.22) {
        this.lastAudio = this.time;
        this.audio.update(this.works, this.cam, this.stations, this.contemplation);
      }
      this.emit('frame', { drawn, visible: visible.length, cam: this.cam, target: this.target, chapter: this.chapter, fps: this.fps, p95: this.p95, tier: this.tierResolved, progress: this.progress, act, contemplation: this.contemplation });
    }
    if (!this.hidden) this.rafId = requestAnimationFrame(this._af);
  }

  _ambient(act) {
    if (!act || !act.color) return [0.55, 0.62, 0.85];
    const h = act.color.replace('#', '');
    return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
  }

  _focus(dt) {
    const near = this.free ? 120 : 0;
    for (const w of this.works) {
      const d = dist(w.pos, this.cam), fd = frameDist(w);
      const f = 1 - smoothstep(fd * 1.05, fd * 2.05, d);
      w.focus += (f - w.focus) * (1 - Math.pow(0.0001, dt));
      const targetA = 0.025 + 0.975 * Math.pow(clamp(w.focus, 0, 1), 1.45);
      w.alpha += (targetA - w.alpha) * (1 - Math.pow(0.00002, dt));
      w.reveal = clamp((w.focus - 0.05) * 1.4, 0, 1);
    }
  }

  _loads() {
    const n = this.n; if (!n) return;
    const ch = this.chapter;
    for (let o = -2; o <= 2; o++) { const s = this.stations[clamp(ch + o, 0, n - 1)]; if (s) this.load.ensureLow(s.w); }
    const hiRange = this.tierResolved === 'T3' ? 2 : 1;
    for (let o = -hiRange; o <= hiRange; o++) { const s = this.stations[clamp(ch + o, 0, n - 1)]; if (s) this.load.ensureHigh(s.w); }
    if (this.tierResolved === 'T2' || this.tierResolved === 'T3') {
      for (let o = 0; o <= 1; o++) { const s = this.stations[clamp(ch + o, 0, n - 1)]; if (s) this.load.ensureHD(s.w, this.tierResolved === 'T3' ? 1600 : 1024); }
    }
  }

  _cull(VP) {
    const out = [];
    for (const w of this.works) {
      if (w.alpha < 0.01) continue;
      const p = mPoint(VP, w.pos);
      if (p[3] <= 0 || p[0] < -1.6 || p[0] > 1.6 || p[1] < -1.6 || p[1] > 1.6) continue;
      out.push(w);
    }
    return out;
  }

  curVP() { return mMul(mPerspective(0.85, Math.max(0.2, this.gl.W / this.gl.H), 0.06, 400), mLookAt(this.cam, this.target, [0, 1, 0])); }

  hitWork(cx, cy) {
    const VP = this.curVP(); let best = null, bd = 1e9;
    const x = cx * (this.gl.DPR || 1), y = cy * (this.gl.DPR || 1);
    for (const w of this.works) {
      const p = mPoint(VP, w.pos); if (p[3] <= 0) continue;
      const sx = (p[0] * 0.5 + 0.5) * this.gl.W, sy = (-p[1] * 0.5 + 0.5) * this.gl.H;
      const r = Math.max(30 * (this.gl.DPR || 1), w.radius * this.gl.W / (Math.max(4, dist(w.pos, this.cam)) * 1.1));
      const d = Math.hypot(sx - x, sy - y);
      if (d < r && d < bd) { bd = d; best = w; }
    }
    return best;
  }

  stop() { if (this.rafId) cancelAnimationFrame(this.rafId); this.rafId = null; }
}
