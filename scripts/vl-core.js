'use strict';
/* VOIE LACTÉE — core : math, état, stations, caméra (aucun WebGL, testable sous Node) */
export const STRIDE = 13;
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const fin = (v, d, a, b) => Number.isFinite(+v) ? clamp(+v, a, b) : d;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a || 1e-6), 0, 1); return t * t * (3 - 2 * t); };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const r3 = v => Math.round((Number.isFinite(v) ? v : 0) * 1000) / 1000;
export function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function shuffle(arr, rnd) { for (let i = arr.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; const t = arr[i]; arr[i] = arr[j]; arr[j] = t; } return arr; }
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export function mPerspective(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2), d = 1 / (n - f); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * d, -1, 0, 0, 2 * f * n * d, 0]); }
export function mLookAt(eye, ctr, up) { const z = norm(sub(eye, ctr)), x = norm(cross(up, z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]); }
export function mMul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s } return o; }
export function mPoint(m, p) { const x = p[0], y = p[1], z = p[2], w = m[3] * x + m[7] * y + m[11] * z + m[15] || 1; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w, w]; }
export function hsl2rgb(h, s, l) { h = (h % 360) / 360; const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p }; return [f(h + 1 / 3), f(h), f(h - 1 / 3)]; }
export function rgb2hsl(r, g, b) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) { h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60 } const l = (mx + mn) / 2; return [h, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l]; }

export const REDUCED = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const MOBILE = typeof navigator !== 'undefined' && (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || innerWidth < 720);

export const DEF = {
  title: 'Sans titre', artist: 'Artiste inconnu', year: '', museum: '', movement: '',
  rights: 'Domaine public à vérifier', source: '', narrative: '', story: '', license: ''
};
export function seedOf(str) { let a = 7; for (let i = 0; i < String(str).length; i++) a = (a * 31 + String(str).charCodeAt(i)) | 0; return a >>> 0; }
export function yearOf(w) { const m = String(w.year || '').match(/\d{3,4}/); return m ? +m[0] : 2000; }

export function safeFrame() {
  const narrow = innerWidth < 760;
  const left = narrow ? 16 : 42, right = narrow ? 16 : 58;
  const top = narrow ? 74 : 86, bottom = narrow ? 190 : 170;
  const w = Math.max(120, innerWidth - left - right), h = Math.max(120, innerHeight - top - bottom);
  return { w, h, cx: left + w / 2, cy: top + h / 2, left, top, right, bottom };
}
export function frameDist(w, zoom = 1) {
  const sf = safeFrame();
  const tan = Math.tan(0.85 / 2), sa = Math.max(0.4, sf.w / Math.max(1, sf.h));
  const a = fin(w.aspect, 1.35, 0.2, 30), sc = fin(w.scale, 1.36, 0.05, 20);
  return Math.max(sc / (tan * 0.78), a * sc / (tan * sa * 0.78)) / zoom;
}
export function faceRotation(n) { n = norm(n); return [Math.asin(clamp(n[0], -1, 1)), Math.atan2(-n[1], n[2])]; }

/* Régions de contemplation : coordonnées normalisées de la toile, x → droite, y → haut. */
export const DETAIL_POINTS = {
  regard: [0.02, 0.16], yeux: [0.03, 0.18], visage: [0, 0.22], tete: [0, 0.26],
  mains: [-0.06, -0.22], main: [-0.06, -0.22], doigts: [-0.08, -0.16],
  corps: [0, -0.08], nu: [0, -0.06], chair: [0.04, -0.1], epaule: [-0.14, 0.02],
  lumiere: [0.2, 0.26], ciel: [0, 0.34], nuages: [0.1, 0.32], horizon: [0, 0.18],
  eau: [0, -0.2], mer: [0, -0.2], vague: [0.12, -0.16], fleurs: [0.1, -0.18],
  arbre: [0.18, 0.04], paysage: [0, 0.12], ville: [0, -0.04], fenetre: [0.18, 0.2],
  tissu: [-0.12, -0.12], drap: [-0.1, -0.16], robe: [0, -0.14], or: [0.14, 0.08],
  couronne: [0, 0.32], croix: [0, 0.28], livre: [-0.12, -0.08], lettre: [-0.08, -0.06],
  cheval: [0.06, -0.2], foule: [0, -0.24], fete: [0, -0.1], feu: [0.16, -0.14],
  nuit: [0, 0.3], etoile: [0.12, 0.3], lune: [0.1, 0.28], soleil: [0.08, 0.3],
  danse: [0, -0.12], musique: [0.12, -0.06], instrument: [0.13, -0.1],
  detail: [0.06, 0.06], matiere: [0.1, 0.02], bord: [0.22, 0], coin: [0.24, 0.2],
  defaut: [0.03, 0.06]
};
export function detailPoint(word) {
  const k = String(word || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z-]/g, '');
  if (DETAIL_POINTS[k]) return DETAIL_POINTS[k];
  const words = k.split(/[^a-z]+/).filter(Boolean);
  const keys = Object.keys(DETAIL_POINTS).filter(x => x !== 'defaut').sort((a, b) => b.length - a.length);
  for (const key of keys) if (words.includes(key) || (key.length >= 4 && k.includes(key))) return DETAIL_POINTS[key];
  return DETAIL_POINTS.defaut;
}

