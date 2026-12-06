import fs from 'fs';
const m = JSON.parse(fs.readFileSync('artworks/manifest.json', 'utf8'));
const t = JSON.parse(fs.readFileSync('artworks/texts.fr.json', 'utf8'));
let bad = 0;
const apostropheRegex = /(?<![\p{L}\p{N}_])(?:[lLdDsSnNjJmMcC]|qu|Qu|QU)(?=\s+\p{Ll})/u;
const storyIds = new Set();
for (const a of m.artworks) {
  const x = t[a.id];
  if (!x) { console.log('MANQUE', a.id); bad++; continue; }
  const n = x.narrative || '', s = x.story || '';
  // Vérifier narrative length 60-170
  if (n.length < 60 || n.length > 170) { console.log('narrative longueur', a.id, n.length); bad++; }
  // Vérifier story length 100-260
  if (s.length < 100 || s.length > 260) { console.log('story longueur', a.id, s.length); bad++; }
  // Vérifier pas de chiffre dans narrative
  if (/\d/.test(n)) { console.log('narrative contient un chiffre', a.id); bad++; }
  // Vérifier narrative ne répète pas le titre
  if (n.toLowerCase().includes((a.title || '').toLowerCase())) { console.log('narrative répète le titre', a.id); bad++; }
  // Vérifier dates dans story (uniquement celles du champ year)
  for (const d of (s.match(/\d{3,4}/g) || [])) if (!String(a.year).includes(d)) { console.log('date non autorisée', a.id, d); bad++; }
  // Vérifier narrative != story
  if (n === s) { console.log('narrative = story', a.id); bad++; }
  // NOUVEAU : story ne doit pas contenir "contexte historique et artistique"
  if (s.includes('contexte historique et artistique')) { console.log('story a contexte historique', a.id); bad++; }
  // NOUVEAU : narrative et story ne doivent pas se terminer par "..." ou "…"
  if (n.match(/\.\.+\s*$/) || n.match(/…\s*$/)) { console.log('narrative termine par points', a.id); bad++; }
  if (s.match(/\.\.+\s*$/) || s.match(/…\s*$/)) { console.log('story termine par points', a.id); bad++; }
  // NOUVEAU : vérifier apostrophes manquantes (pattern "Mot Mot")
  if (apostropheRegex.test(n) || apostropheRegex.test(s)) { console.log('apostrophe suspecte', a.id); bad++; }
  // NOUVEAU : deux story identiques ne doivent pas apparaître pour des ids différents
  if (storyIds.has(s)) { console.log('story duplicate', a.id); bad++; }
  storyIds.add(s);
}
console.log(bad ? ('ERREURS ' + bad) : 'TEXTES OK');
process.exit(bad ? 1 : 0);