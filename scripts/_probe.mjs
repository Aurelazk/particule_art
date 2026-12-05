import { spawn } from 'node:child_process';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 4198, CDP = 9360;
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await sleep(900);
const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--remote-debugging-port=' + CDP, '--user-data-dir=/tmp/vl-probe-' + process.pid, '--window-size=1366,768', 'about:blank'], { stdio: 'ignore' });
let target;
for (let i = 0; i < 60; i++) { try { target = await (await fetch('http://127.0.0.1:' + CDP + '/json/new?about:blank', { method: 'PUT' })).json(); break; } catch (e) { await sleep(250); } }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });
let id = 0; const pend = new Map();
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(m.error) : p.res(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') console.log('EXC', m.params.exceptionDetails.exception?.description?.slice(0, 600) || m.params.exceptionDetails.text);
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console.log('CONSOLE', m.params.args.map(a => a.value || a.description || '').join(' ').slice(0, 600));
});
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Page.enable'); await send('Runtime.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?state=work&tier=T1' });
await sleep(9000);
const r = await send('Runtime.evaluate', { expression: "JSON.stringify({body:document.body.className,meta:document.getElementById('welcomeMeta').textContent,loading:document.getElementById('loading').className,enterError:window.__enterError||null,errors:window.__vlErrors||[],entered:window.app&&app.entered,works:window.app&&app.works.length,tier:window.app&&app.tierResolved,n:window.app&&app.n,chapter:window.app&&app.chapter})", returnByValue: true });
console.log('STATE', r.result.value);
ws.close(); chrome.kill('SIGKILL'); server.kill('SIGTERM');
setTimeout(() => process.exit(0), 300);
