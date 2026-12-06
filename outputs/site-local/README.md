# WM Architech — visualisation architecturale & expériences 3D

Site de présentation de WM Architech. Développement et consultation en local.

```powershell
npm install
npm run dev      # http://127.0.0.1:5173
npm run build    # dist/
npx vite preview --host 127.0.0.1 --port 4180 --strictPort   # version de production (4173 est pris par un autre projet)
```

Qualité forcée pour tester : `?qualite=haut`, `?qualite=moyen`, `?qualite=bas`, `?qualite=images` (version sans 3D).
Lumière : `?lumiere=cuite` reprend l'ancienne lumière entièrement cuite (soleil fixe), pour comparer avec la lumière réglable.
Mesure : `?debug` expose `window.__perf` (temps processeur et carte graphique par image) et `window.__rayons`. Pré-passe de profondeur : `?prepasse=0` / `?prepasse=1` (par défaut : active sur ordinateur, inactive sur téléphone). Rayons de soleil : `?rayons=0` (sans), `?rayons=2` (densité doublée). Contrôle des shaders : `?verif` (lent : chaque programme est relu ; désactivé sinon, car il bloque le fil principal).
Campagne : `?pour=architecte|interieur|promoteur|agence|hotel|culture|amenageur|particulier|constructeur|btp` adapte l'accueil, la formule recommandée, l'exemple de projet et le formulaire (synonymes dans `profil.js`). Liens directs : `#offre`, `#methode`, `#contact`, `#projets/<immeuble|musee|commerce|quartier|communs|parc>`.

## Parcours (index.html, code dans `src/v3/`)

