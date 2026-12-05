'use strict';
/* VOIE LACTÉE — paysage sonore génératif : dix actes, proximité, convergence.
   Aucun autoplay : AudioContext créé et activé seulement après un geste. */
const SCALES = [
  [0, 3, 5, 7, 10], [0, 3, 5, 8, 10], [0, 2, 5, 7, 9], [0, 1, 5, 7, 8],
  [0, 2, 3, 7, 8], [0, 3, 5, 7, 8], [0, 2, 4, 7, 9], [0, 2, 5, 9, 10],
  [0, 2, 4, 7, 11], [0, 1, 4, 6, 9]
];
const BASE = [65.41, 73.42, 82.41, 87.31, 73.42, 61.74, 69.30, 77.78, 82.41, 55.00];

export class AudioEngine {
  constructor() {
    this.ctx = null; this.master = null; this.dry = null; this.wet = null; this.convolver = null;
    this.osc = []; this.oscGain = []; this.sub = null; this.subGain = null;
    this.noise = null; this.noiseGain = null; this.filter = null;
    this.enabled = false; this.ready = false;
    this.act = null; this.actIndex = 0;
    this.lastWork = null; this.lastBreath = 0; this.lastAccent = 0;
    this.near = 0;
  }

  arm() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      const c = this.ctx = new AC();
      this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(c.destination);
      this.filter = c.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 620; this.filter.Q.value = 0.7;
      this.dry = c.createGain(); this.dry.gain.value = 0.72;
      this.wet = c.createGain(); this.wet.gain.value = 0.3;
      this.convolver = c.createConvolver();
      const len = Math.round(c.sampleRate * 3.2), ir = c.createBuffer(2, len, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.1); }
      this.convolver.buffer = ir;
      this.filter.connect(this.dry); this.dry.connect(this.master);
      this.filter.connect(this.convolver); this.convolver.connect(this.wet); this.wet.connect(this.master);
      [0, 1, 2].forEach(i => {
        const o = c.createOscillator(); o.type = i === 2 ? 'triangle' : 'sine';
        o.frequency.value = BASE[0] * [1, 1.5, 2.005][i];
        const g = c.createGain(); g.gain.value = [0.32, 0.15, 0.06][i];
        o.connect(g); g.connect(this.filter); o.start(); this.osc.push(o); this.oscGain.push(g);
      });
      const sub = c.createOscillator(); sub.type = 'sine'; sub.frequency.value = BASE[0] / 2;
      const sg = c.createGain(); sg.gain.value = 0.22; sub.connect(sg); sg.connect(this.master); sub.start();
      this.sub = sub; this.subGain = sg;
      const nlen = Math.round(c.sampleRate * 3), nb = c.createBuffer(1, nlen, c.sampleRate), nd = nb.getChannelData(0);
      for (let i = 0; i < nlen; i++) nd[i] = Math.random() * 2 - 1;
      const src = c.createBufferSource(); src.buffer = nb; src.loop = true;
      const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1500; nf.Q.value = 0.45;
      this.noiseGain = c.createGain(); this.noiseGain.gain.value = 0.006;
      src.connect(nf); nf.connect(this.noiseGain); this.noiseGain.connect(this.master); src.start();
      this.noise = src;
      this.ready = true;
    } catch (e) { console.warn('Audio indisponible', e); }
  }

  enable() {
    this.arm();
    if (!this.ctx) return false;
    this.ctx.resume?.();
    this.enabled = true;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(0.4, t, 0.55);
    if (this.act) this.setAct(this.act, this.actIndex);
    return true;
  }
  disable() {
    this.enabled = false;
    if (!this.ctx) return false;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(0, t, 0.4);
    return false;
  }
  toggle() { return this.enabled ? this.disable() : this.enable(); }

  setAct(id, index) {
    this.act = id; this.actIndex = Math.max(0, Math.min(9, index | 0));
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const base = BASE[this.actIndex];
    const scale = SCALES[this.actIndex];
    this.osc.forEach((o, i) => {
      const deg = scale[(i * 2 + 1) % scale.length];
      o.frequency.setTargetAtTime(base * [1, 1.5, 2.005][i] * Math.pow(2, deg / 12), t, 1.8);
    });
    if (this.sub) this.sub.frequency.setTargetAtTime(base / 2, t, 2);
    this.filter.frequency.setTargetAtTime(420 + this.actIndex * 90 + this.near * 2300, t, 1.4);
    this.noiseGain?.gain.setTargetAtTime(0.004 + this.actIndex * 0.0016, t, 1.6);
  }

  /* couches selon la proximité de l'œuvre, souffle et accent d'arrivée */
  update(works, cam, stations, contemplation = 0) {
    if (!this.ctx || !this.enabled) return;
    let best = null, bd = 1e9;
    for (const w of works) {
      const d = Math.hypot(w.pos[0] - cam[0], w.pos[1] - cam[1], w.pos[2] - cam[2]);
      if (d < bd) { bd = d; best = w; }
    }
    if (!best) return;
    const near = 1 - Math.min(1, bd / 18);
    this.near = near;
    const t = this.ctx.currentTime;
    this.dry.gain.setTargetAtTime(0.58 + near * 0.34 + contemplation * 0.08, t, 0.55);
    this.wet.gain.setTargetAtTime(0.22 + (1 - near) * 0.3, t, 0.8);
    this.oscGain[0].gain.setTargetAtTime(0.24 + near * 0.16, t, 0.9);
    this.oscGain[1].gain.setTargetAtTime(0.1 + near * 0.12, t, 1.1);
    this.subGain.gain.setTargetAtTime(0.12 + near * 0.16, t, 1.3);
    if (this.filter) this.filter.frequency.setTargetAtTime(420 + this.actIndex * 90 + near * 2300 + contemplation * 700, t, 0.9);
    if (best !== this.lastWork) {
      if (this.lastWork) this.accent(0.16);
      this.lastWork = best;
    }
    if (near > 0.62 && t - this.lastBreath > 2.6) this.breath(0.022 + near * 0.02);
    if (contemplation > 0.5 && t - this.lastAccent > 7) this.accent(0.06);
  }

  breath(level = 0.03) {
    if (!this.ctx || !this.enabled) return;
    const c = this.ctx, t = c.currentTime, len = Math.round(c.sampleRate * 1.1);
    const b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) { const e = Math.sin(Math.PI * i / len); d[i] = (Math.random() * 2 - 1) * e * e; }
    const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
    s.buffer = b; f.type = 'bandpass'; f.frequency.value = 1900 + Math.random() * 900; f.Q.value = 0.6;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(level, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.05);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + 1.1);
    this.lastBreath = t;
  }

  accent(level = 0.08) {
    if (!this.ctx || !this.enabled) return;
    const c = this.ctx, t = c.currentTime;
    const scale = SCALES[this.actIndex] || SCALES[0], base = BASE[this.actIndex] || 65;
    const deg = scale[(Math.random() * scale.length) | 0];
    const o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner?.();
    o.type = 'sine'; o.frequency.value = base * 4 * Math.pow(2, deg / 12);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(level, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    o.connect(g);
    if (p) { p.pan.value = Math.random() * 1.4 - 0.7; g.connect(p); p.connect(this.master); } else g.connect(this.master);
    o.start(t); o.stop(t + 2.5); this.lastAccent = t;
  }

  converge() {
    if (!this.ctx || !this.enabled) return;
    const c = this.ctx, t = c.currentTime;
    const g = c.createGain(), f = c.createBiquadFilter();
    const len = Math.round(c.sampleRate * 4), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) { const e = Math.sin(Math.PI * i / len); d[i] = (Math.random() * 2 - 1) * e; }
    const s = c.createBufferSource(); s.buffer = b;
    f.type = 'lowpass'; f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(3200, t + 2.2); f.frequency.linearRampToValueAtTime(400, t + 4);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.14, t + 1.8); g.gain.linearRampToValueAtTime(0.0001, t + 4);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + 4.05);
    this.accent(0.1);
  }
}
