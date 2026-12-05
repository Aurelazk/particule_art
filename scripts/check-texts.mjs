import fs from 'fs';
const m = JSON.parse(fs.readFileSync('artworks/manifest.json', 'utf8'));
const t = JSON.parse(fs.readFileSync('artworks/texts.fr.json', 'utf8'));
let bad = 0;
for (const a of m.artworks) {
  const x = t[a.id];
  if (!x) { console.log('MANQUE', a.id); bad++; continue; }
  const n = x.narrative || '', s = x.story || '';
  if (n.length < 60 || n.length > 170) { console.log('narrative longueur', a.id, n.length); bad++; }
  if (s.length < 100 || s.length > 260) { console.log('story longueur', a.id, s.length); bad++; }
  if (/\d/.test(n)) { console.log('narrative contient un chiffre', a.id); bad++; }
  if (n.toLowerCase().includes((a.title || '').toLowerCase())) { console.log('narrative répète le titre', a.id); bad++; }
  for (const d of (s.match(/\d{3,4}/g) || [])) if (!String(a.year).includes(d)) { console.log('date non autorisée', a.id, d); bad++; }
  if (n === s) { console.log('narrative = story', a.id); bad++; }
}
console.log(bad ? ('ERREURS ' + bad) : 'TEXTES OK');
process.exit(bad ? 1 : 0);