export function createWork(meta, img, file) {
  const id = meta.id || 'w';
  const seed = seedOf(id);
  const w = { ...DEF, ...meta, id, img, file, seed, thumb: '', prev: '', prevBytes: 0,
    loArr: null, hiArr: null, loCount: 0, hiCount: 0, loBuilt: false, hiBuilt: false,
    loPending: false, hiPending: false, focus: 0, alpha: 0, reveal: 0,
    pos: [0, 0, 0], rot: [0, 0], scale: 1.3, radius: 2, rotUser: [0, 0], userScale: 1, roll: 0,
    visible: true, hue: 210, lum: 0.5, aspect: 1.35, px: null, objectUrl: null, detail: [0.03, 0.06],
    hd1024: '', hd1600: '', hd1024Webp: '', hd1600Webp: '', hdTier: 0, hdPx: null };
  if (!img && meta.width && meta.height) {
    const ar = meta.width / meta.height;
    w.aspect = ar; w.scale = 1.36 / Math.pow(Math.max(0.6, ar), 0.3); w.radius = w.scale * Math.max(1, ar) * 1.05;
  }
  w.detail = detailPoint(meta.detailFocus);
  return w;
}
export function ordered(works) { return works.filter(w => w.visible); }

/* Une seule station par œuvre : la caméra s'arrête face à la toile. */
export function buildStations(works, layout = 'emotion') {
  const list = ordered(works);
  if (!list.length) return [];
  const n = list.length;
  let seq = list.slice();
  if (layout === 'chrono') seq.sort((a, b) => yearOf(a) - yearOf(b));
  else if (layout === 'artist') seq.sort((a, b) => String(a.artist).localeCompare(String(b.artist)) || (a.order || 0) - (b.order || 0));
  else if (layout === 'movement') seq.sort((a, b) => String(a.movement || '').localeCompare(String(b.movement || '')) || (a.order || 0) - (b.order || 0));
  else seq.sort((a, b) => String(a.act || '').localeCompare(String(b.act || '')) || (a.order || 0) - (b.order || 0));

  seq.forEach(w => {
    const ar = fin(w.aspect, 1.35, 0.2, 30);
    w.scale = 1.36 / Math.pow(Math.max(0.6, ar), 0.3);
    w.radius = w.scale * Math.max(1, ar) * 1.05;
  });

  const maxR = Math.max(2, ...seq.map(w => fin(w.radius, 2, 0.2, 12)));
  const need = maxR * 2 * 1.55 + 4.2;
  const spacing = Math.sqrt(4 * Math.PI / Math.max(1, n));
  const R = Math.max(26, need / (spacing * 0.9));
  const ga = Math.PI * (3 - Math.sqrt(5));
  const acts = [...new Set(seq.map(w => w.act || '—'))];
  const dirs = seq.map((w, i) => {
    const ai = Math.max(0, acts.indexOf(w.act || '—')), ac = Math.max(1, acts.length);
    const a = ai / ac * TAU - 0.55;
    const center = [Math.cos(a) * 0.74, Math.sin(a * 1.27) * 0.3, Math.sin(a) * 0.74];
    const inAct = seq.slice(0, i).filter(x => (x.act || '—') === (w.act || '—')).length;
    const count = seq.filter(x => (x.act || '—') === (w.act || '—')).length;
    const local = inAct / Math.max(1, count) * TAU;
    const tight = 0.1 + 0.13 * Math.min(1, count / 15);
    return norm(add(mul(center, 0.84), [Math.cos(local) * tight, (inAct / Math.max(1, count - 1) - 0.5) * 0.16, Math.sin(local) * tight]));
  });
  const minDot = Math.cos(2 * Math.asin(clamp(need / (2 * R), 0, 0.98)));
  for (let it = 0; it < 140; it++) {
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const d = dot(dirs[i], dirs[j]); if (d <= minDot) continue;
      let push = sub(dirs[i], dirs[j]);
      if (Math.hypot(...push) < 1e-6) push = [Math.sin(i * 12.9898), Math.cos(j * 78.233), Math.sin((i + j) * 4.1415)];
      const k = (d - minDot) * 0.46;
      dirs[i] = norm(add(dirs[i], mul(push, k)));
      dirs[j] = norm(sub(dirs[j], mul(push, k)));
    }
  }

  const sf = safeFrame();
  const stations = [];
  seq.forEach((w, i) => {
    const pos = mul(dirs[i], R);
    w.pos = pos;
    w.rot = faceRotation(mul(pos, -1));
    w.rotUser = [0, 0]; w.userScale = 1;
    const view = norm(mul(pos, -1));
    const right = norm(cross(view, [0, 1, 0]));
    const up = norm(cross(right, view));
    const fd = frameDist(w);
    const spanY = 2 * fd * Math.tan(0.85 / 2), spanX = spanY * innerWidth / Math.max(1, innerHeight);
    const dx = (sf.cx - innerWidth / 2) / innerWidth * spanX;
    const dy = (sf.cy - innerHeight / 2) / innerHeight * spanY;
    const d = w.detail;
    const off = add(mul(right, dx + d[0] * w.radius * 0.5), mul(up, dy + d[1] * w.radius * 0.42));
    w.detailWorld = add(pos, off);
    stations.push({
      k: 'hold', w, fd, pos, detailWorld: w.detailWorld,
      p: add(pos, mul(view, fd)),
      t: add(pos, off),
      view, right, up
    });
  });
  return stations;
}

