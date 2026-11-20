# Site v2 — état au 19 novembre 2026

Site local : http://127.0.0.1:5173 (`npm run dev` dans `outputs/site-local`). L'ancienne page reste disponible : `/version-precedente.html`. Rien n'est publié.

## Ce qui a changé

### La maison : passage au réalisme
- **Matériaux photographiques** : pierre de taille, enduit, plâtre, travertin, chêne, lin, gravier, écorce et sol viennent de scans sous licence CC0 (Poly Haven). Ils remplacent les textures calculées.
- **Ciel et site réels** : ciel photographique d'un verger méditerranéen. Dans le navigateur, il est projeté au sol autour de la maison. Le socle de maquette a disparu : la maison est posée sur un terrain qui se fond dans le paysage.
- **Objets scannés** : fauteuil, vases, coupe, plantes. Une plante plus lourde n'apparaît que dans les rendus photo.
- **Deux bugs anciens corrigés**, qui expliquaient en partie l'aspect « maquette sombre » :
  - les murs à deux matériaux (pierre dehors, plâtre dedans) perdaient leur lumière cuite ;
  - la carte de rugosité était lue comme une carte de métal, ce qui rendait la pierre et l'enduit métalliques et bruns.

### Le site : huit temps, une seule chorégraphie

| Temps | Ce qu'on vit |
| --- | --- |
| Ouverture | Le plan exact de la maison se dessine dans les nuages pendant le chargement. Le dessin s'élève en volume, reçoit la matière, puis la caméra descend se poser devant la façade. On peut passer l'introduction. |
| Extérieur | Façade, porte en chêne, survol du muret jusqu'au patio. Messages : visualisation extérieure, idée forte du projet. |
| Le plan se construit | La maison redevient plan, coupé dans le modèle à 1,10 m, avec le nom et la surface de chaque pièce. Puis viennent les murs, les baies, le mobilier pièce par pièce et la toiture. Enfin, la maquette blanche reçoit sa matière par un balayage. Pour finir, la toiture se soulève et montre la maquette ouverte. |
| Visite intérieure | Six panoramas 360° rendus dans Cycles : seuil, patio, séjour, salle à manger, entrée, chambre. On glisse pour regarder, on avance par repères au sol ou par boutons, et un mini-plan suit la position et la direction du regard. |
| La matière | Quatre échantillons en lumière rasante qui suit le pointeur, puis une comparaison « maquette blanche → rendu final » à faire glisser. |
| Vos points forts | La course du soleil de 8 h à 20 h pilotée par le défilement (13 rendus). Viennent ensuite les trois arguments pour l'architecte. |
| Pour qui | Projet, atelier, programme immobilier, avec un plan masse interactif marqué « Exemple ». |
| Services | Six savoir-faire, la méthode en cinq étapes, les formats acceptés, les questions fréquentes et un brief enregistré sur l'appareil. |

### Fluidité et poids (mesurés)
- 5,7 Mo chargés avant la première interaction, 8,3 Mo pour la page entière. Les panoramas se chargent pièce par pièce.
- Préparation de la carte graphique pendant le dessin du plan : 1,0 s pour l'envoi des textures et 0,5 s pour la compilation. Il n'y a plus de saccade quand la maison apparaît.
- Mesures dans Chrome sur cet ordinateur (RTX 3050 portable) :
  - extérieur et patio : 85 à 140 images/s ;
  - plan : 140 images/s ;
  - vue aérienne finale : 45 à 60 images/s.
  
  Ces chiffres sont approximatifs : la carte avait chauffé après deux heures de rendus. Une définition adaptative baisse la résolution par paliers si l'appareil peine.

## Prochaines améliorations (pour viser 9/10)
1. **Olivier vedette** : c'est l'élément le moins crédible de près. Il faudrait un olivier photogrammétrique ou modélisé par un spécialiste, avec un léger mouvement des feuilles.
2. **Mobilier signé** : le canapé, les chaises et le lit restent simplifiés. Des modèles de designers sous licence, ou faits sur mesure, se voient dans les panoramas.
3. **Panoramas en 4K** et une version « soir » de chaque pièce, à basculer par un bouton jour/soir. Comptez 10 à 15 min de rendu par panorama sur cette machine.
4. **Son d'ambiance** discret (cigales, vent), désactivé par défaut.
5. **Identité** : le nom « espaces. » reste provisoire. Le logo et le nom définitifs changeront la perception plus que n'importe quel effet.
6. **Vrais projets** : dès qu'un premier client accepte, remplacer les cases « Votre projet » et le plan masse d'exemple par de vraies réalisations.
7. **Mobile** : vérifier sur un vrai téléphone (fluidité, poids, cadrages). Les cadrages mobiles ont été réglés, mais seulement dans un navigateur simulé.

## Production (rappel)
Voir `outputs/site-local/README.md` : textures et ciel (`scans.mjs`), modèle, cuisson, plan coupé, optimisation, rendus du site (`rendus_site.py` + `site-images.mjs`).
