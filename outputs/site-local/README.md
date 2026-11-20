# WM Architech — visualisation architecturale & expériences 3D

Site de présentation de WM Architech. Développement et consultation en local.

```powershell
npm install
npm run dev      # http://127.0.0.1:5173
npm run build    # dist/
```

Qualité forcée pour tester : `?qualite=haut`, `?qualite=moyen`, `?qualite=bas`, `?qualite=images` (version sans 3D).

## Parcours (index.html, code dans `src/v3/`)

| Temps | Contenu | Technique | Fichiers |
| --- | --- | --- | --- |
| Ouverture | Le plan se dessine dans les nuages pendant le chargement ; manifeste en trois phrases ; la caméra descend sur la maison posée sur l'eau | Temps réel (three.js), plan coupé dans le modèle Blender | `main.js` (ouverture, descente), `scene.js` |
| Accueil | Promesse, « Vous êtes… » (4 profils), deux chemins : la démonstration ou l'offre | DOM, profil mémorisé sur l'appareil | `profil.js` |
| 01 L'image | Façade, porte, patio, au-dessus de l'eau | Lumière cuite, ciel photographique, eau avec reflet calculé | `eau.js`, `maison.js` |
| 02 Du plan au volume | Plan coupé à 1,10 m, pièces et surfaces, la maison se reconstruit | Mêmes objets que la maison | `main.js` (`etat`) |
| 03 La matière | Maquette blanche → matière, balayage piloté par le glisser, repères matériaux posés sur la maison | Shader de révélation | `maison.js`, `main.js` (`PINS`) |
| 04 La visite | La caméra entre par la porte (qui pivote), galerie, séjour, salle à manger ; regard libre ; « Explorer la maison librement » | Vraie 3D : graphe de points, glissés de caméra, mini-plan | `visite.js` |
| L'offre | 3 formats, format recommandé selon le profil, délais indicatifs, méthode, questions, brief | DOM | `index.html` |

Navigation : au-delà de deux écrans, les liens font un fondu au lieu de dérouler tout le site.
Défilement doux : Lenis ; synchronisation : GSAP ScrollTrigger. Polices locales (@fontsource). Aucune ressource distante.

## Niveaux de qualité (`qualite.js`)

| Niveau | Pour | Réglages |
| --- | --- | --- |
| haut | ordinateur récent | reflet à 1/2 définition, eau animée, ciel 8k, définition jusqu'à 1,75 |
| moyen | téléphone récent, ordinateur modeste | reflet à 1/3, ciel 4k, définition jusqu'à 1,5 |
| bas | vieux PC, rendu logiciel, entrée de gamme | pas de reflet calculé (ciel seul), définition 0,6 à 1 |
| images | pas de WebGL 2 | images fixes tirées du site (`public/assets/v3/repli/`) |

La définition baisse par paliers si l'appareil peine, puis le niveau lui-même (après l'ouverture).

## Production des ressources (`work/maison/`)

1. `node scans.mjs` : textures, objets et ciel CC0 (Poly Haven). Ciel `sunflowers_puresky`, olivier `island_tree_01`.
2. `blender -b --factory-startup --python arbre_scanne.py` : olivier scanné allégé (tronc décimé + cartes de feuillage photographiées) → `arbre_olivier.blend`, `tex/olivier_bouquets.png`.
3. `blender -b --factory-startup --python build_maison.py` : modèle (socle sur l'eau, pas japonais, lavandes en volume, baie du séjour ouverte).
4. `blender -b maison_patio.blend --python bake_export.py -- export_v3` : lumière cuite (~30 min), GLB, environnement, ciel 8k.
5. `blender -b maison_patio.blend --python plan_coupe.py -- export_v3/plan.json` : plan coupé à 1,10 m (+ contour du socle).
6. `node optimize.mjs export_v3 ../../outputs/site-local/public/assets/v3` : GLB et images web (bande de ciel 8k et 4k, ciel bas 2k).

Les versions précédentes restent accessibles : `version-2.html` (assets `public/assets/maison/`) et `version-precedente.html`.

## Crédits

Maison patio : projet de démonstration conçu et modélisé par le studio. Ciel, textures, olivier et objets : Poly Haven, licence CC0.
