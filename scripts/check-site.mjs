import fs from 'fs';
const m = JSON.parse(fs.readFileSync('artworks/manifest.json', 'utf8'));
let bad = 0;
const ids = new Set();
for (const a of m.artworks) {
  if (ids.has(a.id)) { console.log('id en double', a.id); bad++; } ids.add(a.id);
  for (const k of ['prev', 'prevAvif']) if (!a[k] || !fs.existsSync(a[k])) { console.log('fichier manquant', a.id, k, a[k]); bad++; }
}
if (m.count !== m.artworks.length) { console.log('count incohérent', m.count, m.artworks.length); bad++; }
const html = fs.readFileSync('index.html', 'utf8');
if (/Cent seize|116 œuvres/.test(html)) { console.log('ancien nombre dans index.html'); bad++; }
const actsTotal = m.acts.reduce((s, a) => s + a.count, 0);
if (actsTotal !== m.artworks.length) { console.log('somme des actes ≠ nombre d œuvres', actsTotal); bad++; }
console.log(bad ? ('ERREURS ' + bad) : 'SITE OK');
process.exit(bad ? 1 : 0);