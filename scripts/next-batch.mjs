import fs from 'node:fs';
const m = JSON.parse(fs.readFileSync('artworks/manifest.json', 'utf8'));
const t = JSON.parse(fs.readFileSync('artworks/texts.fr.json', 'utf8'));
const bad = /\b[LlDdSsNnJjMm] [a-zéèêàâîôûœ]/;
const pending = m.artworks.filter(a => {
  const s = (t[a.id] || {}).story || '';
  return s.length < 100 || s.length > 260 || bad.test(s) || /\s\.$/.test(s) || s.includes('contexte historique');
});
console.log('RESTANT', pending.length);
if (!pending.length) { console.log('PLUS RIEN À FAIRE'); process.exit(0); }
const batch = pending.slice(0, 8).map(a => ({ id: a.id, titre: a.title, artiste: a.artist, annee: a.year, musee: a.museum, epoque: a.era, acte: a.actTitle, emotion: a.emotion, narrative: (t[a.id] || {}).narrative }));
console.log(JSON.stringify(batch, null, 1));