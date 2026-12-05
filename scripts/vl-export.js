'use strict';
/* VOIE LACTÉE — export : PNG de la vue, projet JSON, chargement. */
import { clamp, createWork, buildStations, chapterProgress, ordered } from './vl-core.js';

const $ = id => document.getElementById(id);
const dl = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); };
const metaKeys = ['id', 'title', 'artist', 'year', 'museum', 'movement', 'act', 'actTitle', 'emotion', 'color', 'era', 'order', 'detailFocus', 'narrative', 'story', 'rights', 'license', 'source', 'credit', 'width', 'height'];

export class ExportKit {
  constructor(app, ui, load) { this.app = app; this.ui = ui; this.load = load; }

  async dataUrl(w) {
    if (w.img) {
      try {
        const c = document.createElement('canvas');
        const k = Math.min(1, 1400 / Math.max(w.img.naturalWidth || w.img.width, w.img.naturalHeight || w.img.height));
        c.width = Math.max(1, Math.round((w.img.naturalWidth || w.img.width) * k));
        c.height = Math.max(1, Math.round((w.img.naturalHeight || w.img.height) * k));
        c.getContext('2d').drawImage(w.img, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', 0.82);
      } catch (e) { return ''; }
    }
    const url = w.prev || w.prevAvif;
    if (!url) return '';
    try {
      const r = await fetch(url, { cache: 'force-cache' });
      if (!r.ok) return '';
      const b = await r.blob();
      return await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(b); });
    } catch (e) { return ''; }
  }

  async png() {
    try {
      const canvas = this.app.gl.canvas;
      const VP = this.app.curVP();
      const visible = this.app.works.filter(w => w.alpha > 0.01);
      this.app.gl.drawFrame({ VP, CAM: this.app.cam, time: this.app.time || 0, visibleWorks: visible, dpr: this.app.gl.DPR, pointScale: this.app.pointScale, reduced: true, debug: 0, ambient: [0.55, 0.62, 0.85] });
      canvas.toBlob(b => { if (b) dl(b, 'voie-lactee-vue.png'); else this.ui.toast('Export PNG indisponible'); }, 'image/png');
    } catch (e) { this.ui.toast('Export PNG indisponible'); }
  }

  async save() {
    this.ui.loading(true, 2);
    try {
      const arr = [];
      for (let i = 0; i < this.app.works.length; i++) {
        const w = this.app.works[i];
        const o = {};
        metaKeys.forEach(k => { if (w[k] !== undefined) o[k] = w[k]; });
        o.dataUrl = await this.dataUrl(w);
        arr.push(o);
        this.ui.loading(true, 2 + Math.round(i / Math.max(1, this.app.works.length) * 88));
      }
      const project = { app: 'voie-lactee', version: 2, savedAt: new Date().toISOString(), layout: this.app.layout, chapter: this.app.chapter, works: arr };
      dl(new Blob([JSON.stringify(project)], { type: 'application/json' }), 'voie-lactee-projet.json');
      this.ui.loading(false); this.ui.toast('Projet sauvegardé · ' + arr.length + ' œuvres');
    } catch (e) { this.ui.loading(false); this.ui.toast('Sauvegarde impossible'); }
  }

  loadProject(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const fr = new FileReader();
    fr.onload = async () => {
      let o;
      try { o = JSON.parse(fr.result); } catch (err) { this.ui.toast('Projet illisible'); return; }
      const list = o.works || o.layers || [];
      if (!list.length) { this.ui.toast('Projet vide'); return; }
      this.ui.loading(true, 4);
      const ws = [];
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        const src = p.dataUrl || p.src || p.preview || '';
        if (!src) continue;
        const img = await new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
        if (!img) continue;
        const w = createWork(p, img, null);
        w.aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
        ws.push(w);
        this.ui.loading(true, 4 + Math.round(i / list.length * 86));
      }
      if (!ws.length) { this.ui.loading(false); this.ui.toast('Aucune image exploitable'); return; }
      this.app.works.slice().forEach(w => { if (w.objectUrl) URL.revokeObjectURL(w.objectUrl); });
      this.app.works = ws;
      window.__updateSpacer && window.__updateSpacer();
      this.app.load.setWorks(ws);
      this.app.selected = null;
      this.app.layout = o.layout || 'emotion';
      this.app.rebuild(true);
      this.ui.build();
      this.ui.loading(false);
      this.ui.toast('Projet chargé · ' + ws.length + ' œuvres');
      this.app.goToChapter(0);
    };
    fr.readAsText(file);
    e.target.value = '';
  }
}
