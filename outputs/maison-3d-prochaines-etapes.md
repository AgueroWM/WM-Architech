# Maison patio 3D : état actuel et prochaines améliorations

## Ce qui a été fait

Le modèle initial (un seul maillage, olivier en cylindres, intérieur illisible) est remplacé par une maison construite dans Blender, élément par élément, à partir de la planche de référence `reference-asset-maison-patio.png`.

- **Plan conforme à la planche** : maison en L, toiture zinc à joints debout et bandeau sombre fin, avant-toit à sous-face en chêne, pierre de taille sur les volumes d'angle, enduit sur les longs pans. Côté rue : porte pivotante en chêne sous l'avant-toit, muret en pierre avec jardinière. Le patio en travertin accueille l'olivier dans un massif de lavandes. Une fenêtre en bandeau donne au nord.
- **8 espaces visitables** : entrée, séjour (bibliothèque, banquette de fenêtre), salle à manger, cuisine (linéaire, colonnes, îlot), chambre (dressing, chevets), salle de bain (baignoire îlot), bureau dans l'annexe, et le patio avec sa galerie couverte.
- **141 objets séparés et nommés** (murs, baies, chaque meuble, chaque végétal), rangés par pièce (`Piece_*`). La toiture et le plafond forment un seul bloc qui se soulève pour la vue maquette. Chaque pièce a un point de vue prêt pour le futur parcours (`Vue_*` et `Cible_*`).
- **Lumière cuite dans Blender (Cycles)** : soleil, ciel, rebonds et lampes sont enregistrés dans 4 lightmaps. La qualité visuelle approche celle d'un rendu photoréaliste, sans aucune lumière ni ombre calculée dans le navigateur.
- **Poids et fluidité (mesurés)** :

  | | Ancienne maison | Nouvelle maison |
  | --- | --- | --- |
  | Fichiers chargés | 3,7 Mo (GLB) | 3,37 Mo (GLB 2,89 Mo + 4 lightmaps 0,5 Mo + reflets 63 Ko) |
  | Transfert compressé (gzip) du GLB | 3,1 Mo | 2,0 Mo |
  | Objets | 1 bloc | 141 objets nommés |
  | Lumières dynamiques / ombres temps réel | 3 lumières, ombre 2048 px | aucune (lumière cuite) |
  | Rendu (Chrome sans interface) | — | 39 à 103 images/s, 60 à 280 appels, 17 à 96 k triangles affichés |

Fichiers :
- pipeline complet et documentation : `work/maison/README.md` ;
- page de contrôle du modèle : http://127.0.0.1:5173/maison-studio.html (points de vue, toiture amovible, mesure i/s) ;
- intégration au site : `src/maison/charger-maison.js`, appelé par `src/house-experience.js`.

## Prochaines étapes, par ordre de priorité

### 1. Parcours au scroll pièce par pièce (prochaine étape logique)
- Remplacer les 5 poses codées en dur dans `house-experience.js` par les nœuds `Vue_*` du GLB (`maison.vues`) : l'ordre des chapitres et les cadrages se règlent alors dans Blender.
- Faire passer la caméra par les ouvertures, pas à travers les murs : suivre une `CatmullRomCurve3` passant par les seuils. Seuils utiles (repère three.js : x, y, z) : porte d'entrée `(-2.1, 1.6, 7.2)`, galerie `(-2.1, 1.6, 3)`, baie de l'entrée `(-3.2, 1.6, 0)`, passage entrée → séjour `(-4.5, 1.6, -1.6)`, baie du séjour `(-1, 1.6, -1.2)`.
- Enchaînement proposé : façade d'entrée → porte → galerie → patio (pause sur l'olivier) → séjour → salle à manger → cuisine → retour par la chambre → vue maquette, toit soulevé.
- Masquer les pièces que la caméra ne voit pas (`maison.pieces.X.visible`) pour réduire encore le nombre d'appels de rendu à l'intérieur.

### 2. Deux ambiances lumineuses (jour / soir)
- Relancer `bake_export.py` avec un soleil bas et des lampes plus fortes (régler `eclairage.py`), dans un second dossier d'export.
- Dans le shader, mélanger les deux jeux de lightmaps selon le curseur « Lumière ». Aujourd'hui, le curseur ne fait que baisser l'intensité de la lumière cuite.

### 3. Réalisme supplémentaire
- **Textures** : remplacer les textures procédurales par des scans photographiques sous licence CC0 (Poly Haven, ambientCG) pour la pierre, le travertin, le chêne et le lin, à 1K et en WebP. C'est le gain de réalisme le plus fort pour le moins d'effort, sans changer le pipeline (`principled()` dans `build_maison.py`).
- **Mobilier vedette** : canapé, chaises et lit sont modélisés en volumes biseautés. Des modèles CC0 détaillés, ou commandés, peuvent remplacer les objets du même nom.
- **Olivier** : ajouter un léger balancement des feuilles dans le shader de végétation. Pour la cime, envisager une génération par Geometry Nodes avec des feuilles individuelles.
- **Post-traitement léger** (ordinateur seulement) : SMAA, léger bloom sur les lampes, vignette. Ne pas ajouter d'ombres temps réel : la cuisson les fournit déjà.
- **Reflets du sol en travertin** : une sonde d'environnement par pièce (cubemap rendue dans Blender depuis chaque `Vue_*`) plutôt que le panorama unique du patio.

### 4. Performance et poids
- Textures en KTX2/Basis (`gltf-transform uastc`/`etc1s`) : 4 à 6 fois moins de mémoire GPU, ce qui compte sur mobile.
- Instancier les objets répétés (chaises, tabourets) et fusionner les petits objets de décor par pièce : de 280 appels de rendu environ à 120 en vue extérieure.
- Sur mobile, charger d'abord la vue extérieure et le patio, puis le mobilier intérieur.
- Nettoyage : `public/assets/maison-source.glb` (31 Mo), `maison-web.glb` et `pavilion.glb` ne sont plus utilisés par la page principale mais sont toujours copiés dans `dist`. À sortir de `public/` une fois validé (non supprimés sans ton accord).

### 5. Détails visuels repérés
- Le tronc du grand olivier a été simplifié pour gagner du poids et paraît facetté de près (chapitre 3). Le régénérer avec 10 côtés dans `build_maison.py` puis relancer la cuisson ; le surcoût est d'environ 60 Ko.
- Le chêne des plafonds et des meubles est un peu contrasté et foncé par rapport au chêne miel de la référence : éclaircir `chene_col` dans `textures.mjs`.

### 6. Écarts restants avec la planche de référence
- La planche montre un bandeau de toiture plus fin, que l'on peut régler avec `ROOF` et `fascia_ring` dans `build_maison.py`.
- La planche varie d'une vue à l'autre : la répartition exacte pierre / enduit a été arbitrée pour rester cohérente en 3D.
- Végétation du jardin : plus de lavande en massifs denses le long de la façade d'entrée.