/* progression : une œuvre = un cran, la fin de la traversée occupe le dernier cran. */
export function chapterProgress(i, n) { return n > 0 ? clamp(i / n, 0, 1) : 0; }
export function progressToChapter(p, n) { return n > 0 ? clamp(Math.round(p * n), 0, n - 1) : 0; }

export function stationPair(stations, prog) {
  const n = stations.length;
  if (!n) return { a: null, b: null, t: 0, i: 0 };
  const u = clamp(prog, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(u));
  const t = i === n - 1 ? clamp(u - i, 0, 1) : clamp(u - i, 0, 1);
  return { a: stations[i], b: stations[Math.min(n - 1, i + 1)], t, i };
}

export function cameraAt(stations, prog, contemplation = 0) {
  const n = stations.length;
  if (!n) return { p: [0, 0, 20], t: [0, 0, 0], w: null };
  const { a, b, t } = stationPair(stations, prog);
  const k = smoothstep(0.46, 1, t);
  let p = a.p, target = a.t;
  if (k > 0) {
    const d = Math.max(0.001, dist(a.p, b.p));
    const dir = norm(sub(b.p, a.p));
    const bend = norm(cross(dir, [0, 1, 0]));
    const arc = mul(bend, (a.w.act === b.w.act ? 1 : -1) * Math.min(4.5, d * 0.06));
    const e = k * k * (3 - 2 * k);
    p = add(add(mul(a.p, 1 - e), mul(b.p, e)), mul(arc, Math.sin(e * Math.PI)));
    target = add(mul(a.t, 1 - e), mul(b.t, e));
  }
  const w = k < 0.5 ? a.w : b.w;
  const cur = w === a.w ? a : b;
  const c = clamp(contemplation, 0, 1);
  if (c > 0 && w === a.w) {
    target = add(target, mul(sub(w.detailWorld, w.pos), 0.32 * c));
    p = add(p, mul(norm(sub(w.pos, p)), 0.16 * c));
  }
  return { p, t: target, w, a, b, k };
}

export class Spring {
  constructor(v = 0, { stiffness = 0.16, damping = 0.8 } = {}) { this.v = v; this.target = v; this.stiffness = stiffness; this.damping = damping; }
  step(v) { const d = (this.target - v) * this.stiffness; this.v = this.v * this.damping + d; return v + this.v; }
  set(t) { this.target = t; }
}
