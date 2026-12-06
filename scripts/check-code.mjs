import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
let bad = 0;
for (const f of fs.readdirSync('scripts').filter(f => f.endsWith('.js'))) {
  try { execFileSync('node', ['--input-type=module', '--check'], { input: fs.readFileSync(path.join('scripts', f)), stdio: ['pipe', 'pipe', 'pipe'] }); }
  catch (e) { console.log('SYNTAXE', f); bad++; }
}
try { execFileSync('node', ['--check', 'sw.js'], { stdio: 'pipe' }); } catch (e) { console.log('SYNTAXE sw.js'); bad++; }
const html = fs.readFileSync('index.html', 'utf8');
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(x => x[1]);
const dup = ids.filter((v, i) => ids.indexOf(v) !== i);
if (dup.length) { console.log('ids en double', dup.join(',')); bad++; }
if (/welcomeBox[^"]*editonly|editonly[^"]*welcomeBox/.test(html)) { console.log('welcomeBox cachée par editonly'); bad++; }
if (/Cent seize|116 œuvres|3b\./.test(html)) { console.log('texte interdit dans index.html'); bad++; }
const main = fs.readFileSync('scripts/vl-main.js', 'utf8');
if (!/function enterT0[\s\S]{0,400}started = true/.test(main)) { console.log('enterT0 incomplète'); bad++; }
if (/3b\. Dans le fichier|updateActBar|updateSpacer|immersiveUi/.test(main)) { console.log('code parasite dans vl-main.js'); bad++; }
console.log(bad ? 'ERREURS CODE ' + bad : 'CODE OK');
process.exit(bad ? 1 : 0);