'use strict';
/* VOIE LACTÉE — point d'entrée : accueil, chargement, T0, édition, service worker */
import { App } from './vl-app.js';
import { UI } from './vl-ui.js';
import { ExportKit } from './vl-export.js';
import { buildStations, createWork, ordered, clamp } from './vl-core.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const EDIT = params.get('edit') === '1';
const FORCE_T0 = params.get('t0') === '1';
const STATE = params.get('state') || '';
const TIER = params.get('tier') || '';
if (/^T[0-3]$/.test(TIER)) { try { localStorage.setItem('vl-tier', TIER); } catch (e) {} }
window.__vlErrors = [];
addEventListener('error', e => window.__vlErrors.push('error: ' + e.message));
addEventListener('unhandledrejection', e => window.__vlErrors.push('rejection: ' + (e.reason && e.reason.message || e.reason)));
let soundChoice = false;
let started = false;

const app = new App($('gl'), $('hud'));
window.app = app;

const ui = new UI(app, {
  enter: withSound => enterGallery(withSound),
  t0: () => enterT0(true),
  t0close: () => leaveT0(),
  link: () => importLink(),
  exportPng: () => exportKit.png(),
  exportSave: () => exportKit.save()
});
const exportKit = new ExportKit(app, ui, app.load);
app.ui = ui;

app.onEvent = (kind, data) => {
  if (kind === 'chapter') { ui.setChapter(data.index, data.work, data.act); updateActBar(data); }
  else if (kind === 'frame') ui.updateFrame(data);
  else if (kind === 'finale') ui.showFinale(data);
  else if (kind === 'menu') { if (ui.menuOpen) ui.closeMenu(); else ui.openMenu(); }
  else if (kind === 'escape') { if (ui.menuOpen) ui.closeMenu(); else if (ui.finaleOpen) ui.hideFinale(); else if (EDIT) document.body.classList.remove('editOpen'); }
  else if (kind === 'sound') ui.syncSound(app.audio.enabled);
  else if (kind === 'mode') ui.setMode(data);
  else if (kind === 'quality') { const s = $('mQuality'); if (s) s.value = data; if (data !== 'auto') ui.toast('Qualité · ' + data); }
  else if (kind === 'tier') { const s = $('mQuality'); if (s && app.qualityLock === null) s.value = 'auto'; if (started) ui.toast('Qualité · ' + ({ T0: 'essentiel', T1: 'léger', T2: 'équilibré', T3: 'haute' }[data] || data)); }
  else if (kind === 't0') { if (!started && !TIER) enterT0(false); }
  else if (kind === 'rebuilt') { refreshAfterEdit(); }
  else if (kind === 'goto') { if (started) app.entered = true; }
};

function buildSnap(n) {
  const track = $('snapTrack'); if (!track) return;
  const count = Math.max(2, n + 1);
  if (track.childElementCount === count) return;
  track.innerHTML = '<div></div>'.repeat(count);
}

async function boot() {
  const enter = $('wEnter'); if (enter) enter.setAttribute('disabled', '');
  try {
    const n = await app.boot();
    if (/^T[0-3]$/.test(TIER) && app.gl.gl) { app.setTier(TIER, true); document.body.classList.remove('t0'); }
    buildSnap(app.n);
    ui.build();
    ui.setWelcomeReady();
    if (!n) ui.toast('Aucune œuvre dans le manifeste');
    if (FORCE_T0 || STATE === 't0') { enterT0(false); return; }
    if (STATE && STATE !== 'welcome') {
      try { await enterGallery(false, true); } catch (e) { window.__enterError = e && e.stack || String(e); console.error('état', e); }
      if (STATE === 'mid') app.goToChapter(Math.floor(app.n / 2));
      else if (STATE === 'menu') ui.openMenu();
      else if (STATE === 'finale') { app.progress = 1; window.scrollTo(0, document.documentElement.scrollHeight); ui.showFinale(true); }
      if (params.get('freeze') === '1') setTimeout(() => app.stop(), STATE === 'mid' ? 3400 : 2400);
      return;
    }
    if (!app.gl.gl || app.tierResolved === 'T0') { enterT0(false); return; }
    startIntroStars();
    if (EDIT) {
      document.body.classList.add('edit');
      enterGallery(false, true);
      document.body.classList.add('editOpen');
      ui.renderEditor();
    }
    if ('serviceWorker' in navigator) {
      setTimeout(() => navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {}), 1200);
    }
  } catch (e) {
    console.error(e);
    ui.loading(false);
    ui.toast('Le manifeste n’a pas pu être chargé.');
    const meta = $('welcomeMeta'); if (meta) meta.textContent = 'Erreur · ' + (e && e.message ? e.message : String(e));
  }
}

