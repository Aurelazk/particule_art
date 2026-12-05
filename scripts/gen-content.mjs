#!/usr/bin/env node
/* Génère artworks/content.json : intros/clôtures d'actes + notices factuelles.
   Ne touche pas au manifeste (le pipeline HD l'écrit en parallèle). */
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const manifest = JSON.parse(await fs.readFile(path.join(ROOT, 'artworks/manifest.json'), 'utf8'));

const ACTS = {
  '01-sacre': {
    intro: 'Avant la lumière, il y a la peur. Les corps se tiennent au bord du visible, et le ciel s’ouvre comme une plaie.',
    outro: 'Le sacré ne console pas : il révèle ce qui nous dépasse.'
  },
  '02-amour': {
    intro: 'Deux regards suffisent à déplacer le monde. La chair devient promesse, la promesse devient peinture.',
    outro: 'Aimer, c’est accepter d’être vu dans sa fragilité.'
  },
  '03-pouvoir': {
    intro: 'Les rois se donnent en spectacle. L’or, la pourpre et la pose fabriquent une éternité de surface.',
    outro: 'Toute gloire peinte porte déjà l’ombre de sa chute.'
  },
  '04-revolte': {
    intro: 'La foule se lève, et le cadre tremble. La colère cherche une forme capable de contenir son débordement.',
    outro: 'La révolte est une lumière qui refuse de demander la permission.'
  },
  '05-guerre': {
    intro: 'Ici, le bruit des armes se change en silence. Les chevaux, les lances et les corps composent une même catastrophe.',
    outro: 'La guerre ne raconte pas la victoire : elle raconte ce qui reste.'
  },
  '06-deuil': {
    intro: 'Le monde continue sans celle ou celui qui manque. La peinture apprend à tenir la place du vide.',
    outro: 'Le deuil est une manière lente de regarder encore.'
  },
  '07-melancolie': {
    intro: 'Une chambre, une fenêtre, un objet qu’on ne quitte pas des yeux. Le temps s’y dépose comme une poussière.',
    outro: 'La mélancolie n’est pas l’absence du monde : c’est le monde devenu trop présent.'
  },
  '08-reve': {
    intro: 'Les échelles se perdent, les couleurs se dérèglent. Ce qui est peint ici n’obéit plus au jour.',
    outro: 'Le rêve est la seule image dont on ne connaît jamais le cadre.'
  },
  '09-joie': {
    intro: 'La lumière se met à danser. Les corps, les tissus et les instruments semblent obéir à une même musique.',
    outro: 'La joie est une preuve : le noir n’a pas tout pris.'
  },
  '10-sublime': {
    intro: 'Quelque chose nous dépasse et nous sommes pourtant là. La montagne, la tempête, l’abîme : le vertige devient contemplation.',
    outro: 'Le sublime commence quand l’œil renonce à mesurer.'
  }
};

const content = {
  schema: 'voie-lactee/content/v1',
  generatedAt: new Date().toISOString().slice(0, 10),
  notice: 'Textes d’ambiance et notices factuelles. Les narratifs existants sont conservés ; les notices sont distinctes et vérifiables dans le manifeste.',
  acts: manifest.acts.map(a => ({
    ...a,
    intro: ACTS[a.id]?.intro || '',
    outro: ACTS[a.id]?.outro || '',
    soundscape: 'act-' + String(manifest.acts.indexOf(a) + 1).padStart(2, '0')
  })),
  works: {}
};
for (const w of manifest.artworks) {
  const parts = [w.artist, w.title, w.year].filter(Boolean).join(', ');
  content.works[w.id] = {
    story: parts + (w.museum ? '. ' + w.museum : '') + (w.license ? '. ' + w.license : '') + '.',
    detailFocus: w.detailFocus || '',
    verified: !!w.verified
  };
}
await fs.writeFile(path.join(ROOT, 'artworks/content.json'), JSON.stringify(content, null, 2) + '\n');
const withNarr = manifest.artworks.filter(w => String(w.narrative || '').trim().length > 20).length;
console.log('content.json · ' + manifest.artworks.length + ' notices · ' + content.acts.length + ' actes · narratifs ' + withNarr + '/' + manifest.artworks.length);
