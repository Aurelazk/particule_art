import fs from 'fs';
const raw = fs.readFileSync('artworks/manifest.json', 'utf8');
const m = JSON.parse(raw);
const t = JSON.parse(fs.readFileSync('artworks/texts.fr.json', 'utf8'));
let n = 0;
for (const a of m.artworks) { const x = t[a.id]; if (!x) continue; a.narrative = x.narrative; a.story = x.story; n++; }
fs.writeFileSync('artworks/manifest.json', JSON.stringify(m, null, raw.includes('\n') ? 2 : 0));
console.log('fusionnés', n, 'sur', m.artworks.length);