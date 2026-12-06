import fs from 'node:fs';
const file = process.argv[2];
if (!file) { console.log('usage: node scripts/apply-batch.mjs artworks/batches/b01.json'); process.exit(1); }
const m = JSON.parse(fs.readFileSync('artworks/manifest.json', 'utf8'));
const byId = Object.fromEntries(m.artworks.map(a => [a.id, a]));
const t = JSON.parse(fs.readFileSync('artworks/texts.fr.json', 'utf8'));
const batch = JSON.parse(fs.readFileSync(file, 'utf8'));
const bad = /\b[LlDdSsNnJjMm] [a-zéèêàâîôûœ]/;
let ok = 0, ko = 0;
for (const [id, story] of Object.entries(batch)) {
  const a = byId[id]; const errs = [];
  if (!a) errs.push('id inconnu');
  else {
    if (story.length < 100 || story.length > 260) errs.push('longueur ' + story.length + ' (il faut 100 à 260)');
    if (bad.test(story)) errs.push('apostrophe manquante');
    if (/contexte historique|\.\.\.|…\s*$/.test(story)) errs.push('formule interdite');
    for (const d of (story.match(/\d{3,4}/g) || [])) if (!String(a.year).includes(d)) errs.push('date non autorisée ' + d);
    if (story === (t[id] || {}).narrative) errs.push('identique à narrative');
    if (Object.entries(t).some(([k, v]) => k !== id && v.story === story)) errs.push('doublon');
  }
  if (errs.length) { console.log('REFUSÉ', id, errs.join(', ')); ko++; }
  else { t[id] = { ...(t[id] || {}), story }; ok++; }
}
fs.writeFileSync('artworks/texts.fr.json', JSON.stringify(t, null, 2));
console.log('appliqués', ok, 'refusés', ko);