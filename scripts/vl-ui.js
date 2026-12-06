'use strict';
/* VOIE LACTÉE — interface : accueil, actes, menu, carte, finale, édition, T0 */
import { esc, clamp, smoothstep, REDUCED, chapterProgress } from './vl-core.js';

const $ = id => document.getElementById(id);
const ACT_LABELS = {};

export class UI {
  constructor(app, hooks = {}) {
    this.app = app; this.hooks = hooks;
    this.acts = window.__VL_ACTS__ || [];
    this.menuOpen = false; this.finaleOpen = false;
    this.actFx = null; this.fxRaf = null;
    this.finalRaf = null; this.finalDots = []; this.hoverWork = null;
    this.lastFrameUi = 0; this.lastHud = 0;
    this.current = null;
    this._bind();
  }

  _bind() {
    const on = (id, ev, fn) => { const e = $(id); if (e) e.addEventListener(ev, fn); };
    on('btnMenu', 'click', () => this.openMenu());
    on('brand', 'click', () => this.openMenu());
    on('menuClose', 'click', () => this.closeMenu());
    on('mResume', 'click', () => this.closeMenu());
    on('menu', 'click', e => { if (e.target === $('menu')) this.closeMenu(); });
    on('btnSound', 'click', () => this.toggleSound());
    on('mSound', 'click', () => this.toggleSound());
    on('fabMenu', 'click', () => this.openMenu());
    on('fabSound', 'click', () => this.toggleSound());
    on('wSoundOn', 'click', () => this.setSoundChoice(true));
    on('wSoundOff', 'click', () => this.setSoundChoice(false));
    on('mFree', 'click', () => this.app.setFree(!this.app.free));
    on('mQuality', 'change', e => this.app.setQuality(e.target.value));
    on('searchQ', 'input', e => this.renderList(e.target.value));
    on('wEnter', 'click', () => this.hooks.enter?.(this.soundChoice));
    on('wT0', 'click', () => this.hooks.t0?.());
    on('t0Close', 'click', () => this.hooks.t0close?.());
    on('btnEdit', 'click', () => document.body.classList.toggle('editOpen'));
    on('edClose', 'click', () => document.body.classList.remove('editOpen'));
    on('finalReplay', 'click', () => { this.hideFinale(); this.app.reset(); });
    on('finalMenu', 'click', () => this.openMenu());
    on('eAdd', 'click', () => $('fileInput')?.click());
    on('eFolder', 'click', () => $('folderInput')?.click());
    on('eLink', 'click', () => this.hooks.link?.());
    on('exPng', 'click', () => this.hooks.exportPng?.());
    on('exSave', 'click', () => this.hooks.exportSave?.());
    on('exLoad', 'click', () => $('projectInput')?.click());
    on('workList', 'click', e => {
      const row = e.target.closest('.workRow'); if (!row) return;
      const w = this.app.works.find(x => x.id === row.dataset.id);
      if (!w) return;
      this.closeMenu(); this.app.goToWork(w);
    });
    on('map', 'click', e => this._mapClick(e));
    on('map', 'pointermove', e => this._mapHover(e));
    const fc = $('finalCanvas');
    if (fc) {
      fc.addEventListener('pointermove', e => this._finalHover(e));
      fc.addEventListener('pointerleave', () => this._finalHover(null));
      fc.addEventListener('click', e => this._finalClick(e));
    }
    addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.menuOpen) { e.preventDefault(); this.closeMenu(); }
    });
    addEventListener('resize', () => { if (this.menuOpen) this.drawMap(); if (this.finaleOpen) this.drawFinale(); });
  }

  /* ---------- construction ---------- */
  build() {
    this.acts = window.__VL_ACTS__ || this.acts || [];
    this.works = this.app.works;
    this.renderActbar();
    this.renderList('');
    this.renderCredits();
    this.syncSound(this.app.audio.enabled);
    this.updateCount();
    this.setWelcomeMeta();
  }

  updateCount() { const e = $('eCount'); if (e) e.textContent = this.app.works.length + ' œuvres'; }

  setWelcomeMeta() {
    const e = $('welcomeMeta'); if (!e) return;
    const n = this.app.works.length;
    e.innerHTML = n + ' œuvres · domaine public / CC0 · <a href="https://commons.wikimedia.org" target="_blank" rel="noopener">Wikimedia Commons</a>';
  }

  setWelcomeReady() { const b = $('wEnter'); if (b) b.removeAttribute('disabled'); }

  renderActbar() {
    const bar = $('actbar'); if (!bar) return;
    bar.innerHTML = this.acts.map((a, i) => {
      const count = this.works.filter(w => w.act === a.id).length;
      return '<button data-act="' + esc(a.id) + '" aria-label="' + esc(a.title + ' — ' + a.emotion + ', ' + count + ' œuvres') + '"><span>' + esc(a.title.replace(/^[IVX]+\.\s*/, '')) + '</span></button>';
    }).join('') || this.works.slice(0, 10).map((w, i) => '<button data-ch="' + i + '" aria-label="Œuvre ' + (i + 1) + '"></button>').join('');
    bar.querySelectorAll('button').forEach(b => {
      b.addEventListener('click', () => {
        if (b.dataset.act) this.app.goToAct(b.dataset.act);
        else this.app.goToChapter(+b.dataset.ch);
      });
    });
  }

  renderCredits() {
    const box = $('creditsList'); if (!box) return;
    box.innerHTML = this.works.map(w => '<div class="credit"><div><b>' + esc(w.title) + '</b><br>' + esc(w.artist) + (w.year ? ' · ' + esc(w.year) : '') + (w.museum ? ' · ' + esc(w.museum) : '') + '</div><div>' + (w.source ? '<a href="' + esc(w.source) + '" target="_blank" rel="noopener">source ↗</a>' : '') + '<br>' + esc(w.license || w.rights || '') + '</div></div>').join('');
  }

  renderList(q = '') {
    const box = $('workList'); if (!box) return;
    const needle = q.trim().toLowerCase();
    const list = this.works.filter(w => !needle || [w.title, w.artist, w.actTitle, w.emotion, w.year].join(' ').toLowerCase().includes(needle));
    const cp = this.current ? this.current.id : null;
    box.innerHTML = list.map(w => {
      const i = this.works.indexOf(w) + 1;
      return '<button class="workRow' + (w.id === cp ? ' sel' : '') + '" data-id="' + esc(w.id) + '" role="listitem">' +
        '<img loading="lazy" decoding="async" alt="" src="' + esc(w.thumb || w.prev || '') + '">' +
        '<span class="t"><b>' + esc(w.title) + '</b><span>' + esc(w.artist) + (w.year ? ' · ' + esc(w.year) : '') + '</span></span>' +
        '<i>' + String(i).padStart(2, '0') + '</i></button>';
    }).join('') || '<p class="note">Aucune œuvre ne correspond.</p>';
    const pr = $('menuProgress'); if (pr) pr.textContent = list.length + ' / ' + this.works.length;
    if (this.menuOpen) this.drawMap();
  }

  /* ---------- chapitre ---------- */
  setChapter(index, w, act) {
    this.current = w;
    if (w) {
      const meta = $('narMeta'), title = $('narTitle'), by = $('narBy'), text = $('narText');
      if (meta) meta.textContent = [act ? act.title : w.actTitle, w.year].filter(Boolean).join(' · ');
      if (title) title.textContent = w.title || '';
      if (by) by.textContent = [w.artist, w.museum].filter(Boolean).join(' — ');
      if (text) text.textContent = w.narrative || w.story || '';
      const nar = $('narrative');
      if (nar) { nar.classList.remove('on'); clearTimeout(nar._t); nar._t = setTimeout(() => nar.classList.add('on'), 120); }
      if (act) {
        const root = document.documentElement;
        root.style.setProperty('--acc', act.color || '#c9d3ff');
        if (act && act.color) root.style.setProperty('--tint', act.color);
        const live = $('actLive'); if (live) live.textContent = (act.title || '') + '. ' + (act.emotion || '');
        if (this._act !== act.id) { this._act = act.id; this.actParticles(act); }
      }
      this.renderList($('searchQ') ? $('searchQ').value : '');
      const sel = $('workList')?.querySelector('.workRow.sel');
      if (sel) sel.scrollIntoView({ block: 'nearest' });
    }
    this.updateActbar(index, w);
    this.updateProgress(index);
  }

  updateActbar(index, w) {
    const bar = $('actbar'); if (!bar) return;
    const ai = this.acts.findIndex(a => a.id === (w && w.act));
    const progressInAct = ai >= 0 && this.acts[ai] ? this.works.filter(x => x.act === this.acts[ai].id).indexOf(w) : 0;
    bar.querySelectorAll('button').forEach((b, i) => {
      const actId = b.dataset.act;
      const actIndex = this.acts.findIndex(a => a.id === actId);
      b.classList.toggle('on', actIndex === ai);
      b.classList.toggle('done', actIndex >= 0 && actIndex < ai);
      b.setAttribute('aria-current', actIndex === ai ? 'step' : 'false');
      if (actIndex === ai) b.title = (this.acts[ai].title || '') + ' · ' + (progressInAct + 1) + '/' + this.works.filter(x => x.act === actId).length;
    });
    const cap = $('mapCap');
    if (cap && w) cap.textContent = w.title + ' — ' + w.artist + '. Cliquez une étoile pour y voler.';
  }

  updateProgress(index) { const p = $('menuProgress'); if (p && !$('searchQ').value) p.textContent = (index + 1) + ' / ' + this.app.works.length; }

  /* ---------- son ---------- */
  setSoundChoice(on) {
    this.soundChoice = !!on;
    const a = $('wSoundOn'), b = $('wSoundOff');
    if (a) a.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (b) b.setAttribute('aria-pressed', on ? 'false' : 'true');
  }
  toggleSound() {
    const on = this.app.audio.toggle();
    this.syncSound(on);
  }
  syncSound(on) {
    this.soundChoice = !!on;
    [['btnSound', on], ['mSound', on]].forEach(([id, v]) => {
      const e = $(id); if (!e) return;
      e.setAttribute('aria-pressed', v ? 'true' : 'false');
      if (id === 'mSound') e.textContent = v ? 'Paysage sonore' : 'Silence';
      if (id === 'btnSound') e.setAttribute('aria-label', v ? 'Couper le son' : 'Activer le son');
    });
    this.setSoundChoice(on);
  }

  /* ---------- titre d'acte en particules ---------- */
  actParticles(act) {
    const cv = $('actFx'); if (!cv || !act) return;
    if (REDUCED) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr);
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    const label = String(act.title || '').replace(/^[IVX]+\.\s*/, '');
    const off = document.createElement('canvas');
    const fs = Math.round(clamp(innerWidth * 0.055, 26, 58));
    off.width = Math.round(innerWidth); off.height = Math.round(fs * 2.4);
    const o = off.getContext('2d');
    o.fillStyle = '#fff'; o.textAlign = 'center'; o.textBaseline = 'middle';
    o.font = '400 ' + fs + 'px Georgia, "Times New Roman", serif';
    o.fillText(label, off.width / 2, off.height / 2);
    const data = o.getImageData(0, 0, off.width, off.height).data;
    const pts = [];
    const step = fs > 40 ? 3 : 2;
    for (let y = 0; y < off.height; y += step) for (let x = 0; x < off.width; x += step) {
      if (data[(y * off.width + x) * 4 + 3] > 130) pts.push({ x, y });
    }
    const cx = innerWidth / 2, cy = innerHeight * 0.2;
    const baseX = cx - off.width / 2, baseY = cy - off.height / 2;
    const parts = pts.map((p, i) => {
      const tx = baseX + p.x, ty = baseY + p.y;
      const a = Math.random() * Math.PI * 2, r = 60 + Math.random() * Math.max(120, innerWidth * 0.25);
      return { tx, ty, x: tx + Math.cos(a) * r, y: ty + Math.sin(a) * r * 0.55, d: (p.x / off.width) * 0.5 + Math.random() * 0.25, s: 0.6 + Math.random() * 1.2 };
    });
    if (!parts.length) return;
    const color = act.color || '#c9d3ff';
    const start = performance.now();
    const dur = 4200;
    cancelAnimationFrame(this.fxRaf);
    const draw = now => {
      const t = (now - start) / dur;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      if (t > 1) { this.fxRaf = null; return; }
      const fade = t < 0.12 ? smoothstep(0, 0.12, t) : t > 0.78 ? 1 - smoothstep(0.78, 1, t) : 1;
      ctx.globalAlpha = fade * 0.9;
      ctx.fillStyle = color;
      for (const p of parts) {
        const k = smoothstep(p.d, p.d + 0.55, t * 1.35);
        const e = 1 - Math.pow(1 - k, 3);
        const x = p.x + (p.tx - p.x) * e, y = p.y + (p.ty - p.y) * e;
        ctx.fillRect(x, y, p.s, p.s);
      }
      ctx.globalAlpha = 1;
      this.fxRaf = requestAnimationFrame(draw);
    };
    this.fxRaf = requestAnimationFrame(draw);
  }

  /* ---------- menu / carte ---------- */
  openMenu() {
    const m = $('menu'); if (!m) return;
    this.menuOpen = true;
    m.classList.add('open'); m.setAttribute('aria-hidden', 'false');
    document.body.classList.add('menuOpen');
    $('searchQ')?.focus({ preventScroll: true });
    requestAnimationFrame(() => this.drawMap());
    this._prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
  }
  closeMenu() {
    const m = $('menu'); if (!m || !this.menuOpen) return;
    this.menuOpen = false;
    m.classList.remove('open'); m.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('menuOpen');
    document.documentElement.style.overflow = this._prevOverflow || (this.app.free ? 'hidden' : '');
    $('btnMenu')?.focus({ preventScroll: true });
  }

  _mapTransform() {
    const c = $('map'); if (!c) return null;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return null;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const ws = this.works;
    const xs = ws.map(x => x.pos[0]), zs = ws.map(x => x.pos[2]);
    const pad = 14;
    const mnX = Math.min(...xs), mxX = Math.max(...xs), mnZ = Math.min(...zs), mxZ = Math.max(...zs);
    const sc = Math.min((w - pad * 2) / Math.max(1, mxX - mnX), (h - pad * 2) / Math.max(1, mxZ - mnZ));
    const ox = w / 2 - (mnX + mxX) / 2 * sc, oy = h / 2 - (mnZ + mxZ) / 2 * sc;
    return { c, ctx: c.getContext('2d'), dpr, w, h, sc, ox, oy, P: p => [p[0] * sc + ox, p[2] * sc + oy] };
  }

  drawMap() {
    const T = this._mapTransform(); if (!T) return;
    const { ctx, w, h, dpr, P } = T;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0)'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(201,211,255,.09)'; ctx.lineWidth = 1;
    for (let i = 0; i < this.works.length - 1; i++) {
      const a = P(this.works[i].pos), b = P(this.works[i + 1].pos);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    const cur = this.current;
    this.works.forEach((x, i) => {
      const p = P(x.pos), act = this.acts.find(a => a.id === x.act);
      const r = x === cur ? 3.4 : 1.55;
      ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
      ctx.fillStyle = x === cur ? '#fff' : (act ? act.color : '#8fa0d6');
      ctx.globalAlpha = x === cur ? 1 : 0.72;
      ctx.fill(); ctx.globalAlpha = 1;
      if (x === cur) {
        ctx.beginPath(); ctx.arc(p[0], p[1], 9, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1; ctx.stroke();
      }
    });
    if (!this.app.free) {
      const a = this.app.cam, p = P(a);
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.arc(p[0], p[1], 5, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.font = '8px ui-monospace, monospace';
    ctx.fillText('N', 8, 12);
  }

  _mapClick(e) {
    const T = this._mapTransform(); if (!T) return;
    const r = T.c.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = null, bd = 18;
    for (const w of this.works) { const p = T.P(w.pos), d = Math.hypot(p[0] - mx, p[1] - my); if (d < bd) { bd = d; best = w; } }
    if (best) { this.closeMenu(); this.app.goToWork(best); }
  }
  _mapHover(e) {
    const T = this._mapTransform(); if (!T) return;
    const r = T.c.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = null, bd = 16;
    for (const w of this.works) { const p = T.P(w.pos), d = Math.hypot(p[0] - mx, p[1] - my); if (d < bd) { bd = d; best = w; } }
    const cap = $('mapCap');
    if (best && cap) cap.textContent = best.title + ' — ' + best.artist + (best.year ? ', ' + best.year : '');
    T.c.style.cursor = best ? 'pointer' : 'crosshair';
  }

  /* ---------- finale ---------- */
  showFinale(on) {
    if (on === this.finaleOpen) return;
    this.finaleOpen = on;
    const f = $('finale'); if (!f) return;
    f.classList.toggle('on', on); f.setAttribute('aria-hidden', on ? 'false' : 'true');
    document.body.classList.toggle('finale', on);
    if (on) {
      const t = $('finalText');
      if (t) t.textContent = this.works.length + ' œuvres, dix actes, un même noir. La constellation reste ouverte : cliquez une étoile pour la revisiter.';
      this.drawFinale();
      this.app.audio.converge?.();
      this._finalLoop();
    } else {
      cancelAnimationFrame(this.finalRaf); this.finalRaf = null;
      const h = $('finalHover'); if (h) h.classList.remove('on');
    }
  }
  hideFinale() { this.showFinale(false); }

  _finalLayout() {
    const c = $('finalCanvas'); if (!c) return null;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = innerWidth, h = innerHeight;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const ws = this.works;
    const xs = ws.map(x => x.pos[0]), ys = ws.map(x => x.pos[1]);
    const padX = Math.max(60, w * 0.12), padY = Math.max(90, h * 0.16);
    const mnX = Math.min(...xs), mxX = Math.max(...xs), mnY = Math.min(...ys), mxY = Math.max(...ys);
    const sc = Math.min((w - padX * 2) / Math.max(1e-3, mxX - mnX), (h - padY * 2 - 120) / Math.max(1e-3, mxY - mnY));
    const ox = w / 2 - (mnX + mxX) / 2 * sc, oy = h * 0.44 - (mnY + mxY) / 2 * sc;
    return { c, dpr, w, h, P: p => [p[0] * sc + ox, oy - p[1] * sc * 0.72], sc };
  }
  drawFinale() {
    const T = this._finalLayout(); if (!T) return;
    const { c, ctx } = { c: T.c, ctx: T.c.getContext('2d') };
    ctx.setTransform(T.dpr, 0, 0, T.dpr, 0, 0);
    ctx.clearRect(0, 0, T.w, T.h);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, T.w, T.h);
    this.finalDots = this.works.map((w, i) => {
      const p = T.P(w.pos);
      const act = this.acts.find(a => a.id === w.act);
      return { w, x: p[0], y: p[1], act };
    });
    for (let i = 0; i < this.finalDots.length - 1; i++) {
      const a = this.finalDots[i], b = this.finalDots[i + 1];
      if (a.w.act !== b.w.act) continue;
      ctx.strokeStyle = 'rgba(201,211,255,.1)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    for (const d of this.finalDots) {
      const on = d.w === this.hoverWork;
      ctx.beginPath(); ctx.arc(d.x, d.y, on ? 3.4 : 1.7, 0, Math.PI * 2);
      ctx.fillStyle = on ? '#fff' : (d.act ? d.act.color : '#c9d3ff');
      ctx.globalAlpha = on ? 1 : 0.72; ctx.fill(); ctx.globalAlpha = 1;
    }
  }
  _finalLoop() {
    let last = 0;
    const tick = now => {
      if (!this.finaleOpen) return;
      if (now - last > 90) { last = now; this.drawFinale(); }
      this.finalRaf = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(this.finalRaf);
    this.finalRaf = requestAnimationFrame(tick);
  }
  _finalHover(e) {
    const h = $('finalHover');
    if (!e) { this.hoverWork = null; if (h) h.classList.remove('on'); return; }
    let best = null, bd = 17;
    for (const d of this.finalDots) { const dd = Math.hypot(d.x - e.clientX, d.y - e.clientY); if (dd < bd) { bd = dd; best = d; } }
    this.hoverWork = best ? best.w : null;
    if (h && best) {
      h.innerHTML = esc(best.w.title) + '<small>' + esc(best.w.artist) + ' · ' + esc(best.w.actTitle || '') + '</small>';
      h.style.left = best.x + 'px'; h.style.top = best.y + 'px'; h.classList.add('on');
    } else if (h) h.classList.remove('on');
  }
  _finalClick(e) {
    if (!this.hoverWork) return;
    const w = this.hoverWork;
    this.hideFinale(); this.app.goToWork(w);
  }

  /* ---------- édition ---------- */
  renderEditor() {
    const w = this.app.selected || this.app.activeWork();
    const box = $('editor'); if (!box) return;
    if (!w) { box.innerHTML = '<p class="note">Sélectionnez une œuvre dans la visite.</p>'; return; }
    this._editWork = w;
    const fields = [['title', 'Titre'], ['artist', 'Artiste'], ['year', 'Date'], ['museum', 'Musée'], ['act', 'Acte'], ['detailFocus', 'Détail'], ['narrative', 'Narratif'], ['story', 'Notice'], ['license', 'Licence'], ['source', 'Source']];
    box.innerHTML = fields.map(([k, l]) => {
      const v = esc(w[k] ?? '');
      if (k === 'narrative' || k === 'story') return '<label for="ed_' + k + '">' + l + '</label><textarea id="ed_' + k + '" data-k="' + k + '">' + v + '</textarea>';
      if (k === 'act') return '<label for="ed_act">' + l + '</label><select id="ed_act" data-k="act">' + this.acts.map(a => '<option value="' + esc(a.id) + '"' + (a.id === w.act ? ' selected' : '') + '>' + esc(a.title) + '</option>').join('') + '</select>';
      return '<label for="ed_' + k + '">' + l + '</label><input id="ed_' + k + '" data-k="' + k + '" value="' + v + '">';
    }).join('') + '<div class="editActions" style="margin-top:14px"><button id="edSave">Appliquer</button><button id="edRemove">Retirer</button></div>';
    box.querySelectorAll('[data-k]').forEach(el => { el.addEventListener('change', () => { w[el.dataset.k] = el.value; }); });
    const save = $('edSave');
    if (save) save.onclick = () => { this.app.rebuild(); this.renderList($('searchQ')?.value || ''); this.toast('Œuvre mise à jour'); };
    const rm = $('edRemove');
    if (rm) rm.onclick = () => {
      const i = this.app.works.indexOf(w); if (i < 0) return;
      this.app.works.splice(i, 1); this.app.selected = null; this.app.rebuild();
      this.build(); this.renderEditor(); this.toast('Œuvre retirée');
    };
  }

  /* ---------- HUD / divers ---------- */
  toast(msg, ms = 2400) {
    const e = $('toast'); if (!e) return;
    e.textContent = msg; e.classList.add('on');
    clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), ms);
  }
  loading(on, pct = 0) {
    const e = $('loading'); if (!e) return;
    e.classList.toggle('on', !!on);
    document.body.setAttribute('aria-busy', on ? 'true' : 'false');
    if (on) { const b = e.querySelector('i'); if (b) b.style.width = clamp(pct, 0, 100) + '%'; }
  }
  updateFrame(d) {
    const now = performance.now();
    if (now - this.lastFrameUi > 160) {
      this.lastFrameUi = now;
      const bar = $('bar'); if (bar) bar.style.width = (clamp(d.progress, 0, 1) * 100).toFixed(2) + '%';
    }
    if (this.app.hudVisible && now - this.lastHud > 400) {
      this.lastHud = now;
      const h = $('perfHud'); if (h) {
        const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + ' Mo' : '—';
        h.textContent = 'fps      ' + Math.round(d.fps) + '\np95      ' + Math.round(d.p95) + ' ms\ntier     ' + d.tier + '\nvisibles ' + d.visible + '\ndessinés ' + Math.round(d.drawn) + '\ndpr      ' + this.app.gl.DPR.toFixed(2) + '\nacte     ' + (d.act ? d.act.title : '—') + '\nmémoire  ' + mem;
      }
    }
    if (this.menuOpen && now - this._lastMap > 900) { this._lastMap = now; this.drawMap(); }
  }
  setMode(mode) {
    const m = $('mFree'); if (m) { m.setAttribute('aria-pressed', mode === 'free' ? 'true' : 'false'); m.textContent = mode === 'free' ? 'Revenir à la visite' : 'Mode libre'; }
    if (mode === 'free') this.closeMenu();
  }
  setTier(tier) {
    const s = $('mQuality'); if (s && this.app.qualityLock === null) s.value = 'auto';
    this.toast('Qualité · ' + ({ T0: 'essentiel', T1: 'léger', T2: 'équilibré', T3: 'haute' }[tier] || tier));
  }

  /* T0 */
  showT0() {
    document.body.classList.add('t0');
    const works = this.works || this.app.works || [];
    const bar = $('t0Bar'), grid = $('t0Grid'), cnt = $('t0Count');
    if (bar) bar.classList.add('on');
    if (cnt) cnt.textContent = works.length + ' œuvres';
    if (!grid) return;
    grid.innerHTML = works.map((w, i) => '<button class="t0Card" data-i="' + i + '"><img loading="lazy" decoding="async" alt="" src="' + esc(w.prev || w.thumb || '') + '"><b>' + esc(w.title) + '</b><span>' + esc(w.artist) + (w.year ? ' · ' + esc(w.year) : '') + '</span></button>').join('');
    grid.querySelectorAll('.t0Card').forEach(c => c.addEventListener('click', () => {
      grid.querySelectorAll('.t0Card').forEach(x => x.classList.remove('sel')); c.classList.add('sel');
      const w = works[+c.dataset.i];
      const d = $('t0Detail'); if (!d) return;
      d.classList.add('on');
      d.querySelector('h2').textContent = w.title;
      d.querySelector('.by').textContent = [w.artist, w.year, w.museum].filter(Boolean).join(' · ');
      d.querySelectorAll('p')[1].textContent = w.narrative || '';
      d.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'nearest' });
    }));
  }
  hideT0() { document.body.classList.remove('t0'); $('t0Bar')?.classList.remove('on'); this.hooks.t0close?.(); }
}