| Temps | Contenu | Technique | Fichiers |
| --- | --- | --- | --- |
| Ouverture | Le plan se dessine dès l'arrivée, pendant un chargement découpé en tranches de quelques ms ; trois phrases (« Vous avez conçu quelque chose d’exceptionnel. » …) ; la caméra descend, les murs montent, la matière gagne la maquette depuis l'olivier (front doux), la toiture se pose quand la caméra est de biais | Temps réel (three.js), plan coupé dans le modèle Blender ; préparation GPU découpée en petites tâches pour que le plan se dessine sans à-coup | `main.js` (ouverture, descente : `setBuild(b, toit)`), `scene.js` |
| Accueil | « Votre projet se visite avant d'être construit. » et une phrase (« Cette maison est calculée en direct, sur votre écran. », ou celle du profil donné par `?pour=`). Rien d'autre : le choix du métier est dans « Formules et budgets » | DOM, profil mémorisé sur l'appareil ou donné par `?pour=` ; évènement `profil` | `profil.js` |
| 01 L'image | Façade, porte, patio, au-dessus de l'eau | Lumière du ciel cuite, soleil temps réel (ombres calculées), ciel photographique, eau avec reflet calculé | `eau.js`, `maison.js` |
| 02 Du plan à la maison | Plan coupé à 1,10 m, puis la maison se construit pièce par pièce (compteur d'objets posés) ; une vague partie de l'olivier change la maquette blanche en matière et le papier en eau | Shader de révélation radiale, onde sur l'eau | `main.js` (`etat`), `maison.js`, `eau.js` |
| Une seule maquette | Toit soulevé, l'intérieur se lit | | `main.js` |
| 03 La visite | La caméra entre par la porte (qui pivote), galerie, séjour, salle à manger ; « Explorer la maison librement » ouvre la visite libre (ci-dessous) | Vraie 3D | `main.js`, `visite.js` |
| Projets (en suspens depuis le 5 décembre : `hidden`, hors menu) | Six études : immeuble, musée, commerce, quartier, espaces communs, parc. Chacune se construit en 4 étapes, par un volet net (aucun fondu ni relief : plus d'effet de morphing) ; onglets, « Rejouer » ; pour qui, formule conseillée | Planche WebP 2 × 2 par projet, décodée avant affichage ; volet en CSS (transformations seules, animées par le compositeur) ; aucun contexte WebGL. Planche du projet courant décodée au calme après l'ouverture | `etudes.js`, `public/assets/etudes/` |
| Formules et budgets | Services (4), Essentiel · Signature · Immersion (prix affichés), « Sur mesure », formule recommandée selon le profil, garanties « Satisfait, ou satisfait ». `data-prix="masque"` sur `#offre` remplace les montants par des niveaux de budget | DOM | `index.html` |
| Méthode, contact | 4 temps (plans, prototype, retours, validation et solde), 6 questions, brief avec formule et budget. Le formulaire n'envoie rien (démonstration locale) : à brancher avant toute campagne | DOM | `index.html` |

## Préparation sans à-coups (`scene.js` `loadHouse`, `maison.js`)

La maison se prépare pendant que le plan se dessine. Aucune étape ne doit figer l'image.
- **Images.** Elles sont décodées par `createImageBitmap` (Chrome, Edge) dans `chargerTexture`, puis envoyées au GPU par paquets d'environ 8 Mpx. On attend que le GPU ait absorbé chaque paquet, en interrogeant une barrière (`fenceSync`) sans bloquer.
- **Éclairage d'ambiance.** Les programmes de `PMREMGenerator` sont compilés en tâche de fond (`environnement()`), sur la géométrie même de ses plans.
- **Atelier.** Le ciel, l'eau et le soleil attendent dans une scène que l'ouverture ne dessine pas. La scène est compilée avec le soleil de l'atelier (`compileAsync(scene, camera, atelier)`), l'atelier avec les objets de la scène. La maison reste invisible pendant ce temps : `compile()` parcourt aussi les objets cachés. Tout entre d'un seul tenant au rendu de préparation.
  - *Piège :* un objet visible dont le programme compile encore est dessiné par l'ouverture, ce qui fige l'image plus d'une seconde.
  - *Piège :* l'ajout d'une lumière change la clé de **tous** les programmes, qui sont alors recompilés.
- **Données de matériau.** Les textures rangées dans `material.userData` le sont en propriétés non énumérables (`cacher()`). Sinon, `Material.clone()` les convertit en PNG : c'était un gel de 30 s.
- **Mesure.** Relever les intervalles entre images (requestAnimationFrame) et profiler les longues tâches (Chrome, onglet Performance), avec `?debug`. Il faut un vrai GPU : SwiftShader ne dit rien d'utile ici. Une première visite, avec des caches graphiques vides, est plus saccadée que les suivantes.

## Visite libre (`visite.js`, `marche.js`, `soleil.js`)

On marche dans la maison (glisser pour regarder, toucher le sol pour y aller, ZQSD ou flèches, molette ou pincement pour le zoom), ou on la survole en maquette (toit fantôme : il disparaît mais garde son ombre). Plan de situation cliquable.

| Outil | Ce qu'il fait |
| --- | --- |
| Lumière | Heure solaire (lever → coucher) et jour (le film, 21 déc., 21 mars, 21 juin), latitude 43,5° N ; « La journée » joue la course du soleil en 16 s. Ombres, rebonds et ciel suivent. |
| Mobilier | Le mobilier s'efface par une coupe horizontale qui descend (et remonte au retour), soulignée d'un trait chaud ; la lumière passe à celle de la maison vide, cuite à part ; surfaces de sol libre meublé / vide. Au retour, seuls les objets opaques regagnent la pré-passe de profondeur (`m.prepasse`) : y remettre les feuilles découpées masquait l'arrière-plan d'un rectangle blanc. |
| Finitions | Peinture des murs intérieurs (enduit d'origine, chaux blanche, sable, terre cuite, vert sauge, bleu ardoise, anthracite : la teinte remplace celle de l'enduit, son grain reste) et sol des pièces (travertin, parquet de chêne à lames décalées, béton ciré, tomettes ; joints dessinés qui s'effacent au loin). La lumière cuite est conservée ; seule la teinte de la lumière renvoyée par les murs ne suit pas. |
| Mesurer | Un toucher sur un mur : la cote jusqu'au mur d'en face ; sur le sol : hauteur sous plafond ; sur un meuble : l'espace libre devant lui. |
| Fauteuil | Regard à 1,20 m, déplacement limité aux passages de 0,83 m et ressauts de 2 cm ; sols peints (vert : en fauteuil, ambre : à pied seulement), cercles de giration Ø 1,50 m, bilan par pièce. Indicatif, calculé sur la maquette : ne remplace pas un contrôle réglementaire. |
| Partager | Copie un lien qui rouvre la visite à cet endroit, à cette heure, avec ces réglages : `#visite?x=&z=&cap=&incl=&h=&j=&mobilier=0&murs=&sol=&fauteuil=1&vue=maquette`. L'ancien format `#visite=nœud,cap,inclinaison` reste lu. |

Rayons de soleil et poussière (`rayons.js`, niveaux haut et moyen) : chaque vitrage ensoleillé définit un volume (le vitrage balayé le long des rayons du soleil) ; seuls les pixels couverts intègrent la lumière, arrêtée aux murs de la pièce (ou des pièces ouvertes sur elle), au sol et au plafond. Une carte d'ensoleillement de 16 × 16 par vitrage, lue dans la carte d'ombres quand le soleil bouge, porte les montants, débords et galerie : aucun tirage au hasard, donc aucun grain. Poussière : des points tirés dans ces volumes, visibles seulement dans la lumière, animés sur ordinateur quand un rayon est dans le champ. Échantillons par pixel : 16 (niveau haut), 8 (moyen), 6 (téléphone). Pas de `discard` dans le shader (le test de profondeur anticipé reste actif) ; la passe « caméra dans le rayon » ne dessine que les volumes qui la contiennent. Coût mesuré : +0,7 ms par image (RTX 3050, 1440 × 900, vue la plus chargée).

**Compatibilité Windows** : aucune lecture de carte d'ombres (`sampler2DShadow`) dans un vertex shader. Direct3D 11 (Chrome et Edge sous Windows, via ANGLE) ne sait pas la compiler : le contexte WebGL est perdu et la page reste blanche. SwiftShader l'accepte : tester sur un vrai GPU, en relevant les avertissements `CONTEXT_LOST` de la console.

Grille de marche (`public/assets/v3/nav.png`, `nav_vide.png` sans mobilier) : mailles de 5 cm, hauteur du sol et obstacles ; dégagement exact (transformée de distance), chemins A*, passage le plus large par pièce (Dijkstra du goulot maximal).

Navigation : au-delà de deux écrans, les liens font un fondu au lieu de dérouler tout le site.
Défilement doux : Lenis ; synchronisation : GSAP ScrollTrigger. Polices locales (@fontsource). Aucune ressource distante.

## Niveaux de qualité (`qualite.js`)

| Niveau | Pour | Réglages |
| --- | --- | --- |
| haut | ordinateur avec carte graphique dédiée | reflet à 1/2 définition, eau animée, ciel 8k, définition 1 à 1,5, anticrénelage |
| moyen | téléphones, ordinateurs à puce graphique intégrée | reflet à 0,36, ciel 4k, définition 1 à 1,5 (téléphone : jusqu'à 2), anticrénelage |
| bas | vieux appareils (≤ 2 Go, ≤ 2 cœurs), rendu logiciel | reflet à 1/4 (aucun en rendu logiciel), définition 0,85 à 1,25 |
| images | pas de WebGL 2 | images fixes tirées du site (`public/assets/v3/repli/`) |

La définition baisse par paliers si l'appareil peine, puis le niveau lui-même (après l'ouverture). Sur téléphone, elle ne descend jamais sous 1 (en dessous, l'image devient floue et crénelée).

Rendu : chaque matériau développe (AgX) et encode lui-même sa couleur, le moteur sortant en linéaire brut ; la vue et le reflet utilisent ainsi les mêmes programmes GPU. Le ciel et l'eau sont dessinés après la maison (seuls les pixels visibles sont calculés). Les matrices des objets sont calculées une fois par image, et pas du tout pour les objets immobiles. Le reflet de l'eau est recalculé à chaque image où la caméra bouge (une image sur deux faisait trembler le reflet) ; il exclut le mobilier et le toit soulevé. Les ombres ne se recalculent jamais pendant le rendu du reflet (sinon la carte d'ombres perdait le mobilier) : elles se font au rendu principal, puis le reflet est refait à l'image suivante. Plan proche de la caméra adaptatif (il recule avec la distance à la maison : plus de surfaces qui se disputent les pixels en vue aérienne). Ombres du soleil filtrées par lectures fixes (tente 3 × 3 ; 2 × 2 sur téléphone) au lieu du bruit par pixel de three.js, qui « nageait » sur les bords d'ombre ; recalculées à chaque image pendant que le toit bouge. Reflets spéculaires élargis là où la normale varie vite d'un pixel à l'autre (plus de scintillement sur les arêtes), mipmaps sur toutes les images de rebonds. Joints debout du toit en zinc dessinés par le shader (filtrés, ils s'effacent au loin) plutôt que modélisés. Miroirs : un métal reçoit une lumière cuite noire (Blender cuit la part diffuse) ; la glace a donc une faible lueur propre sous un reflet adouci. Les spots encastrés suivent la toiture (rattachés au groupe `Toiture` au chargement). La scène a une hauteur fixe (`100lvh`) : la barre d'adresse du téléphone ne la redimensionne pas.

## Production des ressources (`work/maison/`)

1. `node scans.mjs` : textures, objets et ciel CC0 (Poly Haven). Ciel `sunflowers_puresky`, olivier `island_tree_01`.
2. `blender -b --factory-startup --python arbre_scanne.py` : olivier scanné allégé (tronc décimé + cartes de feuillage photographiées) → `arbre_olivier.blend`, `tex/olivier_bouquets.png`.
3. `blender -b --factory-startup --python build_maison.py` : modèle (socle sur l'eau, pas japonais, lavandes en volume, baie du séjour ouverte). Mobilier souple en boîtes arrondies (`soft_box` : coins ronds, gonflement, plis), coussins, plaids ; arases sombres au sommet des murs (vues toit soulevé) ; joints du zinc réservés au rendu Blender.
   Contrôles : `node zfight.mjs <glb> [mm]` liste les faces coplanaires superposées (scintillement) ; `OPPOSE=1` ajoute les faces dos à dos. `node feuilles_bords.mjs` étend la couleur des feuilles sous leurs bords transparents (plus de liseré blanc ; originaux dans `tex/_orig/`).
4. `blender -b maison_patio.blend --python bake_export.py -- export_v3` : lumière cuite (~30 min), GLB, environnement, ciel 8k.
5. `blender -b maison_patio.blend --python plan_coupe.py -- export_v3/plan.json` : plan coupé à 1,10 m (+ contour du socle).
6. `node optimize.mjs export_v3 ../../outputs/site-local/public/assets/v3` : GLB et images web (bande de ciel 8k et 4k, ciel bas 2k).

Lumière réglable (soleil temps réel) et visite libre, à partir du modèle cuit :

7. `blender -b maison_patio_cuit.blend --python bake_relight.py -- export_v4` : lumière du ciel seul ; rebonds du soleil seul pour 8 positions (arc d'équinoxe + position du film), lampes éteintes, rangés 3 par image (R, G, B) ; même chose pour la maison vide ; couleurs de sommets de la végétation ; `relight.json` ; GLB. Reprenable (`export_v4/_cache`). Environ 2 h.
8. `blender -b maison_patio_cuit.blend --python nav_grille.py -- export_v4` : grilles de marche meublée et vide.
9. `node relight_images.mjs export_v4 ../../outputs/site-local/public/assets/v3` puis `node relight_glb.mjs export_v4 export_v3 ../../outputs/site-local/public/assets/v3` : images web, GLB `maison-patio-r`, bloc `relight` ajouté à `maison.json` (sans ce bloc, le site reprend la lumière entièrement cuite).

Toute la chaîne après une modification du modèle : `./recuisson.sh` (Git Bash ; journaux `log_27-11_*.log`, se termine par « RECUISSON OK »). La lancer détachée (PowerShell `Start-Process`) : elle dure plusieurs heures et ne doit pas dépendre de la fenêtre qui l'a lancée.

Les versions précédentes restent accessibles : `version-2.html` (assets `public/assets/maison/`) et `version-precedente.html`.

## Crédits

Maison patio : projet de démonstration conçu et modélisé par le studio. Ciel, textures, olivier et objets : Poly Haven, licence CC0.
