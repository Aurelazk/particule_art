# Voie Lactée — audit et remise en état

## État

Le site est de nouveau fonctionnel : accueil, entrée immersive, progression par acte, menu, carte, recherche, finale, mode essentiel T0, édition, service worker et mode hors ligne. `npm test` passe.

## Corrections appliquées

### Interface et démarrage
- `index.html` restauré depuis la dernière version complète (`affdbc6`), puis corrigé :
  - suppression de l'`id` dupliqué sur la barre des actes ;
  - suppression de la classe `editonly` sur `welcomeBox`, qui cachait tout l'accueil hors mode édition ;
  - filet de sécurité au démarrage : activation de l'entrée en cas d'erreur ou de chargement trop long ;
  - `?nosw=1` utilise désormais `navigator.serviceWorker.getRegistrations()` au lieu de `self.registration` ;
  - boutons flottants menu/son reliés à l'interface.
- `scripts/vl-app.js` :
  - la boucle d'animation reprend correctement au retour d'un onglet caché ;
  - la détection initiale de qualité ne déclenche plus le mode T0 avant la construction de l'interface.
- `scripts/vl-ui.js` :
  - `showT0()` tolère un appel avant `build()` ;
  - `hideT0()` masque aussi la barre T0.
- `scripts/vl-main.js` : la sortie du mode essentiel masque la barre et le détail T0.

### Build et service worker
- `scripts/build.mjs` et `scripts/check-assets.mjs` incluent `scripts/vl-app.js`.
- `sw.js` régénéré ; le shell hors ligne contient bien `vl-app.js`.
- Test hors ligne réussi : rechargement complet servi depuis le cache.

### Textes
- `scripts/check-texts.mjs` : la détection d'apostrophes manquantes utilisait `\b`, qui est ASCII et produisait de faux positifs sur les mots accentués (`entourés de`, etc.). Remplacée par une regex Unicode avec lookbehind.
- `artworks/texts.fr.json` régénéré : 115 narratifs et 115 notices propres, longueurs et dates valides, sans charabia ni texte interdit.
- Huit narratifs corrompus ou tronqués corrigés : `34-fils`, `59-carre`, `69-jugement-bosch`, `70-triomphe-mort`, `80-beata-beatrix`, `83-sacre-napoleon`, `84-serment-horaces`, `90-bateliers-volga`.
- Fusion dans `artworks/manifest.json` puis régénération de `artworks/content.json`.
- Licences normalisées en français (`Domaine public`) et crédit manquant complété pour `25-chambre`.

### Nettoyage
- Suppression de l'artefact `artworks/hd/.tmp/83-sacre-napoleon.1024.1512324.0.tmp.avif`.

## Validation

```
CODE OK
TEXTES OK
SITE OK
TESTS vl-core OK · 12 stations · chapitre 6/12 = 0.5
ASSETS · 115 œuvres · 30/115 HD · 1.85 Mo d’aperçus · 19 Mo HD
Avertissements : 85
ASSETS OK
```

Tests navigateur (Chrome headless) :
- accueil, entrée, chargement du manifeste ;
- progression vers l'œuvre 5 puis navigation vers `34-fils` ;
- menu, 115 lignes, recherche « Rembrandt », carte et crédits ;
- finale et recommencer ;
- mode essentiel : 115 cartes, détail d'œuvre, sortie ;
- bascule du son, raccourci `H`, bouton flottant menu ;
- reprise de la boucle d'animation après onglet caché ;
- service worker actif et cache contenant `vl-app.js` ;
- rechargement hors ligne ;
- mode `?edit=1`.

## Limitations connues

- HD incomplet : 30 œuvres sur 115 disposent des quatre variantes HD ; les 85 autres utilisent les aperçus. `check-assets --strict-hd` échouera tant que les fichiers ne sont pas générés.
- Sous WebGL logiciel (headless), la qualité est automatiquement abaissée jusqu'à T0 ; c'est le comportement attendu.
- Aucun commit n'a été créé.