async function enterGallery(withSound, instant = false) {
  if (started && app.entered) return;
  const enter = $('wEnter');
  if (enter) enter.setAttribute('disabled', '');
  document.body.classList.remove('t0');
  if (!app.gl.gl) { enterT0(false); return; }
  started = true;
  document.body.classList.remove('welcome');
  const wl0 = $('welcome'); if (wl0) wl0.classList.add('off');
  ui.loading(true, 22);
  soundChoice = !!withSound;
  if (soundChoice) app.audio.enable();
  const first = app.stations[0]?.w;
  if (first) app.load.ensureLow(first);
  const t0 = performance.now();
  await new Promise(resolve => {
    const tick = () => {
      if ((first && first.loBuilt) || performance.now() - t0 > (instant ? 200 : 2400)) return resolve();
      setTimeout(tick, 90);
    };
    tick();
  });
  ui.loading(true, 70);
  app.start(soundChoice);
  document.documentElement.style.overflow = '';
  window.scrollTo(0, 0);
  app.progress = 0; app.targetProgress = 0; app.chapter = 0;
  const w = app.stations[0]?.w;
  try {
    if (w) {
      ui.setChapter(0, w, app.actInfo(w.act));
      app.audio.setAct(w.act, app._actIndex(w.act));
    }
  } catch (e) {
    window.__enterError = e && e.stack || String(e);
    console.error('entrée', e);
  }
  await new Promise(r => setTimeout(r, instant ? 80 : 380));
  ui.loading(false);
  document.documentElement.style.setProperty('--acc', app.actInfo(app.actId)?.color || '#c9d3ff');
  window.setTimeout(() => { if (!started) return; const h = $('hint'); if (h && scrollY < 4) h.classList.add('on'); }, 6000);
  addEventListener('scroll', () => { if (scrollY > 40) $('hint')?.classList.remove('on'); }, { passive: true, once: true });
  ui.toast('Défilez pour traverser · M pour la carte', 3200);
  updateSpacer();
  if (EDIT) { document.body.classList.add('edit'); document.body.classList.add('editOpen'); ui.renderEditor(); }
}

/* — immersion : menu, mode dev, mode édition, mouvement — */
(function immersiveUi() {
  const body = document.body;
  if (new URLSearchParams(location.search).get('edit') === '1') body.classList.add('edit');
  const fabMenu = document.getElementById('fabMenu');
  const tools = document.getElementById('tools');
  if (fabMenu) fabMenu.addEventListener('click', () => body.classList.toggle('menu-open'));
  if (tools) tools.addEventListener('click', e => { if (e.target.closest('button')) setTimeout(() => body.classList.remove('menu-open'), 120); });
  addEventListener('keydown', e => {
    if (e.key === 'Escape') body.classList.remove('menu-open');
    if ((e.key === 'p' || e.key === 'P') && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) body.classList.toggle('dev');
  });
  let t = 0;
  const moving = () => { body.classList.add('moving'); clearTimeout(t); t = setTimeout(() => body.classList.remove('moving'), 700); };
  addEventListener('scroll', moving, { passive: true });
  addEventListener('wheel', moving, { passive: true });
addEventListener('wheel', moving, { passive: true });
  addEventListener('touchmove', moving, { passive: true });
  const fabSound = document.getElementById('fabSound');
  if (fabSound) fabSound.addEventListener('click', () => { const on = window.app.audio.toggle(); window.ui?.syncSound(on); });
  })();

/* — barre des actes + teinte — */
let ACTS = [];
fetch('./artworks/manifest.json').then(r => r.json()).then(m => {
  ACTS = m.acts || [];
  const bar = document.getElementById('actbar');
  if (bar) { bar.textContent = ''; ACTS.forEach(() => bar.appendChild(document.createElement('i'))); }
}).catch(() => {});
function actIndexOfChapter(idx) {
  const w = (app.works.filter(x => x.visible))[idx];
  if (w && w.act) { const k = ACTS.findIndex(a => a.id === w.act); if (k >= 0) return k; }
  let acc = 0; for (let k = 0; k < ACTS.length; k++) { acc += ACTS[k].count; if (idx < acc) return k; }
  return Math.max(0, ACTS.length - 1);
}
function updateActBar(idx) {
  if (!ACTS.length) return;
  const k = actIndexOfChapter(idx);
  const bar = document.getElementById('actbar');
  if (bar) [...bar.children].forEach((el, i) => { el.className = i < k ? 'done' : i === k ? 'on' : ''; });
  if (ACTS[k] && ACTS[k].color) document.documentElement.style.setProperty('--tint', ACTS[k].color);
}

/* — hauteur de scroll proportionnelle au nombre d'œuvres — */
function updateSpacer() {
  const sp = document.getElementById('spacer'); if (!sp) return;
  const n = Math.max(1, app.works.filter(w => w.visible).length);
  sp.style.height = (n * 100 + 100) + 'vh';
  window.__updateSpacer = updateSpacer;
}

