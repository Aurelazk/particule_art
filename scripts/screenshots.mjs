#!/usr/bin/env node
/* Captures 6 états × 2 tailles. Une instance Chrome par viewport, une seule page,
   frames figées après chargement pour que la capture ne dépende pas du rendu continu. */
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'captures');
const PORT = 4197;
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const STATES = [
  ['accueil', 'welcome', 'window.app && app.works && app.works.length >= 115 && !document.getElementById("wEnter").disabled', 1600],
  ['oeuvre', 'work', 'window.app && app.entered && !document.getElementById("loading").classList.contains("on")', 2200],
  ['contemplation', 'mid', 'window.app && app.chapter > 10 && !document.getElementById("loading").classList.contains("on")', 4200],
  ['menu', 'menu', 'document.getElementById("menu").classList.contains("open")', 2600],
  ['finale', 'finale', 'document.getElementById("finale").classList.contains("on")', 2600]
];

async function waitHttp(url, tries = 80) {
  for (let i = 0; i < tries; i++) { try { const r = await fetch(url); if (r.ok) return r; } catch (e) {} await sleep(200); }
  throw new Error('indisponible ' + url);
}

async function runViewport(width, height) {
  const cdpport = width < 500 ? 9358 : 9357;
  const profile = '/tmp/vl-shot-' + process.pid + '-' + width;
  const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars', '--mute-audio',
    '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--remote-debugging-port=' + cdpport,
    '--user-data-dir=' + profile, '--window-size=' + width + ',' + height, 'about:blank'], { stdio: 'ignore' });
  const captures = [], failures = [];
  let ws;
  try {
    await waitHttp('http://127.0.0.1:' + cdpport + '/json/version');
    const target = await (await fetch('http://127.0.0.1:' + cdpport + '/json/new?about:blank', { method: 'PUT' })).json();
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
    let id = 0; const pend = new Map();
    ws.addEventListener('message', e => {
      const m = JSON.parse(e.data);
      if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
    });
    const send = (method, params = {}, timeout = 12000) => Promise.race([
      new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); }),
      new Promise((res, rej) => setTimeout(() => rej(new Error('timeout ' + method)), timeout))
    ]);
    const evaluate = async expression => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, 8000);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'eval');
      return r.result.value;
    };
    const waitFor = async (expr, timeout = 20000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < timeout) { try { if (await evaluate(expr)) return true; } catch (e) {} await sleep(250); }
      return false;
    };
    await send('Page.enable'); await send('Runtime.enable');

    for (const [name, state, ready, warm] of STATES) {
      try {
        const url = 'http://127.0.0.1:' + PORT + '/index.html?state=' + state + '&tier=T1&freeze=1&v=' + Date.now();
        await send('Page.navigate', { url }, 15000);
        await sleep(600);
        if (!await waitFor(ready, 25000)) throw new Error('état non atteint');
        await sleep(warm);
        const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true }, 10000);
        const file = path.join(OUT, width + 'x' + height + '-' + name + '.png');
        await fs.writeFile(file, Buffer.from(shot.data, 'base64'));
        captures.push({ state: name, viewport: width + 'x' + height, file: 'captures/' + path.basename(file) });
        console.log('CAPTURE ' + path.basename(file));
      } catch (e) { failures.push({ state: name, viewport: width + 'x' + height, error: e.message }); console.log('ÉCHEC ' + name + ' · ' + e.message); }
    }
    try {
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?t0=1&v=' + Date.now() }, 15000);
      await waitFor('document.body.classList.contains("t0")', 20000);
      await sleep(1400);
      const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true }, 10000);
      const file = path.join(OUT, width + 'x' + height + '-essentiel.png');
      await fs.writeFile(file, Buffer.from(shot.data, 'base64'));
      captures.push({ state: 'essentiel', viewport: width + 'x' + height, file: 'captures/' + path.basename(file) });
      console.log('CAPTURE ' + path.basename(file));
    } catch (e) { failures.push({ state: 'essentiel', viewport: width + 'x' + height, error: e.message }); console.log('ÉCHEC essentiel · ' + e.message); }
  } finally {
    try { ws?.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
  }
  return { captures, failures };
}

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  const server = spawn(process.execPath, ['scripts/serve.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  const all = [], fails = [];
  try {
    await waitHttp('http://127.0.0.1:' + PORT + '/index.html');
    for (const [w, h] of [[1366, 768], [390, 844]]) {
      const r = await runViewport(w, h);
      all.push(...r.captures); fails.push(...r.failures);
    }
    const report = { at: new Date().toISOString(), captures: all, failures: fails, ok: fails.length === 0, note: 'Chrome headless + SwiftShader, tier T1, frames figés.' };
    await fs.mkdir(path.join(ROOT, 'reports'), { recursive: true });
    await fs.writeFile(path.join(ROOT, 'reports/screenshots.json'), JSON.stringify(report, null, 2) + '\n');
    console.log('CAPTURES · ' + all.length + ' OK · ' + fails.length + ' échecs');
    if (fails.length) process.exitCode = 1;
  } finally { server.kill('SIGTERM'); }
}
main().catch(e => { console.error('CAPTURES ÉCHEC', e.message); process.exit(1); });
