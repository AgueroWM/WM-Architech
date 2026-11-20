# Maison patio — pipeline du modèle 3D

Tout est reproductible depuis ce dossier, sans service en ligne :
textures procédurales, puis modèle Blender, puis cuisson de la lumière, puis GLB optimisé pour le site.

| Étape | Commande | Durée indicative |
| --- | --- | --- |
| 1. Textures tuilables (pierre, enduit, travertin, chêne, lin, végétation…) | `node textures.mjs` | 10 s |
| 2. Modèle (architecture, 8 espaces, mobilier, olivier, jardin) | `blender -b --factory-startup --python build_maison.py` | 10 s |
| 3. Rendus de contrôle Cycles | `blender -b maison_patio.blend --python apercu.py -- <dossier> Patio Sejour …` | 15 s / vue |
| 4. Cuisson de la lumière et export GLB | `blender -b maison_patio.blend --python bake_export.py -- export --samples 128 --size 2048` | 25 à 30 min (RTX 3050) |
| 4 bis. Recuisson de la seule végétation | `blender -b maison_patio_cuit.blend --python rebake_vegetation.py -- export` | 1 min |
| 5. Optimisation web et copie dans le site | `node optimize.mjs export` | 20 s |

`blender` désigne `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe`.

## Fichiers

- `build_maison.py` : toute la géométrie. Plan en L (aile ouest et aile nord), annexe bureau, patio. Les dimensions sont en tête de chaque bloc commenté.
- `eclairage.py` : ciel physique et soleil (sud-sud-est, 34°). Ce réglage est partagé par les aperçus et la cuisson.
- `bake_export.py` : UV de lightmap, cuisson Cycles GPU, débruitage OIDN, normalisation, export GLB.
- `vegetation_bake.py` : lumière de la végétation cuite dans les couleurs de sommets, avec une translucidité des feuilles.
- `optimize.mjs` et `encode-images.mjs` : compression meshopt, textures et lightmaps en WebP.
- `maison_patio.blend` est le modèle non cuit ; `maison_patio_cuit.blend` contient les lightmaps. Les deux s'ouvrent dans Blender.

## Organisation du modèle (noms conservés dans le GLB)

```
Maison_Patio
├── Structure      murs (Mur_*), cloisons, piles de pierre, murets
├── Toiture        dalle zinc + plafond chêne (sous-face), bandeau, joints debout  ← se soulève d'un bloc
├── Menuiseries    porte d'entrée pivotante
├── Vitrages       tous les verres (matériau remplacé en temps réel)
├── Exterieur      socle, pas japonais
├── Jardin         massifs, rochers, trois oliviers
├── Eclairage      spots encastrés
├── Vues           Vue_<Pièce> / Cible_<Pièce> : points de vue prêts pour le parcours au scroll
└── Piece_Entree, Piece_Sejour, Piece_Salle_A_Manger, Piece_Cuisine,
    Piece_Chambre, Piece_Salle_De_Bain, Piece_Bureau, Piece_Patio
        chaque pièce contient son sol, ses baies et chaque meuble en objet séparé
```

Chaque objet porte dans ses `extras` glTF (`userData` côté three.js) :
- `lightmap` : l'atlas de lumière qu'il utilise (`lm_sols`, `lm_murs`, `lm_toit`, `lm_mobilier`) ;
- `vertex_bake` : sa lumière est stockée dans ses couleurs de sommets (végétation).