3b. Dans le fichier, trouve la fonction qui contient `kind === 'tier'` (vers la ligne 43). Dans cette même suite de `if / else if`, trouve la branche `kind === 'chapter'` (fais grep -n "'chapter'" scripts/vl-main.js). Ajoute `updateActBar(data);` comme DERNIÈRE instruction de cette branche. Si la branche n'existe pas, ajoute juste avant `else if (kind === 'tier')` :
  else if (kind === 'chapter') { updateActBar(data); }
  started = true;
  ui.loading(false);
  $('welcome')?.classList.add('off');
  document.body.classList.remove('welcome');
  document.body.classList.add('t0');
  document.documentElement.style.overflow = '';
  ui.showT0();
  if (fromButton) ui.toast('Mode essentiel · images et récits');
}

function leaveT0() {
  if (!app.gl.gl) { ui.toast('WebGL indisponible sur cet appareil · mode essentiel conservé'); return; }
  document.body.classList.remove('t0');
  $('welcome')?.classList.remove('off');
  document.body.classList.add('welcome');
  started = false;
  ui.loading(false);
}

function refreshAfterEdit() {
  buildSnap(app.n);
  ui.build();
  app.works = app.load.works;
  ui.renderEditor();
  if (started) {
    const w = app.activeWork();
    if (w) ui.setChapter(app.chapter, w, app.actInfo(w.act));
  }
}

async function addImages(files) {
  const list = [...files].filter(f => f && f.type.startsWith('image/')).slice(0, 150);
  if (!list.length) { ui.toast('Aucune image valide'); return; }
  ui.loading(true, 10);
  let done = 0;
  const added = [];
  await Promise.all(list.map(file => new Promise(resolve => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const w = createWork({ id: 'import-' + Date.now() + '-' + added.length, title: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '), source: file.name, license: 'Droits à vérifier', width: img.naturalWidth, height: img.naturalHeight }, img, file);
      w.objectUrl = url; w.thumb = url; w.prev = url;
      added.push(w); done++;
      ui.loading(true, 10 + Math.round(done / list.length * 80));
      resolve();
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(); };
    img.src = url;
  })));
  if (!added.length) { ui.loading(false); ui.toast('Images illisibles'); return; }
  added.forEach(w => app.works.push(w));
  updateSpacer();
  app.load.setWorks(app.works);
  app.rebuild();
  ui.build(); ui.loading(false);
  app.goToChapter(app.works.length - 1);
  ui.toast(added.length + ' œuvre(s) ajoutée(s)');
}

async function importLink() {
  const url = prompt('URL directe d’une image (CORS requis) :');
  if (!url) return;
  try {
    const r = await fetch(url, { mode: 'cors' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const b = await r.blob();
    if (!b.type.startsWith('image/')) throw new Error('type');
    const name = decodeURIComponent(url.split('/').pop() || 'image.jpg');
    await addImages([new File([b], name, { type: b.type })]);
  } catch (e) { ui.toast('Image refusée (CORS) ou indisponible'); }
}

$('fileInput')?.addEventListener('change', e => { addImages(e.target.files); e.target.value = ''; });
$('projectInput')?.addEventListener('change', e => exportKit.loadProject(e));

function startIntroStars() {
  const c = $('introStars'); if (!c) return;
  const ctx = c.getContext('2d');
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const resize = () => { c.width = Math.round(innerWidth * dpr); c.height = Math.round(innerHeight * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
  resize();
  const dots = Array.from({ length: Math.min(230, Math.round(innerWidth * innerHeight / 6500)) }, () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, r: Math.random() * 1.1 + .25, p: Math.random() * Math.PI * 2, s: .3 + Math.random() * .8 }));
  let raf = 0, last = 0;
  const draw = now => {
    if (!$('welcome') || $('welcome').classList.contains('off')) return;
    if (now - last < 50) { raf = requestAnimationFrame(draw); return; }
    last = now;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const d of dots) {
      const a = REDUCED ? .35 : .22 + .3 * (0.5 + 0.5 * Math.sin(now * 0.0006 * d.s + d.p));
      ctx.globalAlpha = a; ctx.fillStyle = '#dfe4ff';
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    raf = requestAnimationFrame(draw);
  };
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  raf = requestAnimationFrame(draw);
  addEventListener('resize', resize, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); } });
}

window.__vlEnter = (withSound = false) => enterGallery(!!withSound, true);
window.__vlState = () => ({ started, entered: app.entered, works: app.works.length, n: app.n, tier: app.tierResolved, chapter: app.chapter, loading: $('loading')?.classList.contains('on'), welcome: document.body.classList.contains('welcome'), error: window.__enterError || null });
boot();
